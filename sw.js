// App shell cache. Quran text lives in IndexedDB and audio in its own cache,
// both managed by the app, so this worker only handles the app's own files.
const SHELL = 'wird-shell-v1';
const FILES = ['./', 'index.html', 'styles.css', 'app.js', 'core.js', 'manifest.webmanifest',
  'fonts/amiri-quran.woff2', 'fonts/readex-latin.woff2', 'fonts/readex-arabic.woff2',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/apple-touch-icon.png'];

self.addEventListener('install', e => { e.waitUntil(caches.open(SHELL).then(c => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('wird-shell-') && k !== SHELL).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(caches.open(SHELL).then(async cache => {
    const hit = await cache.match(e.request, { ignoreSearch: true });
    const fresh = fetch(e.request).then(r => { if (r.ok) cache.put(e.request, r.clone()); return r; }).catch(() => hit || (e.request.mode === 'navigate' ? cache.match('index.html') : Response.error()));
    return hit || fresh;
  }));
});
