/* Offline app-shell cache (http/https only). Bump VERSION when files change. */
var VERSION = 'ivm-a2-v1';
var FILES = ['./', 'index.html', 'css/style.css', 'js/config.js', 'js/ui.js', 'js/storage.js', 'js/progress.js', 'js/speech.js', 'js/search.js', 'js/flashcards.js', 'js/listview.js', 'js/app.js', 'data/vocabulary.json', 'data/vocabulary.js',
  'assets/fonts/Vazirmatn-variable.woff2', 'assets/fonts/fraunces-latin-wght-normal.woff2', 'assets/fonts/fraunces-latin-ext-wght-normal.woff2', 'assets/fonts/inter-latin-wght-normal.woff2'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(VERSION).then(function (c) { return c.addAll(FILES); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) { e.waitUntil(caches.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return k !== VERSION; }).map(function (k) { return caches.delete(k); })); }).then(function () { return self.clients.claim(); })); });
self.addEventListener('fetch', function (e) {
  if (e.request.method !== 'GET') return;
  e.respondWith(fetch(e.request).then(function (r) { var c = r.clone(); caches.open(VERSION).then(function (ca) { ca.put(e.request, c); }); return r; }).catch(function () { return caches.match(e.request); }));
});
