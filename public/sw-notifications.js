// Imported by the generated service worker: tapping a notification opens the app.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (windows.length) {
      try { return await windows[0].focus(); } catch { /* open a new window instead */ }
    }
    return self.clients.openWindow('/');
  })());
});
