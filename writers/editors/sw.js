// Editors page: shows the phone pop-ups (deadline reminders, chat messages) and opens the page when tapped.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data.json(); } catch (_) { d = { title: 'Community Corner', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Community Corner', { body: d.body || '', icon: '/writers/icon.png', badge: '/img/cc-logo.png', data: { url: d.url || '/writers/editors/' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data.url || '/writers/editors/', self.location.origin).href;
  e.waitUntil((async () => {
    for (const c of await clients.matchAll({ type: 'window', includeUncontrolled: true })) if (c.url.split('#')[0] === url.split('#')[0]) { await c.focus(); return c.navigate(url); }
    return clients.openWindow(url);
  })());
});
