/* Service worker : met l'app en cache pour un usage hors ligne.
 * VERSION doit rester identique à APP_VERSION (js/version.js). */
var VERSION = '1.9.0';
var CACHE = 'lecteurdocs-' + VERSION;
var FILES = [
  './', 'index.html', 'manifest.json', 'css/app.css',
  'js/version.js', 'js/money.js', 'js/pdf-text.js', 'js/csv.js', 'js/store.js',
  'js/parsers/caisse-epargne.js', 'js/parsers/index.js', 'js/app.js',
  'vendor/pdfjs/pdf.min.js', 'vendor/pdfjs/pdf.worker.min.js',
  'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf('lecteurdocs-') === 0 && k !== CACHE; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (hit) {
    return hit || fetch(e.request);
  }));
});
