// La Fragranza service worker: makes the app installable and shows bill notifications.
// It does not cache pages, so every open loads the latest version.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', () => {});
self.addEventListener('push', e => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (err) { d = {title: 'La Fragranza', body: e.data ? e.data.text() : ''}; }
  e.waitUntil(self.registration.showNotification(d.title || 'La Fragranza', {
    body: d.body || '', icon: 'icon-192.png', badge: 'icon-192.png',
    tag: d.tag || d.billId || 'lf', renotify: true, requireInteraction: true, silent: false, vibrate: [300, 120, 300, 120, 300],
    data: {billId: d.billId || null}
  }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const id = e.notification.data && e.notification.data.billId;
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of all) { await c.focus(); if (id) c.postMessage({ openBill: id }); return; }
    await self.clients.openWindow('./' + (id ? '#bill-' + id : ''));
  })());
});
