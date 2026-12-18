// Imported by the generated service worker: shows pushes and opens the app when one is tapped.
self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data.json(); } catch { /* shown with the default title below */ }
  event.waitUntil(self.registration.showNotification(data.title || 'AdhanTime', {
    body: data.body || '',
    tag: data.tag,
    lang: data.lang,
    dir: data.lang === 'ar' ? 'rtl' : 'ltr',
    icon: '/pwa-192x192.png',
    badge: '/badge-96x96.png',
    data: { url: data.url || '/' },
  }));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil((async () => {
    // A plain alert only needs the app in front; a link always opens its own page
    if (url === `${self.location.origin}/`) {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const app = windows.find((w) => new URL(w.url).pathname === '/');
      if (app) {
        try { return await app.focus(); } catch { /* open a new window instead */ }
      }
    }
    return self.clients.openWindow(url);
  })());
});
