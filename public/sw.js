// Runs in the background so alerts arrive even when the app is closed.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", e => e.waitUntil(self.clients.claim()));
self.addEventListener("push", e => {
  let m = {}; try { m = e.data.json(); } catch {}
  e.waitUntil((async () => {
    await self.registration.showNotification(m.title || "Brother's Keeper", { body: m.body || "Something new on the board.", tag: m.tag, renotify: !!m.tag, icon: "/icon-192.png", data: { url: m.url || "/" } });
    await self.navigator.setAppBadge?.().catch(() => {});
    for (const c of await self.clients.matchAll({ type: "window" })) c.postMessage("new");
  })());
});
self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    if (open) { await open.focus(); open.postMessage("new"); } else await self.clients.openWindow(e.notification.data?.url || "/");
  })());
});
