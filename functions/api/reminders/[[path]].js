export async function onRequest({ request, env }) {
  if (!env.REMINDER_WORKER_URL) {
    return Response.json({ error: "Web reminders are not configured." }, { status: 503 });
  }

  const target = new URL(env.REMINDER_WORKER_URL);
  const source = new URL(request.url);
  target.pathname = source.pathname;
  target.search = source.search;

  const headers = new Headers(request.headers);
  headers.delete("Host");
  if (!headers.has("Origin")) headers.set("Origin", source.origin);
  return fetch(new Request(target, {
    method: request.method,
    headers,
    body: request.method === "GET" || request.method === "HEAD" ? undefined : request.body,
    redirect: "manual"
  }));
}
