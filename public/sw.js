// Take over straight away, so the first visit can subscribe without a reload.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

// Shows Rexion's evening message and opens the house or the job card when it is tapped.
self.addEventListener("push", (event) => {
  let m = {};
  try { m = event.data ? event.data.json() : {}; } catch (e) { m = {}; }
  const title = m.title || "Rexion";
  event.waitUntil(self.registration.showNotification(title, {
    body: m.body || "Open Rexion to see tonight's check.",
    icon: "/icon-192.png",
    badge: "/badge-72.png",
    tag: m.tag || "rexion",
    renotify: true,
    data: { url: m.url || "/" },
  }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const url = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    for (const c of open) if (c.url === url && "focus" in c) return c.focus();
    return self.clients.openWindow(url);
  })());
});
