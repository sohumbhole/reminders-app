// Shows the reminder. iPhones from iOS 18.4 can show it straight from the message; every other browser needs this.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", () => {});
self.addEventListener("push", (e) => {
  let n = {}, level = "normal";
  try { const m = e.data.json(); n = m.notification || {}; level = m.level || level; } catch { /* shown as a plain reminder below */ }
  e.waitUntil(Promise.all([
    self.registration.showNotification(n.title || "Reminder", { body: n.body || "", tag: n.tag, renotify: !!n.tag && !n.silent, silent: !!n.silent, requireInteraction: level === "alarm", data: { url: n.navigate || "/reminders/" }, icon: "/icons/reminders-192.png" }),
    n.app_badge && self.navigator.setAppBadge ? self.navigator.setAppBadge(Number(n.app_badge)).catch(() => {}) : null,
  ]));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = e.notification.data?.url || "/reminders/";
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((all) => {
    const open = all.find((c) => c.url.includes("/reminders/"));
    return open ? open.navigate(url).then((c) => (c || open).focus()) : self.clients.openWindow(url);
  }));
});
