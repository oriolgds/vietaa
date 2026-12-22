self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (error) {
    console.error("[vietaa] invalid push notification payload:", error);
  }

  event.waitUntil(self.registration.showNotification(data.title || "Vietaa", {
    body: data.body || "Your equation of the day is waiting.",
    icon: data.icon || "/notification-icon.svg",
    badge: data.badge || "/notification-icon.svg",
    image: data.image || "/graph.jpeg",
    tag: data.tag || "vietaa-daily-equation",
    renotify: Boolean(data.renotify),
    data: data.data || { url: "/" }
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || "/", self.location.origin);
  if (target.origin !== self.location.origin) target.href = "/";

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(self.location.origin) && "focus" in client) {
        await client.focus();
        if ("navigate" in client && client.url !== target.href) await client.navigate(target.href);
        return;
      }
    }
    await self.clients.openWindow(target.href);
  })());
});
