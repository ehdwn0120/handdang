// 팀원 알림을 받아서 보여 주고, 누르면 그 기록을 엶 (서비스 워커 sw.js 가 불러옴)
self.addEventListener("push", (e) => {
  let m = {};
  try { m = e.data.json(); } catch { /* 글이 깨졌으면 기본 글로. 아이폰은 받고도 안 보여 주면 알림을 끊음 */ }
  e.waitUntil(self.registration.showNotification(m.title || "한땅한땅", {
    body: m.body || "가족이 새 기록을 남겼어요", tag: m.tag || "team", lang: "ko",
    icon: "icons/icon-192.png", badge: "icons/badge.png", data: m.url || "",
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const home = self.registration.scope, q = new URLSearchParams(e.notification.data);
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const app = all.find((c) => c.url.startsWith(home) && !/\.html/.test(c.url));
    if (!app) return self.clients.openWindow(home + e.notification.data);
    await app.focus().catch(() => {});
    app.postMessage({ type: "open-trip", team: q.get("team"), trip: q.get("open") });
  })());
});
