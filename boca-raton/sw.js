// Diese Stadt ist in die gemeinsame App eine Ebene höher gezogen. Räumt den alten Speicher auf und meldet sich ab.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(n => Promise.all(n.filter(k => k.startsWith('street.wise.boca-raton-')).map(k => caches.delete(k)))).then(() => self.registration.unregister())));
