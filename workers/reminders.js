import { buildPushPayload } from "@block65/webcrypto-web-push";

const API_PREFIX = "/api/reminders";
const SITE_ORIGIN = "https://vietaa.pages.dev";
const SUBSCRIPTION_TTL_SECONDS = 90 * 24 * 60 * 60;

function isAllowedOrigin(origin, allowedOrigin) {
  if (!origin || !allowedOrigin) return false;
  try {
    const o = new URL(origin);
    const a = new URL(allowedOrigin);
    // Match on scheme + host (ignore port), and allow the workers.dev preview domain too
    const sameSite = o.protocol === a.protocol && o.hostname === a.hostname;
    const isWorkersDev = o.hostname.endsWith(".workers.dev");
    return sameSite || isWorkersDev;
  } catch {
    return origin === allowedOrigin;
  }
}

function jsonResponse(body, status = 200, origin = SITE_ORIGIN) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": origin,
      "Vary": "Origin"
    }
  });
}

function validPushEndpoint(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
    const host = url.hostname.toLowerCase();
    return host === "fcm.googleapis.com" ||
      host === "updates.push.services.mozilla.com" ||
      host === "push.services.mozilla.com" ||
      host === "web.push.apple.com" ||
      host.endsWith(".push.apple.com") ||
      host.endsWith(".notify.windows.com");
  } catch {
    return false;
  }
}

function validSubscription(subscription) {
  return subscription &&
    typeof subscription.endpoint === "string" &&
    validPushEndpoint(subscription.endpoint) &&
    subscription.keys &&
    typeof subscription.keys.p256dh === "string" &&
    typeof subscription.keys.auth === "string";
}

function validTimeZone(value) {
  if (typeof value !== "string" || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function localParts(date, timeZone) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23"
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    date: `${values.year}-${values.month}-${values.day}`,
    hour: Number(values.hour),
    minute: Number(values.minute)
  };
}

function encodeBase64Url(value) {
  return btoa(String.fromCharCode(...new Uint8Array(value)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

async function subscriptionId(endpoint) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return encodeBase64Url(digest);
}

async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

async function handleApiRequest(request, env, origin) {
  const url = new URL(request.url);
  const route = url.pathname.slice(API_PREFIX.length).replace(/\/+$/, "") || "/";

  if (request.method === "OPTIONS") {
    return new Response(null, {
      status: 204,
      headers: {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type",
        "Access-Control-Max-Age": "86400",
        "Vary": "Origin"
      }
    });
  }

  if (request.method === "GET" && route === "/config") {
    if (!env.VAPID_PUBLIC_KEY) return jsonResponse({ error: "Web reminders are not configured." }, 503, origin);
    return jsonResponse({ publicKey: env.VAPID_PUBLIC_KEY }, 200, origin);
  }

  if (request.method === "POST" && route === "/subscribe") {
    const body = await readJson(request);
    if (!body || !validSubscription(body.subscription) || !validTimeZone(body.timezone) ||
        !["es", "en"].includes(body.language)) {
      return jsonResponse({ error: "Invalid reminder subscription." }, 400, origin);
    }
    const id = await subscriptionId(body.subscription.endpoint);
    const localDate = localParts(new Date(), body.timezone).date;
    const record = {
      subscription: body.subscription,
      timezone: body.timezone,
      language: body.language,
      lastSolvedDay: body.solvedToday === true ? localDate : "",
      lastSentDay: "",
      expiresAt: Math.floor(Date.now() / 1000) + SUBSCRIPTION_TTL_SECONDS
    };
    const existing = await env.REMINDERS.get(`sub:${id}`, "json");
    if (existing && existing.lastSentDay) record.lastSentDay = existing.lastSentDay;
    await env.REMINDERS.put(`sub:${id}`, JSON.stringify(record), { expiration: record.expiresAt });
    return jsonResponse({ id }, 200, origin);
  }

  if (request.method === "POST" && route === "/activity") {
    const body = await readJson(request);
    if (!body || typeof body.id !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.id) ||
        typeof body.solvedToday !== "boolean") {
      return jsonResponse({ error: "Invalid reminder activity." }, 400, origin);
    }
    const key = `sub:${body.id}`;
    const record = await env.REMINDERS.get(key, "json");
    if (!record) return jsonResponse({ error: "Reminder subscription not found." }, 404, origin);
    const localDate = localParts(new Date(), record.timezone).date;
    record.lastSolvedDay = body.solvedToday ? localDate : "";
    record.expiresAt = Math.floor(Date.now() / 1000) + SUBSCRIPTION_TTL_SECONDS;
    await env.REMINDERS.put(key, JSON.stringify(record), { expiration: record.expiresAt });
    return jsonResponse({ ok: true }, 200, origin);
  }

  if (request.method === "DELETE" && route === "/subscription") {
    const body = await readJson(request);
    if (!body || typeof body.id !== "string" || !/^[A-Za-z0-9_-]{43}$/.test(body.id)) {
      return jsonResponse({ error: "Invalid reminder subscription." }, 400, origin);
    }
    await env.REMINDERS.delete(`sub:${body.id}`);
    return jsonResponse({ ok: true }, 200, origin);
  }

  return jsonResponse({ error: "Not found." }, 404, origin);
}

async function sendDailyReminders(env, now) {
  let cursor;
  do {
    const page = await env.REMINDERS.list({ prefix: "sub:", limit: 1000, cursor });
    for (const entry of page.keys) {
      const key = entry.name;
      const record = await env.REMINDERS.get(key, "json");
      if (!record) continue;

      const local = localParts(now, record.timezone);
      if (local.hour !== 21 || local.minute >= 10 ||
          record.lastSolvedDay === local.date ||
          record.lastSentDay === local.date) continue;

      const minutesLeft = Math.max(0, 24 * 60 - (local.hour * 60 + local.minute));
      const hours = String(Math.floor(minutesLeft / 60)).padStart(2, "0");
      const minutes = String(minutesLeft % 60).padStart(2, "0");
      const countdown = `${hours}:${minutes}:00`;
      const english = record.language === "en";
      const payload = {
        title: english ? "Your Vietaa streak is at risk" : "Tu racha de Vietaa está en riesgo",
        body: english
          ? `⏳ ${countdown} left to save your streak. Solve today's equation!`
          : `⏳ Quedan ${countdown} para salvar tu racha. ¡Resuelve la ecuación de hoy!`,
        icon: `${SITE_ORIGIN}/notification-icon.svg`,
        badge: `${SITE_ORIGIN}/notification-icon.svg`,
        image: `${SITE_ORIGIN}/graph.jpeg`,
        tag: "vietaa-daily-equation",
        renotify: false,
        data: { url: "/" }
      };
      try {
        const pushRequest = await buildPushPayload({
          data: JSON.stringify(payload),
          options: { ttl: 60 }
        }, record.subscription, {
          subject: env.VAPID_SUBJECT,
          publicKey: env.VAPID_PUBLIC_KEY,
          privateKey: env.VAPID_PRIVATE_KEY
        });
        const response = await fetch(record.subscription.endpoint, pushRequest);
        if (response.status === 404 || response.status === 410) {
          await env.REMINDERS.delete(key);
        } else if (response.ok) {
          record.lastSentDay = local.date;
          await env.REMINDERS.put(key, JSON.stringify(record), {
            expiration: record.expiresAt || Math.floor(Date.now() / 1000) + SUBSCRIPTION_TTL_SECONDS
          });
        } else {
          console.error("[vietaa-reminders] push service rejected delivery:", response.status);
        }
      } catch (error) {
        console.error("[vietaa-reminders] push delivery failed:", error);
      }
    }
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    if (!isAllowedOrigin(origin, env.ALLOWED_ORIGIN || SITE_ORIGIN)) {
      return jsonResponse({ error: "Origin not allowed." }, 403, SITE_ORIGIN);
    }
    if (!new URL(request.url).pathname.startsWith(`${API_PREFIX}/`)) {
      return jsonResponse({ error: "Not found." }, 404, origin);
    }
    return handleApiRequest(request, env, origin);
  },

  async scheduled(controller, env, context) {
    context.waitUntil(sendDailyReminders(env, new Date(controller.scheduledTime)));
  }
};
