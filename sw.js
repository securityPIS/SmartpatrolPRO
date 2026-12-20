// Network-first dengan batas waktu: ambil versi terbaru saat sinyal bagus; kalau jaringan tidak menjawab dalam 3 detik
// (sinyal lemah di laut) pakai salinan cache supaya aplikasi tetap terbuka. Respons jaringan yang datang belakangan tetap disimpan.
// Hanya berkas aplikasi sendiri (dan font) yang disimpan; respons Supabase (data, foto, sesi) tidak pernah di-cache.
// Pustaka PDF dan logo PDF ikut disimpan saat pemasangan, supaya Laporan Harian tetap bisa dibuat tanpa sinyal setelah update.
const C = 'sp-opr-v38';
const ASSETS = ['./', 'index.html', 'styles.css', 'app.js', 'data.js', 'config.js', 'vendor/supabase.js', 'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js', 'logo-ppn-putih.png', 'manifest.webmanifest', 'icon.svg', 'logo.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];
const FONTS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];
const TUNGGU = 3000;

self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(ASSETS))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== C).map(k => caches.delete(k)))));
  self.clients.claim();
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const o = new URL(req.url).origin;
  if (o !== self.location.origin && !FONTS.includes(o)) return;
  const nav = req.mode === 'navigate';
  const dariCache = () => caches.match(req).then(r => r || (nav ? caches.match('index.html') : undefined));
  const jaringan = fetch(req).then(res => {
    if (res.ok || res.type === 'opaque') { const copy = res.clone(); caches.open(C).then(c => c.put(req, copy)); }
    return res;
  });
  e.waitUntil(jaringan.catch(() => {}));
  e.respondWith(new Promise(resolve => {
    let selesai = false;
    const kirim = r => { if (!selesai && r) { selesai = true; resolve(r); } };
    // Jaringan menang kalau menjawab dalam 3 detik; sesudah itu salinan cache dipakai (kalau ada).
    const t = setTimeout(() => dariCache().then(kirim), TUNGGU);
    jaringan.then(r => { clearTimeout(t); kirim(r); }, () => {
      clearTimeout(t);
      dariCache().then(r => (r ? kirim(r) : !selesai && (selesai = true, resolve(Response.error()))));
    });
  }));
});
