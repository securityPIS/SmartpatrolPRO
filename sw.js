// Network-first: selalu ambil versi terbaru saat ada sinyal, pakai cache saat offline.
// Hanya berkas aplikasi sendiri (dan font) yang disimpan; respons Supabase (data, foto, sesi) tidak pernah di-cache.
const C = 'sp-opr-v16';
const ASSETS = ['./', 'index.html', 'styles.css', 'app.js', 'data.js', 'config.js', 'vendor/supabase.js', 'manifest.webmanifest', 'icon.svg', 'logo.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
const FONTS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(ASSETS))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  const o = new URL(e.request.url).origin;
  if (o !== self.location.origin && !FONTS.includes(o)) return;
  e.respondWith(
    fetch(e.request)
      .then(res => { const copy = res.clone(); caches.open(C).then(c => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request).then(r => r || caches.match('index.html')))
  );
});
