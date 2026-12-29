// Offline support: caches the app files so it opens with no connection.
// Bump VERSION on every release so phones pick up the new files.
const VERSION = 'gym-v1.16.0';
const FILES = [
  './',
  'index.html',
  'manifest.webmanifest',
  'version.json',
  'css/styles.css',
  'js/app.js',
  'js/store.js',
  'js/program.js',
  'js/progress.js',
  'js/timer.js',
  'js/backup.js',
  'js/weather.js',
  'js/drivesync.js',
  'js/modules/workout.js',
  'js/modules/nutrition.js',
  'js/modules/bodystats.js',
  'icons/icon-180.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
];

self.addEventListener('install', e => {
  // cache: 'reload' skips the browser's HTTP cache so a new version never stores old files.
  e.waitUntil(caches.open(VERSION)
    .then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network first (so updates show up when online), cache as fallback (offline).
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  if (new URL(e.request.url).origin !== location.origin) return; // e.g. weather: let it fail normally offline
  e.respondWith(
    // 'no-cache' re-checks with the server every time, so updates show up right away.
    fetch(e.request, { cache: 'no-cache' })
      .then(res => {
        if (res.ok && new URL(e.request.url).origin === location.origin) {
          const copy = res.clone();
          caches.open(VERSION).then(c => c.put(e.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html')))
  );
});
