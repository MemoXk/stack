// Written by tools/stamp.mjs. The version changes whenever a file does, which is how phones notice an update.
const VERSION = 'stack-012e05a31133';
const FILES = ["./","config.js","fonts/Geist-Variable.woff2","fonts/GeistMono-Variable.woff2","fonts/LICENSE-Geist.txt","icons/LICENSE-Phosphor.txt","icons/icon-180.png","icons/icon-192.png","icons/icon-512.png","icons/icon-maskable.png","js/alerts.js","js/calc.js","js/charts.js","js/dates.js","js/main.js","js/model.js","js/plan-data.js","js/rest.js","js/store.js","js/sync-client.js","js/sync.js","js/ui.js","js/views/food.js","js/views/header.js","js/views/plan.js","js/views/progress.js","js/views/settings.js","js/views/station.js","js/views/today.js","manifest.webmanifest","styles.css","tokens.css"];
self.addEventListener('install', e => e.waitUntil(
  caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('stack-') && k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // the database is never cached
  e.respondWith(caches.open(VERSION).then(async c =>
    (await c.match(e.request, { ignoreSearch: true })) ?? (e.request.mode === 'navigate' ? await c.match('./') : null) ?? fetch(e.request)));
});

// Rest alerts. iPhones show the title and text only, so everything useful is in those.
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { /* show the default */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Rest over', { body: d.body || 'Time for your next set.', icon: 'icons/icon-192.png', tag: 'rest', renotify: true }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(all => {
    const app = all.find(c => c.url.startsWith(self.registration.scope));
    if (!app) return self.clients.openWindow('./?next');
    app.postMessage('next'); return app.focus();
  }));
});
