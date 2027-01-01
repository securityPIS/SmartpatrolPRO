// SmartPatrol OPR — PWA pelaporan pengamanan kapal.
// Mode server (config.js berisi alamat Supabase): laporan, foto, dan data master tersimpan di Supabase; HP menyimpan salinan untuk offline.
// Mode prototipe (config.js kosong): semua data hanya di perangkat ini dan pengiriman disimulasikan.
{
'use strict';

/* ---------- Utilitas ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const geserHari = (s, n) => { const d = fromYmd(s); d.setDate(d.getDate() + n); return ymd(d); };
const hm = d => { d = new Date(d); return `${pad(d.getHours())}.${pad(d.getMinutes())}`; };
const tgl = d => new Date(d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
const tglPanjang = d => new Date(d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const dur = ms => { const m = Math.max(0, Math.round(ms / 60000)), h = Math.floor(m / 60); return h ? `${h} j ${m % 60} m` : `${m} m`; };
const durHari = ms => { const m = Math.max(0, Math.round(ms / 60000)), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60); return d ? `${d} hr ${h} j` : h ? `${h} j ${m % 60} m` : `${m} m`; };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const num = v => (v === '' || v == null ? NaN : Number(v));
const tz = () => { const o = -new Date().getTimezoneOffset() / 60; return { 7: 'WIB', 8: 'WITA', 9: 'WIT' }[o] || `UTC${o >= 0 ? '+' : ''}${o}`; };
const initials = n => n.split(' ').map(w => w[0]).slice(0, 2).join('');
const getP = (o, p) => p.split('.').reduce((a, k) => a?.[k], o);
const setP = (o, p, v) => { const ks = p.split('.'), last = ks.pop(); ks.reduce((a, k) => (a[k] ??= {}), o)[last] = v; };
/* ---------- Supabase ---------- */
const CFG = window.SP_CONFIG || {};
const CLOUD = !!(CFG.supabaseUrl && CFG.supabaseKey && window.supabase?.createClient);
// Dua sesi terpisah di satu HP: petugas (sesi anonim yang lolos cek NRP) dan supervisor (email + password).
const sbOpt = key => ({ auth: { storageKey: key, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } });
const sbP = CLOUD ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, sbOpt('sp-auth-petugas')) : null;
const sbS = CLOUD ? window.supabase.createClient(CFG.supabaseUrl, CFG.supabaseKey, sbOpt('sp-auth-supervisor')) : null;

// Penyimpanan lokal. Mode server memakai awalan terpisah supaya tidak tercampur data prototipe di HP yang sama.
// LS.diam = true saat menyalin data dari server, supaya tidak dikirim balik ke server.
const lsKey = k => (k === 'theme' || !CLOUD ? 'sp.' : 'spc.') + k;
const LS = {
  diam: false,
  get: (k, d) => { try { const v = localStorage.getItem(lsKey(k)); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set: (k, v) => { localStorage.setItem(lsKey(k), JSON.stringify(v)); if (CLOUD && !LS.diam) awanUbah(k); },
  del: k => localStorage.removeItem(lsKey(k)),
};
// Data master yang diubah supervisor dan antrean kirimnya ke server (lihat dorongAwan).
const AWAN = ['kapal', 'dataPetugas', 'tugas', 'titik', 'ceklist', 'closed'];
const antreAwan = new Set(CLOUD ? LS.get('antreAwan', []) : []);
let supAktif = false; // mode server: sesi supervisor aktif di HP ini
const byCreated = (a, b) => b.createdAt.localeCompare(a.createdAt);
const byMulai = (a, b) => b.data.mulai.at.localeCompare(a.data.mulai.at);

/* ---------- Ikon ---------- */
const ICON = {
  home: '<path d="M3.5 11 12 4l8.5 7"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5h4v5"/>',
  anchor: '<circle cx="12" cy="5" r="2"/><path d="M12 7v14M8 10.5h8"/><path d="M4.5 13.5a7.5 7.5 0 0 0 15 0"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  pdf: '<path d="M7 3h7.5l4 4v14H7z"/><path d="M14.5 3v4h4"/><rect x="3" y="11" width="14.5" height="7.5" rx="1.5" fill="currentColor" stroke="none"/><text x="10.25" y="16.8" text-anchor="middle" font-size="5.6" font-weight="800" font-family="system-ui,sans-serif" style="fill:var(--surface);stroke:none">PDF</text>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  camera: '<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13" r="3.3"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  alert: '<path d="M12 3.5 21 19.5H3z"/><path d="M12 10v4.5M12 17v.3"/>',
  back: '<path d="m14.5 5-7 7 7 7"/>',
  chev: '<path d="m9.5 5 7 7-7 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  moon: '<path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  updown: '<path d="m8 9 4-4 4 4M8 15l4 4 4-4"/>',
  edit: '<path d="M4.5 19.5 5.3 15 15.6 4.7a2 2 0 0 1 2.8 0l.9.9a2 2 0 0 1 0 2.8L9 18.7z"/><path d="M13.5 6.8l3.7 3.7"/>',
  dots: '<circle cx="5.5" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18.5" cy="12" r="1.3" fill="currentColor"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  pin: '<path d="M12 21s-6.5-6-6.5-11.5a6.5 6.5 0 0 1 13 0C18.5 15 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.3"/>',
  up: '<path d="M12 18V7M7.5 11.5 12 7l4.5 4.5"/>',
  grid: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
  trash: '<path d="M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13"/>',
  user: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  users: '<circle cx="9" cy="8" r="3.2"/><path d="M3 19.5a6 6 0 0 1 12 0"/><path d="M15.5 4.9a3.2 3.2 0 0 1 0 6.2M17.5 13.6A6 6 0 0 1 21 19.5"/>',
  grip: '<circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/>',
  wifi: '<path d="M2.5 9a14 14 0 0 1 19 0M5.8 12.5a9 9 0 0 1 12.4 0M9.2 16a4 4 0 0 1 5.6 0"/><circle cx="12" cy="19.3" r="1" fill="currentColor"/>',
  shield: '<path d="M12 3 19.5 6v5.5c0 4.6-3.2 8.2-7.5 9.5-4.3-1.3-7.5-4.9-7.5-9.5V6z"/><path d="m8.8 12 2.3 2.3 4.2-4.6"/>',
  ruler: '<rect x="7" y="3" width="10" height="18" rx="1.5"/><path d="M7 7h4M7 11h6M7 15h4M7 19h6"/>',
  lop: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M12 10.5v4M12 17v.3"/>',
  load: '<path d="M12 3v9M8 8.5l4 4 4-4"/><path d="M4 14.5h16l-1.5 5h-13z"/>',
  discharge: '<path d="M12 12.5v-9M8 7l4-4 4 4"/><path d="M4 14.5h16l-1.5 5h-13z"/>',
  berth: '<path d="M2.5 13.5h13l-1.8 4.5H4.3z"/><path d="M6 13.5V9h5v4.5M20 5v15M17.5 20h5"/>',
  unberth: '<path d="M2.5 13.5h13l-1.8 4.5H4.3z"/><path d="M6 13.5V9h5v4.5M18 10.5l3 3-3 3"/>',
  sts: '<path d="M2.5 9h9l-1.4 3.5H3.9z"/><path d="M12.5 15h9l-1.4 3.5h-6.2z"/><path d="M7 12.5v1.5h10"/>',
  drop: '<path d="M12 3.5s6 6.3 6 10.7a6 6 0 0 1-12 0C6 9.8 12 3.5 12 3.5z"/>',
  chevd: '<path d="m6 9 6 6 6-6"/>',
  ext: '<path d="M14 4.5h5.5V10M19.5 4.5 11 13"/><path d="M18 13.5V18a1.5 1.5 0 0 1-1.5 1.5H6A1.5 1.5 0 0 1 4.5 18V7.5A1.5 1.5 0 0 1 6 6h4.5"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3"/>',
  eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
  eyeoff: '<path d="M4 4l16 16M9.9 5.8A9.6 9.6 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.8M6.2 7.6A16 16 0 0 0 2.5 12s3.5 6.5 9.5 6.5a9 9 0 0 0 4-.9"/><path d="M10 10a2.8 2.8 0 0 0 4 4"/>',
  logout: '<path d="M14 4.5h4a1.5 1.5 0 0 1 1.5 1.5v12a1.5 1.5 0 0 1-1.5 1.5h-4"/><path d="M10 16.5 5.5 12 10 7.5M5.5 12H15"/>',
  cloud: '<path d="M7 18.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 10 4.3 4.3 0 0 0 7 18.5z"/>',
  rain: '<path d="M7 15.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 7 4.3 4.3 0 0 0 7 15.5z"/><path d="M8 18.5l-1 2M12 18.5l-1 2M16 18.5l-1 2"/>',
  storm: '<path d="M7 15h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 6.5 4.3 4.3 0 0 0 7 15z"/><path d="m12.5 15-2 3.5h3l-2 3.5"/>',
  refresh: '<path d="M20 11a8 8 0 0 0-14.6-4.5M4 13a8 8 0 0 0 14.6 4.5"/><path d="M5 3v4h4M19 21v-4h-4"/>',
  chat: '<path d="M4.5 19.5l1.3-3.9A8 8 0 1 1 8.6 18.4z"/><path d="M9 10.5h6M9 13.5h4"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',
};
const ic = (n, s = 20) => `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n] || ''}</svg>`;

/* ---------- Definisi laporan ---------- */
// Shift patroli rutin (2x sehari).
// Dua shift 12 jam. Kunci internal tetap 'pagi'/'malam' supaya laporan lama tetap terbaca.
// Shift 2 melewati tengah malam: tanggalnya = tanggal mulai (18.00), berakhir 06.00 esok hari.
const SLOTS = { pagi: { label: 'Shift 1', start: 6, end: 18 }, malam: { label: 'Shift 2', start: 18, end: 6 } };
// Daftar periksa mengacu ISPS Code Part A 7.2 (kegiatan keamanan kapal), maksimal 5 butir per titik.
// Butir ke-3: 's' = hanya saat sandar, 'm' = hanya patroli malam.
const SISI = [
  ['perahu', 'Tidak ada perahu mendekat atau merapat tanpa izin'],
  ['kait', 'Tidak ada tali, kait, atau tangga tergantung di lambung'],
  ['akses', 'Pilot ladder dan pintu sisi tertutup atau dijaga'],
  ['terang', 'Penerangan lambung dan permukaan air memadai', 'm'],
  ['gangway', 'Gangway dijaga, identitas tamu diperiksa dan dicatat', 's'],
];
const TITIK = [
  { key: 'anjungan', nama: 'Anjungan', pos: [74, 70, 44], isps: 'Area terbatas & komunikasi keamanan ∙ ISPS A/7.2.4, 7.2.7', items: [
    ['akses', 'Pintu anjungan terkendali, terkunci bila tidak dijaga'],
    ['orang', 'Tidak ada orang tidak berwenang di anjungan'],
    ['level', 'Security level kapal diketahui dan langkahnya dijalankan'],
    ['kom', 'Radio, SSAS, dan alat komunikasi keamanan berfungsi'],
    ['log', 'Buku catatan keamanan (security log) terisi'],
  ] },
  { key: 'haluan', nama: 'Haluan', pos: [312, 80, 50], isps: 'Area terbatas & pengawasan dek ∙ ISPS A/7.2.4, 7.2.5', items: [
    ['kunci', 'Forecastle store, hatch, dan pintu tertutup serta terkunci'],
    ['asing', 'Tidak ada orang, barang, atau paket mencurigakan'],
    ['panjat', 'Hawse pipe dan rantai jangkar bebas tanda pemanjatan'],
    ['terang', 'Penerangan dek haluan memadai', 'm'],
    ['tambat', 'Tali tambat aman dan rat guard terpasang', 's'],
  ] },
  { key: 'kanan', nama: 'Lambung Kanan', pos: [196, 108, 134], isps: 'Kontrol akses & perairan sekitar ∙ ISPS A/7.2.2, 7.2.5', items: SISI },
  { key: 'kiri', nama: 'Lambung Kiri', pos: [196, 52, 30], isps: 'Kontrol akses & perairan sekitar ∙ ISPS A/7.2.2, 7.2.5', items: SISI },
  { key: 'cctv', nama: 'Monitor CCTV', pos: [74, 92, 126], isps: 'Pemantauan dek & area terbatas ∙ ISPS A/7.2.4, 7.2.5', cctv: true, items: [
    ['nyala', 'Semua kamera menyala dan gambar jelas'],
    ['rekam', 'Rekaman berjalan dan tersimpan'],
    ['cakupan', 'Gangway, dek, dan area terbatas terpantau kamera'],
    ['waktu', 'Jam dan tanggal di monitor sesuai'],
    ['aktivitas', 'Tidak ada aktivitas mencurigakan di layar monitor'],
  ] },
];
// Checkpoint yang diubah supervisor (halaman Checkpoint) disimpan di HP ini dan menggantikan daftar dasar di atas.
// pos = [x, y, y label] di denah kapal (viewBox 360 x 160). Butir: [key, teks, 's' hanya saat sandar | 'm' hanya shift malam].
{ const s = LS.get('titik', null); if (Array.isArray(s) && s.length) TITIK.splice(0, TITIK.length, ...s); }
const simpanTitik = () => LS.set('titik', TITIK);
const NT = () => TITIK.length; // jumlah checkpoint; bagian patroli = 0 (kondisi), 1..NT (titik), NT+1 (ringkasan)
const stepOk = x => /^\d+$/.test(x ?? '') && +x <= NT() + 1;

const SEGEL1 = [{ k: 'segel', l: 'Nomor segel manifold / valve (sebelum)', hint: 'Pisahkan dengan koma' }, { k: 'fsegel', l: 'Foto segel', t: 'photo' }];
const SEGEL2 = [{ k: 'segel', l: 'Nomor segel (sesudah)', req: 1 }, { k: 'fsegel', l: 'Foto segel', t: 'photo' }];
const CARGO = [{ k: 'muatan', l: 'Jenis muatan', t: 'sel', o: MUATAN, req: 1 }, { k: 'voyage', l: 'Nomor voyage', req: 1, warn: 'Nomor voyage bisa diminta ke crew kapal' }, { k: 'hadir', l: 'Pihak yang hadir', t: 'multi', o: ['Surveyor', 'Loading Master', 'Bea Cukai', 'Pihak Terminal'] }, ...SEGEL1];
// Selesai Loading/Discharge: nomor segel dan foto boleh dikosongkan.
const CARGO_END = [{ k: 'segel', l: 'Nomor segel (sesudah)', hint: 'Opsional' }, { k: 'fsegel', l: 'Foto segel', t: 'photo' }, { k: 'stop', l: 'Ada penghentian sementara?', t: 'yn', req: 1 }, { k: 'stopAlasan', l: 'Alasan dan jam penghentian', req: 1, show: d => d.stop === 'ya' }];
const GERAK = [{ k: 'pandu', l: 'Pandu naik', t: 'yn' }, { k: 'tug', l: 'Jumlah kapal tunda', t: 'num' }];
// Sandar, STS, dan SBM (Single Buoy Mooring) termasuk Loading/Discharge/Bunkering: dicatat sebagai posisi kapal saat kondisi itu dimulai.
// Foto saat selesai wajib, kecuali jenis yang menandai fotoOpt / fotoSOpt.
const fotoSWajib = A => !A.fotoOpt && !A.fotoSOpt;
const POSISI = [{ k: 'posisi', l: 'Posisi kapal', t: 'chips', o: ['Sandar di dermaga', 'STS', 'SBM'], req: 1 }, { k: 'mitra', l: 'Nama kapal mitra (STS)', req: 1, show: d => d.posisi === 'STS' }];
// Selesai Loading/Discharge/Bunkering: petugas menjawab apakah dokumen sounding sudah ada.
// Sudah = halaman Laporan sounding langsung dibuka. Belum = pengingat di Beranda (lihat sdgTunggu) sampai tombol Sudah ditekan.
const SDG_AKT = ['loading', 'discharge', 'bunker'];
const SDG_Q = { k: 'sounding', l: 'Sudah ada dokumen sounding?', t: 'chips', o: ['Sudah', 'Belum'], req: 1, hint: d => (d.sounding === 'Sudah' ? 'Setelah disimpan, halaman Laporan sounding langsung dibuka untuk mengisi dan mengunggah dokumennya.' : d.sounding === 'Belum' ? 'Pengingat tampil di Beranda, di bawah Aktivitas kapal, sampai tombol Sudah di pengingat itu ditekan.' : '') };
const AKT = {
  // Berlayar = lepas sandar / berangkat.
  berlayar: { nama: 'Berlayar', ic: 'unberth', m: [...GERAK, { k: 'sweep', l: 'Sweeping penumpang gelap sudah dilakukan', t: 'yn', req: 1 }], s: [], lokasiPh: 'Pelabuhan asal / nama perairan', fotoOpt: 1, fotoL: 'Foto saat Berlayar mulai (opsional)' },
  loading: { nama: 'Loading', ic: 'load', m: [...POSISI, ...CARGO], s: [SDG_Q, ...CARGO_END], fotoSOpt: 1 },
  discharge: { nama: 'Discharge', ic: 'discharge', m: [...POSISI, ...CARGO], s: [SDG_Q, ...CARGO_END], fotoSOpt: 1 },
  sandar: { nama: 'Sandar', ic: 'berth', m: GERAK, s: [{ k: 'gangway', l: 'Gangway terpasang dan dijaga', t: 'yn', req: 1 }, { k: 'rat', l: 'Rat guard terpasang', t: 'yn', req: 1 }], jamS: 'Jam semua tali terikat' },
  lepas: { nama: 'Lepas Sandar', ic: 'unberth', m: GERAK, jamS: 'Jam semua tali dilepas', s: [
    { k: 'sweep', l: 'Sweeping penumpang gelap sudah dilakukan', t: 'yn', req: 1 },
    { k: 'tamuTurun', l: 'Semua tamu sudah turun', t: 'yn', req: 1, hint: () => { const n = openTamu().length; return n ? `Masih ada ${n} tamu tercatat di atas kapal. Selesaikan catatan tamunya di menu Aktivitas.` : ''; } },
  ] },
  sts: { nama: 'STS Transfer', ic: 'sts', m: [{ k: 'mitra', l: 'Nama kapal mitra', req: 1 }, { k: 'muatan', l: 'Jenis muatan', t: 'sel', o: MUATAN, req: 1 }, ...SEGEL1], s: SEGEL2 },
  bunker: { nama: 'Bunkering', ic: 'drop', m: [...POSISI, { k: 'bbm', l: 'Jenis BBM', t: 'chips', o: ['MFO', 'HSD / Biosolar', 'MGO', 'Lainnya'], req: 1 }, { k: 'pemasok', l: 'Tongkang / pemasok' }], s: [SDG_Q] },
  jangkar: { nama: 'Labuh Jangkar', ic: 'anchor', m: [], s: [{ k: 'perahu', l: 'Ada perahu mendekat selama labuh?', t: 'yn', req: 1 }], lokasiPh: 'Nama perairan / area labuh' },
  tamu: { nama: 'Kunjungan Tamu', ic: 'user', m: [{ k: 'nama', l: 'Nama tamu', req: 1 }, { k: 'instansi', l: 'Instansi', req: 1 }, { k: 'tujuan', l: 'Tujuan kunjungan', req: 1 }, { k: 'bawaan', l: 'Barang bawaan' }], s: [], jamM: 'Jam naik', jamS: 'Jam turun', fotoOpt: 1, fotoL: 'Foto kartu identitas / badge (opsional)' },
  lain: { nama: 'Lainnya', ic: 'dots', m: [{ k: 'namaAkt', l: 'Nama aktivitas', req: 1 }], s: [] },
};
// Kondisi kapal di patroli = aktivitas yang sedang berlangsung. Memilih kondisi lain menyelesaikan kondisi lama
// dan memulai yang baru, jadi durasi tiap kondisi tercatat. Sandar, Lepas Sandar, STS, Kunjungan Tamu, dan Lainnya
// tidak dicatat lagi; catatan lamanya tetap terbaca di History aktivitas.
const KONDISI = [['Berlayar', 'berlayar'], ['Labuh Jangkar', 'jangkar'], ['Loading', 'loading'], ['Discharge', 'discharge'], ['Bunkering', 'bunker']];
const K_AKT = Object.fromEntries(KONDISI);
const K_LABEL = Object.fromEntries(KONDISI.map(([l, k]) => [k, l]));
// Aktivitas jenis lama (sandar, lepas, sts) yang masih berjalan ikut diselesaikan saat kondisi berganti.
const AKT_KONDISI = ['berlayar', 'jangkar', 'loading', 'discharge', 'bunker', 'sandar', 'lepas', 'sts'];
// Akhir aktivitas: jam selesainya, atau jam offboard bila masih berjalan saat kapal offboard. null = masih berjalan.
const akhirAkt = r => { if (r.data.selesai) return new Date(r.data.selesai.at); const a = new Date(r.data.mulai?.at); return masaJaga(KAPAL.find(k => k.id === r.kapalId)).map(offAt).find(o => o && o >= a) || null; };
const kondisiJalan = reps => reps.filter(r => r.type === 'aktivitas' && AKT_KONDISI.includes(r.akt) && r.data.mulai?.at && !akhirAkt(r)).sort(byMulai)[0] || null;
// Butir patroli khusus sandar (gangway, tali tambat) muncul saat kondisi ini ('Sandar' = draf/laporan lama).
const K_SANDAR = ['Loading', 'Discharge', 'Bunkering', 'Sandar'];
const DEMO_F = {
  3: { titik: 'Lambung Kiri', uraian: 'Perahu nelayan tanpa lampu mendekat sekitar 50 m dari lambung kiri. Sudah dihalau dengan lampu sorot dan peluit.' },
  11: { titik: 'Monitor CCTV', uraian: '2 dari 12 kamera mati: kamera buritan dan kamera gangway. Sudah dilaporkan ke Mualim Jaga.' },
  16: { titik: 'Haluan', uraian: 'Gembok pintu forecastle store rusak, pintu sementara diikat kawat.' },
};

/* ---------- State ---------- */
let me = null, R = [], F = null, Q = '', gps = null, gpsErr = '', pending = null, pickId = null;
let env = LS.get('env', null); // { lat, lng, src, tempat, wx:{cuaca,kode,suhu,angin,arah,gelombang}, at } — terakhir diketahui, tetap tampil saat offline
const kapal = () => KAPAL.find(k => k.id === me?.kapal);
// Nama tampilan petugas: pangkat dulu, lalu nama (mis. "Kopka Mar Fajar Nugroho").
const namaP = p => [p?.pangkat, p?.nama].filter(Boolean).join(' ');
const shipName = id => KAPAL.find(k => k.id === id)?.nama || '';

/* ---------- Data kapal (dikelola supervisor) ---------- */
// Daftar kapal yang sudah diubah supervisor disimpan di HP ini dan menggantikan daftar dasar di data.js.
{ const s = LS.get('kapal', null); if (CLOUD) KAPAL.splice(0, KAPAL.length, ...(Array.isArray(s) ? s : [])); else if (Array.isArray(s) && s.length) KAPAL.splice(0, KAPAL.length, ...s); }
const simpanKapal = () => LS.set('kapal', KAPAL);
const JENIS_KAPAL = ['Oil Tanker', 'Product Tanker', 'Chemical Tanker', 'LPG Carrier', 'Tugboat', 'Barge'];

/* ---------- Start onboard ---------- */
// Kapal tanpa start onboard = belum ada petugas di atas kapal: tampil "Belum onboard" dan patrolinya tidak dihitung
// sebagai tidak lapor. Start onboard (tanggal + jam) diisi supervisor (Data kapal) atau dicatat petugas (tombol Mulai onboard;
// sebelum itu petugas tidak bisa mengisi laporan, lihat kunciOnb). mulaiJaga = tanggal, mulaiJagaAt = tanggal + jam onboard.
// Data lama dari supervisor hanya bertanggal (tanpa mulaiJagaAt).
// Jam onboard, hanya bila tanggalnya cocok dengan start onboard.
const jamOnb = k => { const at = k?.mulaiJaga && k.mulaiJagaAt && new Date(k.mulaiJagaAt); return at && !isNaN(at) && ymd(at) === k.mulaiJaga ? at : null; };
const onboardAt = k => (k?.mulaiJaga ? jamOnb(k) || fromYmd(k.mulaiJaga) : null);
const sudahOnboard = (k, t = new Date()) => { const a = onboardAt(k); return !!a && a <= t; };
// Offboard (selesaiJagaAt + offStatus, diisi dari exit clearance): sejak jam offboard kapal tidak lagi wajib lapor, juga selama
// masih menunggu verifikasi supervisor. Shift yang sedang berjalan pada jam offboard ikut tidak wajib; laporan yang sudah dikirim
// tetap dihitung. Offboard tepat 06.00/18.00 = shift yang baru selesai itu tetap wajib.
const offAt = k => { const d = k?.mulaiJaga && k.selesaiJagaAt && new Date(k.selesaiJagaAt); return d && !isNaN(d) ? d : null; };
// Kapal yang sudah offboard bisa dijaga lagi. masaLalu = masa jaga sebelumnya (isian start onboard + selesaiJagaAt), terlama
// dulu; isian di kapal itu sendiri = masa jaga terakhir. Kewajiban lapor dihitung dari semua masa; jeda di antaranya tidak wajib.
const masaJaga = k => [...(k?.masaLalu || []), k].filter(m => m?.mulaiJaga);
const mulaiPertama = k => masaJaga(k)[0]?.mulaiJaga || '';
// Offboard terakhir, termasuk dari masa jaga sebelumnya. Start onboard baru harus setelah ini.
const offAkhir = k => masaJaga(k).map(offAt).filter(Boolean).pop() || null;
// Masa jaga yang berjalan pada suatu saat.
const masaPada = (k, t) => masaJaga(k).filter(m => onboardAt(m) < new Date(t)).pop() || k;
// Boleh mulai onboard: belum pernah onboard, atau offboard terakhirnya sudah disetujui supervisor.
const bisaOnb = k => !!k && (!k.mulaiJaga || (!!offAt(k) && k.offStatus === 'setuju'));
// Pindahkan masa jaga terakhir ke masaLalu, supaya start onboard yang baru bisa diisi.
const ISI_MASA = ['mulaiJaga', 'mulaiJagaAt', 'mulaiJagaOleh', 'lokasiJaga', 'selesaiJagaAt'];
function tutupMasa(k) {
  k.masaLalu = [...(k.masaLalu || []), Object.fromEntries(ISI_MASA.filter(p => k[p]).map(p => [p, k[p]]))];
  [...ISI_MASA, 'offStatus', 'offBuka'].forEach(p => Reflect.deleteProperty(k, p)); // masa jaga baru: toggle Mulai offboard mati lagi
}
// Nomor masa jaga: 1 = pertama. masaKini = masa jaga terakhir (atau yang akan dimulai bila kapal belum onboard).
const masaKini = k => (k.masaLalu?.length || 0) + 1;
const masaKe = (k, n) => (n < masaKini(k) ? k.masaLalu[n - 1] : n === masaKini(k) && k.mulaiJaga ? k : null);
const nomorMasa = (k, t) => masaJaga(k).indexOf(masaPada(k, t)) + 1;
const offMasa = (m, si) => { const o = offAt(m); return !!o && o < si.end && onboardAt(m) < si.end; };
const offSi = (k, si) => !onbShift(k, si) && masaJaga(k).some(m => offMasa(m, si));
// Jam offboard yang membuat shift ini tidak wajib.
const offPada = (k, si) => offAt(masaJaga(k).filter(m => offMasa(m, si)).pop());
const sudahOffboard = (k, t = new Date()) => { const o = offAt(k); return !!o && o <= t; };
const aktifJaga = k => !!k?.mulaiJaga && !offAt(k);
// Tulisan untuk shift yang tidak wajib dan tanpa laporan.
const offTeks = (k, si) => (offSi(k, si) ? 'Sudah offboard' : 'Belum onboard');
// Shift wajib dilaporkan bila kapal sudah onboard saat shift dimulai; shift yang selesai sebelum onboard = Belum onboard
// (bukan terlewat). Shift yang sedang berjalan saat kapal onboard = Toleransi onboard (tolShift): tidak wajib dan tidak
// dihitung tidak lapor, tapi petugas boleh mengisi dan mengirimnya; laporan yang dikirim dihitung seperti biasa.
// Contoh: onboard 10.30 = Shift 1 Toleransi onboard, Shift 2 wajib. Onboard tepat 06.00/18.00 = shift itu wajib.
// Tanggal saja (data lama): shift bertanggal start onboard dan sesudahnya wajib (Shift 2 tanggal sebelumnya, 18.00–06.00,
// tidak ikut walau berakhir di tanggal start); tanpa Toleransi onboard.
const wajibShift = (k, si) => masaJaga(k).some(m => {
  if (offMasa(m, si)) return false;
  const j = jamOnb(m);
  return j ? j <= si.start : ymd(si.start) >= m.mulaiJaga;
});
const masaTol = (k, si) => masaJaga(k).find(m => { const j = jamOnb(m); return !!j && j > si.start && j < si.end && !offMasa(m, si); });
const tolShift = (k, si) => !!masaTol(k, si) && !wajibShift(k, si);
// Kapal sudah onboard (seluruh atau sebagian) pada shift ini: wajib atau Toleransi onboard.
const onbShift = (k, si) => wajibShift(k, si) || tolShift(k, si);
// Keterangan untuk Toleransi onboard, mis. "onboard 10.30".
const tolKet = (k, si) => `onboard ${hm(jamOnb(masaTol(k, si) || k))}`;
// Kapal yang sudah dihapus (kapalLap) tidak punya data onboard: statusnya dihitung seperti biasa.
const wajibLap = (k, si) => !KAPAL.some(x => x.id === k.id) || wajibShift(k, si);
const onbLap = (k, si) => wajibLap(k, si) || tolShift(k, si);
// Start onboard untuk ditampilkan: tanggal dan jam, mis. "18 Des 2026, 19.30" (data lama tanpa jam: tanggal saja).
const tglOnb = k => { const j = jamOnb(k); return fromYmd(k.mulaiJaga).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) + (j ? `, ${hm(j)}` : ''); };
const onbOleh = k => (k.mulaiJagaOleh ? `Dicatat ${k.mulaiJagaOleh}` : 'Diisi supervisor');
// Nilai <input type="time"> (HH:MM) dari sebuah waktu.
const jamIsi = d => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
// Petugas mencatat start onboard lewat tombol Mulai onboard: langsung berlaku di HP ini, lalu dikirim ke server (fungsi mulai_onboard).
// Tanpa sinyal: diantre di HP (onbAntri) dan dikirim saat ada sinyal. Server tidak menimpa start onboard yang sudah ada.
function terapkanOnb(rec) {
  const k = KAPAL.find(x => x.id === rec.kapal);
  if (!bisaOnb(k) || (offAkhir(k) && !(new Date(rec.at) > offAkhir(k)))) return false;
  if (k.mulaiJaga) tutupMasa(k);
  Object.assign(k, { mulaiJaga: rec.tanggal, mulaiJagaAt: rec.at, mulaiJagaOleh: rec.oleh }, !k.lokasiJaga && rec.lokasi ? { lokasiJaga: rec.lokasi } : {});
  return true;
}
const simpanKapalDiam = () => { const d = LS.diam; LS.diam = true; try { LS.set('kapal', KAPAL); } finally { LS.diam = d; } };
function catatOnboard(o) {
  const k = kapal(); if (!me || !bisaOnb(k)) return false;
  const rec = { kapal: k.id, tanggal: ymd(new Date(o.at)), at: new Date(o.at).toISOString(), lokasi: (o.lokasi || '').trim().slice(0, 200), oleh: namaP(me) };
  terapkanOnb(rec); simpanKapalDiam();
  if (CLOUD) { LS.set('onbAntri', rec); kirimOnboard(); }
  return true;
}
// Kolom start onboard / offboard di server → isian kapal di aplikasi.
const jagaServer = x => ({ ...(x.mulai_jaga ? { mulaiJaga: x.mulai_jaga, ...(x.mulai_jaga_at ? { mulaiJagaAt: x.mulai_jaga_at } : {}), ...(x.mulai_jaga_oleh ? { mulaiJagaOleh: x.mulai_jaga_oleh } : {}) } : {}),
  ...(x.lokasi_jaga ? { lokasiJaga: x.lokasi_jaga } : {}), ...(x.selesai_jaga_at ? { selesaiJagaAt: x.selesai_jaga_at, offStatus: x.offboard_status } : {}), ...(x.masa_jaga?.length ? { masaLalu: x.masa_jaga } : {}), ...(x.offboard_buka ? { offBuka: true } : {}) });
let onbKirim = null;
function kirimOnboard() {
  const rec = LS.get('onbAntri', null);
  if (!CLOUD || !rec || onbKirim || !online() || sesiPutus) return onbKirim;
  return (onbKirim = (async () => {
    try {
      await sesiPetugas();
      const { data, error } = await sbP.rpc('mulai_onboard', { p_kapal: rec.kapal, p_tanggal: rec.tanggal, p_at: rec.at, p_lokasi: rec.lokasi });
      if (error) throw error;
      LS.del('onbAntri');
      // Nilai di server menggantikan salinan HP (bisa saja supervisor atau rekan satu kapal sudah mengisinya lebih dulu).
      const k = KAPAL.find(x => x.id === rec.kapal);
      if (k && data?.mulai_jaga) {
        [...ISI_MASA, 'offStatus', 'offBuka', 'masaLalu'].forEach(p => Reflect.deleteProperty(k, p));
        Object.assign(k, jagaServer(data));
        simpanKapalDiam();
      }
    } catch (e) {
      console.warn('Start onboard belum terkirim', e);
      const m = String(e?.message || e);
      // Ditolak karena tanggal tidak valid, atau petugas tidak lagi bertugas di kapal itu (sesi masih tersambung): buang antreannya.
      if (/22023|tidak valid/.test(m + (e?.code || ''))) LS.del('onbAntri');
      else if (/bukan petugas/.test(m)) { await cekSesi().catch(() => {}); if (!sesiPutus) LS.del('onbAntri'); }
      else if (ditolakAkses(e)) cekSesi().catch(() => {});
    } finally { onbKirim = null; }
  })());
}
// Sebelum kapal onboard, petugas tidak bisa mengisi patroli, aktivitas, atau dokumen: satu-satunya jalan adalah tombol
// Mulai onboard di Beranda. Kunci berlaku per kapal (start onboard dari supervisor atau rekan satu kapal ikut membuka).
const kunciOnb = () => !!me && !aktifJaga(kapal());
const FORM_LAPOR = ['rutin', 'kondisi', 'mulai', 'selesai', 'sounding', 'lop', 'doklain', 'koreksi', 'susulan'];
const KUNCI_T = 'Tekan Mulai onboard dulu';
const kunciT = () => (offAt(kapal()) ? 'Kapal sudah offboard' : KUNCI_T);
const kunciBtn = (t = kunciT()) => `<span class="btn sm kunci" aria-disabled="true">${ic('lock', 16)} ${t}</span>`;
// Kartu di beranda petugas untuk kapal yang belum onboard.
const onbKartu = () => `<section class="onb-card"><span class="onb-i">${ic('anchor', 22)}</span><div class="onb-t"><b>Kapal belum onboard</b><small>Tekan <b>Mulai onboard</b> saat Anda sudah naik ke kapal. Patroli, aktivitas, dan dokumen baru bisa diisi setelah itu.</small></div><button type="button" class="btn sm primary" data-act="onbBuka">${ic('check', 18)} Mulai onboard</button></section>`;
// Lembar Mulai onboard: tanggal, jam (bawaan sekarang), dan lokasi (bawaan dari GPS). v = isian terakhir bila ada kesalahan.
function onbSheet(err = '', v = null) {
  const k = kapal(), now = new Date(), m = $('#menu'); if (!k) return;
  const d = v || { tgl: ymd(now), jam: `${pad(now.getHours())}:${pad(now.getMinutes())}`, lokasi: env?.tempat || lastLokasi() || '' };
  m.innerHTML = `<div class="grab"></div><form class="onbform" data-form="onb" novalidate>
<div class="sheet-h"><b>Mulai onboard</b><small>${esc(k.nama)} ∙ ${esc(namaP(me))}</small></div>
${offAkhir(k) ? `<p class="note-s onb-n">Kapal ini offboard ${esc(tglJam(offAkhir(k)))}. Isian ini memulai masa jaga baru; laporan dan nilai masa jaga sebelumnya tetap tersimpan.</p>` : ''}
${err ? `<p class="pw-err" role="alert">${ic('alert', 16)}${esc(err)}</p>` : ''}
<p class="note-s onb-n">Catat tanggal dan jam Anda mulai berjaga di atas kapal ini. Shift yang sedang berjalan pada jam itu tercatat Toleransi onboard: tidak wajib dilaporkan, tapi boleh diisi. Shift sesudahnya wajib.</p>
<div class="grid2"><div class="fld"><label class="lbl" for="onb-tgl">Tanggal <b class="req">*</b></label><input id="onb-tgl" name="tgl" type="date" value="${esc(d.tgl)}" min="${[geserHari(ymd(now), -31), offAkhir(k) ? ymd(offAkhir(k)) : ''].sort().pop()}" max="${ymd(now)}"></div>
<div class="fld"><label class="lbl" for="onb-jam">Jam <b class="req">*</b></label><input id="onb-jam" name="jam" type="time" value="${esc(d.jam)}"></div></div>
<div class="fld"><label class="lbl" for="onb-lok">Lokasi</label><input id="onb-lok" name="lokasi" value="${esc(d.lokasi)}" list="dl-pel" autocomplete="off" placeholder="Pelabuhan / perairan"><small>Terisi dari GPS bila ada; bisa diubah.</small></div>${dl('dl-pel', PELABUHAN)}
<div class="row-btns"><button type="button" class="btn ghost" data-act="closeMenu">Batal</button><button type="submit" class="btn primary grow">${ic('check', 18)} Simpan start onboard</button></div></form>`;
  if (!m.open) m.showModal();
}
function simpanOnbForm(form) {
  const v = { tgl: form.elements.tgl.value, jam: form.elements.jam.value, lokasi: form.elements.lokasi.value.trim().replace(/\s+/g, ' ') };
  const k = kapal(), now = new Date(), at = /^\d{4}-\d{2}-\d{2}$/.test(v.tgl) && /^\d{2}:\d{2}$/.test(v.jam) ? new Date(`${v.tgl}T${v.jam}`) : null;
  const err = !at || isNaN(at) ? ['tgl', 'Tanggal dan jam onboard belum lengkap.']
    : at > new Date(+now + 5 * 60000) ? ['jam', 'Jam onboard tidak boleh setelah sekarang.']
    : v.tgl < geserHari(ymd(now), -31) ? ['tgl', 'Tanggal onboard paling lama 31 hari yang lalu. Untuk tanggal lebih lama, minta supervisor mengisinya.']
    : offAkhir(k) && Math.min(+at, +now) <= +offAkhir(k) ? ['jam', `Jam onboard harus setelah offboard sebelumnya (${tglJam(offAkhir(k))}).`]
    : null;
  if (err) { onbSheet(err[1], v); return $(`#onb-${err[0]}`)?.focus(); }
  if (!bisaOnb(k)) { $('#menu').close(); render(); return toast(offAt(k) ? 'Exit clearance kapal ini belum disetujui supervisor' : `${k.nama} sudah onboard sejak ${tglOnb(k)}`); }
  catatOnboard({ at: Math.min(+at, +now), lokasi: v.lokasi });
  $('#menu').close(); render();
  toast(CLOUD && !online() ? 'Start onboard tersimpan di HP. Dikirim saat ada sinyal.' : `Start onboard ${k.nama} tercatat`);
}
// Baris start onboard di tampilan kapal supervisor (hanya lihat).
const masaLaluTeks = k => (k.masaLalu || []).map(m => `${tglOnb(m)} sampai ${tglJam(offAt(m))}`).join('; ');
function onbBaris(k) {
  const lalu = k.masaLalu?.length ? `<p><span class="wxl">${ic('clock', 16)}Dijaga sebelumnya: ${esc(masaLaluTeks(k))}</span></p>` : '';
  return onbKini(k) + lalu;
}
function onbKini(k) {
  if (!k.mulaiJaga) return `<p><span class="wxl">${ic('anchor', 16)}Belum onboard: start onboard belum diisi</span></p>`;
  const hari = Math.round((fromYmd(ymd(new Date())) - fromYmd(k.mulaiJaga)) / 864e5) + 1;
  if (offAt(k)) return `<p><span class="wxl">${ic('anchor', 16)}Onboard ${esc(tglOnb(k))} sampai ${esc(tglJam(offAt(k)))}</span></p>`;
  return `<p><span class="wxl">${ic('anchor', 16)}Onboard sejak ${esc(tglOnb(k))}${hari > 0 ? ` (hari ke-${hari})` : ''}</span> ∙ ${esc(onbOleh(k))}</p>`;
}

// Ceklist barang yang dikembalikan saat offboard (diatur supervisor di halaman Boarding). per = 'petugas' (satu untuk tiap petugas
// kapal itu) atau 'kapal'; foto = foto wajib. Exit clearance yang sudah dikirim menyimpan daftarnya sendiri.
let CEKLIST = LS.get('ceklist', null) || [{ key: 'helm', nama: 'Helm', per: 'petugas', jumlah: 1, foto: true }, { key: 'idcard', nama: 'ID card', per: 'petugas', jumlah: 1, foto: true }];
const tglJam = d => { d = new Date(d); return `${d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}, ${hm(d)}`; };
// Status exit clearance: [kelas pil, tulisan]. batal = dibatalkan petugas, kapal kembali onboard.
const OB_ST = { menunggu: ['warn', 'Menunggu verifikasi'], kembali: ['bad', 'Perlu diperbaiki'], setuju: ['ok', 'Sudah offboard'], batal: ['off', 'Dibatalkan'] };
// Barang rusak atau hilang = temuan offboard. Offboard tetap bisa disetujui; statusnya menjadi "Offboard dengan temuan".
const obTem = r => (r?.data.items || []).filter(x => x.kondisi === 'rusak' || x.kondisi === 'hilang');
const obSt = r => (r.data.status === 'setuju' && obTem(r).length ? ['warn', 'Offboard dengan temuan'] : OB_ST[r.data.status] || OB_ST.menunggu);
const OB_KON = { baik: ['Dikembalikan', 'ok'], rusak: ['Rusak', 'warn'], hilang: ['Hilang', 'bad'] };
// Salin jam dan status offboard dari exit clearance ke data kapal (di server dikerjakan trigger).
// Exit clearance ini milik masa jaga terakhir kapalnya (bukan masa jaga yang sudah lewat).
const masaIni = r => { const k = KAPAL.find(x => x.id === r.kapalId), a = onboardAt(k); return !!a && new Date(r.data.at) > a; };
function terapkanOff(r) {
  const k = KAPAL.find(x => x.id === r.kapalId); if (!k || !masaIni(r)) return;
  if (r.data.status === 'batal') { Reflect.deleteProperty(k, 'selesaiJagaAt'); Reflect.deleteProperty(k, 'offStatus'); } else Object.assign(k, { selesaiJagaAt: r.data.at, offStatus: r.data.status });
}

/* ---------- Penugasan petugas per bulan ---------- */
// Data petugas yang dikelola supervisor (halaman Data petugas) disimpan di HP ini dan menggantikan daftar contoh di data.js.
// Versi lama hanya menyimpan petugas tambahan (petugasBaru); itu digabung ke daftar dasar.
// Mode server: daftar dari server (salinan terakhir), tidak pernah data contoh.
{ const s = LS.get('dataPetugas', null); if (CLOUD) PETUGAS.splice(0, PETUGAS.length, ...(Array.isArray(s) ? s : [])); else if (Array.isArray(s) && s.length) PETUGAS.splice(0, PETUGAS.length, ...s); else PETUGAS.push(...LS.get('petugasBaru', [])); }
const simpanPetugas = () => { LS.set('dataPetugas', PETUGAS); LS.del('petugasBaru'); };
const bulanKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const geserBulan = (m, n) => { const [y, mo] = m.split('-').map(Number); return bulanKey(new Date(y, mo - 1 + n, 1)); };
const bulanStatus = m => (m < bulanKey() ? 'lalu' : m === bulanKey() ? 'jalan' : 'rencana');
const tugasAwal = () => Object.fromEntries(KAPAL.map(k => [k.id, PETUGAS.filter(p => p.kapal === k.id).map(p => p.id)]));
// Bulan tanpa data memakai susunan bulan terakhir sebelumnya yang tersimpan, atau penugasan awal.
function tugasBulan(m) {
  const all = LS.get('tugas', {}); if (all[m]) return all[m];
  const prev = Object.keys(all).filter(x => x < m).sort().pop();
  return prev ? all[prev] : tugasAwal();
}
function aturTugas(m, pid, kid) {
  const map = structuredClone(tugasBulan(m));
  KAPAL.forEach(k => { map[k.id] = (map[k.id] || []).filter(x => x !== pid); });
  if (kid) (map[kid] ||= []).push(pid);
  const all = LS.get('tugas', {}); all[m] = map; LS.set('tugas', all);
}
const kapalOf = (pid, m = bulanKey()) => Object.entries(tugasBulan(m)).find(([kid, ps]) => ps.includes(pid) && KAPAL.some(k => k.id === kid))?.[0] || null;
// Petugas yang masuk selalu memakai kapal dari penugasan bulan berjalan.
const asMe = p => (p ? { ...p, kapal: kapalOf(p.id) } : null);
const online =() => navigator.onLine && !LS.get('offline', false);

/* ---------- Penyimpanan (IndexedDB) ---------- */
let dbp;
const db = () => (dbp ??= new Promise((res, rej) => {
  const r = indexedDB.open(CLOUD ? 'smartpatrol-cloud' : 'smartpatrol-opr', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('reports', { keyPath: 'id' });
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
}));
const tx = async (mode, fn) => { const d = await db(); return new Promise((res, rej) => { const t = d.transaction('reports', mode), q = fn(t.objectStore('reports')); t.oncomplete = () => res(q.result); t.onerror = () => rej(t.error); }); };
const putR = r => tx('readwrite', s => s.put(r));
const allR = () => tx('readonly', s => s.getAll());
// Data onboarding (diisi supervisor, satu catatan per kapal per masa jaga) memakai penyimpanan yang sama, tapi terpisah dari
// daftar laporan R supaya tidak ikut dihitung sebagai laporan.
let ONB = [];
async function simpanOnbR(r) { await putR(r); const i = ONB.findIndex(x => x.id === r.id); if (i >= 0) ONB[i] = r; else ONB.push(r); }
const clearR = () => tx('readwrite', s => s.clear());
async function save(r) { await putR(r); const i = R.findIndex(x => x.id === r.id); if (i >= 0) R[i] = r; else R.push(r); }
const base = type => ({ id: uid(), type, kapalId: me.kapal, petugasId: me.id, petugasNama: namaP(me), createdAt: new Date().toISOString(), gps: posisi(), sync: 'antri' });

let syncing = false;
// Laporan r selesai dikirim. Bila selama pengiriman laporan itu disimpan ulang (mis. dokumen susulan), versi barunya tetap
// antre dan tidak ditimpa versi lama.
async function tandaiTerkirim(r) {
  const kini = R.find(x => x.id === r.id), now = new Date().toISOString();
  if (kini && kini !== r) { kini.serverAt = now; await putR(kini); return; }
  r.sync = 'terkirim'; r.serverAt = now; await putR(r);
}
async function sync() {
  kirimOnboard(); // start onboard yang tercatat di HP ini tapi belum terkirim
  if (!online() || syncing || (CLOUD && sesiPutus)) return;
  const q = R.filter(r => r.sync === 'antri').sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  if (!q.length) return;
  syncing = true; updSync();
  let n = 0, gagal = null;
  if (CLOUD) {
    await kirimOnboard(); // start onboard lebih dulu, supaya exit clearance masa jaga baru tidak ditolak server
    for (const r of q) {
      if (r.type === 'offboard' && LS.get('onbAntri', null)) continue;
      try { await kirimLaporan(r); await tandaiTerkirim(r); n++; updSync(); }
      catch (e) { gagal = e; break; }
    }
  } else {
    await new Promise(r => setTimeout(r, 900)); // simulasi unggah ke server
    if (online()) for (const r of q) { await tandaiTerkirim(r); n++; }
  }
  syncing = false; updSync();
  if (n) toast(n > 1 ? `${n} laporan terkirim` : 'Laporan terkirim');
  if (gagal) {
    console.warn('Kirim laporan gagal', gagal);
    // Ditolak aturan akses: periksa apakah sesi HP ini masih terhubung ke petugas (kalau tidak, minta NRP lagi).
    if (CLOUD && ditolakAkses(gagal)) cekSesi().then(() => { if (!sesiPutus) toast(pesanAwan(gagal, 'Laporan belum terkirim')); }, () => toast(pesanAwan(gagal, 'Laporan belum terkirim')));
    else toast(pesanAwan(gagal, 'Laporan belum terkirim'));
  }
  if (n && ['home', 'riwayat', 'aktivitas', 'dokumen', 'detail', ''].includes(route().r)) render();
  if (!gagal && R.some(r => r.sync === 'antri' && !q.includes(r))) sync(); // disimpan selagi pengiriman berjalan
}

/* ---------- Server (Supabase): kirim & ambil ---------- */
const ditolakAkses = e => /row-level security|violates|42501|JWT|not authenticated|tanpa sesi/i.test(String(e?.message || e || '') + (e?.code || ''));
const pesanAwan = (e, awal) => {
  const m = String(e?.message || e || '');
  if (ditolakAkses(e)) return `${awal}: ${me && !SUP[route().r] ? 'sesi login terputus. Tekan "Perlu NRP" di atas lalu masukkan NRP Anda.' : 'akses ditolak server. Muat ulang halaman lalu masuk lagi.'}`;
  if (/fetch|network|Failed|timeout/i.test(m)) return `${awal}: sinyal terputus. Dicoba lagi otomatis.`;
  return `${awal}: ${m.slice(0, 120)}`;
};
// Semua objek berkas (foto/PDF) di dalam laporan: objek yang punya src data: atau path di Storage.
function berkasDi(o, out = []) {
  if (Array.isArray(o)) o.forEach(x => berkasDi(x, out));
  else if (o && typeof o === 'object') { if (typeof o.src === 'string' || typeof o.path === 'string') out.push(o); else Object.values(o).forEach(x => berkasDi(x, out)); }
  return out;
}
const extOf = t => (t === 'application/pdf' ? 'pdf' : t === 'image/png' ? 'png' : 'jpg');
const isiServer = r => { const isi = JSON.parse(JSON.stringify(r, function (k, v) { return k === 'src' && this.path ? undefined : v; })); delete isi.sync; delete isi.serverAt; return isi; };
async function kirimLaporan(r) {
  // 1. Foto & dokumen ke Storage: <kapal>/<laporan>/<id berkas>. Yang sudah terunggah (punya path) dilewati.
  for (const f of berkasDi(r.data)) {
    if (f.path || !f.src?.startsWith('data:')) continue;
    f.pid ||= uid();
    const path = `${r.kapalId}/${r.id}/${f.pid}.${extOf(f.type)}`, blob = await (await fetch(f.src)).blob();
    const { error } = await sbP.storage.from('laporan').upload(path, blob, { contentType: f.type || blob.type, upsert: true });
    if (error) throw error;
    f.path = path; await putR(R.find(x => x.id === r.id) || r);
  }
  // 2. Rekaman laporan tanpa isi berkas (cukup path-nya).
  const isi = isiServer(r);
  const row = { id: r.id, jenis: r.type, kapal_id: r.kapalId, petugas_id: r.petugasId, petugas_nama: r.petugasNama, dibuat: r.createdAt, diubah: r.updatedAt || null, isi };
  // Laporan yang sudah ada di server (mis. aktivitas yang diselesaikan rekan) diperbarui, bukan dibuat ulang.
  const q = r.serverAt ? sbP.from('laporan').update(row).eq('id', r.id).select('id') : sbP.from('laporan').upsert(row).select('id');
  const { data, error } = await q;
  if (error) throw error;
  if (!data?.length) throw new Error('row-level security: laporan tidak bisa diperbarui');
}
// Isi src berkas dari server dengan tautan bertanda tangan (berlaku 7 hari).
async function isiSrc(sb, recs) {
  const fs = recs.flatMap(r => berkasDi(r.data)).filter(f => f.path && !f.src), paths = [...new Set(fs.map(f => f.path))];
  for (let i = 0; i < paths.length; i += 100) {
    const { data } = await sb.storage.from('laporan').createSignedUrls(paths.slice(i, i + 100), 7 * 86400);
    (data || []).forEach(d => { if (d.signedUrl) fs.filter(f => f.path === d.path).forEach(f => { f.src = d.signedUrl; }); });
  }
}
// Ambil laporan dari server (petugas: kapalnya sendiri; supervisor: semua) lalu gabungkan dengan salinan di HP.
async function tarikLaporan(sb, hari) {
  const since = new Date(Date.now() - hari * 864e5).toISOString();
  const { data, error } = await sb.from('laporan').select('isi, diterima').gte('dibuat', since).order('dibuat', { ascending: false }).limit(2000);
  if (error) throw error;
  return gabungLaporan(sb, data);
}
// Exit clearance diambil semuanya (jumlahnya sedikit), supaya yang lama menunggu verifikasi tetap terlihat.
async function tarikOffboard(sb) {
  const { data, error } = await sb.from('laporan').select('isi, diterima').eq('jenis', 'offboard').order('dibuat', { ascending: false }).limit(300);
  if (error) throw error;
  return gabungLaporan(sb, data);
}
// Data onboarding. HP petugas hanya perlu daftar barangnya (untuk exit clearance), jadi tautan fotonya tidak diambil.
// Tautan foto berlaku 7 hari; diperbarui setelah 5 hari.
async function tarikOnboarding(sb) {
  const { data, error } = await sb.from('onboarding').select('isi, diubah').order('diubah', { ascending: false }).limit(500);
  if (error) throw error;
  for (const row of data) {
    const r = { ...row.isi, diubah: row.diubah }, lokal = ONB.find(x => x.id === r.id), segar = lokal?.srcAt > Date.now() - 5 * 864e5;
    if (lokal?.diubah === r.diubah && (segar || !r.data.foto.length || sb !== sbS)) continue;
    if (sb === sbS && r.data.foto.length) { await isiSrc(sb, [r]); r.srcAt = Date.now(); }
    await simpanOnbR(r);
  }
}
// HP petugas: laporan kapalnya di sekitar satu tanggal diambil dari server saat Laporan Harian tanggal itu dibuat
// (7 hari sebelumnya untuk aktivitas yang dimulai lebih awal, sampai 2 hari sesudahnya untuk Shift 2). Disimpan di HP.
async function tarikHari(kid, tg) {
  const dari = fromYmd(geserHari(tg, -7)).toISOString(), sampai = fromYmd(geserHari(tg, 2)).toISOString();
  const { data, error } = await sbP.from('laporan').select('isi, diterima').eq('kapal_id', kid).gte('dibuat', dari).lt('dibuat', sampai).order('dibuat', { ascending: false }).limit(2000);
  if (error) throw error;
  return gabungLaporan(sbP, data);
}
// Baris laporan dari server digabung dengan salinan di HP: yang sama dilewati, perubahan lokal yang belum terkirim menang.
async function gabungLaporan(sb, data) {
  const baru = [];
  for (const row of data) {
    const r = { ...row.isi, sync: 'terkirim', serverAt: row.diterima }, lokal = R.find(x => x.id === r.id);
    if (lokal?.sync === 'antri') continue; // perubahan di HP ini belum terkirim: pakai yang lokal
    if (lokal && (lokal.updatedAt || lokal.createdAt) === (r.updatedAt || r.createdAt) && lokal.serverAt) continue;
    if (lokal) { const src = Object.fromEntries(berkasDi(lokal.data).filter(f => f.pid && f.src).map(f => [f.pid, f.src])); berkasDi(r.data).forEach(f => { if (!f.src && src[f.pid]) f.src = src[f.pid]; }); }
    baru.push(r);
  }
  await isiSrc(sb, baru);
  // Diperiksa lagi: laporan bisa saja diubah di HP ini selagi tautan fotonya diambil.
  for (const r of baru) if (R.find(x => x.id === r.id)?.sync !== 'antri') await save(r);
  return baru.length;
}
// Sesi petugas = sesi anonim Supabase yang sudah dicocokkan dengan NRP (baris di tabel perangkat).
// Kalau sesi tersimpan hilang (mis. perpanjangan token gagal saat sinyal putus), sesi anonim baru belum terhubung ke petugas:
// server menolak semua kiriman. sesiPutus = true → antrean ditahan dan petugas diminta mengisi NRP lagi (lihat bukaSambung).
let sesiPutus = false;
async function sesiPetugas() {
  const { data } = await sbP.auth.getSession(); if (data.session) return data.session;
  const r = await sbP.auth.signInAnonymously(); if (r.error) throw r.error;
  if (me) tandaiPutus(true); // sesi baru untuk petugas yang sudah masuk di HP ini: belum lolos cek NRP
  return r.data.session;
}
// Pastikan sesi HP ini masih terhubung ke petugas yang masuk (aturan akses: tiap sesi hanya membaca barisnya sendiri).
async function cekSesi() {
  if (!CLOUD || !me || !navigator.onLine) return;
  await sesiPetugas();
  const { data, error } = await sbP.from('perangkat').select('petugas_id').maybeSingle();
  if (error) throw error;
  tandaiPutus(data?.petugas_id !== me.id);
}
function tandaiPutus(v) {
  const lama = sesiPutus; sesiPutus = v; updSync();
  if (v === lama) return;
  if (!v && $('#nrpS')) $('#menu').close(); // tersambung dari jalur lain: tutup lembar NRP yang masih terbuka
  if (bolehRender()) render();
  if (v) setTimeout(bukaSambung, 300); else sync();
}
// Data master: kapal, checkpoint, penugasan, petugas. Supervisor menerima data petugas lengkap; HP petugas hanya nama & pangkat.
let BERJALAN = [];
async function tarikMaster() {
  if (antreAwan.size) await dorongAwan(); // kirim dulu perubahan supervisor yang tertunda
  if (antreAwan.size) return;
  const sup = supOk(), sb = sup ? sbS : sbP;
  if (!sup) await sesiPetugas();
  const res = await Promise.all([
    sb.from('kapal').select('*').order('urutan'),
    sb.from('pengaturan').select('nilai').eq('kunci', 'titik').maybeSingle(),
    sb.from('penugasan_bulan').select('bulan'),
    sb.from('penugasan').select('bulan, petugas_id, kapal_id'),
    sup ? sb.from('petugas').select('*').order('urutan') : sb.rpc('daftar_petugas'),
    sup ? sb.from('temuan_selesai').select('id') : null,
    sup ? sb.from('patroli_berjalan').select('*').gte('tanggal', ymd(new Date(Date.now() - 2 * 864e5))) : null,
    sup ? sb.from('pengaturan').select('nilai').eq('kunci', 'privat.wa_grup').maybeSingle() : null,
    sup ? sb.from('pengaturan').select('nilai').eq('kunci', 'privat.sprin').maybeSingle() : null,
    sb.from('pengaturan').select('nilai').eq('kunci', 'ceklist_offboard').maybeSingle(),
  ]);
  const err = res.find(x => x?.error); if (err) throw err.error;
  const [k, t, pb, pg, pt, ts, bj, wg, sp, ck] = res;
  LS.diam = true;
  try {
    KAPAL.splice(0, KAPAL.length, ...k.data.map(x => ({ id: x.id, nama: x.nama, jenis: x.jenis, ...('muatan' in x ? { muatan: x.muatan || '', kapasitasKl: x.kapasitas_kl == null ? '' : +x.kapasitas_kl, ...(x.muatan_oleh ? { muatanOleh: x.muatan_oleh, muatanAt: x.muatan_petugas_at } : {}) } : {}), ...(x.imo ? { imo: x.imo } : {}), ...(x.callsign ? { callsign: x.callsign } : {}), rute: x.rute || [],
      ...jagaServer(x) })));
    // Start onboard yang dicatat di HP ini tapi belum terkirim tetap berlaku sampai server menerimanya.
    const oa = LS.get('onbAntri', null); if (oa) terapkanOnb(oa);
    // Begitu juga exit clearance yang belum terkirim.
    R.filter(r => r.type === 'offboard' && r.sync === 'antri').sort((a, b) => a.createdAt.localeCompare(b.createdAt)).forEach(terapkanOff);
    if (Array.isArray(ck.data?.nilai)) { CEKLIST = ck.data.nilai; LS.set('ceklist', CEKLIST); }
    LS.set('kapal', KAPAL);
    if (Array.isArray(t.data?.nilai) && t.data.nilai.length) { TITIK.splice(0, TITIK.length, ...t.data.nilai); LS.set('titik', TITIK); }
    const tugas = Object.fromEntries(pb.data.map(b => [b.bulan, Object.fromEntries(KAPAL.map(x => [x.id, []]))]));
    pg.data.forEach(x => (tugas[x.bulan][x.kapal_id] ||= []).push(x.petugas_id));
    LS.set('tugas', tugas);
    PETUGAS.splice(0, PETUGAS.length, ...pt.data.map(x => ({ id: x.id, nama: x.nama, pangkat: x.pangkat || '', ...(x.kapal_awal ? { kapal: x.kapal_awal } : {}),
      ...(sup ? { nip: x.nrp, hp: x.hp || '', ttl: x.ttl || '', ktp: x.ktp || '', wearpack: x.wearpack || '', sepatu: x.sepatu || '', satuan: x.satuan || '', ...(x.ktp_cek ? { ktpCek: 1 } : {}) } : {}) })));
    LS.set('dataPetugas', PETUGAS);
    if (ts) LS.set('closed', ts.data.map(x => x.id));
    if (bj) BERJALAN = bj.data;
    if (wg) LS.set('waGrup', typeof wg.data?.nilai === 'string' ? wg.data.nilai : '');
    if (sp) LS.set('sprin', typeof sp.data?.nilai === 'string' ? sp.data.nilai : '');
  } finally { LS.diam = false; }
  // HP petugas: nomor Surat Perintah untuk Laporan Harian lewat fungsi sprin_laporan (kunci privat. hanya terbaca supervisor).
  // Fungsi belum dipasang di server (migrasi 20261218010000) = dilewati; PDF menulis "...".
  if (!sup) { const { data: spr, error: e2 } = await sb.rpc('sprin_laporan'); if (!e2) { LS.diam = true; try { LS.set('sprin', typeof spr === 'string' ? spr : ''); } finally { LS.diam = false; } } }
  if (me) { const p = PETUGAS.find(x => x.id === me.id); me = p ? asMe(p) : null; if (!me?.kapal) { me = null; F = null; LS.del('petugas'); } }
}

/* ---------- Server: perubahan supervisor ---------- */
// Setiap perubahan data master di HP supervisor dicatat lalu dikirim berurutan (kapal → petugas → penugasan → checkpoint → temuan).
let awanTimer;
function awanUbah(k) {
  if (!AWAN.includes(k) || !supOk()) return;
  antreAwan.add(k); localStorage.setItem(lsKey('antreAwan'), JSON.stringify([...antreAwan]));
  clearTimeout(awanTimer); awanTimer = setTimeout(dorongAwan, 600);
}
// Spesifikasi muatan kapal (jenis muatan, kapasitas KL) yang diubah supervisor di Data kapal, lewat simpan_muatan_kapal.
// Hanya kapal yang muatannya diubah di HP ini (kapalUbahMuatan) yang dikirim, supaya salinan lama di HP supervisor tidak
// menimpa isian petugas yang lebih baru (isian petugas disimpan ke Data kapal oleh trigger di server).
async function kirimMuatanKapal() {
  const ubah = LS.get('kapalUbahMuatan', {}), data = KAPAL.filter(x => ubah[x.id]).map(x => ({ id: x.id, muatan: x.muatan || '', kapasitasKl: x.kapasitasKl == null ? '' : String(x.kapasitasKl) }));
  if (!data.length) return;
  const { error } = await sbS.rpc('simpan_muatan_kapal', { data });
  if (error?.code === 'PGRST202') { console.warn('Fungsi simpan_muatan_kapal belum dipasang di server', error); return; }
  if (error) throw error;
  const u = LS.get('kapalUbahMuatan', {}); data.forEach(x => { delete u[x.id]; }); LS.set('kapalUbahMuatan', u);
}
let mendorong = null;
function dorongAwan() { return (mendorong ||= dorong().finally(() => { mendorong = null; })); }
async function dorong() {
  if (!antreAwan.size || !navigator.onLine || !supOk()) return;
  try {
    for (const k of AWAN.filter(x => antreAwan.has(x))) {
      // Start onboard / start location hanya dikirim untuk kapal yang isiannya diubah supervisor di HP ini (kapalUbahJaga),
      // supaya start onboard yang baru dicatat petugas tidak tertimpa salinan lama di HP supervisor.
      const ubah = LS.get('kapalUbahJaga', {}), kirim = Object.keys(ubah);
      const r = k === 'kapal' ? await sbS.rpc('simpan_kapal', { data: KAPAL.map(({ mulaiJaga, mulaiJagaAt, mulaiJagaOleh, lokasiJaga, ...x }) => ({ ...x,
        ...(ubah[x.id]?.tgl ? { mulaiJaga: mulaiJaga || '', mulaiJagaAt: mulaiJagaAt || '', mulaiJagaOleh: mulaiJagaOleh || '' } : {}),
        ...(ubah[x.id]?.lok ? { lokasiJaga: lokasiJaga || '' } : {}) })) })
        : k === 'dataPetugas' ? await sbS.rpc('simpan_petugas', { data: PETUGAS })
        : k === 'tugas' ? await sbS.rpc('simpan_penugasan', { data: LS.get('tugas', {}) })
        : k === 'ceklist' ? await sbS.from('pengaturan').upsert({ kunci: 'ceklist_offboard', nilai: CEKLIST, diubah: new Date().toISOString() })
        : k === 'titik' ? await sbS.from('pengaturan').upsert({ kunci: 'titik', nilai: TITIK, diubah: new Date().toISOString() })
        : await sbS.from('temuan_selesai').upsert(LS.get('closed', []).map(id => ({ id })), { onConflict: 'id', ignoreDuplicates: true });
      if (r.error) throw r.error;
      if (k === 'kapal') await kirimMuatanKapal();
      if (k === 'kapal' && kirim.length) { const u = LS.get('kapalUbahJaga', {}); kirim.forEach(id => { if (JSON.stringify(u[id]) === JSON.stringify(ubah[id])) delete u[id]; }); LS.set('kapalUbahJaga', u); }
      antreAwan.delete(k); localStorage.setItem(lsKey('antreAwan'), JSON.stringify([...antreAwan]));
    }
  } catch (e) { console.warn('Simpan ke server gagal', e); toast(pesanAwan(e, 'Perubahan belum tersimpan di server')); }
}

/* ---------- Server: status patroli yang sedang diisi ---------- */
let bjTimer;
function laporBerjalan(f) {
  if (!CLOUD || !me || f?.kind !== 'rutin') return;
  clearTimeout(bjTimer);
  bjTimer = setTimeout(async () => {
    const status = statusDraf(f); if (!status || !online()) return;
    const { error } = await sbP.from('patroli_berjalan').upsert({ kapal_id: f.kapal, shift: f.key, tanggal: f.tanggal, petugas_id: me.id, status, diubah: new Date().toISOString() });
    if (error) console.warn('Status patroli berjalan gagal dikirim', error);
  }, 2500);
}
function syncBadge() {
  const q = R.filter(r => r.sync === 'antri').length;
  if (!online()) return `<i class="dot off"></i>Offline${q ? ` ∙ ${q} antre` : ''}`;
  if (CLOUD && sesiPutus && me) return `<button type="button" class="sync-nrp" data-act="sambung" aria-label="Sesi login terputus${q ? `, ${q} laporan belum terkirim` : ''}. Masukkan NRP">${ic('lock', 15)}Perlu NRP${q ? ` ∙ ${q}` : ''}</button>`;
  if (q) return `<i class="dot wait"></i>Mengirim ${q}`;
  return '<i class="dot"></i><span class="quiet">Online</span>';
}
const updSync = () => { const el = $('#sync'); if (el) el.innerHTML = syncBadge(); };

/* ---------- GPS & foto ---------- */
function locate() {
  if (!navigator.geolocation) { gpsErr = 'tidak didukung'; updGps(); return refreshEnv(); }
  navigator.geolocation.getCurrentPosition(
    p => { gps = { lat: +p.coords.latitude.toFixed(5), lng: +p.coords.longitude.toFixed(5), acc: Math.round(p.coords.accuracy) }; gpsErr = ''; updGps(); refreshEnv(); try { catatJejak(p); } catch (e) { console.warn(e); } },
    () => { gpsErr = 'tidak aktif'; updGps(); refreshEnv(); },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
}
const gpsText = () => (gps ? `GPS HP ±${gps.acc} m` : env?.src === 'jaringan' ? `GPS ${gpsErr || 'belum terkunci'} · lokasi perkiraan jaringan` : gpsErr ? `GPS ${gpsErr}` : 'Mencari GPS…');
// Chip GPS: bisa diketuk untuk membuka posisi saat ini di Google Maps (kalau posisi sudah diketahui).
const gpsHref = () => { const u = mapsUrl(posisi()); return u ? ` href="${esc(u)}" target="_blank" rel="noopener noreferrer"` : ''; };
const gpsChip = () => `<a class="gps"${gpsHref()}>${ic('pin', 16)}<span class="gps-t">${gpsText()}</span><span class="gps-m">${ic('ext', 14)}Buka di Google Maps</span></a>`;
const updGps = () => document.querySelectorAll('.gps').forEach(a => {
  a.querySelector('.gps-t').textContent = gpsText();
  const u = mapsUrl(posisi());
  if (u) { a.href = u; a.target = '_blank'; a.rel = 'noopener noreferrer'; } else a.removeAttribute('href');
});
// Posisi yang disimpan di laporan: GPS HP bila ada, jika tidak perkiraan jaringan (ditandai).
const posisi = () => gps || (env ? { lat: env.lat, lng: env.lng, acc: null, src: 'jaringan' } : null);

/* ---------- Lokasi & cuaca dari API gratis (tanpa API key) ---------- */
// Nama tempat: BigDataCloud reverse-geocode-client. Cuaca: Open-Meteo. Gelombang: Open-Meteo Marine.
const ARAH = ['utara', 'timur laut', 'timur', 'tenggara', 'selatan', 'barat daya', 'barat', 'barat laut'];
const arah = d => ARAH[Math.round(d / 45) % 8];
const wmo = (k, angin) => (k >= 95 || angin >= 50 ? 'Badai' : (k >= 51 && k <= 67) || (k >= 80 && k <= 86) || (k >= 71 && k <= 77) ? 'Hujan' : k >= 2 ? 'Berawan' : 'Cerah');
const wxIcon = c => ({ Cerah: 'sun', Berawan: 'cloud', Hujan: 'rain', Badai: 'storm' }[c] || 'cloud');
async function getJSON(url) {
  const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 9000);
  try { const r = await fetch(url, { signal: ctl.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(t); }
}
let envBusy = false;
async function refreshEnv() {
  if (envBusy || !navigator.onLine) return;
  envBusy = true;
  try {
    const q = gps ? `latitude=${gps.lat}&longitude=${gps.lng}&` : '';
    const g = await getJSON(`https://api.bigdatacloud.net/data/reverse-geocode-client?${q}localityLanguage=id`);
    const lat = gps ? gps.lat : +g.latitude.toFixed(4), lng = gps ? gps.lng : +g.longitude.toFixed(4);
    const tempat = [g.locality, g.city !== g.locality && g.city, g.principalSubdivision].filter(Boolean).join(', ') || g.countryName || '';
    const next = { lat, lng, src: gps ? 'gps' : 'jaringan', tempat, wx: env?.wx || null, at: new Date().toISOString() };
    const [w, m] = await Promise.allSettled([
      getJSON(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}&current=temperature_2m,weather_code,wind_speed_10m,wind_direction_10m&wind_speed_unit=kmh&timezone=auto`),
      getJSON(`https://marine-api.open-meteo.com/v1/marine?latitude=${lat}&longitude=${lng}&current=wave_height`),
    ]);
    if (w.status === 'fulfilled') {
      const c = w.value.current;
      next.wx = { kode: c.weather_code, cuaca: wmo(c.weather_code, c.wind_speed_10m), suhu: Math.round(c.temperature_2m), angin: Math.round(c.wind_speed_10m), arah: arah(c.wind_direction_10m), gelombang: m.status === 'fulfilled' ? m.value.current?.wave_height ?? null : null };
    }
    env = next; LS.set('env', env);
  } catch { /* tanpa internet: pakai data terakhir */ }
  envBusy = false;
  updGps(); applyEnv();
  const r = route().r;
  if (r === 'home' || r === '' || (r === 'rutin' && F?.step === 0)) render();
}
// Isi otomatis kolom yang masih kosong; petugas tetap bisa mengubahnya.
function applyEnv() {
  if (!env || !F) return;
  if (F.kind === 'rutin') {
    if (!F.h.lokasi && env.tempat) F.h.lokasi = env.tempat;
    if (env.wx && !F.h.cuacaManual) F.h.cuaca = env.wx.cuaca;
    if (env.wx) F.h.wx = { ...env.wx, at: env.at };
  } else if (F.kind === 'kondisi' && !F.d.lokasi && env.tempat) F.d.lokasi = env.tempat;
}
const envAge = () => (env ? `${dayLabel(env.at) === 'Hari ini' ? '' : tgl(env.at) + ' '}${hm(env.at)}` : '');
function envCard() {
  if (!env) return `<div class="env"><div class="env-r"><span class="ri">${ic('pin')}</span><div><b>Mencari lokasi dan cuaca…</b><small>${navigator.onLine ? 'Mengambil data dari layanan cuaca gratis' : 'Tidak ada internet. Isi lokasi dan cuaca secara manual.'}</small></div></div></div>`;
  const w = env.wx;
  return `<div class="env">
<div class="env-r"><span class="ri">${ic('pin')}</span><div><b>${esc(env.tempat || 'Lokasi tidak bernama')}</b><small>${env.lat}, ${env.lng} ∙ ${env.src === 'gps' ? 'GPS HP' : 'perkiraan jaringan'}</small></div></div>
${w ? `<div class="env-r"><span class="ri">${ic(wxIcon(w.cuaca))}</span><div><b>${w.cuaca} ∙ ${w.suhu}°C</b><small>Angin ${w.angin} km/j dari ${w.arah}${w.gelombang != null ? ` ∙ gelombang ${String(w.gelombang).replace('.', ',')} m` : ''}</small></div></div>` : ''}
<div class="env-f"><span>Open-Meteo &amp; BigDataCloud ∙ ${envAge()}</span><button type="button" class="link" data-act="refreshEnv">${ic('refresh', 16)} Perbarui</button></div></div>`;
}

async function loadImg(file) {
  const url = URL.createObjectURL(file);
  try { const img = new Image(); img.src = url; await img.decode(); return img; } finally { setTimeout(() => URL.revokeObjectURL(url), 2000); }
}
// Perkecil ke 1280 px dan (untuk foto lapangan) cetak kapal, jam, dan koordinat di bagian bawah.
async function stamp(file, label, wm) {
  const img = await loadImg(file), sc = Math.min(1, 1280 / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * sc), h = Math.round(img.naturalHeight * sc);
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h);
  const now = new Date();
  if (wm) {
    const fs = Math.max(13, Math.round(w / 46)), p = Math.round(fs * 0.7), bh = Math.round(fs * 2.4 + p * 1.6);
    x.fillStyle = 'rgba(13,28,36,.74)'; x.fillRect(0, h - bh, w, bh);
    const pos = posisi();
    x.fillStyle = '#fff'; x.font = `700 ${fs}px "Instrument Sans", system-ui, sans-serif`;
    x.fillText(`${kapal().nama} ∙ ${label}${env?.tempat ? ` ∙ ${env.tempat}` : ''}`, p, h - bh + p + fs * 0.9);
    x.font = `${Math.round(fs * 0.82)}px "Instrument Sans", system-ui, sans-serif`;
    x.fillText(`${ymd(now)} ${hm(now)} ${tz()} ∙ ${pos ? `${pos.lat}, ${pos.lng}${pos.acc ? ` (±${pos.acc} m)` : ' (perkiraan)'}` : 'Lokasi tidak tersedia'} ∙ ${namaP(me)}`, p, h - p);
  }
  return { pid: uid(), type: 'image/jpeg', src: c.toDataURL('image/jpeg', 0.72), at: now.toISOString() };
}
const readURL = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });

/* ---------- Shift ---------- */
function slotInfo(key, tanggal) {
  const S = SLOTS[key], start = fromYmd(tanggal), end = fromYmd(tanggal);
  start.setHours(S.start, 0, 0, 0); end.setHours(S.end, 0, 0, 0);
  if (S.end <= S.start) end.setDate(end.getDate() + 1);
  return { key, label: S.label, start, end };
}
function slotNow(n = new Date()) {
  const h = n.getHours(), d = new Date(n); let key = 'pagi';
  if (h < 6) { key = 'malam'; d.setDate(d.getDate() - 1); } else if (h >= 18) key = 'malam';
  return { key, tanggal: ymd(d) };
}
const win = si => `${pad(si.start.getHours())}.00–${pad(si.end.getHours())}.00`;

/* ---------- Komponen form ---------- */
const idOf = p => 'f-' + p.replace(/\./g, '-');
const chips = (p, opts, v, multi) => `<div class="chips" role="group">${opts.map(o => {
  const [val, lab] = Array.isArray(o) ? o : [o, o], on = multi ? (v || []).includes(val) : v === val;
  return `<button type="button" class="chip" data-chip="${p}" data-val="${esc(val)}"${multi ? ' data-multi' : ''} aria-pressed="${on}">${esc(lab)}</button>`;
}).join('')}</div>`;
const yn = (p, v, a = 'Ya', b = 'Tidak', tone) => `<div class="yn${tone ? ' tone' : ''}" role="group"><button type="button" class="y" data-chip="${p}" data-val="ya" aria-pressed="${v === 'ya'}">${a}</button><button type="button" class="n" data-chip="${p}" data-val="tidak" aria-pressed="${v === 'tidak'}">${b}</button></div>`;
const inp = (p, v, o = {}) => `<input id="${idOf(p)}" data-bind="${p}" type="${o.type || 'text'}" value="${esc(v)}"${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}${o.list ? ` list="${o.list}"` : ''}${o.re ? ' data-re' : ''}${o.im ? ` inputmode="${o.im}"` : o.type === 'number' ? ' inputmode="decimal"' : ''} autocomplete="off">`;
const sel = (p, opts, v, o = {}) => `<select id="${idOf(p)}" data-bind="${p}"${o.re ? ' data-re' : ''}><option value="">Pilih…</option>${opts.map(x => { const [val, lab] = Array.isArray(x) ? x : [x, x]; return `<option value="${esc(val)}"${val === v ? ' selected' : ''}>${esc(lab)}</option>`; }).join('')}</select>`;
const ta = (p, v, ph = '') => `<textarea id="${idOf(p)}" data-bind="${p}" rows="3" placeholder="${esc(ph)}">${esc(v)}</textarea>`;
const fld = (label, inner, o = {}) => `<div class="fld">${o.for ? `<label for="${o.for}">` : '<div class="lbl">'}${esc(label)}${o.req ? ' <b class="req" aria-label="wajib">*</b>' : ''}${o.for ? '</label>' : '</div>'}${inner}${o.warn ? `<small class="warn">${ic('alert', 16)}${esc(o.warn)}</small>` : ''}${o.hint ? `<small>${esc(o.hint)}</small>` : ''}</div>`;
const fi = (label, p, v, o = {}) => fld(label, inp(p, v, o), { req: o.req, hint: o.hint, warn: o.warn, for: idOf(p) });
const photos = (p, arr = [], max = 3, label = '', doc) => `<div class="photos">${arr.map((f, i) => `<figure class="ph">${f.type === 'application/pdf' ? `<div class="pdf">${ic('doc', 28)}<span>${esc(f.name)}</span></div>` : `<img src="${f.src}" alt="Foto ${i + 1}">`}${f.kunci ? `<span class="ph-lama">${ic('lock', 12)} Lama</span>` : `<button type="button" class="rm" data-rm="${p}" data-i="${i}" aria-label="Hapus berkas">${ic('x', 16)}</button>`}</figure>`).join('')}${arr.length < max ? `<button type="button" class="ph add" data-${doc ? 'doc' : 'cam'}="${p}" data-label="${esc(label)}" data-max="${max}">${ic(doc ? 'plus' : 'camera', 24)}<span>${doc ? 'Unggah' : 'Ambil foto'}</span></button>` : ''}</div>`;
const dl = (id, list) => `<datalist id="${id}">${list.map(p => `<option value="${esc(p)}">`).join('')}</datalist>`;
const errBox = () => (F?.err?.length ? `<div class="callout bad" role="alert"><b>Belum lengkap</b><ul>${F.err.map(e => `<li>${esc(e)}</li>`).join('')}</ul></div>` : '');
/* ---------- Temuan format 5W 1H ---------- */
// When terisi otomatis saat butir ditandai "Tidak" (bisa diubah). Where otomatis dari titik, kapal, dan GPS.
const localDT = d => `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
const mapsUrl = pos => (pos ? `https://www.google.com/maps/search/?api=1&query=${pos.lat},${pos.lng}` : '');
const isUrl = s => /^https?:\/\//i.test(s || '');
// When = sekarang, Where = link Google Maps posisi saat butir ditandai. Keduanya bisa diubah petugas.
const seedTm = tm => { tm.kapan ||= localDT(new Date()); tm.pos ??= posisi(); tm.dimana ??= mapsUrl(tm.pos); return tm; };
const mapLink = (u, t) => (isUrl(u) ? `<a class="maplink" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${ic('pin', 16)}${t}</a>` : '');
const wf = (w, label, inner, o = {}) => `<div class="fld"><${o.for ? `label for="${o.for}"` : 'div class="lbl"'}><i class="wt">${w}</i>${esc(label)}${o.req ? ' <b class="req" aria-label="wajib">*</b>' : ''}</${o.for ? 'label' : 'div'}>${inner}${o.hint ? `<small>${esc(o.hint)}</small>` : ''}</div>`;
const w5 = (p, tm = {}, where, o = {}) => `<div class="w5${o.solo ? ' solo' : ''}${F?._open === p ? ' in' : ''}">
<div class="w5-h">${ic('alert', 16)} Rincian temuan ∙ 5W 1H</div>
${wf('What', 'Apa yang ditemukan', ta(`${p}.apa`, tm.apa, o.apaPh || 'Contoh: perahu tanpa lampu mendekat ±50 m dari lambung'), { req: 1, for: idOf(`${p}.apa`) })}
${wf('Who', 'Siapa yang terlibat', inp(`${p}.siapa`, tm.siapa || '', { ph: 'Pihak terlibat, atau "tidak diketahui"' }), { req: 1, for: idOf(`${p}.siapa`) })}
${wf('When', 'Kapan terjadi', inp(`${p}.kapan`, tm.kapan || '', { type: 'datetime-local' }), { req: 1, for: idOf(`${p}.kapan`), hint: 'Terisi otomatis saat ditandai. Ubah bila kejadiannya lebih awal.' })}
${wf('Where', 'Di mana', `${inp(`${p}.dimana`, tm.dimana || '', { ph: 'Link Google Maps atau keterangan tempat', re: 1 })}${(() => { const pos = posisi(), cur = mapsUrl(pos), a = mapLink(tm.dimana, 'Buka di Google Maps'), b = cur && tm.dimana !== cur ? `<button type="button" class="link" data-act="setMaps" data-p="${p}">Pakai link posisi GPS saat ini</button>` : ''; return a || b ? `<div class="where-x">${a}${b}</div>` : ''; })()}`, { req: 1, for: idOf(`${p}.dimana`), hint: `${where.txt}. Default berisi link Google Maps posisi GPS; boleh diganti keterangan tempat, mis. "dekat gangway sisi kanan".` })}
${wf('Why', 'Mengapa terjadi', ta(`${p}.mengapa`, tm.mengapa, 'Penyebab, atau "belum diketahui"'), { req: 1, for: idOf(`${p}.mengapa`) })}
${wf('How', 'Bagaimana kejadian dan penanganannya', ta(`${p}.bagaimana`, tm.bagaimana, 'Kronologi singkat dan tindakan yang sudah dilakukan'), { req: 1, for: idOf(`${p}.bagaimana`) })}
${fld('Sudah dilaporkan ke', chips(`${p}.lapor`, ['Nakhoda', 'Mualim Jaga', 'Supervisor'], tm.lapor, true))}</div>`;
function errW5(tm = {}, label) {
  const miss = [!(tm.apa || '').trim() && 'What', !(tm.siapa || '').trim() && 'Who', !tm.kapan && 'When', !(tm.dimana || '').trim() && 'Where', !(tm.mengapa || '').trim() && 'Why', !(tm.bagaimana || '').trim() && 'How'].filter(Boolean);
  if (tm.kapan && new Date(tm.kapan) > new Date(Date.now() + 60000)) miss.push('When tidak boleh di masa depan');
  return miss.length ? [`5W 1H "${label}": ${miss.join(', ')}`] : [];
}
const posTxt = pos => (pos ? `${pos.lat}, ${pos.lng}${pos.acc ? ` (GPS ±${pos.acc} m)` : ' (perkiraan jaringan)'}` : '');
const whenTxt = k => { const d = new Date(k); return isNaN(d) ? '' : `${hm(d)}, ${tgl(d)}`; };
const w5View = x => `<div class="w5v"><div class="w5v-h"><b>${esc(x.butir)}</b></div>
<dl class="kv sm"><dt>What</dt><dd>${esc(x.apa)}</dd><dt>Who</dt><dd>${esc(x.siapa)}</dd><dt>When</dt><dd>${whenTxt(x.kapan)}</dd><dt>Where</dt><dd>${isUrl(x.dimana) ? mapLink(x.dimana, 'Lihat di Google Maps') : esc(x.dimana)}${x.tempat ? `<br><small class="muted">${esc(x.tempat)}</small>` : ''}${x.pos ? `<br><small class="muted">${posTxt(x.pos)}</small>` : ''}</dd><dt>Why</dt><dd>${esc(x.mengapa)}</dd><dt>How</dt><dd>${esc(x.bagaimana)}</dd>${x.lapor?.length ? `<dt>Dilaporkan ke</dt><dd>${esc(x.lapor.join(', '))}</dd>` : ''}</dl></div>`;

function fspec(f, p, d) {
  if (f.show && !f.show(d)) return '';
  const path = `${p}.${f.k}`, v = d[f.k], o = { req: f.req, warn: f.warn, hint: typeof f.hint === 'function' ? f.hint(d) : f.hint };
  switch (f.t) {
    case 'chips': return fld(f.l, chips(path, f.o, v), o);
    case 'multi': return fld(f.l, chips(path, f.o, v, true), o);
    case 'yn': return fld(f.l, yn(path, v), o);
    case 'sel': return fld(f.l, sel(path, f.o, v), { ...o, for: idOf(path) });
    case 'photo': return fld(f.l, photos(path, v || [], 3, f.l), o);
    default: return fi(f.l, path, v ?? '', { ...o, type: f.t === 'num' ? 'number' : 'text' });
  }
}
const errSpec = (fields, d) => fields.filter(f => f.req && (!f.show || f.show(d)) && (Array.isArray(d[f.k]) ? !d[f.k].length : String(d[f.k] ?? '').trim() === '')).map(f => f.l);

const jamField = (p, d, label) => (d.jamEdit
  ? `<div class="grid2">${fi(label, `${p}.jamManual`, d.jamManual, { type: 'time', req: 1 })}${fi('Alasan ubah jam', `${p}.jamAlasan`, d.jamAlasan || '', { req: 1, ph: 'Contoh: lupa lapor saat mulai' })}</div>`
  : fld(label, `<div class="auto">${ic('clock', 18)}<b>${hm(new Date())}</b><span>otomatis saat disimpan</span><button type="button" class="link" data-act="editJam" data-p="${p}">Ubah</button></div>`));
function resolveJam(d) {
  const n = new Date();
  if (!d.jamEdit || !d.jamManual) return { at: n.toISOString() };
  const [h, m] = d.jamManual.split(':').map(Number), t = new Date(n); t.setHours(h, m, 0, 0);
  if (t > n) t.setDate(t.getDate() - 1);
  return { at: t.toISOString(), edited: true, alasan: d.jamAlasan };
}
const errJam = d => (d.jamEdit ? [!d.jamManual && 'Jam', !(d.jamAlasan || '').trim() && 'Alasan ubah jam'].filter(Boolean) : []);
const strip = d => { const { jamEdit, jamManual, jamAlasan, ...rest } = d; return rest; };

/* ---------- Gambar kapal (denah dari atas) ---------- */
const HULL = 'M44 52H262C302 52 328 66 342 80C328 94 302 108 262 108H44C35 108 28 101 28 92V68C28 59 35 52 44 52Z';
const DECK = 'M48 57H260C296 57 318 69 330 80C318 91 296 103 260 103H48C41 103 34 98 34 91V69C34 62 41 57 48 57Z';
const ST = { belum: 'belum diperiksa', aman: 'aman', temuan: 'ada temuan' };
// Gambar gaya blueprint (general arrangement, tampak atas): garis putih-biru di atas grid teknis.
const gridPath = step => { let d = ''; for (let x = 0; x <= 360; x += step) d += `M${x} 0V160`; for (let y = 0; y <= 160; y += step) d += `M0 ${y}H360`; return d; };
const BP_GRID = gridPath(10), BP_MAJ = gridPath(50);
const BP_BODY = (() => {
  const ticks = []; for (let x = 50; x <= 262; x += 12) ticks.push(`M${x} 52v3.4M${x} 108v-3.4`);
  const tb = [104, 134, 164, 194, 224, 254, 284];
  const tanks = tb.slice(0, -1).map((x, i) => { const cx = x + 15, n = 6 - i; return `<circle class="bp2" cx="${cx}" cy="70" r="1.9"/><circle class="bp2" cx="${cx}" cy="90" r="1.9"/><text class="bpt" x="${cx}" y="65.6">${n}P</text><text class="bpt" x="${cx}" y="98.2">${n}S</text>`; }).join('');
  const cw = []; for (let x = 98; x <= 300; x += 6) cw.push(`M${x} 77v6`);
  const bitt = (x, y) => `<circle class="bp2" cx="${x}" cy="${y}" r="1.4"/><circle class="bp2" cx="${x + 4}" cy="${y}" r="1.4"/>`;
  return `<path class="bph" d="${HULL}"/><path class="bp2" d="${DECK}"/><path class="bp3" d="${ticks.join('')}"/>
<path class="bp1" d="M104 60H266L284 66V94L266 100H104Z"/><path class="bp2" d="${tb.slice(1, -1).map(x => `M${x} 60V100`).join('')}M104 80H284"/>${tanks}
<path class="bp2" d="M94 77H300V83H94Z"/><path class="bp3" d="${cw.join('')}"/>
<path class="bp1 thick" d="M192 56.5V103.5M200 56.5V103.5"/><path class="bp1" d="M189 56.5h6M197 56.5h6M189 103.5h6M197 103.5h6"/><circle class="bp1" cx="192" cy="64" r="1.7"/><circle class="bp1" cx="200" cy="64" r="1.7"/><circle class="bp1" cx="192" cy="96" r="1.7"/><circle class="bp1" cx="200" cy="96" r="1.7"/>
${bitt(58, 56)}${bitt(118, 56)}${bitt(236, 56)}${bitt(58, 104)}${bitt(118, 104)}${bitt(236, 104)}
<rect class="bp1" x="46" y="60" width="38" height="40" rx="2"/><rect class="bp3" x="50" y="64" width="30" height="32" rx="1"/><rect class="bp1" x="84" y="53.5" width="8" height="53" rx="1"/><path class="bp3" d="M84 80h8"/>
<rect class="bp1" x="53" y="74" width="11" height="12" rx="3"/><path class="bp3" d="M55 80h7"/><circle class="bp2" cx="74" cy="80" r="2.4"/><path class="bp3" d="M70 80h8M74 76v8"/>
<rect class="bp1" x="31" y="74.5" width="12" height="11" rx="5"/><path class="bp3" d="M33 80h8"/>
<path class="bp2" d="M298 62.5Q302.5 80 298 97.5"/><rect class="bp1" x="304" y="69" width="9" height="6" rx="1"/><rect class="bp1" x="304" y="85" width="9" height="6" rx="1"/><path class="bp2" d="M313 72L326 71.5M313 88L326 88.5"/><circle class="bp1" cx="327.6" cy="71.5" r="1.8"/><circle class="bp1" cx="327.6" cy="88.5" r="1.8"/><circle class="bp2" cx="320" cy="80" r="1.6"/>
<path class="bpcl" d="M22 80H352"/>`;
})();
const shipBody = () => BP_BODY;
const BP_FRAME = `<path class="bpg" d="${BP_GRID}"/><path class="bpg2" d="${BP_MAJ}"/>
<text class="bpt ttl" x="8" y="11">GENERAL ARRANGEMENT ∙ MAIN DECK</text><text class="bpt ttl" x="352" y="11" text-anchor="end">HALUAN →</text>
<path class="bp3 dash" d="M28 112V154M342 84V154M10 52H26M10 108H26"/><path class="bp2" d="M28 150H342M14 52V108"/><path class="bp2" d="M25 153l6-6M339 153l6-6M11 55l6-6M11 111l6-6"/>
<text class="bpt dim" x="120" y="147.5">L.O.A.</text><text class="bpt dim" x="10" y="83">B</text><text class="bpt" x="356" y="82">CL</text>`;
// nav: titik bisa diketuk untuk membuka form titik itu (patroli rutin tidak harus berurutan).
function mk(k, st, act, nav) {
  const T = TITIK.find(x => x.key === k), [x, y, ly] = T.pos || [180, 80, 56], n = esc(T.nama), s = TITIK.indexOf(T) + 1;
  const glyph = st === 'aman' ? `<path class="gl" d="M${x - 4} ${y}l3 3 5-6"/>` : st === 'temuan' ? `<path class="gl" d="M${x} ${y - 4.5}v5M${x} ${y + 3.6}v.4"/>` : '';
  const a = nav ? ` data-act="goto" data-s="${s}" role="button" tabindex="0" aria-label="Buka titik ${n} (${ST[st]})"${act ? ' aria-current="step"' : ''}` : '';
  return `<g class="mk ${st}${act ? ' act' : ''}${nav ? ' tap' : ''}"${a}><title>${n}: ${ST[st]}</title>${nav ? `<circle class="hit" cx="${x}" cy="${y}" r="17"/>` : ''}${act ? `<circle class="ring" cx="${x}" cy="${y}" r="15"/>` : ''}<circle class="dot2" cx="${x}" cy="${y}" r="9.5"/>${glyph}<text class="lb" x="${x}" y="${ly}">${n}</text></g>`;
}
const shipSVG = (states = {}, active = null, o = {}) => `<svg class="ship${o.sm ? ' sm' : ''}${o.nav ? ' navship' : ''}" viewBox="0 0 360 160"${o.shift ? ` data-k="${o.shift}"` : ''}${o.lihat ? ` data-t="${o.lihat}"` : ''} ${o.nav ? 'role="group"' : 'role="img"'} aria-label="Denah titik patroli di kapal${o.nav ? '. Ketuk titik untuk membukanya' : ''}">${BP_FRAME}${shipBody()}${o.bare ? '' : TITIK.map(({ key: k }) => mk(k, states[k] || 'belum', k === active, o.nav)).join('')}</svg>`;
// Kapal kecil di dashboard supervisor dengan semua checkpoint: hijau = aman, merah = ada temuan, abu = belum diperiksa.
// Jumlah titik selalu sama dengan daftar checkpoint (halaman Checkpoint), di posisi yang sama dengan denah petugas.
const CPS = { aman: 'aman', temuan: 'ada temuan', belum: 'belum diperiksa' };
function cpShip(states) {
  const n = { aman: 0, temuan: 0, belum: 0 };
  const dots = TITIK.map(T => {
    const st = states[T.key] || 'belum', [x, y] = T.pos || [180, 80];
    n[st]++;
    return `<circle class="cp ${st}" cx="${Math.min(340, Math.max(32, x))}" cy="${Math.min(114, Math.max(46, y))}" r="8"><title>${esc(T.nama)}: ${CPS[st]}</title></circle>`;
  }).join('');
  const lbl = `${TITIK.length} checkpoint: ${n.aman} aman, ${n.temuan} ada temuan, ${n.belum} belum diperiksa`;
  return `<svg viewBox="22 38 328 84" role="img" aria-label="${lbl}">${shipBody()}${dots}</svg>`;
}
// Hasil tiap checkpoint dari laporan patroli shift ini. Kapal data contoh: semua aman kecuali titik temuan contohnya.
function cpStates(x, key) {
  const c = x[key], out = {};
  if (c.jalan) return c.jalan;
  if (c.rep) c.rep.data.titik.forEach(t => { out[t.key] = temuanTitik(t).length || t.status === 'temuan' ? 'temuan' : 'aman'; });
  else if (x.demo && (c.st === 'ok' || c.st === 'late')) TITIK.forEach(T => { out[T.key] = DEMO_F[x.i]?.titik === T.nama ? 'temuan' : 'aman'; });
  return out;
}

/* ---------- Helper laporan ---------- */
const aktNama = r => (r.akt === 'lain' ? r.data.mulai.namaAkt || 'Lainnya' : r.akt === 'tamu' ? `Tamu ∙ ${r.data.mulai.nama}` : AKT[r.akt].nama);
// Nama aktivitas yang ditautkan ke sounding, mis. "Discharge" (dari aktNama "Discharge ∙ 27 Des 21.57"). Kosong bila tidak ditautkan.
const aktSdg = r => (r.data.aktNama || '').split(' ∙ ')[0];
const titleOf = r => (r.type === 'offboard' ? `Exit clearance ∙ ${obSt(r)[1].toLowerCase()}` : r.type === 'rutin' ? `Patroli ${SLOTS[r.data.key].label}` : r.type === 'aktivitas' ? `${aktNama(r)}${akhirAkt(r) ? '' : ' ∙ berjalan'}` : r.type === 'sounding' ? `Sounding${aktSdg(r) ? ' ' + aktSdg(r) : ''} ∙ ${r.data.tahap}` : r.type === 'dokumen' ? `${r.data.jenis}${r.data.no ? ' ∙ ' + r.data.no : ''}` : `Letter of Protest${r.data.no ? ' ∙ ' + r.data.no : ''}`);
const iconOf = r => (r.type === 'offboard' ? 'logout' : r.type === 'rutin' ? 'shield' : r.type === 'aktivitas' ? AKT[r.akt].ic : r.type === 'sounding' ? 'ruler' : r.type === 'dokumen' ? 'doc' : 'lop');
const temuanOf = r => (r.type === 'rutin' ? r.data.titik.reduce((n, t) => n + (temuanTitik(t).length || (t.status === 'temuan' ? 1 : 0)), 0) : r.type === 'aktivitas' && r.data.selesai?.kejadian === 'ya' ? 1 : 0);
const mine = () => R.filter(r => r.kapalId === me.kapal);
const openTamu = () => mine().filter(r => r.type === 'aktivitas' && r.akt === 'tamu' && !akhirAkt(r));
// Security level ISPS (1 normal, 2 meningkat, 3 khusus) — diisi ulang dari laporan rutin terakhir kapal ini.
// Kapasitas KL yang diketik: "30.000" atau "30000" = 30000; koma desimal "2500,5" = 2500.5.
const angkaKapasitas = v => { const t = String(v ?? '').trim().replace(/[.\s]/g, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? +t : NaN; };
// Jenis/kapasitas muatan dari patroli petugas disimpan ke Data kapal (isian petugas menggantikan isian supervisor). Di server
// trigger laporan_muatan_kapal yang menyimpannya; di HP ini langsung diperbarui supaya Laporan Voyage memakainya.
function muatanKeDataKapal(h) {
  const k = KAPAL.find(x => x.id === me?.kapal); if (!k || (!h.muatan && !h.kapasitasKl)) return;
  if (h.muatan) k.muatan = h.muatan;
  if (h.kapasitasKl) k.kapasitasKl = +h.kapasitasKl;
  k.muatanOleh = namaP(me); k.muatanAt = new Date().toISOString();
  LS.diam = true; try { LS.set('kapal', KAPAL); } finally { LS.diam = false; }
}
const lastSecLevel = () => mine().filter(r => r.type === 'rutin' && r.data.header.seclevel).sort(byCreated)[0]?.data.header.seclevel || '';
// Data voyage di langkah Kondisi patroli (untuk Laporan Voyage): nomor voyage, jumlah crew, nama kapten, port asal, port tujuan,
// jenis muatan, kapasitas muatan (KL). Terisi dari patroli terakhir kapal ini (siapa pun petugasnya), tiap isian dari laporan
// terakhir yang mengisinya; jenis/kapasitas muatan yang belum pernah diisi petugas diambil dari Data kapal (isian supervisor).
const VOY_H = ['voyage', 'crew', 'kapten', 'asal', 'tujuan', 'muatan', 'kapasitasKl'];
const lastVoy = () => {
  const rs = mine().filter(r => r.type === 'rutin').sort(byCreated), o = Object.fromEntries(VOY_H.map(k => [k, String(rs.find(r => String(r.data.header?.[k] ?? '').trim())?.data.header[k] ?? '')]));
  // Nomor voyage yang diganti petugas di form Loading/Discharge berlaku juga untuk patroli berikutnya (tidak diisi dua kali).
  const pat = rs.find(r => String(r.data.header?.voyage ?? '').trim()), akt = voyAktTerbaru();
  if (akt && (!pat || akt.data.mulai.at > pat.createdAt)) o.voyage = akt.data.mulai.voyage.trim();
  const k = KAPAL.find(x => x.id === me?.kapal);
  if (!o.muatan) o.muatan = k?.muatan || '';
  if (!o.kapasitasKl) o.kapasitasKl = k?.kapasitasKl ? String(k.kapasitasKl) : '';
  return o;
};
// Loading/Discharge terbaru kapal ini yang mencatat nomor voyage.
const voyAktTerbaru = () => mine().filter(r => r.type === 'aktivitas' && String(r.data.mulai?.voyage ?? '').trim()).sort(byMulai)[0] || null;
// Nomor voyage yang sedang berlaku: draf patroli di HP ini bila ada, lalu laporan patroli terakhir.
const voyageSekarang = () => (me && LS.get(draftKey())?.h?.voyage?.trim()) || lastVoy().voyage;
// Baris data voyage di detail laporan patroli (laporan lama tanpa data voyage: tidak tampil).
const voyKv = h => (h?.voyage ? `<dt>Nomor voyage</dt><dd>${esc(h.voyage)}</dd>${h.crew ? `<dt>Crew on board</dt><dd>${esc(h.crew)} orang</dd>` : ''}${h.kapten ? `<dt>Kapten kapal</dt><dd>${esc(h.kapten)}</dd>` : ''}${h.asal ? `<dt>Port asal</dt><dd>${esc(h.asal)}</dd>` : ''}${h.tujuan ? `<dt>Port tujuan</dt><dd>${esc(h.tujuan)}</dd>` : ''}${h.muatan || h.kapasitasKl ? `<dt>Muatan</dt><dd>${esc([h.muatan, angkaKapasitas(h.kapasitasKl) > 0 ? teksKL(angkaKapasitas(h.kapasitasKl)) : ''].filter(Boolean).join(' · '))}</dd>` : ''}` : '');
const secPill = l => (l ? `<span class="pill ${l === '3' ? 'bad' : l === '2' ? 'warn' : 'ok'}">Security Level ${esc(l)}</span>` : '');
const lastLokasi = () => { const r = mine().sort(byCreated).find(x => x.type === 'rutin' || x.type === 'aktivitas'); return r ? (r.type === 'rutin' ? r.data.header.lokasi : r.data.mulai.lokasi) : ''; };
const fmtVal = v => (Array.isArray(v) ? v.join(', ') : v === 'ya' ? 'Ya' : v === 'tidak' ? 'Tidak' : v);
// det = awal tautan detail laporan: #/detail/ di HP petugas, #/armada/<kapal>/detail/ untuk supervisor.
function itemRow(r, det = '#/detail/') {
  const t = temuanOf(r), late = r.type === 'rutin' && r.data.terlambat;
  return `<a class="row" href="${det}${r.id}"><span class="ri">${ic(iconOf(r))}</span><span class="rt"><b>${esc(titleOf(r))}</b><small>${hm(r.createdAt)} ∙ ${esc(r.petugasNama)}</small></span><span class="pills">${t ? `<span class="pill bad">${t} temuan</span>` : ''}${r.type === 'rutin' && (korN(r) || late) ? `<span class="pill ${clsLapor(r)}">${stLapor(r)}</span>` : ''}${r.sync === 'antri' ? `<span class="pill" title="Menunggu sinyal">${ic('up', 14)}Antre</span>` : ''}</span></a>`;
}
// Supervisor (c.ro): tanpa tombol Selesaikan; kartu membuka detail aktivitasnya.
const runCard = (r, c) => {
  const isi = `<span class="ri">${ic(AKT[r.akt].ic)}</span><span class="rt"><b>${esc(aktNama(r))}</b><small>Sejak ${hm(r.data.mulai.at)} ∙ ${dur(Date.now() - new Date(r.data.mulai.at))} ∙ ${esc(r.data.mulai.lokasi)}</small></span>`;
  return c?.ro || AKT_KONDISI.includes(r.akt) ? `<a class="card" href="${c?.det || '#/detail/'}${r.id}">${isi}<span class="pill open">Berlangsung</span>${ic('chev', 18)}</a>` : `<div class="card">${isi}<a class="btn sm" href="#/selesai/${r.id}">Selesaikan</a></div>`;
};

/* ---------- Tampilan: pilih nama ---------- */
// Dropdown nama yang bisa dicari (combobox). Pilih nama → kapal tampil → Masuk.
let optIdx = -1;
// Hanya nama yang diawali huruf yang diketik (ketik "D" → nama berawalan D). Kosong = belum tampil apa-apa.
// Cocok bila nama diawali huruf yang diketik (atau nama lengkap dengan pangkat, mis. "Kopka Mar Ha").
const optQ = () => { const picked = PETUGAS.find(p => p.id === pickId); return (picked && Q === namaP(picked) ? '' : Q).trim().toLowerCase(); };
const optList = () => { const q = optQ(); return q ? PETUGAS.filter(p => p.nama.toLowerCase().startsWith(q) || namaP(p).toLowerCase().startsWith(q)).sort((a, b) => a.nama.localeCompare(b.nama, 'id')) : []; };
function renderOpts() {
  const ul = $('#opts'); if (!ul) return;
  const list = optList(), q = optQ();
  ul.innerHTML = list.length ? list.map((p, i) => `<li role="option" id="opt-${p.id}" data-pid="${p.id}" aria-selected="${p.id === pickId}"${i === optIdx ? ' data-active' : ''}><span class="av">${esc(initials(p.nama))}</span><span class="pn"><b>${p.pangkat ? `<span class="pkt">${esc(p.pangkat)}</span> ` : ''}${p.nama.toLowerCase().startsWith(q) ? `<u>${esc(p.nama.slice(0, q.length))}</u>${esc(p.nama.slice(q.length))}` : esc(p.nama)}</b><small>${esc(shipName(kapalOf(p.id) || p.kapal) || 'Off duty')}</small></span>${p.id === pickId ? ic('check', 18) : ''}</li>`).join('')
    : `<li class="empty">${q ? `Tidak ada nama berawalan "${esc(Q.trim())}". Hubungi admin untuk didaftarkan.` : 'Ketik huruf awal nama Anda.'}</li>`;
  $('#q').setAttribute('aria-activedescendant', list[optIdx] ? 'opt-' + list[optIdx].id : '');
  ul.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' });
}
function openOpts(open) {
  const c = $('#combo'), ul = $('#opts'); if (!c) return;
  c.toggleAttribute('data-open', open); ul.hidden = !open; $('#q').setAttribute('aria-expanded', open);
  if (open) { optIdx = -1; renderOpts(); }
}
function choose(id) {
  pickId = id; const p = PETUGAS.find(x => x.id === id); Q = namaP(p); $('#q').value = Q;
  nrpErr = ''; openOpts(false); $('#assign').innerHTML = assignBox(); $('#nrp')?.focus();
}
// Lapis kedua login: setelah memilih nama, petugas mengetik NRP-nya dan sistem mencocokkannya dengan data petugas.
// Huruf besar/kecil, spasi, dan tanda hubung diabaikan (ptg001 = PTG-001). 5 kali salah → dikunci 60 detik di HP ini.
let nrpErr = '';
const normNrp = v => String(v || '').toUpperCase().replace(/[^0-9A-Z]/g, '');
const nrpLockLeft = () => Math.max(0, Math.ceil((LS.get('nrpLock', 0) - Date.now()) / 1000));
function cekNrp(p) {
  const left = nrpLockLeft();
  if (left) { nrpErr = `Terlalu banyak percobaan. Coba lagi dalam ${left} detik.`; return false; }
  const v = $('#nrp')?.value || '';
  if (!normNrp(v)) { nrpErr = 'NRP belum diisi.'; return false; }
  if (p.nip && normNrp(v) === normNrp(p.nip)) { LS.del('nrpSalah'); nrpErr = ''; return true; }
  const n = LS.get('nrpSalah', 0) + 1;
  if (n >= 5) { LS.set('nrpLock', Date.now() + 60000); LS.del('nrpSalah'); nrpErr = 'NRP salah 5 kali. Coba lagi dalam 60 detik.'; }
  else { LS.set('nrpSalah', n); nrpErr = `NRP tidak cocok dengan ${namaP(p)}. Sisa ${5 - n} percobaan.`; }
  return false;
}
const assignBox = () => {
  const p = PETUGAS.find(x => x.id === pickId), kid = p && kapalOf(p.id), k = kid && KAPAL.find(x => x.id === kid);
  return `${k ? `<div class="assign"><span class="ri">${ic('anchor')}</span><div><small>Kapal tempat tugas</small><b>${esc(k.nama)}</b><small>${esc(k.jenis)}</small></div></div>
<label class="lbl" for="nrp">NRP (password) <b class="req">*</b></label>
<div class="pw-f">${ic('lock')}<input id="nrp" type="password" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go"${CLOUD ? ' inputmode="numeric"' : ''} placeholder="Masukkan NRP Anda" aria-describedby="nrp-h"${nrpErr ? ' aria-invalid="true"' : ''}><button type="button" class="caret" data-act="pwShow" aria-label="Tampilkan NRP">${ic('eye')}</button></div>
${nrpErr ? `<p class="pw-err" id="nrp-h" role="alert">${ic('alert', 16)}${esc(nrpErr)}</p>` : '<small class="note-s nrp-h" id="nrp-h">NRP Anda adalah password untuk masuk.</small>'}` : p ? `<div class="callout warn">${esc(p.nama)} sedang off duty bulan ini, jadi belum bisa masuk. Hubungi supervisor untuk penugasan kapal.</div>` : ''}
<button type="button" class="btn primary big" data-act="masuk"${k ? '' : ' disabled'}><span>Masuk</span>${ic('chev')}</button>`;
};
const vPilih = () => ({
  nav: false, top: '',
  body: `<section class="hero login"><div class="brand"><img class="logo" src="logo.svg" alt="" width="44" height="44">SmartPatrol OPR<button type="button" class="ib" data-act="theme" style="margin-left:auto" aria-label="Ganti tema">${ic(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}</button></div>${shipSVG({}, null, { bare: 1 })}<h1>Pengamanan kapal operasional</h1><p>Patroli rutin, aktivitas kapal, dan dokumen pendukung langsung dari atas kapal.</p></section>
<section class="login-card">
<label class="lbl" for="q">Nama petugas</label>
<div class="combo" id="combo">
<div class="combo-f">${ic('user')}<input id="q" role="combobox" aria-expanded="false" aria-controls="opts" aria-autocomplete="list" placeholder="Ketik huruf awal nama Anda" autocomplete="off" value="${esc(Q)}"><button type="button" class="caret" data-act="toggleOpts" tabindex="-1" aria-label="Tampilkan daftar nama">${ic('chevd')}</button></div>
<ul id="opts" class="opts" role="listbox" aria-label="Daftar petugas" hidden></ul>
</div>
${CLOUD ? (PETUGAS.length ? '' : `<small class="note-s">${esc(awanErr || 'Daftar petugas belum termuat. Pastikan ada sinyal; daftar dimuat otomatis.')}</small>`) : '<small class="note-s">Nama petugas dan kapal di daftar ini adalah contoh.</small>'}
<div id="assign">${assignBox()}</div>
</section>
<p class="foot"><a href="#/dashboard">${ic('grid', 18)} Masuk sebagai supervisor</a></p>`,
});

/* ---------- Tampilan: beranda ---------- */
// Status bagian-bagian patroli dari draf yang tersimpan (fungsi validasi membaca F, jadi F dipinjam sebentar).
const withF = (f, fn) => { const keep = F; F = f; try { return fn(); } finally { F = keep; } };
let homeShift = null; // shift yang dipilih di beranda; kosong = shift yang sedang berjalan
// Status laporan patroli terkirim, sama di semua tampilan dan PDF: Selesai yang dikoreksi = "Selesai - dikoreksi";
// Terlambat yang dikoreksi = "Dikoreksi" saja.
const korN = r => r?.data?.koreksi?.length || 0;
const stLapor = r => (korN(r) ? (r.data.terlambat ? 'Dikoreksi' : 'Selesai - dikoreksi') : r.data.terlambat ? 'Terlambat' : 'Selesai');
const clsLapor = r => (r.data.terlambat ? 'warn' : 'ok');
const sudahLapor = (key, tanggal, reps = mine()) => reps.find(r => r.type === 'rutin' && r.data.tanggal === tanggal && r.data.key === key);
// ro = tampilan supervisor (hanya lihat): { det: awal tautan detail, jalan: status checkpoint patroli yang belum dikirim }.
function patrolList(key, tanggal, rep, now, ro = null) {
  const x = slotInfo(key, tanggal), names = ['Kondisi', ...TITIK.map(T => T.nama), 'Ringkasan'];
  const row = (s, cls, mark, sub, href, nm = names[s]) => `<${href ? `a href="${href}"` : 'div'} class="row pr ${cls}"><i class="pi">${mark}</i><span class="rt"><b>${esc(nm)}</b><small>${sub}</small></span>${href ? ic('chev', 18) : ''}</${href ? 'a' : 'div'}>`;
  const ok = ic('check', 18), warn = ic('alert', 18);
  if (rep) {
    const h = rep.data.header, det = `${ro?.det || '#/detail/'}${rep.id}`;
    return row(0, 'ok', ok, `${[h.kondisi, h.lokasi].filter(Boolean).map(esc).join(' ∙ ')}${h.seclevel ? ` ∙ Security Level ${esc(h.seclevel)}` : ''}`, det)
      + rep.data.titik.map((t, i) => { const n = temuanTitik(t).length || (t.status === 'temuan' ? 1 : 0); return row(i + 1, n ? 'temuan' : 'aman', n ? warn : ok, n ? `${n} temuan` : 'Aman, semua butir sesuai', det, t.nama); }).join('')
      + row(names.length - 1, 'ok', ok, `${korN(rep) ? `${stLapor(rep)} ∙ terkirim` : 'Terkirim'} ${hm(rep.createdAt)}${rep.data.terlambat && !korN(rep) ? ' ∙ terlambat' : ''}`, det);
  }
  const icon = s => (s && s <= NT() ? s : s ? ic('doc', 16) : ic('pin', 16));
  if (now < x.start) return names.map((_, s) => row(s, 'off', icon(s), `Dibuka pukul ${pad(x.start.getHours())}.00`)).join('');
  // Shift terlewat tanpa laporan: isian yang sempat disimpan tetap bisa dibuka, tetapi hanya untuk dilihat.
  const lewat = now >= x.end;
  // Supervisor: isi draf tidak terlihat, hanya status tiap checkpoint dari HP petugas. Baris tidak bisa diketuk.
  if (ro) {
    const jl = ro.jalan;
    return names.map((_, s) => {
      if (s === 0) return row(0, lewat ? 'off' : '', ic(lewat ? 'lock' : 'pin', 16), lewat ? (jl ? 'Sempat diisi, laporan tidak dikirim' : 'Tidak diisi') : jl ? 'Patroli sedang diisi petugas' : 'Petugas belum mulai patroli');
      if (s === NT() + 1) return row(s, lewat ? 'off' : '', ic(lewat ? 'lock' : 'doc', 16), lewat ? 'Laporan tidak dikirim' : 'Menunggu petugas mengirim laporan');
      const st = jl?.[TITIK[s - 1].key];
      return st === 'temuan' ? row(s, 'temuan', warn, 'Ada temuan ∙ belum dikirim') : st === 'aman' ? row(s, 'aman', ok, 'Aman ∙ belum dikirim')
        : row(s, lewat ? 'off' : '', s, lewat ? 'Tidak diperiksa' : 'Belum diperiksa');
    }).join('');
  }
  const d = (lewat ? draftLama : draftFor)(key, tanggal) || withF(null, () => newRutin(key, tanggal));
  return withF(d, () => names.map((_, s) => {
    const href = lewat ? `#/lihat/${key}/${tanggal}/${s}` : `#/rutin/${key}/${s}`;
    if (s === 0) { const st = stepState(0, d); return row(0, st, st === 'ok' ? ok : ic(lewat ? 'lock' : 'pin', 16), st === 'ok' ? `${[d.h.kondisi, d.h.lokasi].filter(Boolean).map(esc).join(' ∙ ')} ∙ Security Level ${esc(d.h.seclevel)}` : st ? 'Belum lengkap' : lewat ? 'Tidak diisi' : 'Lokasi, cuaca, security level', href); }
    if (s === NT() + 1) { const all = names.slice(0, -1).every((_, n) => !errRutin(n).length); return row(s, lewat ? 'off' : all ? 'isi' : '', ic(lewat ? 'lock' : 'doc', 16), lewat ? 'Tidak dikirim. Lihat ringkasan isian' : all ? 'Semua lengkap. Periksa lalu kirim laporan' : 'Periksa dan kirim laporan', href); }
    const i = s - 1, st = stepState(s, d), tem = noItems(i, d).length, done = st === 'aman' || st === 'temuan';
    return row(s, tem ? 'temuan' : st, tem ? warn : done ? ok : s, tem ? `${tem} temuan${done ? '' : ' ∙ belum lengkap'}` : done ? 'Aman, semua butir sesuai' : st === 'isi' ? 'Belum lengkap' : lewat ? 'Tidak diperiksa' : 'Belum diperiksa', href);
  }).join(''));
}
// Konteks tampilan kapal. Petugas: kapalnya sendiri. Supervisor: satu kapal yang dibuka dari dashboard, hanya lihat
// (ro: tanpa formulir, tombol isi/kirim/selesaikan; det/base: tautan laporan dan menu bawah tetap di #/armada/<kapal>).
const ctxPetugas = () => ({ k: kapal(), reps: mine(), ro: false, det: '#/detail/', base: '#' });
const ctxLihat = k => ({ k, reps: R.filter(r => r.kapalId === k.id), ro: true, det: `#/armada/${k.id}/detail/`, base: `#/armada/${k.id}` });
// Supervisor: status checkpoint patroli yang sedang diisi (belum dikirim) di satu kapal. null bila belum mulai.
// Mode server: tabel patroli_berjalan (dikirim HP petugas). Prototipe: draf yang tersimpan di HP ini.
function jalanOf(kid, key, tanggal) {
  if (CLOUD) return BERJALAN.find(b => b.kapal_id === kid && b.shift === key && b.tanggal === tanggal)?.status || null;
  for (const p of PETUGAS) for (const d of [LS.get('draft.' + p.id), LS.get('prev.draft.' + p.id)]) {
    const st = d?.kapal === kid && d.key === key && d.tanggal === tanggal ? statusDraf(d) : null;
    if (st) return st;
  }
  return null;
}
// Lokasi dan cuaca terakhir yang dilaporkan kapal ini (supervisor). HP petugas memakai GPS-nya sendiri (env).
function lokasiKapal(reps) {
  const r = reps.filter(x => x.type === 'rutin' || x.type === 'aktivitas').sort(byCreated)[0], h = r && (r.type === 'rutin' ? r.data.header : r.data.mulai);
  if (!h?.lokasi) return null;
  return { tempat: h.lokasi, cuaca: r.type === 'rutin' ? h.cuaca || h.wx?.cuaca : '', suhu: r.type === 'rutin' ? h.wx?.suhu : null, at: r.createdAt };
}
const petugasKapal = (kid, m = bulanKey()) => (tugasBulan(m)[kid] || []).map(id => PETUGAS.find(p => p.id === id)).filter(Boolean);
function vHome() {
  const c = ctxPetugas();
  return { title: c.k.nama, sub: `${namaP(me)} ∙ ${c.k.jenis}`, body: beranda(c) };
}
let lihatShift = { kid: null, tg: null, key: null }; // shift yang dipilih supervisor di beranda kapal (hanya lihat)
// c.tanggal (halaman Laporan): beranda kapal untuk tanggal itu. dm = tanggal lain dari tanggal shift berjalan.
// Kartu kondisi kapal di beranda: kondisi sekarang, lamanya, konfirmasi terakhir, dan tombol Masih / Ganti kondisi.
function kondisiKartu(reps, c) {
  const run = kondisiJalan(reps);
  if (!run) return `<section class="kd-card none">${ic('anchor', 22)}<div><small>Aktivitas kapal</small><b>Belum tercatat</b></div>${c.ro ? '' : aktifJaga(c.k) ? `<a class="btn sm primary" href="#/kondisi">Catat aktivitas</a>` : kunciBtn()}</section>`;
  // Baris keterangan = petugas yang mencatat pergantian ke kondisi ini.
  const A = AKT[run.akt], m = run.data.mulai, batas = lewatBatas(run);
  return `<section class="kd-card k-${run.akt}${batas ? ' warn' : ''}"><span class="htl-k big">${ic(A.ic, 22)}</span><div class="kd-ci"><small>Aktivitas kapal</small><b>${esc(aktNama(run))}</b><small>sejak ${tgl(m.at)} ${hm(m.at)} ∙ <b class="kd-dur">${lamaJalan(run)}</b></small>
<small class="kd-k">${ic(batas ? 'alert' : 'user', 14)} Dicatat oleh ${esc(m.petugasNama || run.petugasNama || '–')}${m.terlambatCatat ? ' ∙ dicatat terlambat' : ''}${batas ? ` ∙ melebihi ${BATAS_JAM[run.akt]} jam` : ''}</small></div>
${c.ro ? `<a class="btn sm ghost onband" href="${c.base}/aktivitas">History</a>` : aktifJaga(c.k) ? '<a class="btn sm onband2" href="#/kondisi">Ganti aktivitas</a>' : kunciBtn()}</section>`;
}
// Pengingat dokumen sounding: Loading/Discharge/Bunkering yang selesai dengan jawaban "Belum". Hilang saat petugas
// menekan Sudah (selesai.soundingSudah), atau bila laporan sounding untuk aktivitas itu sudah tersimpan. Terbaru di atas.
const sdgTunggu = reps => reps.filter(r => r.type === 'aktivitas' && SDG_AKT.includes(r.akt) && r.data.selesai?.sounding === 'Belum' && !r.data.selesai.soundingSudah)
  .filter(r => !reps.some(s => s.type === 'sounding' && s.data?.akt === r.id))
  .filter(r => !(KAPAL.find(k => k.id === r.kapalId)?.masaLalu || []).some(m => offAt(m) >= new Date(r.data.selesai.at))) // operasi masa jaga sebelumnya
  .sort((a, b) => b.data.selesai.at.localeCompare(a.data.selesai.at));
// Badge di bawah kartu Aktivitas kapal. Supervisor (c.ro): tanpa tombol.
function sdgBadge(reps, c) {
  return sdgTunggu(reps).map(r => {
    const x = r.data.selesai, A = AKT[r.akt];
    return `<section class="sdg" aria-label="Pengingat dokumen sounding ${esc(A.nama)}"${x.petugasNama ? ` title="Dicatat oleh ${esc(x.petugasNama)}"` : ''}><span class="sdg-i">${ic('ruler', 18)}</span>
<div class="sdg-t"><b>Tercatat selesai ${esc(A.nama)} <span class="sdg-w">${tgl(x.at)} ${hm(x.at)}</span></b><small>${c.ro ? 'Petugas menjawab: dokumen sounding belum ada' : 'Sudah ada dokumen sounding?'}</small></div>
${c.ro || !aktifJaga(c.k) ? '' : `<button type="button" class="btn sm sdg-b" data-act="sdgSudah" data-id="${esc(r.id)}">Sudah${ic('chev', 16)}</button>`}</section>`;
  }).join('');
}
const sdgPill = r => `<span class="pill sdgp" title="Tercatat selesai ${esc(AKT[r.akt].nama)} ${tgl(r.data.selesai.at)} ${hm(r.data.selesai.at)}; dokumen sounding belum ada">${ic('ruler', 14)}Sounding ${esc(AKT[r.akt].nama)} belum</span>`;
// Buka halaman Laporan sounding untuk aktivitas r (tahap Sesudah). Isian sounding yang sedang dikerjakan tidak dibuang.
function bukaSounding(r, back) {
  if (F?.kind !== 'sounding') F = { kind: 'sounding', d: { akt: '', tahap: '', saksi: [], rows: [{ n: '', v: '', s: '', foto: [] }], dok: [] } };
  F.d.akt = r.id; F.d.tahap ||= 'Sesudah'; F.back = back; F.err = null;
  go('#/sounding');
}
function beranda(c) {
  const { k, reps, ro } = c, now = new Date(), sn = slotNow(now), dm = !!c.tanggal && c.tanggal !== sn.tanggal;
  const s = dm ? { tanggal: c.tanggal, key: 'pagi' } : sn, hari = dm ? c.tanggal : ymd(now);
  const rutinOf = key => sudahLapor(key, s.tanggal, reps);
  const pilih = ro ? (lihatShift.kid === k.id && lihatShift.tg === s.tanggal ? lihatShift.key : null) : homeShift;
  const sel = SLOTS[pilih] ? pilih : s.key, si = slotInfo(sel, s.tanggal), cur = rutinOf(sel);
  const lewat = !cur && now >= si.end, dr = !cur && !ro && (lewat ? draftLama : draftFor)(sel, s.tanggal), jl = !cur && ro ? jalanOf(k.id, sel, s.tanggal) : null;
  const states = cur ? Object.fromEntries(cur.data.titik.map(t => [t.key, t.status])) : dr ? Object.fromEntries(TITIK.map((T, i) => [T.key, statusTitik(i, dr)])) : jl || {};
  // Kartu shift = pemilih shift; daftar titik di bawahnya mengikuti shift yang dipilih.
  // Shift sebelum kapal onboard: "Belum onboard", bukan terlewat. Shift yang sedang berjalan saat kapal onboard: "Toleransi
  // onboard" (tidak wajib, tetap bisa diisi sampai shift selesai). kunci = HP petugas kapal yang belum onboard: titik patroli,
  // peta titik, dan tombol aktivitas terkunci sampai petugas menekan Mulai onboard.
  const kunci = !ro && !k.mulaiJaga, bebas = (x, rep) => !rep && !tolShift(k, x) && !wajibLap(k, x) && (ro || kunci || !!offAt(k) || now >= x.end);
  const slotCard = key => {
    const x = slotInfo(key, s.tanggal), rep = rutinOf(key); let st, cls;
    if (rep) { st = `${stLapor(rep)} ∙ ${hm(rep.createdAt)}`; cls = clsLapor(rep); }
    else if (tolShift(k, x)) { st = 'Toleransi onboard'; cls = 'tol'; }
    else if (bebas(x, rep)) { st = offTeks(k, x); cls = 'off'; }
    else if (now < x.start) { st = `Dibuka ${pad(x.start.getHours())}.00`; cls = ''; }
    else if (now < x.end) { st = `Dibuka ∙ sisa ${dur(x.end - now)}`; cls = 'open'; }
    else { st = 'Terlewat ∙ tidak dilaporkan'; cls = 'bad'; }
    return `<button type="button" class="slot ${cls}" data-act="${ro ? 'lihatShift' : 'pickShift'}" data-k="${key}"${ro ? ` data-kid="${esc(k.id)}" data-tg="${s.tanggal}"` : ''} aria-pressed="${key === sel}"><span class="sl">${x.label}</span><span class="sw">${win(x)}</span><span class="pill ${cls}">${esc(st)}</span></button>`;
  };
  const nT = cur ? cur.data.titik.length : NT();
  const doneN = cur ? nT : dr ? withF(dr, () => TITIK.filter((_, i) => !errRutin(i + 1).length).length) : jl ? TITIK.filter(T => jl[T.key] === 'aman' || jl[T.key] === 'temuan').length : 0;
  const tutup = ro ? 'Shift ini sudah terlewat dan laporannya tidak dikirim.' : 'Shift ini sudah terlewat. Ketuk titiknya untuk melihat isian yang sempat disimpan; isian tidak bisa diubah.';
  const offShift = bebas(si, cur), tolSel = !cur && tolShift(k, si);
  // Shift sebelum onboard, atau Toleransi onboard yang sudah selesai, tanpa isian apa pun: tiap titik tertulis "Belum onboard" /
  // "Toleransi onboard" (bukan Tidak diperiksa / terlewat), tidak bisa diketuk. Toleransi onboard yang masih berjalan tetap bisa diisi.
  const offKosong = (offShift || (tolSel && lewat)) && !kunci && ((!dr && !jl) || offSi(k, si));
  const baris = (cls, i, sub) => ['Kondisi', ...TITIK.map(T => T.nama), 'Ringkasan'].map(nm => `<div class="row pr ${cls}"><i class="pi">${ic(i, 16)}</i><span class="rt"><b>${esc(nm)}</b><small>${sub}</small></span></div>`).join('');
  const tolT = tolSel && `<b>Toleransi onboard</b>: kapal ${tolKet(k, si).replace('onboard', 'onboard pukul')}, di tengah ${si.label}, jadi patroli shift ini tidak wajib dan tidak dihitung tidak lapor. ${lewat ? 'Shift ini sudah selesai.' : ro ? 'Petugas tetap boleh mengisi dan mengirim laporannya.' : `Patroli tetap boleh diisi dan dikirim sampai ${hm(si.end)} (sisa ${dur(si.end - now)}).`}`;
  const cta = `<div class="pl-h"><h2 class="sec">Titik patroli ${si.label}</h2><span>${doneN}/${nT} titik</span></div>${tolSel ? `<p class="callout">${ic('anchor', 16)} ${tolT}</p>` : offShift && !kunci ? `<p class="callout">${ic('anchor', 16)} ${offSi(k, si) ? `Kapal offboard ${esc(tglJam(offPada(k, si)))}, jadi patroli shift ini tidak wajib` : 'Kapal belum onboard pada shift ini, jadi patrolinya tidak wajib'} dan tidak dihitung tidak lapor.</p>` : lewat ? `<p class="callout">${ic('lock', 16)} ${tutup}</p>` : ''}<div class="list plist">${kunci && !cur ? baris('kunci', 'lock', KUNCI_T) : offKosong ? baris('off', 'anchor', tolSel ? 'Toleransi onboard' : offTeks(k, si)) : patrolList(sel, s.tanggal, cur, now, ro ? { det: c.det, jalan: jl } : null)}</div>`;
  // Tanggal lain (dm): tidak ada "aktivitas berjalan"; aktivitas yang dimulai hari itu ikut di daftar laporan.
  const run = dm ? [] : reps.filter(r => r.type === 'aktivitas' && !akhirAkt(r) && !AKT_KONDISI.includes(r.akt)).sort(byMulai);
  const today = reps.filter(r => ymd(new Date(r.createdAt)) === hari), tem = today.reduce((n, r) => n + temuanOf(r), 0);
  // Ringkasan laporan selain patroli rutin (hari ini / tanggal yang dibuka), bukan tautan ke formulir.
  const isToday = at => ymd(new Date(at)) === hari, cnt = t => today.filter(r => r.type === t).length;
  const lain = reps.filter(r => r.type !== 'rutin' && r.type !== 'aktivitas' && isToday(r.createdAt)).sort((a, b) => (b.updatedAt || b.createdAt).localeCompare(a.updatedAt || a.createdAt));
  const sg = (n, l, i, hot) => `<div class="sg${hot && n ? ' hot' : ''}">${ic(i, 18)}<b>${n}</b><small>${l}</small></div>`;
  const maks = dm ? Infinity : 5, kapan = dm ? 'pada tanggal ini' : 'hari ini';
  const ringkas = `<div class="sumgrid g4">${sg(cnt('sounding'), 'laporan sounding', 'ruler')}${sg(cnt('lop'), 'Letter of Protest', 'lop', 1)}${sg(cnt('dokumen'), 'dokumen lain', 'doc')}${sg(tem, 'temuan', 'alert', 1)}</div>
${lain.length ? `<div class="list">${lain.slice(0, maks).map(r => itemRow(r, c.det)).join('')}</div>${lain.length > maks ? `<p class="meta"><a href="${c.base}/riwayat">Lihat ${lain.length - maks} laporan lainnya di Riwayat</a></p>` : ''}` : `<p class="empty">Belum ada sounding, LoP, atau dokumen lain ${kapan}.</p>`}`;
  // Petugas: lokasi & cuaca dari GPS HP. Supervisor: lokasi & cuaca terakhir yang dilaporkan kapal (sampai tanggal itu), plus petugas bulan itu.
  const akhir = dm && fromYmd(geserHari(hari, 1));
  const lok = ro ? lokasiKapal(dm ? reps.filter(r => new Date(r.createdAt) < akhir) : reps) : env && { tempat: env.tempat || `${env.lat}, ${env.lng}`, cuaca: env.wx?.cuaca, suhu: env.wx?.suhu };
  const lokP = lok ? `<p><span class="wxl">${ic('pin', 16)}${esc(lok.tempat)}</span>${lok.cuaca ? ` ∙ <span class="wxl">${ic(wxIcon(lok.cuaca), 16)}${esc(lok.cuaca)}${lok.suhu != null ? ` ${esc(lok.suhu)}°C` : ''}</span>` : ''}${lok.at ? ` ∙ dilaporkan ${dayLabel(lok.at) === 'Hari ini' ? '' : tgl(lok.at) + ' '}${hm(lok.at)}` : ''}</p>` : '';
  const pt = ro ? petugasKapal(k.id, hari.slice(0, 7)) : [];
  const ptP = ro ? `<p><span class="wxl">${ic('users', 16)}${pt.length ? esc(pt.map(namaP).join(', ')) : `Belum ada petugas ${dm ? 'di bulan itu' : 'bulan ini'}`}</span></p>${KAPAL.includes(k) ? onbBaris(k) : ''}` : '';
  return `<section class="hero"><h1>Patroli ${si.label}</h1><p>${tglPanjang(fromYmd(s.tanggal))} ∙ ${win(si)}</p>${ptP}${lokP}${shipSVG(states, null, !ro && !kunci && !offKosong && !cur && now >= si.start ? { nav: 1, shift: sel, lihat: lewat ? s.tanggal : '' } : {})}</section>
${c.bawahHero || ''}
${ro && !CLOUD && !reps.length && !c.tanggal && sudahOnboard(k) ? `<p class="callout" style="margin-top:16px">Prototipe: belum ada laporan kapal ini di perangkat ini. Status kapal ini di dashboard memakai data contoh.</p>` : ''}
${!ro && CLOUD && sesiPutus ? putusBanner() : ''}
${!ro && !k.mulaiJaga ? onbKartu() : ''}
${dm ? '' : obKartu(k, ro)}
${dm ? '' : (offAt(k) ? '' : kondisiKartu(reps, c)) + sdgBadge(reps, c)}
<div class="slots">${slotCard('pagi')}${slotCard('malam')}</div>
${cta}
${run.length ? `<h2 class="sec">Aktivitas berjalan</h2><div class="list">${run.map(r => runCard(r, c)).join('')}</div>` : ''}
<h2 class="sec">Ringkasan laporan lain ∙ ${dm ? esc(tgl(fromYmd(hari))) : 'hari ini'}</h2>
${ringkas}
${!ro && !dm && aktifJaga(k) ? obMulai(k) : ''}`;
}

/* ---------- Tampilan: patroli rutin ---------- */
const draftKey = () => 'draft.' + me.id;
// Dua slot draf: shift yang sedang berjalan + shift sebelumnya (supaya isian shift terlewat masih bisa dilihat).
const isDraft = (d, key, tanggal) => d && d.kind === 'rutin' && d.v === 2 && d.key === key && d.tanggal === tanggal && d.kapal === me.kapal;
function draftFor(key, tanggal) { const d = LS.get(draftKey()); return isDraft(d, key, tanggal) ? cocokkan(d) : null; }
function draftLama(key, tanggal) { const d = LS.get(draftKey()), p = LS.get('prev.' + draftKey()); return cocokkan(isDraft(d, key, tanggal) ? d : isDraft(p, key, tanggal) ? p : null); }
// Checkpoint bisa diubah supervisor: isian draf dicocokkan ke daftar checkpoint sekarang lewat key-nya.
const TITIK_V1 = ['anjungan', 'haluan', 'kanan', 'kiri', 'cctv']; // urutan draf lama (sebelum ada field tk)
function cocokkan(d) {
  if (!d) return d;
  const keys = TITIK.map(T => T.key), old = d.tk || TITIK_V1;
  if (old.join() === keys.join() && d.t.length === keys.length) return d;
  const by = Object.fromEntries(old.map((k, i) => [k, d.t[i]]).filter(([, t]) => t));
  const stepKey = d.step >= 1 && d.step <= old.length ? old[d.step - 1] : null;
  d.t = TITIK.map(T => { const t = by[T.key] || titikBaru(T); if (T.cctv && t.total === undefined) Object.assign(t, { total: '', menyala: '' }); return t; });
  d.tk = keys;
  d.step = stepKey ? (keys.includes(stepKey) ? keys.indexOf(stepKey) + 1 : 0) : d.step > old.length ? keys.length + 1 : 0;
  return d;
}
const titikBaru = T => ({ ...(T.cctv ? { total: LS.get('cctv.' + me.kapal, ''), menyala: '' } : {}), items: {}, lain: '', foto: [], catatan: '', tm: {} });
function saveDraft() {
  if (F?.kind === 'koreksi') { try { LS.set(korKey(), F); } catch { /* kuota penuh */ } return; }
  if (F?.kind !== 'rutin') return;
  const old = LS.get(draftKey());
  try {
    if (old && (old.key !== F.key || old.tanggal !== F.tanggal)) { try { LS.set('prev.' + draftKey(), old); } catch { LS.del('prev.' + draftKey()); } }
    LS.set(draftKey(), F);
  } catch { /* kuota penuh: draf tidak tersimpan */ }
  laporBerjalan(F);
}
let dtimer; const saveDraftSoon = () => { clearTimeout(dtimer); dtimer = setTimeout(saveDraft, 400); };
const newRutin = (key, tanggal) => ({
  kind: 'rutin', v: 2, kapal: me.kapal, key, tanggal, step: 0, setuju: '',
  h: { kondisi: K_LABEL[kondisiJalan(mine())?.akt] || '', lokasi: '', cuaca: '', seclevel: lastSecLevel(), ...lastVoy() },
  tk: TITIK.map(T => T.key), t: TITIK.map(titikBaru), voyAsal: lastVoy(),
});
const itemsOf = (T, f = F) => T.items.filter(it => !it[2] || (it[2] === 's' ? K_SANDAR.includes(f.h.kondisi) : f.key === 'malam'));
// Butir yang tidak sesuai (+ "temuan lain") → masing-masing punya blok 5W 1H sendiri.
const noItems = (i, f = F) => [...itemsOf(TITIK[i], f).filter(([k]) => f.t[i].items[k] === 'tidak'), ...(f.t[i].lain === 'ya' ? [['lain', 'Temuan lain di titik ini']] : [])];
function statusTitik(i, f = F) {
  const T = TITIK[i], t = f.t[i];
  if (noItems(i, f).length) return 'temuan';
  if (T.cctv && (t.total === '' || t.menyala === '')) return 'belum';
  return itemsOf(T, f).every(([k]) => t.items[k] === 'ya') ? 'aman' : 'belum';
}
// Status tiap bagian untuk tab: 'ok' (kondisi lengkap), 'aman'/'temuan' (titik lengkap), 'isi' (sudah diisi sebagian), '' (belum).
function stepState(s, f = F) {
  if (s === 0) return errRutin(0).length ? (f.h.cuaca ? 'isi' : '') : 'ok';
  if (s > NT()) return '';
  if (!errRutin(s).length) return statusTitik(s - 1, f);
  const t = f.t[s - 1]; return Object.keys(t.items).length || t.foto.length || t.lain ? 'isi' : '';
}
const allStates = () => Object.fromEntries(TITIK.map((T, i) => [T.key, statusTitik(i)]));
const whereOf = i => ({ txt: `${TITIK[i].nama}, ${kapal().nama}`, sub: [F.h.lokasi, posTxt(posisi())].filter(Boolean).join(' ∙ ') });
function errRutin(st) {
  const e = [];
  if (st === 0) {
    if (!F.h.lokasi.trim()) e.push('Lokasi');
    if (!F.h.cuaca) e.push('Cuaca');
    if (!F.h.seclevel) e.push('Security level');
    if (F.kind !== 'koreksi') { const run = kondisiJalan(mine());
      if (run && !F.h.masih) e.push(`Apakah aktivitas masih ${AKT[run.akt].nama}?`);
      if (!run || F.h.masih === 'Tidak') e.push(...errKondisi(F.h.ganti || {})); }
    if (!String(F.h.voyage || '').trim()) e.push('Nomor voyage');
    if (!(Number.isInteger(num(F.h.crew)) && num(F.h.crew) > 0)) e.push('Crew on board (jumlah orang)');
    if (!String(F.h.kapten || '').trim()) e.push('Nama kapten kapal');
    if (!String(F.h.asal || '').trim()) e.push('Port asal');
    if (!String(F.h.tujuan || '').trim()) e.push('Port tujuan');
    if (!String(F.h.muatan || '').trim()) e.push('Jenis muatan');
    if (!String(F.h.kapasitasKl || '').trim()) e.push('Kapasitas muatan (KL)');
    else if (!(angkaKapasitas(F.h.kapasitasKl) > 0)) e.push('Kapasitas muatan harus angka KL, mis. 30000');
  } else if (st <= NT()) {
    const i = st - 1, T = TITIK[i], t = F.t[i];
    if (T.cctv) {
      if (!(num(t.total) > 0)) e.push('Jumlah kamera total');
      if (t.menyala === '' || num(t.menyala) < 0 || num(t.menyala) > num(t.total)) e.push('Kamera menyala (0 sampai jumlah total)');
      else if (num(t.menyala) < num(t.total) && t.items.nyala === 'ya') e.push('Ada kamera mati: butir "Semua kamera menyala" harus Tidak');
    }
    if (itemsOf(T).some(([k]) => !t.items[k])) e.push('Semua butir daftar periksa');
    if (!t.foto.length) e.push('Minimal 1 foto');
    noItems(i).forEach(([k, l]) => e.push(...errW5(t.tm[k], l)));
  } else if (F.kind === 'koreksi') e.push(...errKorMulai());
  else if (F.setuju !== 'ya') e.push('Centang pernyataan bahwa laporan benar');
  return e;
}
// Kondisi kapal di langkah pertama patroli. Sama dengan kondisi berjalan: cukup dipilih.
// Berbeda: isi formulir selesai kondisi lama (bila ada) lalu formulir mulai kondisi baru, sama dengan formulir aktivitas.
const whereKondisi = r => ({ txt: `${aktNama(r)}, ${kapal().nama}${r.data.mulai.lokasi ? ` ∙ ${r.data.mulai.lokasi}` : ''}`, sub: posTxt(posisi()) });
const lamaJalan = r => durHari(Date.now() - new Date(r.data.mulai.at));
// Formulir pergantian kondisi, dipakai di langkah Kondisi patroli (o = F.h, p = 'h') dan di halaman Ganti kondisi (o = F.d, p = 'd').
// o.kondisi = label kondisi baru, o.akm[akt] = isian mulai kondisi baru, o.aks = isian selesai kondisi lama.
function kondisiForm(o, p) {
  const a = K_AKT[o.kondisi]; if (!a) return '';
  const run = kondisiJalan(mine()), A = AKT[a];
  if (run && run.akt === a) return `<div class="kd-run">${ic(A.ic, 20)}<div><b>${esc(A.nama)} masih berlangsung</b><small>Sejak ${tgl(run.data.mulai.at)} ${hm(run.data.mulai.at)} ∙ ${lamaJalan(run)}${run.data.mulai.lokasi ? ` ∙ ${esc(run.data.mulai.lokasi)}` : ''}</small></div></div>`;
  // Nomor voyage di Loading/Discharge terisi dari data voyage patroli (langkah Kondisi); petugas tetap bisa mengubahnya.
  const m = (o.akm ||= {})[a] ||= { foto: [], ...(A.m.some(f => f.k === 'voyage') ? { voyage: voyageSekarang() } : {}) }, x = o.aks ||= { foto: [], tm: {} }, mp = `${p}.akm.${a}`, xp = `${p}.aks`;
  let out = '';
  if (run) {
    const B = AKT[run.akt];
    out += `<section class="kd"><h3 class="kd-h">${ic(B.ic, 18)} Selesai: ${esc(aktNama(run))}<small>sejak ${tgl(run.data.mulai.at)} ${hm(run.data.mulai.at)} ∙ ${lamaJalan(run)}</small></h3>
${B.s.map(f => fspec(f, xp, x)).join('')}
${fld(`Foto saat ${B.nama} selesai`, photos(`${xp}.foto`, x.foto, 3, `${B.nama} ∙ selesai`), { req: fotoSWajib(B) })}
${fld(`Ada kejadian selama ${B.nama}?`, yn(`${xp}.kejadian`, x.kejadian), { req: 1 })}
${x.kejadian === 'ya' ? w5(`${xp}.tm`, x.tm, whereKondisi(run), { solo: 1, apaPh: 'Contoh: kebocoran kecil di flange manifold nomor 2' }) : ''}
${fld('Keterangan', ta(`${xp}.ket`, x.ket, 'Opsional'), { for: idOf(`${xp}.ket`) })}</section>`;
  }
  return out + `<section class="kd"><h3 class="kd-h">${ic(A.ic, 18)} Mulai: ${esc(A.nama)}</h3>
${jamField(mp, m, run ? `Jam ${AKT[run.akt].nama} selesai & ${A.nama} mulai` : (A.jamM || `Jam ${A.nama} mulai`))}
${m.jamEdit ? '' : '<small class="note-s kd-tip">Pergantian sudah terjadi lebih dari 30 menit lalu? Tekan Ubah dan isi jam sebenarnya; catatan ditandai "dicatat terlambat".</small>'}
${A.m.map(f => fspec(f, mp, m)).join('')}
${fld(A.fotoL || `Foto saat ${A.nama} mulai`, photos(`${mp}.foto`, m.foto, 3, `${A.nama} ∙ mulai`), { req: !A.fotoOpt })}
<small class="note-s">Lokasi ${esc(A.nama)} memakai isian Lokasi${p === 'h' ? ' di bawah' : ''}.</small></section>`;
}
function errKondisi(o) {
  const a = K_AKT[o.kondisi]; if (!a) return ['Aktivitas kapal'];
  const run = me ? kondisiJalan(mine()) : null; if (run && run.akt === a) return [];
  const A = AKT[a], m = o.akm?.[a] || {}, x = o.aks || {}, e = [];
  if (run) {
    const B = AKT[run.akt];
    e.push(...errSpec(B.s, x).map(t => `${B.nama} selesai: ${t}`), ...(fotoSWajib(B) && !x.foto?.length ? [`Foto saat ${B.nama} selesai`] : []),
      ...(x.kejadian ? [] : [`Ada kejadian selama ${B.nama}?`]), ...(x.kejadian === 'ya' ? errW5(x.tm, `Kejadian ${B.nama}`) : []));
  }
  e.push(...errJam(m), ...errSpec(A.m, m).map(t => `${A.nama}: ${t}`), ...(!A.fotoOpt && !m.foto?.length ? [`Foto saat ${A.nama} mulai`] : []));
  return e;
}
// Rekaman pergantian kondisi: kondisi lama diselesaikan dan kondisi baru dimulai pada jam yang sama.
// Jam lebih dari 30 menit sebelum waktu mencatat ditandai terlambatCatat (supervisor melihatnya di History).
const TELAT_CATAT = 30 * 60000;
function rekamKondisi(o, lokasi, patroliId) {
  const a = K_AKT[o.kondisi], run = kondisiJalan(mine()), pos = posisi();
  if (!a || (run && run.akt === a)) return { recs: [], aktId: run?.id };
  const m = o.akm?.[a] || { foto: [] }, j = resolveJam(m), telat = Date.now() - new Date(j.at) > TELAT_CATAT;
  if (run && new Date(j.at) < new Date(run.data.mulai.at)) return { err: `Jam pergantian lebih awal dari mulainya ${aktNama(run)} (${tgl(run.data.mulai.at)} ${hm(run.data.mulai.at)})` };
  const recs = [], now = new Date().toISOString();
  if (run) {
    const x = { ...strip(o.aks || {}), at: j.at, ...(j.edited ? { edited: true, alasan: j.alasan } : {}), ...(telat ? { terlambatCatat: now } : {}), petugasNama: namaP(me), gps: pos, keKondisi: a };
    if (x.kejadian === 'ya') { const w = whereKondisi(run); x.tm = { ...x.tm, butir: 'Kejadian selama aktivitas', dimana: (x.tm.dimana || '').trim(), tempat: w.txt, pos: x.tm.pos || pos }; } else delete x.tm;
    recs.push({ ...run, sync: 'antri', updatedAt: now, data: { ...run.data, selesai: x } });
  }
  const nb = base('aktivitas'); nb.akt = a; nb.createdAt = j.at;
  nb.data = { mulai: { ...strip(m), lokasi, ...j, ...(telat ? { terlambatCatat: now } : {}), petugasNama: namaP(me), ...(run ? { dariKondisi: run.akt } : {}) }, selesai: null, ...(patroliId ? { patroli: patroliId } : {}) };
  recs.push(nb);
  return { recs, aktId: nb.id };
}
// Konfirmasi "masih <kondisi>": waktu dan petugas terakhir yang memastikan kondisi kapal belum berganti.
const konfirmasiRec = (run, via) => ({ ...run, sync: 'antri', updatedAt: new Date().toISOString(), data: { ...run.data, konfirmasi: { at: new Date().toISOString(), petugasNama: namaP(me), via, n: (run.data.konfirmasi?.n || 0) + 1 } } });
// Aktivitas kapal di langkah Kondisi patroli: "Apakah aktivitas masih <aktivitas di Beranda>?". Tidak = isian ganti aktivitas,
// sama dengan Ganti aktivitas di Beranda (aktivitas lama selesai dan aktivitas baru mulai di jam yang sama, masuk timeline, badge
// aktivitas di Beranda ikut berganti). Belum ada aktivitas tercatat: langsung pilih aktivitas kapal sekarang.
const gantiBaru = () => ({ kondisi: '', akm: {}, aks: { foto: [], tm: {} } });
function aktPatroli(h) {
  const run = kondisiJalan(mine()), g = h.ganti ||= gantiBaru(), opts = KONDISI.map(x => x[0]).filter(l => !run || K_AKT[l] !== run.akt);
  const tanya = run ? fld(`Apakah aktivitas masih ${AKT[run.akt].nama}?`, chips('h.masih', ['Ya', 'Tidak'], h.masih), { req: 1, hint: `Tercatat di Beranda sejak ${tgl(run.data.mulai.at)} ${hm(run.data.mulai.at)} ∙ ${lamaJalan(run)}${run.data.mulai.lokasi ? ` ∙ ${run.data.mulai.lokasi}` : ''}.${h.masih === 'Tidak' ? ' Isi pergantiannya di bawah; aktivitas di Beranda ikut berganti.' : ''}` }) : '';
  const ganti = !run || h.masih === 'Tidak';
  return `<section class="kd akt-p"><h3 class="kd-h">${ic(run ? AKT[run.akt].ic : 'anchor', 18)} Aktivitas kapal${run ? '' : '<small>Belum tercatat di Beranda. Pilih aktivitas kapal sekarang.</small>'}</h3>
${tanya}${ganti ? `${fld(run ? 'Berganti menjadi' : 'Aktivitas kapal sekarang', chips('h.ganti.kondisi', opts, g.kondisi), { req: 1, hint: run && ['loading', 'discharge', 'bunker'].includes(run.akt) ? `Setelah ${AKT[run.akt].nama} biasanya Berlayar. Ganti bila berbeda.` : '' })}${kondisiForm(g, 'h.ganti')}` : ''}</section>`;
}
// Pergantian aktivitas dari langkah Kondisi dicatat langsung (saat bagian Kondisi disimpan atau laporan dikirim), memakai lokasi
// patroli. Setelah itu pertanyaan kembali menjadi "masih <aktivitas baru>?" = Ya. Hasil false bila jam pergantian tidak valid.
async function terapkanAktPatroli() {
  const h = F.h, run = kondisiJalan(mine());
  if ((run && h.masih !== 'Tidak') || !h.ganti?.kondisi) return true;
  const kd = rekamKondisi(h.ganti, String(h.lokasi || '').trim());
  if (kd.err) { showErr([kd.err]); return false; }
  for (const r of kd.recs) await save(r);
  const n = h.ganti.kondisi, sdg = kd.recs.find(r => r.data.selesai?.sounding === 'Sudah');
  h.masih = 'Ya'; h.ganti = gantiBaru(); LS.del('tundaCek'); saveDraft(); sync();
  toast(`${n} dicatat di aktivitas kapal.${sdg ? ` Isi laporan sounding ${AKT[sdg.akt].nama} lewat menu Dokumen setelah patroli.` : ''}`);
  return true;
}
function stepHeader(si, late) {
  const h = F.h;
  const auto = env?.wx && !h.cuacaManual && h.cuaca === env.wx.cuaca;
  return `<div class="mini">${shipSVG(allStates(), null, { sm: 1, nav: 1 })}</div><h2 class="st">Kondisi saat patroli</h2>${gpsChip()}
${late ? `<div class="callout warn">Waktu patroli ${si.label} (${win(si)}) sudah lewat. Laporan akan ditandai terlambat.</div>` : ''}
${envCard()}
${aktPatroli(F.h)}
${fld('Security level (ISPS)', `<div class="seclv">${[1, 2, 3].map(n => `<button type="button" class="chip lv${n}" data-chip="h.seclevel" data-val="${n}" aria-pressed="${h.seclevel === String(n)}"><b>${n}</b><span>${['Normal', 'Meningkat', 'Khusus'][n - 1]}</span></button>`).join('')}</div>`, { req: 1, hint: h.seclevel && h.seclevel === lastSecLevel() ? 'Terisi dari laporan sebelumnya. Ubah bila security level kapal sudah berganti.' : 'Sesuai yang ditetapkan Flag State / CSO untuk kapal saat ini.' })}
${fi('Lokasi', 'h.lokasi', h.lokasi, { req: 1, list: 'dl-pel', ph: h.kondisi === 'Berlayar' ? 'Nama perairan atau posisi' : 'Pelabuhan / terminal', hint: env?.tempat ? `Terisi otomatis dari ${env.src === 'gps' ? 'GPS' : 'perkiraan lokasi jaringan'}. Ganti dengan nama pelabuhan atau terminal bila perlu.` : '' })}${dl('dl-pel', PELABUHAN)}
${fld('Cuaca', chips('h.cuaca', ['Cerah', 'Berawan', 'Hujan', 'Badai'], h.cuaca), { req: 1, hint: auto ? 'Terisi otomatis dari Open-Meteo. Ubah bila berbeda dengan kondisi di lapangan.' : '' })}
${voyageFields(h)}`;
}
// Bagian Data voyage. Pengingat muncul di patroli pertama setelah Loading baru dimulai: mungkin voyage baru.
function voyageFields(h, o = {}) {
  const last = lastVoy(), run = kondisiJalan(mine()), lastRep = mine().filter(r => r.type === 'rutin').sort(byCreated)[0];
  const baru = !o.koreksi && run?.akt === 'loading' && (!lastRep || run.data.mulai.at > lastRep.createdAt);
  const dariLoading = baru && String(run.data.mulai.voyage ?? '').trim() && voyKey(run.data.mulai.voyage) !== voyKey(lastRep?.data.header?.voyage);
  const sama = k => !!h[k] && String(h[k]).trim() === last[k].trim();
  return `<section class="kd voy"><h3 class="kd-h">${ic('unberth', 18)} Data voyage<small>Untuk Laporan Voyage. Terisi dari patroli sebelumnya; ubah hanya bila berganti.</small></h3>
${dariLoading ? `<p class="callout">${ic('check', 16)} Nomor voyage ${esc(run.data.mulai.voyage.trim())} diambil dari Loading ${tgl(run.data.mulai.at)} ${hm(run.data.mulai.at)}. Periksa port asal dan port tujuan.</p>` : baru ? `<p class="callout warn">${ic('alert', 16)} Loading baru dimulai ${tgl(run.data.mulai.at)} ${hm(run.data.mulai.at)}. Apakah ini voyage baru? Periksa nomor voyage, port asal, dan port tujuan.</p>` : ''}
${fi('Nomor voyage', 'h.voyage', h.voyage, { req: 1, warn: 'Nomor voyage bisa diminta ke crew kapal', ph: 'Contoh: 042/XII', hint: sama('voyage') ? 'Sama dengan patroli sebelumnya. Ganti saat voyage baru dimulai.' : 'Laporan dengan nomor voyage yang sama dikelompokkan dalam satu Laporan Voyage.' })}
<div class="grid2">${fi('Crew on board', 'h.crew', h.crew, { req: 1, type: 'number', ph: 'Jumlah orang' })}${fi('Nama kapten kapal', 'h.kapten', h.kapten, { req: 1, ph: 'Nama nakhoda' })}</div>
<div class="grid2">${fi('Port asal', 'h.asal', h.asal, { req: 1, list: 'dl-pel', ph: 'Pelabuhan / terminal asal' })}${fi('Port tujuan', 'h.tujuan', h.tujuan, { req: 1, list: 'dl-pel', ph: 'Pelabuhan / terminal tujuan' })}</div>
<div class="grid2">${fi('Jenis muatan', 'h.muatan', h.muatan || '', { req: 1, list: 'dl-muatan', ph: 'Pilih atau ketik' })}${fi('Kapasitas muatan (KL)', 'h.kapasitasKl', h.kapasitasKl || '', { req: 1, im: 'decimal', ph: 'Contoh: 30000' })}</div>${dl('dl-muatan', MUATAN)}
<small class="note-s">Spesifikasi kapal. Isian ini disimpan ke Data kapal dan menggantikan isian supervisor.</small></section>`;
}
// nav: opsi denah; titik di denah bisa diketuk untuk pindah ke titik lain.
function stepTitik(i, nav = {}) {
  const T = TITIK[i], t = F.t[i], st = statusTitik(i), p = `t.${i}`, where = whereOf(i);
  let h = `<div class="mini">${shipSVG(allStates(), T.key, { sm: 1, nav: 1, ...nav })}</div><h2 class="st">${esc(T.nama)}</h2>${T.isps ? `<p class="isps">${ic('shield', 15)}${esc(T.isps)}</p>` : ''}${gpsChip()}`;
  if (T.cctv) h += `<div class="grid2">${fi('Jumlah kamera total', `${p}.total`, t.total, { req: 1, type: 'number', re: 1 })}${fi('Kamera menyala', `${p}.menyala`, t.menyala, { req: 1, type: 'number', re: 1 })}</div>`;
  const list = itemsOf(T);
  const filled = list.filter(([k]) => t.items[k]).length;
  h += `<div class="cl-h"><span class="lbl">Daftar periksa <b class="req">*</b></span><span class="clc${filled === list.length ? ' full' : ''}" aria-label="${filled} dari ${list.length} butir terisi">${filled}/${list.length} terisi</span></div>
<div class="cl">${list.map(([k, l]) => `<div class="item${t.items[k] === 'tidak' ? ' no' : ''}"><span>${esc(l)}</span>${yn(`${p}.items.${k}`, t.items[k], 'Sesuai', 'Tidak', 1)}</div>${t.items[k] === 'tidak' ? w5(`${p}.tm.${k}`, t.tm[k], where, k === 'nyala' ? { apaPh: 'Contoh: 2 dari 12 kamera mati, yaitu kamera gangway dan buritan' } : {}) : ''}`).join('')}</div>`;
  h += `<button type="button" class="check" data-chip="${p}.lain" data-val="ya" aria-pressed="${t.lain === 'ya'}"><i>${ic('check', 14)}</i>Ada temuan lain di titik ini</button>`;
  if (t.lain === 'ya') h += w5(`${p}.tm.lain`, t.tm.lain, where, { solo: 1 });
  h += `<div class="status ${st}">Status titik: <b>${st === 'temuan' ? `${noItems(i).length} temuan` : st === 'aman' ? 'Aman' : 'belum lengkap'}</b></div>`;
  h += fld(T.cctv ? 'Foto layar monitor' : 'Foto titik', photos(`${p}.foto`, t.foto, 3, T.nama), { req: 1, hint: 'Langsung dari kamera. Jam, kapal, dan koordinat dicetak otomatis di foto.' });
  h += fld('Catatan', ta(`${p}.catatan`, t.catatan, 'Opsional'), { for: idOf(`${p}.catatan`) });
  return h;
}
function stepRingkas(si, late) {
  const n = TITIK.filter((_, i) => statusTitik(i) === 'temuan').length;
  return `<h2 class="st">Ringkasan</h2>
<div class="sum">${shipSVG(allStates(), null, { nav: 1 })}</div>
<dl class="kv"><dt>Shift</dt><dd>${si.label} ∙ ${tgl(fromYmd(F.tanggal))}${late ? ' ∙ <span class="pill warn">Terlambat</span>' : ''}</dd><dt>Aktivitas kapal</dt><dd>${esc(F.h.kondisi) || '–'}</dd><dt>Lokasi</dt><dd>${esc(F.h.lokasi)}</dd><dt>Security level</dt><dd>${secPill(F.h.seclevel) || '–'}</dd><dt>Cuaca</dt><dd>${esc(F.h.cuaca)}</dd><dt>Petugas</dt><dd>${esc(namaP(me))}</dd></dl>
<ul class="tl">${TITIK.map((T, i) => { const s = stepState(i + 1); return `<li><button type="button" data-act="goto" data-s="${i + 1}"><span>${esc(T.nama)}</span><small>${F.t[i].foto.length} foto</small><span class="pill ${s === 'temuan' ? 'bad' : s === 'aman' ? 'ok' : ''}">${s === 'temuan' ? 'Temuan' : s === 'aman' ? 'Aman' : 'Belum lengkap'}</span>${ic('chev', 16)}</button></li>`; }).join('')}</ul>
${n ? `<div class="callout bad">${n} titik dengan temuan akan diteruskan ke supervisor.</div>` : ''}
<button type="button" class="check" data-chip="setuju" data-val="ya" aria-pressed="${F.setuju === 'ya'}"><i>${ic('check', 14)}</i>Saya menyatakan laporan ini benar dan sesuai kondisi di lapangan.</button>`;
}
function vRutin(key, step) {
  const s = slotNow();
  if (!SLOTS[key]) key = s.key;
  if (F?.kind === 'rutin') cocokkan(F);
  if (!F || F.kind !== 'rutin' || F.key !== key || F.tanggal !== s.tanggal) { F = draftFor(key, s.tanggal) || newRutin(key, s.tanggal); applyEnv(); }
  if (VOY_H.some(k => F.h[k] === undefined)) { const v = lastVoy(); VOY_H.forEach(k => { F.h[k] ??= v[k]; }); }
  { // Data voyage berubah setelah draf ini dibuka (rekan mengirim patroli, nomor voyage diganti di form Loading, supervisor
    // mengisi Data kapal): isian yang belum diubah petugas ikut nilai terbaru. voyAsal = nilai isian saat terisi otomatis.
    const v = lastVoy(), asal = F.voyAsal ||= Object.fromEntries(VOY_H.map(k => [k, String(F.h[k] ?? '')]));
    VOY_H.forEach(k => { if (String(F.h[k] ?? '') === String(asal[k] ?? '') && String(v[k] ?? '') !== String(asal[k] ?? '') && String(v[k] ?? '').trim()) { F.h[k] = v[k]; asal[k] = v[k]; } });
  }
  // Aktivitas kapal tidak diisi di patroli: selalu mengikuti yang tercatat di Beranda (menentukan butir khusus sandar).
  { const run = kondisiJalan(mine()); F.h.kondisi = run ? K_LABEL[run.akt] || aktNama(run) : ''; }
  // #/rutin/<shift>/<bagian> dari daftar titik di beranda: buka bagian itu, lalu rapikan alamatnya.
  if (step != null && stepOk(step)) { F.step = +step; F.err = null; saveDraft(); history.replaceState(null, '', `#/rutin/${key}`); }
  const si = slotInfo(F.key, F.tanggal), now = new Date(), late = false, st = F.step;
  const shut = (icon, b, p, extra = '') => ({ back: '#/home', title: `Patroli ${si.label}`, body: `<div class="emptyst">${ic(icon, 32)}<b>${b}</b><p>${p}</p>${extra}<a class="btn primary" href="#/home">Ke beranda</a></div>` });
  if (now < si.start) return shut('clock', 'Belum dibuka', `Patroli ${si.label} dibuka pukul ${pad(si.start.getHours())}.00.`);
  const rep = sudahLapor(F.key, F.tanggal);
  if (rep) return shut('check', 'Sudah dilaporkan', `Patroli ${si.label} hari ini sudah dikirim pukul ${hm(rep.createdAt)}. ${alasanTolakKoreksi(rep) ? 'Laporan yang sudah dikirim tidak bisa diubah lagi.' : ' Salah isi? Laporan bisa dikoreksi dengan justifikasi.'}`, `<a class="btn ghost" href="#/detail/${rep.id}">Lihat laporan</a>${alasanTolakKoreksi(rep) ? '' : `<a class="btn ghost" href="#/koreksi/${rep.id}">${ic('edit', 18)} Koreksi laporan</a>`}`);
  // Shift yang sudah lewat dikunci: tidak bisa diisi atau diubah lagi.
  if (now >= si.end) return shut('lock', 'Shift sudah terlewat', `Waktu patroli ${si.label} (${win(si)}) sudah habis, jadi laporannya tidak bisa diisi atau diubah lagi.`);
  const names = ['Kondisi', ...TITIK.map(T => T.nama), 'Ringkasan'];
  let body = st === 0 ? stepHeader(si, late) : st <= NT() ? stepTitik(st - 1) : stepRingkas(si, late);
  body += errBox();
  const doneN = TITIK.filter((_, i) => ['aman', 'temuan'].includes(stepState(i + 1))).length;
  // Simpan = cek isian bagian ini, simpan ke draf, lalu kembali ke beranda.
  const bar = st <= NT() ? `<button type="button" class="btn primary grow" data-act="simpanBagian">${ic('check', 18)} Simpan</button>` : '<button type="button" class="btn primary grow" data-act="kirimRutin">Kirim laporan</button>';
  return { back: '#/home', title: `Patroli ${si.label}`, sub: `${names[st]} ∙ ${doneN} dari ${NT()} titik selesai`, body, bar };
}
// Lihat isian shift yang sudah terlewat: hanya baca, semua kontrol dimatikan, draf tidak diubah.
function vLihat(key, tanggal, step) {
  if (!SLOTS[key] || !/^\d{4}-\d\d-\d\d$/.test(tanggal || '')) return vHome();
  const si = slotInfo(key, tanggal), st = stepOk(step) ? +step : 0, rep = sudahLapor(key, tanggal);
  if (rep) { location.replace(`#/detail/${rep.id}`); return vDetail(rep.id); }
  if (new Date() < si.end) { location.replace(`#/rutin/${key}/${st}`); return { body: '' }; }
  const dl0 = draftLama(key, tanggal), k = kapal();
  // Shift sebelum kapal onboard atau Toleransi onboard (tanpa isian): bukan shift terlewat.
  const tol = !!k && tolShift(k, si);
  if (!dl0 && k && !wajibLap(k, si)) return { back: '#/home', title: `Patroli ${si.label}`, body: `<div class="emptyst">${ic('anchor', 32)}<b>${tol ? 'Toleransi onboard' : offTeks(k, si)}</b><p>${tol ? `Kapal ${tolKet(k, si).replace('onboard', 'onboard pukul')}, di tengah ${si.label} (${win(si)}), jadi patroli shift ini tidak wajib dan` : `Kapal ${offSi(k, si) ? 'sudah offboard' : 'belum onboard'} pada ${si.label} (${win(si)}), jadi patroli shift ini`} tidak dihitung tidak lapor. Start onboard: ${esc(k.mulaiJaga ? tglOnb(k) : 'belum diisi')}.</p><a class="btn primary" href="#/home">Ke beranda</a></div>` };
  const d = dl0 || withF(null, () => newRutin(key, tanggal));
  const names = ['Kondisi', ...TITIK.map(T => T.nama), 'Ringkasan'];
  const kosong = msg => `<div class="emptyst">${ic('lock', 32)}<b>${msg}</b><p>Tidak ada isian yang disimpan untuk bagian ini selama ${si.label}.</p></div>`;
  const body = withF(d, () => {
    const isi = stepState(st, d);
    let h;
    if (st === 0) h = isi ? `<div class="mini">${shipSVG(allStates(), null, { sm: 1, nav: 1, shift: key, lihat: tanggal })}</div><h2 class="st">Kondisi saat patroli</h2><dl class="kv"><dt>Aktivitas kapal</dt><dd>${esc(d.h.kondisi) || '–'}</dd><dt>Security level</dt><dd>${secPill(d.h.seclevel) || '–'}</dd><dt>Lokasi</dt><dd>${esc(d.h.lokasi) || '–'}</dd><dt>Cuaca</dt><dd>${esc(d.h.cuaca) || '–'}</dd>${voyKv(d.h)}</dl>` : kosong('Kondisi tidak diisi');
    else if (st <= NT()) h = isi ? `<fieldset class="ro" disabled>${stepTitik(st - 1, { shift: key, lihat: tanggal })}</fieldset>` : kosong(`${esc(names[st])} tidak diperiksa`);
    else h = `<h2 class="st">Ringkasan</h2><div class="sum">${shipSVG(allStates(), null, { nav: 1, shift: key, lihat: tanggal })}</div><dl class="kv"><dt>Shift</dt><dd>${si.label} ∙ ${tgl(fromYmd(tanggal))} ∙ <span class="pill bad">Tidak dikirim</span></dd><dt>Aktivitas kapal</dt><dd>${esc(d.h.kondisi) || '–'}${d.h.lokasi ? ` ∙ ${esc(d.h.lokasi)}` : ''}</dd><dt>Security level</dt><dd>${secPill(d.h.seclevel) || '–'}</dd></dl>
<ul class="tl">${TITIK.map((T, i) => { const s = stepState(i + 1, d); return `<li><a href="#/lihat/${key}/${tanggal}/${i + 1}"><span>${esc(T.nama)}</span><small>${d.t[i].foto.length} foto</small><span class="pill ${s === 'temuan' ? 'bad' : s === 'aman' ? 'ok' : ''}">${s === 'temuan' ? 'Temuan' : s === 'aman' ? 'Aman' : s === 'isi' ? 'Belum lengkap' : 'Tidak diperiksa'}</span>${ic('chev', 16)}</a></li>`; }).join('')}</ul>`;
    return `<p class="callout">${ic('lock', 16)} ${si.label} (${win(si)}) sudah ${tol ? 'selesai (Toleransi onboard: tidak wajib, tidak dihitung tidak lapor)' : 'terlewat'}. Isian hanya bisa dilihat, tidak bisa diubah.</p>${h}`;
  });
  return { back: '#/home', title: `Patroli ${si.label}`, sub: `${names[st]} ∙ hanya lihat`, body };
}
async function kirimRutin() {
  const si = slotInfo(F.key, F.tanggal);
  if (new Date() >= si.end) { toast('Waktu shift sudah habis. Laporan tidak bisa dikirim.'); F = null; return go('#/home'); }
  for (let s = 0; s <= NT() + 1; s++) { const e = errRutin(s); if (e.length) { F.step = s; return showErr(e); } }
  if (!(await terapkanAktPatroli())) { F.step = 0; return render(); }
  const rec = base('rutin');
  const pos = posisi();
  // Aktivitas kapal saat patroli dikirim (dicatat dari Beranda, tidak diisi di patroli).
  // ganti (isian pergantian aktivitas, berisi foto) tidak ikut kepala laporan; pergantiannya sudah tercatat sebagai aktivitas.
  const { akm, aks, ganti, masih, ...hdr } = F.h, run = kondisiJalan(mine()), akRecs = [];
  // Jawaban "Ya, masih" memastikan aktivitas kapal belum berganti (mengganti pertanyaan Cek aktivitas kapal).
  if (run && masih === 'Ya') akRecs.push(konfirmasiRec(run, 'patroli'));
  ['voyage', 'kapten', 'asal', 'tujuan', 'muatan'].forEach(k => { hdr[k] = String(hdr[k] || '').trim().replace(/\s+/g, ' '); });
  hdr.kapasitasKl = angkaKapasitas(hdr.kapasitasKl) > 0 ? String(angkaKapasitas(hdr.kapasitasKl)) : '';
  muatanKeDataKapal(hdr);
  hdr.kondisi = run ? K_LABEL[run.akt] || aktNama(run) : '';
  if (run) hdr.aktId = run.id;
  rec.data = { key: F.key, tanggal: F.tanggal, terlambat: new Date() >= si.end, header: hdr, titik: TITIK.map((T, i) => {
    const { tm, ...t } = F.t[i];
    t.items = Object.fromEntries(itemsOf(T).map(([k]) => [k, t.items[k]]));
    // butir = teks daftar periksa saat dikirim, supaya laporan tetap terbaca walau checkpoint diubah nanti.
    return { key: T.key, nama: T.nama, status: statusTitik(i), ...t, butir: itemsOf(T).map(([k, l]) => [k, l]), temuan: noItems(i).map(([k, l]) => ({ item: k, butir: l, ...tm[k], dimana: (tm[k].dimana || '').trim(), tempat: whereOf(i).txt + (F.h.lokasi ? ` ∙ ${F.h.lokasi}` : ''), pos: tm[k].pos || pos })) };
  }) };
  F.t.forEach((t, i) => { if (TITIK[i].cctv && t.total) LS.set('cctv.' + me.kapal, t.total); });
  for (const r of akRecs) await save(r);
  await save(rec); LS.del(draftKey()); F = null; go('#/home');
  done();
}

/* ---------- Koreksi laporan patroli ---------- */
// Petugas di kapal yang sama bisa mengoreksi laporan patroli kapan saja (tanpa batas waktu), dengan justifikasi wajib.
// Tidak berubah: shift, jam kirim, status terlambat, aktivitas kapal, dan foto lama (foto hanya bisa ditambah).
// Tiap koreksi dicatat di data.koreksi: waktu, petugas, alasan, bagian yang berubah, dan isi sebelum dikoreksi.
// Server juga menyimpan salinan isi lama setiap laporan diubah (tabel laporan_riwayat).
const KOR_PERNYATAAN = 'Saya bertanggung jawab sepenuhnya atas laporan yang dikoreksi';
// Syarat sebelum isian laporan bisa dikoreksi: justifikasi dan centang pernyataan tanggung jawab.
const errKorMulai = () => [...(String(F.alasan || '').trim().length < 10 ? ['Justifikasi koreksi (minimal 10 huruf)'] : []), ...(F.tanggung !== 'ya' ? [`Centang pernyataan "${KOR_PERNYATAAN}"`] : [])];
const KOR_H = [['lokasi', 'Lokasi'], ['cuaca', 'Cuaca'], ['seclevel', 'Security level'], ['voyage', 'Nomor voyage'], ['crew', 'Crew on board'], ['kapten', 'Nama kapten kapal'], ['asal', 'Port asal'], ['tujuan', 'Port tujuan'], ['muatan', 'Jenis muatan'], ['kapasitasKl', 'Kapasitas muatan (KL)']];
const korKey = () => 'koreksi.' + me.id;
// '' = boleh dikoreksi; selain itu alasan tidak bisa.
function alasanTolakKoreksi(r) {
  if (!me || r?.type !== 'rutin' || r.kapalId !== me.kapal) return 'Hanya petugas di kapal ini yang bisa mengoreksi laporan patroli.';
  const ts = r.data.titik || [];
  if (ts.map(t => t.key).join() !== TITIK.map(T => T.key).join()) return 'Daftar checkpoint sudah diubah supervisor sejak laporan ini dikirim, jadi laporan tidak bisa dikoreksi di aplikasi. Hubungi supervisor.';
  const f = { key: r.data.key, h: { kondisi: r.data.header?.kondisi || '' } };
  if (ts.some((t, i) => !Array.isArray(t.butir) || (!t.temuan && t.status === 'temuan') || t.butir.map(x => x[0]).join() !== itemsOf(TITIK[i], f).map(x => x[0]).join()))
    return 'Butir daftar periksa sudah diubah supervisor sejak laporan ini dikirim, jadi laporan tidak bisa dikoreksi di aplikasi. Hubungi supervisor.';
  return '';
}
// Isian koreksi dari laporan terkirim. Foto lama ditandai kunci (tidak bisa dihapus). dasar = versi laporan saat koreksi dibuka.
function korDariLaporan(r) {
  const h0 = r.data.header || {};
  const t = r.data.titik.map(x => {
    const { key, nama, status, butir, temuan, ...rest } = JSON.parse(JSON.stringify(x));
    const tm = Object.fromEntries((temuan || []).map(({ item, butir: _b, ...v }) => [item, v]));
    const o = { items: {}, lain: '', foto: [], catatan: '', ...rest, tm };
    berkasDi(o).forEach(f => { f.kunci = 1; });
    return o;
  });
  return { kind: 'koreksi', id: r.id, dasar: r.updatedAt || r.createdAt, kapal: r.kapalId, key: r.data.key, tanggal: r.data.tanggal, step: 0, alasan: '', tanggung: '', mulai: false,
    h: { kondisi: h0.kondisi || '', ...Object.fromEntries(KOR_H.map(([k]) => [k, h0[k] ?? ''])) }, tk: TITIK.map(T => T.key), t };
}
// Kepala dan titik laporan hasil koreksi (bentuknya sama dengan kirimRutin). Foto lama diambil dari laporan, lalu foto baru.
function korData(r) {
  const hdr = { ...r.data.header }, pos = posisi();
  KOR_H.forEach(([k]) => { hdr[k] = String(F.h[k] ?? '').trim().replace(/\s+/g, ' '); });
  hdr.kapasitasKl = angkaKapasitas(hdr.kapasitasKl) > 0 ? String(angkaKapasitas(hdr.kapasitasKl)) : '';
  const titik = TITIK.map((T, i) => {
    const lama = r.data.titik[i], { tm, ...t } = JSON.parse(JSON.stringify(F.t[i]));
    t.items = Object.fromEntries(itemsOf(T).map(([k]) => [k, t.items[k]]));
    t.foto = [...(lama.foto || []), ...(t.foto || []).filter(f => !f.kunci)];
    const temuan = noItems(i).map(([k, l]) => { const v = tm[k] || {}; return { item: k, butir: l, ...v, dimana: (v.dimana || '').trim(), tempat: v.tempat || whereOf(i).txt + (F.h.lokasi ? ` ∙ ${F.h.lokasi}` : ''), pos: v.pos || pos }; });
    return { key: T.key, nama: T.nama, status: statusTitik(i), ...t, butir: itemsOf(T).map(([k, l]) => [k, l]), temuan };
  });
  berkasDi(titik).forEach(f => { delete f.kunci; });
  return { hdr, titik };
}
// Bagian yang berubah (label), dibandingkan tanpa melihat urutan kunci; foto dibandingkan dari jumlahnya.
const stabil = v => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));
function korUbah(r, d) {
  const h0 = r.data.header || {}, ubah = KOR_H.filter(([k]) => String(h0[k] ?? '').trim() !== String(d.hdr[k] ?? '')).map(([, l]) => l);
  const sig = t => stabil({ ...t, foto: (t.foto || []).length, temuan: (t.temuan || []).map(({ tempat, pos, ...x }) => x) });
  d.titik.forEach((t, i) => { if (sig(t) !== sig(r.data.titik[i])) ubah.push(t.nama); });
  return ubah;
}
// Salinan isi sebelum dikoreksi tanpa berkas (daftar foto diganti jumlahnya).
const tanpaBerkas = v => JSON.parse(JSON.stringify(v, (k, x) => (Array.isArray(x) && x.length && x.every(f => f && (typeof f.src === 'string' || typeof f.path === 'string')) ? x.length : x)));
function vKoreksi(id, step) {
  const r = R.find(x => x.id === id); if (!r) return vRiwayat();
  const back = `#/detail/${id}`, tolak = alasanTolakKoreksi(r);
  if (tolak) { if (F?.kind === 'koreksi') F = null; return { back, title: 'Koreksi laporan', body: `<div class="emptyst">${ic('lock', 32)}<b>Tidak bisa dikoreksi</b><p>${esc(tolak)}</p><a class="btn primary" href="${back}">Lihat laporan</a></div>` }; }
  if (F?.kind !== 'koreksi' || F.id !== id) { const d = LS.get(korKey()); F = d?.kind === 'koreksi' && d.id === id && d.dasar === (r.updatedAt || r.createdAt) ? d : korDariLaporan(r); }
  if (F.dasar !== (r.updatedAt || r.createdAt)) { F = korDariLaporan(r); toast('Laporan ini baru saja diubah. Isian koreksi dimuat ulang dari versi terbaru.'); }
  if (F.mulai && step != null && /^\d+$/.test(step) && +step <= NT() + 1) { F.step = +step; F.err = null; history.replaceState(null, '', `#/koreksi/${id}`); }
  const si = slotInfo(F.key, F.tanggal), st = F.step, names = ['Kondisi', ...TITIK.map(T => T.nama), 'Ringkasan'];
  const tabs = `<div class="chips kor-tabs" role="group" aria-label="Bagian laporan">${names.map((n, i) => `<button type="button" class="chip" data-act="goto" data-s="${i}" aria-pressed="${i === st}">${esc(n)}</button>`).join('')}</div>`;
  const kotakJ = (ro) => `${fld('Justifikasi koreksi', ro ? `<p class="kor-j">${esc(F.alasan.trim())}</p>` : ta('alasan', F.alasan, 'Contoh: salah menandai "Tidak sesuai" di titik Haluan, seharusnya Sesuai'), { req: 1, for: ro ? '' : idOf('alasan'), hint: ro ? '' : 'Jelaskan apa yang salah dan mengapa perlu dikoreksi. Justifikasi dan isi sebelum dikoreksi tercatat di laporan dan terlihat oleh supervisor.' })}
<button type="button" class="check" ${ro ? 'disabled' : 'data-chip="tanggung" data-val="ya"'} aria-pressed="${F.tanggung === 'ya'}"><i>${ic('check', 14)}</i>${esc(KOR_PERNYATAAN)}.</button>`;
  if (!F.mulai) {
    const body = `<p class="callout warn">${ic('edit', 16)} Koreksi laporan Patroli ${si.label} ∙ ${tgl(fromYmd(F.tanggal))}, dikirim ${hm(r.createdAt)} oleh ${esc(r.petugasNama)}.</p>
<h2 class="st">Justifikasi koreksi</h2><p class="muted">Isi justifikasi dan centang pernyataan di bawah dulu. Setelah itu isian laporan bisa dikoreksi.</p>
${kotakJ(false)}${errBox()}`;
    return { back, title: 'Koreksi laporan', sub: `Justifikasi ∙ Patroli ${si.label}`, body, bar: '<button type="button" class="btn ghost" data-act="korBatal">Batal</button><button type="button" class="btn primary grow" data-act="korMulai">Mulai koreksi</button>' };
  }
  const info = `<p class="callout warn">${ic('edit', 16)} Koreksi laporan Patroli ${si.label} ∙ ${tgl(fromYmd(F.tanggal))}, dikirim ${hm(r.createdAt)} oleh ${esc(r.petugasNama)}. Jam patroli, aktivitas kapal, dan foto lama tidak berubah; foto hanya bisa ditambah.</p>`;
  let body;
  if (st === 0) {
    const h = F.h;
    body = `<h2 class="st">Kondisi saat patroli</h2>
<dl class="kv"><dt>Aktivitas kapal</dt><dd>${esc(h.kondisi) || '–'}</dd></dl><small class="note-s">Aktivitas kapal tidak dikoreksi di sini. Bila salah, catat pergantian aktivitas di Beranda.</small>
${fld('Security level (ISPS)', `<div class="seclv">${[1, 2, 3].map(n => `<button type="button" class="chip lv${n}" data-chip="h.seclevel" data-val="${n}" aria-pressed="${h.seclevel === String(n)}"><b>${n}</b><span>${['Normal', 'Meningkat', 'Khusus'][n - 1]}</span></button>`).join('')}</div>`, { req: 1 })}
${fi('Lokasi', 'h.lokasi', h.lokasi, { req: 1, list: 'dl-pel', ph: 'Pelabuhan / terminal' })}${dl('dl-pel', PELABUHAN)}
${fld('Cuaca', chips('h.cuaca', ['Cerah', 'Berawan', 'Hujan', 'Badai'], h.cuaca), { req: 1 })}
${voyageFields(h, { koreksi: 1 })}`;
  } else if (st <= NT()) body = stepTitik(st - 1);
  else {
    const ubah = korUbah(r, korData(r));
    body = `<h2 class="st">Ringkasan koreksi</h2>
${ubah.length ? `<div class="callout"><b>Bagian yang diubah</b><ul>${ubah.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div>` : `<div class="callout">Belum ada isian yang diubah. Buka bagian yang salah lewat tombol di atas.</div>`}
${kotakJ(true)}<button type="button" class="link" data-act="korUbahJ">${ic('edit', 16)} Ubah justifikasi</button>`;
  }
  const bar = `<button type="button" class="btn ghost" data-act="korBatal">Batal</button>${st <= NT() ? `<button type="button" class="btn primary grow" data-act="korLanjut">Lanjut ${ic('chev', 18)}</button>` : '<button type="button" class="btn primary grow" data-act="kirimKoreksi">Kirim koreksi</button>'}`;
  return { back, title: 'Koreksi laporan', sub: `${names[st]} ∙ Patroli ${si.label}`, body: info + tabs + body + errBox(), bar };
}
async function kirimKoreksi() {
  const r = R.find(x => x.id === F?.id); if (!r) { F = null; return go('#/riwayat'); }
  const tolak = alasanTolakKoreksi(r); if (tolak) { toast(tolak); F = null; return go(`#/detail/${r.id}`); }
  if (!F.mulai || errKorMulai().length) { F.mulai = false; return showErr(errKorMulai()); }
  for (let s = 0; s <= NT() + 1; s++) { const e = errRutin(s); if (e.length) { F.step = s; return showErr(e); } }
  const d = korData(r), ubah = korUbah(r, d);
  if (!ubah.length) { F.step = NT() + 1; return showErr(['Belum ada isian yang diubah']); }
  const now = new Date().toISOString();
  const entri = { at: now, petugasId: me.id, petugasNama: namaP(me), alasan: F.alasan.trim(), pernyataan: KOR_PERNYATAAN, ubah, sebelum: tanpaBerkas({ header: r.data.header, titik: r.data.titik }) };
  const rec = { ...r, sync: 'antri', updatedAt: now, data: { ...r.data, header: d.hdr, titik: d.titik, koreksi: [...(r.data.koreksi || []), entri] } };
  // Muatan yang dikoreksi di laporan patroli terbaru ikut ke Data kapal (sama dengan saat laporan dikirim).
  if (['muatan', 'kapasitasKl'].some(k => String(r.data.header?.[k] ?? '') !== String(d.hdr[k] ?? '')) && !mine().some(x => x.type === 'rutin' && x.createdAt > r.createdAt)) muatanKeDataKapal(d.hdr);
  await save(rec); LS.del(korKey()); F = null; go(`#/detail/${rec.id}`);
  done(online() ? 'Koreksi tersimpan, sedang dikirim…' : 'Koreksi tersimpan di HP. Akan dikirim otomatis saat ada sinyal.');
}
// Tombol koreksi di detail laporan patroli (HP petugas).
const korTombol = r => (alasanTolakKoreksi(r) ? '' : `<div class="kor-cta"><a class="btn kor-btn" href="#/koreksi/${r.id}">${ic('edit', 18)} Koreksi laporan</a><small class="note-s">Justifikasi wajib diisi; isi sebelum dikoreksi tetap tercatat.</small></div>`);
// Riwayat koreksi di detail laporan: siapa, kapan, alasan, bagian yang berubah, dan isi sebelumnya.
function korRiwayat(r) {
  const ks = r.data.koreksi; if (!ks?.length) return '';
  const stTxt = t => (t.status === 'temuan' ? `${(t.temuan || []).length || ''} temuan`.trim() : t.status === 'aman' ? 'Aman' : t.status || '–');
  const lama = x => {
    const s = x.sebelum || {}, h = s.header || {}, rows = [];
    KOR_H.forEach(([k, l]) => { if (x.ubah.includes(l)) rows.push(`<dt>${esc(l)}</dt><dd>${esc(h[k] ?? '') || '–'}</dd>`); });
    (s.titik || []).forEach(t => { if (x.ubah.includes(t.nama)) rows.push(`<dt>${esc(t.nama)}</dt><dd>${esc(stTxt(t))}${(t.temuan || []).map(m => `<br><small>${esc(m.butir || '')}: ${esc(m.apa || '-')}</small>`).join('')}${t.catatan ? `<br><small>Catatan: ${esc(t.catatan)}</small>` : ''}</dd>`); });
    return rows.length ? `<details><summary>Isi sebelum dikoreksi</summary><dl class="kv sm">${rows.join('')}</dl></details>` : '';
  };
  return `<section class="dt kor"><div class="dt-h"><h3>${ic('edit', 18)} Dikoreksi ${ks.length}×</h3></div><ol class="kor-l">${[...ks].reverse().map(x => `<li><b>${tgl(x.at)} ${hm(x.at)} ∙ ${esc(x.petugasNama)}</b><small>Diubah: ${esc(x.ubah.join(', '))}</small><p>${esc(x.alasan)}</p>${x.pernyataan ? `<small>${ic('check', 14)} ${esc(x.pernyataan)}</small>` : ''}${lama(x)}</li>`).join('')}</ol></section>`;
}

/* ---------- Tampilan: aktivitas ---------- */
function vAktivitas() { const c = ctxPetugas(); return { title: 'History aktivitas', sub: c.k.nama, body: aktivitasBody(c) }; }
// History aktivitas: aktivitas sekarang lalu timeline semua kondisi/aktivitas kapal, terbaru di atas, dengan durasinya.
// Kondisi dicatat dari patroli (langkah Kondisi); aktivitas jenis lama yang masih berjalan bisa diselesaikan petugas dari sini.
function aktivitasBody(c) {
  const now = Date.now(), reps = c.reps.filter(r => r.type === 'aktivitas' && r.data?.mulai?.at).sort(byMulai);
  const akhir = r => +(akhirAkt(r) || now);
  const run = kondisiJalan(c.reps);
  let hari = '';
  const items = reps.map(r => {
    const m = r.data.mulai, x = r.data.selesai || (akhirAkt(r) && { at: akhirAkt(r).toISOString() }), day = ymd(new Date(m.at)), A = AKT[r.akt] || {}, kond = AKT_KONDISI.includes(r.akt);
    const sep = day !== hari ? `<li class="htl-d">${esc(dayLabel(m.at))}</li>` : ''; hari = day;
    const waktu = `${hm(m.at)} – ${x ? `${ymd(new Date(x.at)) === day ? '' : `${tgl(x.at)} `}${hm(x.at)}` : 'sekarang'}`;
    const aksi = !c.ro && !x && !kond ? (aktifJaga(c.k) ? `<a class="btn sm" href="#/selesai/${r.id}">Selesaikan</a>` : kunciBtn()) : '';
    const tem = (x?.kejadian === 'ya' ? '<span class="pill bad">Kejadian</span>' : '') + (m.terlambatCatat || x?.terlambatCatat ? '<span class="pill warn" title="Jam diisi mundur lebih dari 30 menit dari waktu mencatat">Dicatat terlambat</span>' : '');
    return `${sep}<li class="htl-i k-${r.akt}${x ? '' : ' run'}"><i class="htl-k">${ic(A.ic || 'dots', 16)}</i><div class="htl-c"><a class="htl-a" href="${c.det}${r.id}"><span class="htl-t"><b>${esc(aktNama(r))}</b>${x ? '' : '<span class="pill open">Berlangsung</span>'}${tem}</span><span class="htl-dur">${durHari(akhir(r) - new Date(m.at))}</span></a><small>${waktu}${m.lokasi ? ` ∙ ${esc(m.lokasi)}` : ''}${m.posisi ? ` ∙ ${esc(m.posisi)}${m.mitra ? ` (${esc(m.mitra)})` : ''}` : ''}${m.petugasNama ? ` ∙ ${esc(m.petugasNama)}` : ''}</small>${aksi}</div></li>`;
  }).join('');
  return `<section class="kd-now">${run ? `<span class="htl-k big">${ic(AKT[run.akt].ic, 22)}</span><div><small>Aktivitas sekarang</small><b>${esc(aktNama(run))}</b><small>sejak ${tgl(run.data.mulai.at)} ${hm(run.data.mulai.at)} ∙ ${durHari(now - new Date(run.data.mulai.at))}</small></div>${c.ro ? '' : aktifJaga(c.k) ? '<a class="btn sm onband2" href="#/kondisi">Ganti aktivitas</a>' : kunciBtn()}` : `<span class="htl-k big">${ic('anchor', 22)}</span><div><small>Aktivitas sekarang</small><b>Belum tercatat</b><small>${c.ro ? 'Belum dicatat petugas.' : aktifJaga(c.k) ? 'Catat lewat tombol Catat aktivitas di Beranda.' : 'Tekan Mulai onboard di Beranda dulu.'}</small></div>`}</section>
<h2 class="sec">Timeline</h2>
${items ? `<ol class="htl">${items}</ol>` : '<p class="empty">Belum ada aktivitas kapal tercatat.</p>'}`;
}
/* ---------- Ganti kondisi kapan saja + pengingat cek kondisi ---------- */
// Kondisi bisa diganti kapan saja (tidak menunggu patroli), supaya jam mulai/selesai dan durasinya tepat.
// Setelah Loading/Discharge/Bunkering, pilihan bawaannya Berlayar.
const CEK_AKT = ['loading', 'discharge', 'bunker']; // hanya aktivitas ini yang dicek berkala
const KONF_JAM = 2; // jam: aktivitas perlu dikonfirmasi petugas tiap 2 jam
const KONF_SUP = 4; // jam: dashboard supervisor memberi tanda bila lebih lama dari ini
const BATAS_JAM = { berlayar: 72, jangkar: 48, loading: 24, discharge: 24, bunker: 8 }; // durasi wajar
const konfAt = r => r.data.konfirmasi?.at && r.data.konfirmasi.at > r.data.mulai.at ? r.data.konfirmasi.at : r.data.mulai.at;
const sejakKonf = r => Date.now() - new Date(konfAt(r));
const lewatBatas = r => !!BATAS_JAM[r.akt] && Date.now() - new Date(r.data.mulai.at) > BATAS_JAM[r.akt] * 3600e3;
function vKondisi() {
  const run = kondisiJalan(mine());
  if (!F || F.kind !== 'kondisi') F = { kind: 'kondisi', d: { kondisi: run && ['loading', 'discharge', 'bunker'].includes(run.akt) ? 'Berlayar' : '', lokasi: lastLokasi() || env?.tempat || '', akm: {}, aks: { foto: [], tm: {} } } };
  const d = F.d, opts = KONDISI.map(x => x[0]).filter(l => !run || K_AKT[l] !== run.akt);
  return {
    back: '#/home', title: run ? 'Ganti aktivitas kapal' : 'Catat aktivitas kapal', sub: kapal().nama, nav: false,
    body: `${run ? `<div class="kd-run">${ic(AKT[run.akt].ic, 20)}<div><b>Sekarang: ${esc(aktNama(run))}</b><small>Sejak ${tgl(run.data.mulai.at)} ${hm(run.data.mulai.at)} ∙ ${lamaJalan(run)}${run.data.mulai.lokasi ? ` ∙ ${esc(run.data.mulai.lokasi)}` : ''}</small></div></div>` : ''}
${fld(run ? 'Berganti menjadi' : 'Aktivitas kapal sekarang', chips('d.kondisi', opts, d.kondisi), { req: 1, hint: run && ['loading', 'discharge', 'bunker'].includes(run.akt) ? `Setelah ${AKT[run.akt].nama} biasanya Berlayar. Ganti bila berbeda.` : '' })}
${kondisiForm(d, 'd')}
${fi('Lokasi', 'd.lokasi', d.lokasi, { req: 1, list: 'dl-pel', ph: d.kondisi === 'Berlayar' ? 'Nama perairan atau posisi' : 'Pelabuhan / terminal / area labuh' })}${dl('dl-pel', PELABUHAN)}${gpsChip()}
${errBox()}`,
    bar: `<button type="button" class="btn primary grow" data-act="simpanKondisi">${ic('check', 18)} Simpan ${esc(d.kondisi || 'aktivitas')}</button>`,
  };
}
async function simpanKondisi() {
  const d = F.d, e = [...errKondisi(d), ...(d.lokasi?.trim() ? [] : ['Lokasi'])];
  if (e.length) return showErr(e);
  const kd = rekamKondisi(d, d.lokasi.trim());
  if (kd.err) return showErr([kd.err]);
  for (const r of kd.recs) await save(r);
  // Selesai Loading/Discharge/Bunkering dengan dokumen sounding "Sudah": langsung ke halaman Laporan sounding.
  const n = d.kondisi, sdg = kd.recs.find(r => r.data.selesai?.sounding === 'Sudah'); F = null; LS.del('tundaCek');
  if (sdg) { bukaSounding(sdg, '#/home'); return done(`${n} dicatat. Silakan isi laporan sounding ${AKT[sdg.akt].nama}.`); }
  go('#/home'); done(`${n} dicatat. Laporan sedang dikirim…`);
}
// Jendela cek kondisi: muncul bila kondisi belum dikonfirmasi lebih dari KONF_JAM, atau ada petunjuk
// (GPS, batas durasi, sounding sesudah). Tidak muncul saat petugas sedang mengisi formulir.
function cekKondisi(alasan) {
  if (!me || F || $('#menu').open || !['home', 'aktivitas', 'riwayat', 'dokumen', ''].includes(route().r)) return;
  const run = kondisiJalan(mine()); if (!run || !CEK_AKT.includes(run.akt)) return;
  if (!alasan) {
    if (Date.now() < LS.get('tundaCek', 0)) return;
    if (sejakKonf(run) > KONF_JAM * 3600e3) alasan = `Terakhir dipastikan ${durHari(sejakKonf(run))} lalu${run.data.konfirmasi ? ` oleh ${run.data.konfirmasi.petugasNama}` : ''}.`;
    else return;
  }
  const A = AKT[run.akt], batas = lewatBatas(run);
  const m = $('#menu');
  m.innerHTML = `<div class="grab"></div><div class="sheet-h"><b>Cek aktivitas kapal</b><small>${esc(kapal().nama)}</small></div>
<div class="kd-cek"><span class="htl-k big k-${run.akt}">${ic(A.ic, 26)}</span><div><b>Masih ${esc(A.nama)}?</b><small>Sejak ${tgl(run.data.mulai.at)} ${hm(run.data.mulai.at)} ∙ ${lamaJalan(run)}</small></div></div>
${batas ? `<p class="callout warn">${ic('alert', 16)} ${esc(A.nama)} sudah lebih dari ${BATAS_JAM[run.akt]} jam (batas wajar). Pastikan aktivitasnya belum berganti.</p>` : ''}
<p class="kd-why">${esc(alasan)}</p>
<button type="button" class="btn primary big" data-act="konfYa">${ic('check', 20)}<span>Ya, masih ${esc(A.nama)}</span></button>
<button type="button" class="btn big kd-ganti" data-act="konfGanti">${ic('refresh', 20)}<span>Sudah berganti, catat sekarang</span></button>
<button type="button" class="btn ghost" style="width:100%;margin-top:8px" data-act="konfTunda">Nanti (15 menit)</button>`;
  m.showModal();
}
// Petunjuk dari GPS HP (hanya saat aplikasi terbuka): bergerak padahal Loading/Discharge/Bunkering/Labuh,
// atau diam lama padahal Berlayar. Tiap kondisi hanya ditanyakan sekali per jam.
const jejak = [];
function catatJejak(p) {
  jejak.push({ t: Date.now(), lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy, v: p.coords.speed });
  while (jejak.length > 40 || (jejak.length && Date.now() - jejak[0].t > 3 * 3600e3)) jejak.shift();
  const run = me && kondisiJalan(mine()); if (!run) return;
  const tanya = LS.get('gpsTanya', {}); if (tanya.id === run.id && Date.now() - tanya.at < 3600e3) return;
  const jarak = (a, b) => { const R0 = 6371e3, r = x => x * Math.PI / 180, dLa = r(b.lat - a.lat), dLo = r(b.lng - a.lng); return 2 * R0 * Math.asin(Math.sqrt(Math.sin(dLa / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(dLo / 2) ** 2)); };
  const akhir = jejak[jejak.length - 1], awal = [...jejak].reverse().find(x => akhir.t - x.t >= 4 * 60000);
  if (!awal || akhir.acc > 150) return;
  const kn = (akhir.v != null && akhir.v >= 0 ? akhir.v : jarak(awal, akhir) / ((akhir.t - awal.t) / 1000)) * 1.944;
  let alasan = '';
  if (CEK_AKT.includes(run.akt) && kn >= 5) alasan = `HP bergerak sekitar ${Math.round(kn)} knot. Bila ${AKT[run.akt].nama} sudah selesai dan kapal berlayar, catat pergantiannya.`;
  if (alasan) { LS.set('gpsTanya', { id: run.id, at: Date.now() }); cekKondisi(alasan); }
}
const whereAkt = r => ({ txt: `${aktNama(r)}, ${kapal().nama}${r.data.mulai.lokasi ? ` ∙ ${r.data.mulai.lokasi}` : ''}`, sub: posTxt(posisi()) });
function vSelesai(id) {
  const r = R.find(x => x.id === id); if (!r || r.data.selesai) return vAktivitas();
  const A = AKT[r.akt], m = r.data.mulai;
  if (!F || F.kind !== 'selesai' || F.id !== id) F = { kind: 'selesai', id, d: { foto: [], tm: {} } };
  const d = F.d, lama = dur(Date.now() - new Date(m.at));
  return {
    back: '#/aktivitas', title: `Selesaikan ${A.nama}`, sub: `Berjalan ${lama}`,
    body: `<div class="card"><span class="ri">${ic(A.ic)}</span><span class="rt"><b>${esc(aktNama(r))}</b><small>Mulai ${hm(m.at)}, ${tgl(m.at)} ∙ ${esc(m.lokasi)} ∙ oleh ${esc(m.petugasNama)}</small></span><span class="pill open">${lama}</span></div>
${jamField('d', d, A.jamS || 'Jam selesai')}
${A.s.map(f => fspec(f, 'd', d)).join('')}
${fld('Foto saat selesai', photos('d.foto', d.foto, 3, `${A.nama} ∙ selesai`), { req: fotoSWajib(A) })}
${fld('Ada kejadian selama aktivitas?', yn('d.kejadian', d.kejadian), { req: 1 })}
${d.kejadian === 'ya' ? w5('d.tm', d.tm, whereAkt(r), { solo: 1, apaPh: 'Contoh: kebocoran kecil di flange manifold nomor 2' }) : ''}
${fld('Keterangan', ta('d.ket', d.ket, 'Opsional'), { for: idOf('d.ket') })}
${errBox()}`,
    bar: `<button type="button" class="btn primary grow" data-act="simpanSelesai">Selesaikan ${A.nama}</button>`,
  };
}
async function simpanSelesai() {
  const r = R.find(x => x.id === F.id), A = AKT[r.akt], d = F.d;
  const e = [...errJam(d), ...errSpec(A.s, d), ...(fotoSWajib(A) && !d.foto.length ? ['Foto saat selesai'] : []), ...(d.kejadian ? [] : ['Ada kejadian selama aktivitas?']),
    ...(d.kejadian === 'ya' ? errW5(d.tm, 'Kejadian') : [])];
  if (e.length) return showErr(e);
  const j = resolveJam(d);
  if (new Date(j.at) < new Date(r.data.mulai.at)) return showErr(['Jam selesai lebih awal dari jam mulai']);
  const x = { ...strip(d), ...j, petugasNama: namaP(me), gps: posisi() };
  if (x.kejadian === 'ya') { const w = whereAkt(r); x.tm = { ...x.tm, butir: 'Kejadian selama aktivitas', dimana: (x.tm.dimana || '').trim(), tempat: w.txt, pos: x.tm.pos || x.gps }; } else delete x.tm;
  const rec = { ...r, sync: 'antri', updatedAt: new Date().toISOString(), data: { ...r.data, selesai: x } };
  await save(rec); F = null; go('#/aktivitas'); done();
}

/* ---------- Tampilan: dokumen ---------- */
function vDokumen() { const c = ctxPetugas(); return { title: 'Dokumen', sub: c.k.nama, body: dokumenBody(c) }; }
// Supervisor (c.ro): hanya daftar dokumen, tanpa tombol unggah.
function dokumenBody(c) {
  const docs = c.reps.filter(r => r.type === 'sounding' || r.type === 'lop' || r.type === 'dokumen').sort(byCreated).slice(0, 10);
  if (!c.ro && !aktifJaga(c.k)) return `<p class="callout kunci-c">${ic('lock', 16)} ${offAt(c.k) ? 'Kapal sudah offboard, jadi dokumen baru tidak bisa ditambahkan.' : 'Kapal belum onboard. Tekan <a href="#/home">Mulai onboard di Beranda</a> dulu.'}</p>
<div class="docs">${[['ruler', 'Laporan sounding'], ['lop', 'Letter of Protest'], ['plus', 'Dokumen lain']].map(([i, t]) => `<div class="doc kunci" aria-disabled="true"><span class="ri big">${ic(i, 26)}</span><b>${t}</b><small>${ic('lock', 13)} ${kunciT()}</small></div>`).join('')}</div>
<h2 class="sec">Dokumen terakhir</h2>${docs.length ? `<div class="list">${docs.map(r => itemRow(r, c.det)).join('')}</div>` : '<p class="empty">Belum ada dokumen dari kapal ini.</p>'}`;
  return `${c.ro ? '' : `<div class="docs"><a class="doc" href="#/sounding"><span class="ri big">${ic('ruler', 26)}</span><b>Laporan sounding</b><small>Nilai di setiap titik, foto pembacaan, dan dokumen PDF (opsional)</small></a>
<a class="doc" href="#/lop"><span class="ri big">${ic('lop', 26)}</span><b>Letter of Protest</b><small>Hanya jika ada. Supervisor langsung diberi tahu</small></a>
<a class="doc add" href="#/doklain"><span class="ri big">${ic('plus', 26)}</span><b>Dokumen lain</b><small>DoS, crew list, NOR, SOF, B/L, berita acara, atau dokumen apa pun</small></a></div>`}
<h2 class="sec"${c.ro ? ' style="margin-top:4px"' : ''}>Dokumen terakhir</h2>${docs.length ? `<div class="list">${docs.map(r => itemRow(r, c.det)).join('')}</div>` : '<p class="empty">Belum ada dokumen dari kapal ini.</p>'}`;
}
const prevSoundings = () => mine().filter(r => r.type === 'sounding').sort(byCreated);
// Volume sounding (KL): wajib untuk tahap Sebelum dan Sesudah. Sesudah dibandingkan dengan sounding Sebelum untuk aktivitas
// yang sama dan dengan kapasitas muatan kapal (Data kapal), supaya jumlah muatan bisa dicocokkan.
const angkaKL = v => { const n = num(String(v ?? '').trim().replace(',', '.')); return isNaN(n) ? null : n; };
const teksKL = n => `${n.toLocaleString('id-ID', { maximumFractionDigits: 3 })} KL`;
const soundingSebelum = r => (r.data.tahap === 'Sesudah' && r.data.akt ? R.filter(x => x.type === 'sounding' && x.kapalId === r.kapalId && x.data.akt === r.data.akt && x.data.tahap === 'Sebelum' && x.createdAt <= r.createdAt).sort(byCreated)[0] || null : null);
const kapasitasKapal = kid => { const n = angkaKL(KAPAL.find(x => x.id === kid)?.kapasitasKl); return n > 0 ? n : null; };
// Ringkasan KL satu sounding, mis. "29.870 KL (selisih +28.620 KL dari sounding sebelum; kapasitas kapal 30.000 KL)".
function klSounding(r) {
  const kl = angkaKL(r.data.kl); if (kl == null) return '';
  const seb = soundingSebelum(r), sk = seb ? angkaKL(seb.data.kl) : null, kap = r.data.tahap === 'Sesudah' ? kapasitasKapal(r.kapalId) : null, ex = [];
  if (sk != null) { const d = kl - sk; ex.push(`selisih ${d > 0 ? '+' : ''}${teksKL(d)} dari sounding sebelum`); }
  if (kap) ex.push(`kapasitas kapal ${teksKL(kap)}`);
  return `${teksKL(kl)}${ex.length ? ` (${ex.join('; ')})` : ''}`;
}
const recentAkt = types => mine().filter(r => r.type === 'aktivitas' && (!types || types.includes(r.akt)) && Date.now() - new Date(r.data.mulai.at) < 14 * 864e5).sort(byMulai);
const aktOpt = r => [r.id, `${aktNama(r)} ∙ ${tgl(r.data.mulai.at)} ${hm(r.data.mulai.at)}${akhirAkt(r) ? '' : ' ∙ berjalan'}`];
// Pilihan aktivitas terkait sounding (14 hari terakhir), plus aktivitas yang sudah terpilih (mis. dari pengingat sounding yang lebih lama).
const aktSounding = id => { const l = recentAkt(['loading', 'discharge', 'bunker', 'sts']), r = id && !l.some(x => x.id === id) && mine().find(x => x.id === id && x.type === 'aktivitas'); return r ? [r, ...l] : l; };
function vSounding() {
  // Aktivitas terkait terisi otomatis dengan Loading/Discharge/Bunkering yang sedang berjalan (bisa diganti).
  if (!F || F.kind !== 'sounding') { const run = kondisiJalan(mine()); F = { kind: 'sounding', d: { akt: run && SDG_AKT.includes(run.akt) ? run.id : '', tahap: '', kl: '', saksi: [], rows: [{ n: '', v: '', s: '', foto: [] }], dok: [] } }; }
  const d = F.d, prev = prevSoundings();
  const names = [...new Set(prev.flatMap(r => r.data.rows.map(x => x.n)))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true }));
  const ref = d.tahap === 'Sesudah' && d.akt && d.akt !== '-' ? prev.find(r => r.data.akt === d.akt && r.data.tahap === 'Sebelum') : null;
  const refMap = ref ? Object.fromEntries(ref.data.rows.map(x => [x.n.trim().toLowerCase(), x.v])) : {};
  // Pembanding volume: sounding Sebelum aktivitas yang sama, dan kapasitas muatan kapal (Data kapal).
  const klNow = angkaKL(d.kl), klSeb = ref ? angkaKL(ref.data.kl) : null, kap = kapasitasKapal(me.kapal);
  const klRef = klSeb != null || kap ? `<p class="ref">${[klSeb != null ? `Sebelum: ${teksKL(klSeb)}${klNow != null ? ` ∙ selisih <b>${klNow - klSeb > 0 ? '+' : ''}${teksKL(klNow - klSeb)}</b>` : ''}` : '', kap ? `Kapasitas muatan kapal: ${teksKL(kap)}` : ''].filter(Boolean).join(' ∙ ')}</p>` : '';
  const rows = d.rows.map((x, i) => {
    const rv = refMap[x.n.trim().toLowerCase()], diff = rv != null && x.v !== '' ? Number(x.v) - Number(rv) : null;
    return `<div class="srow"><div class="srow-h"><b>Titik ${i + 1}</b>${d.rows.length > 1 ? `<button type="button" class="link danger" data-act="rmRow" data-i="${i}">Hapus</button>` : ''}</div>
<div class="grid3">${fi('Nama titik', `d.rows.${i}.n`, x.n, { req: 1, list: 'dl-titik', ph: 'Mis. 1P', re: 1 })}${fi('Nilai (cm)', `d.rows.${i}.v`, x.v, { req: 1, type: 'number', re: 1 })}${fi('Suhu °C', `d.rows.${i}.s`, x.s, { type: 'number' })}</div>
${rv != null ? `<p class="ref">Sebelum: ${esc(rv)} cm${diff != null ? ` ∙ perubahan <b>${diff > 0 ? '+' : ''}${+diff.toFixed(1)} cm</b>` : ''}</p>` : ''}
${photos(`d.rows.${i}.foto`, x.foto, 1, `Sounding ${x.n || 'titik ' + (i + 1)}`)}</div>`;
  }).join('');
  return {
    back: F.back || '#/dokumen', title: 'Laporan sounding', sub: kapal().nama,
    body: `${fld('Aktivitas terkait', sel('d.akt', [...aktSounding(d.akt).map(aktOpt), ['-', 'Tidak terkait aktivitas']], d.akt, { re: 1 }), { for: idOf('d.akt') })}
${fld('Tahap', chips('d.tahap', ['Sebelum', 'Sesudah', 'Harian'], d.tahap), { req: 1 })}
${fi('Volume total (KL)', 'd.kl', d.kl ?? '', { req: ['Sebelum', 'Sesudah'].includes(d.tahap), type: 'number', ph: 'Total volume semua tangki', re: 1, hint: 'Wajib untuk tahap Sebelum dan Sesudah.' })}${klRef}
${fld('Disaksikan oleh', chips('d.saksi', ['Mualim I', 'Surveyor', 'Pihak Terminal'], d.saksi, true))}
<h3 class="sub">Titik sounding</h3><p class="muted" style="font-size:14px">Tambahkan titik sesuai yang diukur di kapal.</p>
${rows}${dl('dl-titik', names)}
<div class="row-btns"><button type="button" class="btn ghost sm" data-act="addRow">${ic('plus', 18)} Tambah titik</button>${prev.length ? '<button type="button" class="btn ghost sm" data-act="copyRows">Salin titik dari sounding terakhir</button>' : ''}</div>
${fld('Dokumen sounding bertanda tangan', photos('d.dok', d.dok, MAKS_SDG, 'Dokumen', 1), { hint: `Opsional. PDF atau foto, maksimal ${MAKS_SDG} berkas. Bisa disusulkan nanti dari detail laporan.` })}
${errBox()}`,
    bar: '<button type="button" class="btn primary grow" data-act="simpanSounding">Simpan laporan sounding</button>',
  };
}
async function simpanSounding() {
  const d = F.d, e = [];
  if (!d.tahap) e.push('Tahap');
  if (['Sebelum', 'Sesudah'].includes(d.tahap) && angkaKL(d.kl) == null) e.push('Volume total (KL)');
  else if (String(d.kl ?? '').trim() && !(angkaKL(d.kl) >= 0)) e.push('Volume total (KL) harus angka');
  d.rows.forEach((x, i) => { if (!x.n.trim() || x.v === '') e.push(`Nama dan nilai titik ${i + 1}`); });
  if (e.length) return showErr(e);
  const a = R.find(r => r.id === d.akt), rec = base('sounding'), back = F.back || '#/dokumen';
  rec.data = { ...d, akt: a ? a.id : '', aktNama: a ? aktOpt(a)[1] : '' };
  await save(rec); F = null; go(back); done();
  const run = kondisiJalan(mine());
  if (d.tahap === 'Sesudah' && run && ['loading', 'discharge'].includes(run.akt)) setTimeout(() => cekKondisi(`Sounding sesudah sudah disimpan. Bila ${AKT[run.akt].nama} sudah selesai, catat pergantiannya sekarang supaya durasinya tepat.`), 400);
}
// Dokumen susulan: PDF/foto yang ditambahkan ke laporan sounding yang sudah tersimpan, oleh petugas mana pun di kapal itu
// (juga setelah kapal offboard). Berkas lama tidak bisa dihapus; berkas susulan mencatat waktu dan nama petugasnya.
const MAKS_SDG = 5;
const bisaSusulan = r => !!me && r?.type === 'sounding' && r.kapalId === me.kapal && r.data.dok.length < MAKS_SDG;
const susulanTombol = r => (bisaSusulan(r) ? `<div class="kor-cta"><a class="btn primary" href="#/susulan/${esc(r.id)}">${ic('plus', 18)} Tambah dokumen susulan</a><small class="note-s">PDF atau foto. Isi laporan tidak berubah.</small></div>` : '');
const susulanKet = dok => { const l = dok.filter(f => f.susulan); return l.length ? `<ul class="note-s susulan">${l.map(f => `<li>Susulan: ${esc(f.name || 'foto')} ∙ ${tgl(f.susulan.at)} ${hm(f.susulan.at)} ∙ ${esc(f.susulan.petugasNama)}</li>`).join('')}</ul>` : ''; };
function vSusulan(id) {
  const r = R.find(x => x.id === id), back = `#/detail/${id}`; if (!r) return vRiwayat();
  if (!bisaSusulan(r)) return { back, title: 'Dokumen susulan', body: `<p class="callout">${r.type === 'sounding' && r.kapalId === me.kapal ? `Laporan ini sudah berisi ${MAKS_SDG} berkas, jadi tidak bisa ditambah lagi.` : 'Dokumen susulan hanya untuk laporan sounding kapal Anda.'}</p>` };
  if (F?.kind !== 'susulan' || F.id !== id) F = { kind: 'susulan', id, d: { dok: [] } };
  const sisa = MAKS_SDG - r.data.dok.length;
  return {
    back, title: 'Dokumen susulan', sub: titleOf(r),
    body: `<p class="callout">${esc(titleOf(r))}, ${tgl(r.createdAt)} ${hm(r.createdAt)} oleh ${esc(r.petugasNama)}.${r.data.dok.length ? ` Sudah ada ${r.data.dok.length} berkas.` : ' Belum ada dokumen.'}</p>
${fld('Dokumen sounding', photos('d.dok', F.d.dok, sisa, 'Dokumen', 1), { req: 1, hint: `PDF (maksimal 5 MB) atau foto. Bisa ditambah ${sisa} berkas lagi.` })}
${errBox()}`,
    bar: '<button type="button" class="btn primary grow" data-act="simpanSusulan">Simpan dokumen susulan</button>',
  };
}
async function simpanSusulan(el) {
  const f = F, id = f.id; if (!f.d.dok.length) return showErr(['Dokumen sounding']);
  if (el) el.disabled = true;
  // Ambil versi terbaru dulu (rekan bisa saja baru menambah dokumen); tanpa jawaban dalam 6 detik memakai salinan di HP.
  if (CLOUD && online() && !sesiPutus) {
    const ambil = async () => { const { data, error } = await sbP.from('laporan').select('isi, diterima').eq('id', id); if (!error && data?.length) await gabungLaporan(sbP, data); };
    await Promise.race([ambil().catch(() => {}), new Promise(ok => setTimeout(ok, 6000))]);
  }
  if (F !== f) return; // petugas sudah meninggalkan halaman ini
  const r = R.find(x => x.id === id), sisa = MAKS_SDG - (r?.data.dok.length || 0);
  if (!r) { F = null; return go('#/riwayat'); }
  if (f.d.dok.length > sisa) return showErr([`Laporan ini baru saja ditambah dokumen lain. Sisa tempat: ${Math.max(0, sisa)} berkas`]);
  const now = new Date().toISOString(), baru = f.d.dok.map(x => ({ ...x, susulan: { at: now, petugasId: me.id, petugasNama: namaP(me) } }));
  await save({ ...r, sync: 'antri', updatedAt: now, data: { ...r.data, dok: [...r.data.dok, ...baru] } });
  F = null; go(`#/detail/${id}`); done(online() ? 'Dokumen tersimpan, sedang dikirim…' : '');
}
function vLop() {
  if (!F || F.kind !== 'lop') F = { kind: 'lop', d: { no: '', tgl: ymd(new Date()), akt: '', oleh: '', ke: '', perihal: '', ringkas: '', status: '', dok: [] } };
  const d = F.d, pihak = ['Kapal', 'Terminal', 'Surveyor', 'Lainnya'];
  return {
    back: '#/dokumen', title: 'Letter of Protest', sub: kapal().nama,
    body: `<div class="grid2">${fi('Nomor LOP', 'd.no', d.no, { req: 1 })}${fi('Tanggal', 'd.tgl', d.tgl, { req: 1, type: 'date' })}</div>
${fld('Aktivitas terkait', sel('d.akt', [...recentAkt().map(aktOpt), ['-', 'Tidak terkait aktivitas']], d.akt), { req: 1, for: idOf('d.akt') })}
${fld('Diterbitkan oleh', chips('d.oleh', pihak, d.oleh), { req: 1 })}
${fld('Ditujukan ke', chips('d.ke', pihak, d.ke), { req: 1 })}
${fld('Perihal', sel('d.perihal', ['Selisih kuantitas', 'Keterlambatan', 'Kualitas muatan', 'Segel tidak sesuai', 'Kerusakan', 'Lainnya'], d.perihal), { req: 1, for: idOf('d.perihal') })}
${fld('Ringkasan isi', ta('d.ringkas', d.ringkas, 'Pokok keberatan yang disampaikan'), { req: 1, for: idOf('d.ringkas') })}
${fld('Status', chips('d.status', ['Diterima', 'Ditolak', 'Ditandatangani dengan catatan'], d.status))}
${fld('Dokumen LOP', photos('d.dok', d.dok, 5, 'LOP', 1), { req: 1, hint: 'Foto atau PDF, maksimal 5 berkas.' })}
${errBox()}`,
    bar: '<button type="button" class="btn primary grow" data-act="simpanLop">Simpan Letter of Protest</button>',
  };
}
async function simpanLop() {
  const d = F.d;
  const e = [!d.no.trim() && 'Nomor LOP', !d.tgl && 'Tanggal', !d.akt && 'Aktivitas terkait', !d.oleh && 'Diterbitkan oleh', !d.ke && 'Ditujukan ke', !d.perihal && 'Perihal', !d.ringkas.trim() && 'Ringkasan isi', !d.dok.length && 'Dokumen LOP'].filter(Boolean);
  if (e.length) return showErr(e);
  const a = R.find(r => r.id === d.akt), rec = base('lop');
  rec.data = { ...d, akt: a ? a.id : '', aktNama: a ? aktOpt(a)[1] : '' };
  await save(rec); F = null; go('#/dokumen'); done('LOP tersimpan. Supervisor diberi tahu begitu terkirim.');
}

// Dokumen lain: jenis bebas (diketik petugas), saran dari daftar umum + jenis yang pernah dipakai di kapal ini.
const DOK_JENIS = ['Declaration of Security (DoS)', 'Crew List', 'Notice of Readiness (NOR)', 'Statement of Facts (SOF)', 'Bill of Lading', 'Cargo Manifest', 'Ullage Report', 'Time Sheet', 'Port Clearance', 'Berita Acara', 'Surat Pernyataan'];
function vDokLain() {
  if (!F || F.kind !== 'doklain') F = { kind: 'doklain', d: { jenis: '', no: '', tgl: ymd(new Date()), akt: '', ket: '', dok: [] } };
  const d = F.d, pernah = mine().filter(r => r.type === 'dokumen').map(r => r.data.jenis);
  return {
    back: '#/dokumen', title: 'Dokumen lain', sub: kapal().nama,
    body: `${fi('Jenis dokumen', 'd.jenis', d.jenis, { req: 1, list: 'dl-jenis', ph: 'Ketik atau pilih, mis. Crew List', hint: 'Boleh jenis apa saja. Jenis yang pernah dipakai akan muncul sebagai saran.' })}${dl('dl-jenis', [...new Set([...pernah, ...DOK_JENIS])])}
<div class="grid2">${fi('Nomor dokumen', 'd.no', d.no, { ph: 'Opsional' })}${fi('Tanggal dokumen', 'd.tgl', d.tgl, { req: 1, type: 'date' })}</div>
${fld('Aktivitas terkait', sel('d.akt', [...recentAkt().map(aktOpt), ['-', 'Tidak terkait aktivitas']], d.akt), { for: idOf('d.akt') })}
${fld('Keterangan', ta('d.ket', d.ket, 'Opsional: ringkasan isi atau catatan'), { for: idOf('d.ket') })}
${fld('Berkas dokumen', photos('d.dok', d.dok, 10, 'Dokumen', 1), { req: 1, hint: 'Foto atau PDF, maksimal 10 berkas per dokumen.' })}
${errBox()}`,
    bar: '<button type="button" class="btn primary grow" data-act="simpanDok">Simpan dokumen</button>',
  };
}
async function simpanDok() {
  const d = F.d, e = [!d.jenis.trim() && 'Jenis dokumen', !d.tgl && 'Tanggal dokumen', !d.dok.length && 'Berkas dokumen'].filter(Boolean);
  if (e.length) return showErr(e);
  const a = R.find(r => r.id === d.akt), rec = base('dokumen');
  rec.data = { ...d, jenis: d.jenis.trim(), akt: a ? a.id : '', aktNama: a ? aktOpt(a)[1] : '' };
  await save(rec); F = null; go('#/dokumen'); done();
}

/* ---------- Tampilan: riwayat & detail ---------- */
const dayLabel = d => { const s = ymd(new Date(d)), t = new Date(); if (s === ymd(t)) return 'Hari ini'; t.setDate(t.getDate() - 1); return s === ymd(t) ? 'Kemarin' : tglPanjang(d); };
// Riwayat = log per hari, dari hari pertama kapal ini memakai aplikasi sampai hari ini.
// Tiap hari menampilkan status Shift 1/Shift 2 (termasuk yang terlewat) dan semua laporan hari itu.
function vRiwayat() { const c = ctxPetugas(); return { title: 'Riwayat', sub: `${c.k.nama} ∙ semua petugas`, body: riwayatBody(c) }; }
// Supervisor (c.ro): mulai dari laporan tertua kapal ini yang termuat. Mode server memuat laporan 7 hari terakhir,
// jadi hari sebelum itu tidak ditampilkan (supaya tidak terbaca "Terlewat" padahal datanya hanya belum dimuat).
function riwayatBody(c) {
  const list = [...c.reps].sort(byCreated), now = new Date(), today = ymd(now);
  let first;
  if (c.ro) {
    const batasAwal = CLOUD ? ymd(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6)) : '';
    first = [today, ...list.map(r => ymd(new Date(r.createdAt)))].sort()[0];
    if (first < batasAwal) first = batasAwal;
  } else {
    const kk = 'awal.' + c.k.id;
    if (!LS.get(kk)) LS.set(kk, today);
    first = [LS.get(kk), ...list.map(r => ymd(new Date(r.createdAt)))].sort()[0];
  }
  const byDay = {}; list.forEach(r => { (byDay[ymd(new Date(r.createdAt))] ||= []).push(r); });
  const days = []; for (let d = fromYmd(today); ymd(d) >= first; d.setDate(d.getDate() - 1)) days.push(ymd(d));
  const shift = (day, key) => {
    const x = slotInfo(key, day), rep = list.find(r => r.type === 'rutin' && r.data.tanggal === day && r.data.key === key);
    const [cls, t] = rep ? [clsLapor(rep), `${stLapor(rep)} ${hm(rep.createdAt)}`]
      : tolShift(c.k, x) ? ['tol', 'Toleransi onboard']
      : !wajibLap(c.k, x) && (c.ro || now >= x.end) ? ['off', offTeks(c.k, x)]
      : now < x.start ? ['', 'Belum dibuka'] : now < x.end ? ['open', 'Sedang berjalan'] : ['bad', 'Terlewat'];
    const inner = `<b>${x.label}</b><span class="pill ${cls}">${t}</span>`;
    return rep ? `<a class="rs" href="${c.det}${rep.id}">${inner}</a>` : `<div class="rs">${inner}</div>`;
  };
  const shown = list.filter(r => ymd(new Date(r.createdAt)) >= first).length;
  // Laporan Voyage: daftar voyage kapal ini (terbaru di atas), masing-masing dengan ikon PDF. Bisa diunduh kapan saja.
  const voy = daftarVoyage(c.k.id).reverse();
  const voyHtml = voy.length ? `<section class="rw-voy"><h2 class="sec" style="margin-top:4px">Laporan Voyage</h2><div class="list">${voy.map(v => `<div class="row"><span class="ri">${ic('unberth', 20)}</span><span class="rt"><b>${esc(namaVoy(v))}</b><small>${tgl(v.mulai)} – ${v.akhir == null ? 'sekarang ∙ berjalan' : tgl(v.akhir)} ∙ ${v.pats.length} patroli</small></span><button type="button" class="rw-pdf" data-act="lvPdf" data-k="${esc(c.k.id)}" data-v="${esc(v.key)}" aria-label="Unduh Laporan Voyage, ${esc(namaVoy(v))} (PDF)" title="Unduh Laporan Voyage (PDF)">${ic('pdf', 26)}</button></div>`).join('')}</div></section>` : '';
  return `<p class="rw-sum">${days.length} hari ∙ sejak ${tglPanjang(fromYmd(first))} ∙ ${shown} laporan${c.ro && CLOUD ? ' ∙ data 7 hari terakhir' : ''}</p>${voyHtml}`
    + days.map((day, i) => {
      const rs = byDay[day] || [], d = fromYmd(day);
      // Laporan Harian (PDF) hari itu: ikon di kanan judul tanggal. Muncul setelah Shift 2 hari itu selesai (satu dokumen
      // mencakup kedua shift), dan hanya untuk hari saat kapal sudah onboard (termasuk Toleransi onboard).
      const pdf = now >= slotInfo('malam', day).end && ['pagi', 'malam'].some(key => onbLap(c.k, slotInfo(key, day))) ? `<button type="button" class="rw-pdf" data-act="lhPdf" data-k="${esc(c.k.id)}" data-d="${day}" aria-label="Unduh Laporan Harian ${tgl(d)} (PDF)" title="Unduh Laporan Harian (PDF)">${ic('pdf', 26)}</button>` : '';
      return `<section class="rw"><div class="rw-h"${i || voyHtml ? '' : ' style="margin-top:4px"'}><h2 class="sec">${esc(dayLabel(d))}${day === today || dayLabel(d) === 'Kemarin' ? ` <small>${tgl(d)}</small>` : ''}</h2>${pdf}</div>
<div class="rshift">${shift(day, 'pagi')}${shift(day, 'malam')}</div>
${rs.length ? `<div class="list">${rs.map(r => itemRow(r, c.det)).join('')}</div>` : '<p class="empty">Tidak ada laporan di hari ini.</p>'}</section>`;
    }).join('');
}
const gallery = (arr = []) => (arr.length ? `<div class="photos">${arr.map(f => (f.type === 'application/pdf' ? `<a class="ph" href="${f.src}" download="${esc(f.name)}"><div class="pdf">${ic('doc', 28)}<span>${esc(f.name)}</span></div></a>` : f.src ? `<button type="button" class="ph" data-act="view"><img src="${f.src}" alt="Foto laporan"></button>` : `<div class="ph"><div class="pdf">${ic('camera', 28)}<span>Memuat foto…</span></div></div>`)).join('')}</div>` : '');
// Laporan lama (sebelum format 5W 1H) tetap bisa dibaca.
const tmView = (tm = {}) => `<dl class="kv sm"><dt>Tindakan</dt><dd>${esc(tm.tindakan)}</dd>${tm.lapor?.length ? `<dt>Dilaporkan ke</dt><dd>${esc(tm.lapor.join(', '))}</dd>` : ''}</dl>`;
const temuanTitik = t => t.temuan || (t.status === 'temuan' && t.tm?.kategori ? [{ butir: t.nama, ...t.tm, apa: t.catatan, lama: 1 }] : []);
const tmBlock = x => (x.lama ? tmView(x) + (x.apa ? `<p>${esc(x.apa)}</p>` : '') : w5View(x));
const kvSpec = (fields, x) => fields.filter(f => f.t !== 'photo' && x[f.k] != null && x[f.k] !== '' && !(Array.isArray(x[f.k]) && !x[f.k].length)).map(f => `<dt>${esc(f.l)}</dt><dd>${esc(fmtVal(x[f.k]))}</dd>`).join('');
const aktSec = (title, x, fields, jamL) => `<section class="dt"><div class="dt-h"><h3>${title}</h3><small class="muted">${tgl(x.at)}</small></div><dl class="kv sm"><dt>${esc(jamL)}</dt><dd>${hm(x.at)}${x.edited ? ` <span class="pill warn">diubah manual</span><br><small class="muted">${esc(x.alasan)}</small>` : ''}</dd>${x.lokasi ? `<dt>Lokasi</dt><dd>${esc(x.lokasi)}</dd>` : ''}<dt>Petugas</dt><dd>${esc(x.petugasNama)}</dd>${kvSpec(fields, x)}${x.soundingSudah ? `<dt>Ditandai sudah ada sounding</dt><dd>${tgl(x.soundingSudah.at)} ${hm(x.soundingSudah.at)} ∙ ${esc(x.soundingSudah.petugasNama)}</dd>` : ''}${x.kejadian ? `<dt>Kejadian</dt><dd>${x.kejadian === 'ya' ? 'Ada' : 'Tidak ada'}</dd>` : ''}${x.ket ? `<dt>Keterangan</dt><dd>${esc(x.ket)}</dd>` : ''}</dl>${x.kejadian === 'ya' ? (x.tm?.apa ? w5View(x.tm) : tmView(x.tm) + `<p>${esc(x.uraian)}</p>`) : ''}${gallery([...(x.foto || []), ...(x.fsegel || [])])}</section>`;
function vDetail(id) {
  const r = R.find(x => x.id === id); if (!r) return vRiwayat();
  return { back: '#/riwayat', title: titleOf(r), sub: shipName(r.kapalId), nav: false, body: detailBody(r) };
}
// ro = tampilan supervisor: aktivitas yang masih berjalan tidak bisa diselesaikan dari sini.
function detailBody(r, ro = false) {
  let b = '';
  if (r.type === 'offboard') b = obIsi(r) + (ro && supOk() ? `<p><a class="btn primary" href="#/boarding/offboard/${esc(r.id)}">Buka verifikasi</a></p>` : '');
  else if (r.type === 'rutin') {
    const h = r.data.header;
    b = `<div class="sum">${shipSVG(Object.fromEntries(r.data.titik.map(t => [t.key, t.status])))}</div>
<dl class="kv"><dt>Shift</dt><dd>${SLOTS[r.data.key].label} ∙ ${tgl(fromYmd(r.data.tanggal))}${korN(r) || r.data.terlambat ? ` ∙ <span class="pill ${clsLapor(r)}">${stLapor(r)}</span>` : ''}</dd><dt>Aktivitas kapal</dt><dd>${esc(h.kondisi) || '–'}</dd><dt>Lokasi</dt><dd>${esc(h.lokasi)}</dd>${h.seclevel ? `<dt>Security level</dt><dd>${secPill(h.seclevel)}</dd>` : ''}${voyKv(h)}<dt>Cuaca</dt><dd>${esc(h.cuaca)}${h.terang ? ` ∙ penerangan ${h.terang === 'ya' ? 'memadai' : 'kurang'}` : ''}</dd>${h.wx ? `<dt>Data cuaca</dt><dd>${esc(h.wx.cuaca)} ${esc(h.wx.suhu)}°C ∙ angin ${esc(h.wx.angin)} km/j dari ${esc(h.wx.arah)}${h.wx.gelombang != null ? ` ∙ gelombang ${esc(h.wx.gelombang)} m` : ''}<br><small class="muted">Open-Meteo, ${hm(h.wx.at)}</small></dd>` : ''}</dl>`
      + r.data.titik.map(t => {
        const T = TITIK.find(x => x.key === t.key);
        const tms = temuanTitik(t), items = (t.butir || T?.items || []).filter(([k]) => t.items?.[k]);
        const cam = t.total !== undefined ? `<p>${esc(t.menyala)} dari ${esc(t.total)} kamera menyala</p>` : '';
        const cl = items.length ? `<ul class="clv">${items.map(([k, l]) => `<li class="${t.items[k] === 'tidak' ? 'no' : ''}">${ic(t.items[k] === 'tidak' ? 'x' : 'check', 16)}<span>${esc(l)}</span></li>`).join('')}</ul>` : '';
        return `<section class="dt"><div class="dt-h"><h3>${esc(t.nama)}</h3><span class="pill ${t.status === 'temuan' ? 'bad' : 'ok'}">${t.status === 'temuan' ? `${tms.length || ''} Temuan`.trim() : 'Aman'}</span></div>${cam}${cl}${tms.map(tmBlock).join('')}${t.catatan && !tms.some(x => x.lama) ? `<p>${esc(t.catatan)}</p>` : ''}${gallery(t.foto)}</section>`;
      }).join('') + korRiwayat(r);
  } else if (r.type === 'aktivitas') {
    const A = AKT[r.akt];
    b = aktSec('Mulai', r.data.mulai, A.m, A.jamM || 'Jam mulai') + (r.data.selesai ? aktSec('Selesai', r.data.selesai, A.s, A.jamS || 'Jam selesai') : akhirAkt(r) ? `<div class="callout">Masih berjalan saat kapal offboard ${esc(tglJam(akhirAkt(r)))}. Durasinya dihitung sampai jam itu.</div>` : `<div class="callout">${AKT_KONDISI.includes(r.akt) ? 'Masih berlangsung. Selesai saat petugas mencatat aktivitas kapal berikutnya.' : `Aktivitas masih berjalan.${ro ? '' : ` <a href="#/selesai/${r.id}"><b>Selesaikan sekarang</b></a>`}`}</div>`);
  } else if (r.type === 'sounding') {
    const d = r.data;
    b = `<dl class="kv"><dt>Tahap</dt><dd>${esc(d.tahap)}</dd>${klSounding(r) ? `<dt>Volume total</dt><dd>${esc(klSounding(r))}</dd>` : ''}${d.aktNama ? `<dt>Aktivitas</dt><dd>${esc(d.aktNama)}</dd>` : ''}${d.saksi?.length ? `<dt>Disaksikan</dt><dd>${esc(d.saksi.join(', '))}</dd>` : ''}</dl>
<div class="tw"><table><thead><tr><th>Titik</th><th>Nilai (cm)</th><th>Suhu °C</th></tr></thead><tbody>${d.rows.map(x => `<tr><td><b>${esc(x.n)}</b></td><td>${esc(x.v)}</td><td>${esc(x.s) || '–'}</td></tr>`).join('')}</tbody></table></div>
<h3 class="sub">Foto dan dokumen</h3>${gallery([...d.rows.flatMap(x => x.foto), ...d.dok]) || '<p class="empty">Tidak ada foto atau dokumen yang dilampirkan.</p>'}${susulanKet(d.dok)}${ro ? '' : susulanTombol(r)}`;
  } else if (r.type === 'dokumen') {
    const d = r.data;
    b = `<dl class="kv"><dt>Jenis</dt><dd>${esc(d.jenis)}</dd>${d.no ? `<dt>Nomor</dt><dd>${esc(d.no)}</dd>` : ''}<dt>Tanggal</dt><dd>${tgl(fromYmd(d.tgl))}</dd>${d.aktNama ? `<dt>Aktivitas</dt><dd>${esc(d.aktNama)}</dd>` : ''}<dt>Berkas</dt><dd>${d.dok.length}</dd></dl>${d.ket ? `<p style="margin:0 0 16px">${esc(d.ket)}</p>` : ''}${gallery(d.dok)}`;
  } else {
    const d = r.data;
    b = `<dl class="kv"><dt>Nomor</dt><dd>${esc(d.no)}</dd><dt>Tanggal</dt><dd>${tgl(fromYmd(d.tgl))}</dd>${d.aktNama ? `<dt>Aktivitas</dt><dd>${esc(d.aktNama)}</dd>` : ''}<dt>Dari → ke</dt><dd>${esc(d.oleh)} → ${esc(d.ke)}</dd><dt>Perihal</dt><dd>${esc(d.perihal)}</dd>${d.status ? `<dt>Status</dt><dd>${esc(d.status)}</dd>` : ''}</dl><p style="margin:0 0 16px">${esc(d.ringkas)}</p>${gallery(d.dok)}`;
  }
  const meta = `<dl class="kv"><dt>Dibuat oleh</dt><dd>${esc(r.petugasNama)}</dd><dt>Waktu</dt><dd>${tglPanjang(r.createdAt)} ∙ ${hm(r.createdAt)} ${tz()}</dd><dt>Posisi</dt><dd>${r.gps ? `${posTxt(r.gps)}<br>${mapLink(mapsUrl(r.gps), 'Lihat di Google Maps')}` : 'Tidak tersedia'}</dd><dt>Status kirim</dt><dd>${r.sync === 'terkirim' ? `Terkirim ${hm(r.serverAt)}` : 'Menunggu sinyal'}</dd></dl>`;
  return b + meta + (r.type === 'rutin' && !ro ? korTombol(r) : '');
}

/* ---------- Tampilan: dashboard supervisor ---------- */
function hash01(s) { let h = 2166136261; for (const c of s) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
function fleet() {
  const now = new Date(), day = slotNow(now).tanggal;
  const drafts = draftKapal(day);
  return KAPAL.map((k, i) => {
    // Kapal yang belum onboard tidak diberi data contoh (prototipe): memang belum ada petugasnya.
    const real = R.filter(r => r.kapalId === k.id), usai = sudahOffboard(k, now), onb = sudahOnboard(k, now) && !usai, demo = !real.length && !CLOUD && onb;
    const slot = key => {
      const si = slotInfo(key, day), rep = real.find(r => r.type === 'rutin' && r.data.tanggal === day && r.data.key === key);
      if (rep) return { st: rep.data.terlambat ? 'late' : 'ok', at: rep.createdAt, rep, kor: korN(rep) > 0 };
      // Toleransi onboard: tidak wajib, tidak dihitung tidak lapor; checkpoint yang sedang diisi petugas tetap terlihat.
      if (tolShift(k, si)) { const jalan = now < si.end && drafts[k.id]?.[key]; return jalan ? { st: 'tol', jalan } : { st: 'tol' }; }
      if (!wajibShift(k, si)) return { st: 'off', usai: offSi(k, si) }; // belum onboard pada shift ini: bukan tidak lapor
      if (now < si.start) return { st: 'wait' };
      const jalan = drafts[k.id]?.[key];
      if (jalan && now < si.end) return { st: 'open', jalan };
      if (!demo) return { st: now < si.end ? 'open' : 'miss' };
      // Jam lapor contoh tidak lebih awal dari jam onboard (kapal yang onboard di tengah shift).
      const x = hash01(day + k.id + key), awal = Math.max(+si.start, +(jamOnb(k) || 0)), span = Math.min(now, si.end) - awal;
      if (now < si.end) {
        if (x < 0.65) return { st: 'ok', at: new Date(awal + (x / 0.65) * span).toISOString() };
        // Data contoh: sebagian kapal yang belum lapor sedang di tengah patroli (beberapa titik sudah diperiksa).
        const y = hash01('jalan' + day + k.id + key), n = 1 + Math.floor(y * 2 * (NT() - 1));
        return y < 0.5 ? { st: 'open', jalan: Object.fromEntries(TITIK.slice(0, n).map(T => [T.key, 'aman'])) } : { st: 'open' };
      }
      if (x < 0.78) return { st: 'ok', at: new Date(awal + (x / 0.78) * span).toISOString() };
      const lateAt = new Date(+si.end + (x - 0.78) * 400 * 60000);
      return x < 0.9 && lateAt <= now ? { st: 'late', at: lateAt.toISOString() } : { st: 'miss' };
    };
    // Aktivitas kapal sekarang (status di bawah gambar kapal). Data contoh: satu aktivitas acak per kapal.
    const kond = kondisiJalan(real);
    let run, akt = kond ? { key: kond.akt, nama: aktNama(kond), at: kond.data.mulai.at } : null;
    if (demo) {
      const a = K_URUT[Math.floor(hash01(k.id + ':akt') * K_URUT.length)], at = new Date(+now - (1 + hash01(k.id + ':lama') * 30) * 3600e3).toISOString();
      akt = { key: a, nama: AKT[a].nama, at };
      run = [{ nama: akt.nama, at }];
    } else run = real.filter(r => r.type === 'aktivitas' && !akhirAkt(r)).map(r => ({ nama: aktNama(r), at: r.data.mulai.at }));
    // Security level = dari laporan rutin terbaru kapal ini (data contoh untuk kapal yang belum lapor).
    const last = real.filter(r => r.type === 'rutin' && r.data.header.seclevel).sort(byCreated)[0];
    const sec = last ? { l: last.data.header.seclevel, at: last.createdAt } : demo ? { l: i === 4 || i === 13 ? '2' : '1' } : null;
    return { k, i, demo, onb, usai, pagi: slot('pagi'), malam: slot('malam'), run, akt, sec, kond, sdg: sdgTunggu(real) };
  });
}
// Patroli yang sedang berjalan = draf patroli rutin yang sudah mulai diisi tapi belum dikirim.
// Prototipe: draf hanya terbaca bila petugas mengisi di HP yang sama; mode server: dari HP petugas lewat Supabase.
// Hasil: { kapalId: { shift: { titikKey: status } } }.
// Status tiap checkpoint dari satu draf patroli; null bila draf belum mulai diisi.
function statusDraf(d) {
  if (!d || d.kind !== 'rutin' || d.v !== 2 || !Array.isArray(d.t)) return null;
  const old = d.tk || TITIK_V1, by = Object.fromEntries(old.map((k, i) => [k, d.t[i]]).filter(([, t]) => t));
  const kosong = { items: {}, lain: '', foto: [], catatan: '', tm: {}, total: '', menyala: '' };
  const f = { ...d, t: TITIK.map(T => ({ ...kosong, ...by[T.key] })) };
  const mulai = f.h?.cuacaManual || f.t.some(t => Object.keys(t.items).length || t.foto.length || t.lain);
  if (!mulai) return null;
  return withF(f, () => Object.fromEntries(TITIK.map((T, i) => [T.key, noItems(i).length ? 'temuan' : errRutin(i + 1).length ? 'belum' : 'aman'])));
}
function draftKapal(day) {
  const out = {};
  // Mode server: dari tabel patroli_berjalan (dikirim HP petugas saat mengisi).
  if (CLOUD) { BERJALAN.filter(b => b.tanggal === day).forEach(b => { (out[b.kapal_id] ||= {})[b.shift] = b.status; }); return out; }
  PETUGAS.forEach(p => {
    const d = LS.get('draft.' + p.id), st = d?.tanggal === day ? statusDraf(d) : null;
    if (st) (out[d.kapal] ||= {})[d.key] = st;
  });
  return out;
}
function findings(fl) {
  const closed = LS.get('closed', []), out = [], since = Date.now() - 3 * 864e5;
  R.filter(r => new Date(r.createdAt) > since).forEach(r => {
    const k = KAPAL.find(x => x.id === r.kapalId); if (!k) return; // kapal sudah dihapus
    if (r.type === 'rutin') r.data.titik.forEach(t => temuanTitik(t).forEach((x, n) => out.push({ id: `${r.id}:${t.key}:${x.item || n}`, kid: k.id, kapal: k.nama, titik: t.nama, butir: x.lama ? '' : x.butir, uraian: x.apa, siapa: x.siapa, how: x.bagaimana, at: x.kapan ? new Date(x.kapan).toISOString() : r.createdAt })));
    if (r.type === 'aktivitas' && r.data.selesai?.kejadian === 'ya') { const x = r.data.selesai, tm = x.tm || {}; out.push({ id: r.id, kid: k.id, kapal: k.nama, titik: aktNama(r), uraian: tm.apa || x.uraian, siapa: tm.siapa, how: tm.bagaimana, at: tm.kapan ? new Date(tm.kapan).toISOString() : x.at }); }
  });
  fl.filter(x => x.demo && DEMO_F[x.i]).forEach(x => { const at = x.pagi.at || x.malam.at; if (at) out.push({ id: 'demo-' + x.k.id, kid: x.k.id, kapal: x.k.nama, ...DEMO_F[x.i], at }); });
  return out.filter(f => !closed.includes(f.id)).sort((a, b) => b.at.localeCompare(a.at));
}
const STC = { ok: 'ok', late: 'warn', miss: 'bad', open: 'open', wait: '', off: 'off', tol: 'tol' };
const stLabel = c => (c.kor ? `${c.st === 'late' ? 'Dikoreksi' : 'Selesai - dikoreksi'} ${hm(c.at)}` : { ok: `Lapor ${hm(c.at)}`, late: `Terlambat ${c.at ? hm(c.at) : ''}`, miss: 'Tidak lapor', open: 'Belum lapor', wait: 'Belum dibuka', off: c.usai ? 'Sudah offboard' : 'Belum onboard', tol: 'Toleransi onboard' }[c.st]);
// Kartu kapal di dashboard. Di bawah gambar: aktivitas kapal sekarang (Berlayar, Labuh Jangkar, Loading, Discharge,
// Bunkering) atau Belum onboard. Pojok kanan atas: jumlah checkpoint patroli shift berjalan yang sudah diperiksa (X/X).
function fsKartu(x, key, si, now) {
  const c = x[key], st = cpStates(x, key), nT = c.rep ? c.rep.data.titik.length : NT();
  const done = c.rep || (x.demo && (c.st === 'ok' || c.st === 'late')) ? nT : Object.values(st).filter(v => v === 'aman' || v === 'temuan').length;
  const nc = c.st === 'ok' || c.st === 'late' ? c.st : done ? 'jalan' : 'nol';
  const cnt = c.st === 'off' ? '' : `<span class="fs-n ${nc}" title="Patroli ${esc(si.label)}${c.st === 'tol' ? ' (Toleransi onboard, tidak wajib)' : ''}: ${c.rep || nc === 'ok' || nc === 'late' ? `laporan terkirim${c.at ? ` ${hm(c.at)}` : ''}${c.st === 'late' ? ' (terlambat)' : ''}` : `${done} dari ${nT} titik diperiksa`}">${done}/${nT}</span>`;
  const a = x.akt;
  const status = x.usai ? `<i class="ast off">Sudah offboard</i>${x.k.offStatus === 'setuju' ? (obTem(obKapal(x.k.id)).length ? '<small class="ast-t">Dengan temuan</small>' : '') : `<small>${OB_ST[x.k.offStatus]?.[1] || ''}</small>`}` : !x.onb ? `<i class="ast off">Belum onboard</i>`
    : a ? `<i class="ast k-${esc(a.key)}">${esc(a.nama)}</i><small title="Sejak ${esc(tgl(a.at))} ${hm(a.at)}">${durHari(now - new Date(a.at))}</small>`
    : `<i class="ast none">Aktivitas belum dicatat</i>`;
  const judul = `${x.k.nama}: ${x.usai ? 'sudah offboard' : !x.onb ? 'belum onboard' : a ? a.nama : 'aktivitas belum dicatat'}${cnt ? `, patroli ${si.label} ${done}/${nT} titik${c.st === 'tol' ? ' (Toleransi onboard)' : ''}` : ''}. Lihat detail`;
  return `<a class="fs ${c.st}${x.onb ? '' : ' onb-off'}" href="#/armada/${esc(x.k.id)}" title="${esc(judul)}">${cnt}${cpShip(st)}<b>${esc(x.k.nama)}</b><div class="fs-st">${status}</div></a>`;
}
const fcard = f => `<article class="fcard"><div class="fc-h"><span class="pill bad">Temuan</span><small>${hm(f.at)} ∙ ${tgl(f.at)}</small></div><b>${esc(f.kapal)} ∙ ${esc(f.titik)}</b>${f.butir ? `<span class="muted">${esc(f.butir)}</span>` : ''}<p>${esc(f.uraian)}</p>${f.siapa || f.how ? `<dl class="kv sm">${f.siapa ? `<dt>Who</dt><dd>${esc(f.siapa)}</dd>` : ''}${f.how ? `<dt>How</dt><dd>${esc(f.how)}</dd>` : ''}</dl>` : ''}<button type="button" class="btn sm ghost" data-act="closeF" data-id="${esc(f.id)}">${ic('check', 18)} Tandai selesai ditindaklanjuti</button></article>`;
// Sel kondisi di tabel dashboard: nama, sejak & durasi, lalu tanda bila melebihi batas wajar atau lama tidak dipastikan.
function kondisiSel(r) {
  const k = CEK_AKT.includes(r.akt) && sejakKonf(r) > KONF_SUP * 3600e3, b = lewatBatas(r);
  return `<b>${esc(aktNama(r))}</b><small>sejak ${tgl(r.data.mulai.at)} ${hm(r.data.mulai.at)} ∙ ${lamaJalan(r)}</small>${b ? `<span class="pill warn">Lebih dari ${BATAS_JAM[r.akt]} j</span> ` : ''}${k ? `<span class="pill bad" title="Terakhir dipastikan ${tgl(konfAt(r))} ${hm(konfAt(r))}">Belum dicek ${durHari(sejakKonf(r))}</span>` : ''}`;
}
function vDashboard() {
  const now = new Date(), s = slotNow(now), si = slotInfo(s.key, s.tanggal), fl = fleet(), fs = findings(fl), n = KAPAL.length;
  const c = st => fl.filter(x => x[s.key].st === st).length;
  const ok = c('ok'), late = c('late'), miss = c('miss'), wait = c('wait'), cekN = fl.filter(x => x.onb && x.kond && (lewatBatas(x.kond) || (CEK_AKT.includes(x.kond.akt) && sejakKonf(x.kond) > KONF_SUP * 3600e3))).length, secUp = fl.filter(x => x.sec && x.sec.l !== '1').length;
  // Kapal yang belum onboard (belum ada petugas di atas kapal) dan kapal Toleransi onboard yang belum mengirim laporan
  // tidak dihitung dalam kepatuhan patroli. Laporan dari shift Toleransi onboard dihitung sudah lapor.
  const tolN = c('tol'), nOn = n - c('off') - tolN, offN = fl.filter(x => !x.onb && !x.usai).length, usaiN = fl.filter(x => x.usai).length, obN = obAntre().length;
  const head = !nOn ? (tolN ? `Patroli ${si.label} tidak wajib: ${tolN} kapal Toleransi onboard` : 'Belum ada kapal yang onboard') : wait === nOn ? `Patroli ${si.label} dibuka pukul ${pad(si.start.getHours())}.00` : `${ok + late} dari ${nOn} kapal sudah lapor patroli ${si.label}`;
  const sev = x => { const st = x[s.key].st; return st === 'miss' ? 0 : fs.some(f => f.kid === x.k.id) ? 1 : st === 'late' ? 2 : st === 'open' ? 3 : st === 'ok' ? 4 : st === 'off' ? 6 : 5; }; // tol = 5
  const rows = [...fl].sort((a, b) => sev(a) - sev(b) || a.k.nama.localeCompare(b.k.nama));
  const pillSt = x => `<span class="pill ${STC[x.st]}">${stLabel(x)}</span>`;
  const none = '<span class="muted">–</span>';
  return {
    wide: true, nav: false, cls: 'dash', title: 'Dashboard supervisor', sub: `${tglPanjang(now)} ∙ diperbarui ${hm(now)}`,
    right: supRight('dashboard'),
    body: !n ? `<section class="dhero"><h1>Belum ada kapal</h1><p>Mulai dengan mengimpor daftar personel dari Excel di halaman <a href="#/petugas" style="color:inherit">Data petugas</a>. Kapal di kolom KAPAL ikut ditambahkan otomatis.</p></section>` : `<section class="dhero"><h1>${head}</h1>
${offN ? `<p class="dh-onb">${ic('anchor', 16)}<span><b>${offN} kapal belum onboard</b>: belum ada petugas di atas kapal, jadi tidak dihitung tidak lapor. Start onboard diisi di <a href="#/kapal">Data kapal</a> atau dicatat petugas dari HP.</span></p>` : ''}
${tolN ? `<p class="dh-onb">${ic('anchor', 16)}<span><b>${tolN} kapal Toleransi onboard</b>: onboard di tengah ${si.label}, jadi patroli shift ini tidak wajib dan tidak dihitung tidak lapor. Bila petugas tetap mengirim laporan, kapalnya ikut dihitung sudah lapor.</span></p>` : ''}
${usaiN ? `<p class="dh-onb">${ic('logout', 16)}<span><b>${usaiN} kapal sudah offboard</b>: tidak lagi wajib lapor. ${obN ? '' : 'Semua exit clearance sudah diperiksa atau sedang diperbaiki petugas.'}</span></p>` : ''}
${obN ? `<a class="ob-dh" href="#/boarding/offboard">${ic('alert', 20)}<span><b>${obN} exit clearance menunggu verifikasi</b><small>${esc(obAntre().map(r => shipName(r.kapalId)).join(', '))}</small></span><i>Periksa${ic('chev', 18)}</i></a>` : ''}
<div class="kf"><div class="${miss ? 'hot' : ''}"><b>${miss}</b><span>terlewat, tidak lapor</span></div><div class="${secUp ? 'hot' : ''}"><b>${secUp}</b><span>kapal security level 2–3</span></div><div class="${fs.length ? 'hot' : ''}"><b>${fs.length}</b><span>temuan terbuka</span></div><div class="${cekN ? 'hot' : ''}"><b>${cekN}</b><span>aktivitas perlu dicek</span></div></div>
<div class="fleet">${fl.map(x => fsKartu(x, s.key, si, now)).join('')}</div>
<p class="cpleg"><span><i class="aman"></i>Checkpoint aman</span><span><i class="temuan"></i>Ada temuan</span><span><i class="belum"></i>Belum diperiksa ${esc(si.label)}</span><span><b class="cpn">X/X</b>Titik patroli ${esc(si.label)} yang sudah diperiksa</span><span class="cphint">${ic('eye', 15)}Klik kapal untuk melihat detailnya</span></p></section>
<div class="dgrid"><section><h2 class="sec">Kepatuhan hari ini</h2><div class="tw"><table class="stack"><thead><tr><th>Kapal</th><th>Security level</th><th>${SLOTS.pagi.label}</th><th>${SLOTS.malam.label}</th><th>Aktivitas kapal</th><th>Temuan</th></tr></thead><tbody>${rows.map(x => {
      const nf = fs.filter(f => f.kid === x.k.id).length;
      return `<tr><td><a class="tk" href="#/armada/${esc(x.k.id)}"><b>${esc(x.k.nama)}</b></a><small>${esc(x.k.jenis)}</small></td><td data-l="Security level">${x.sec ? `${secPill(x.sec.l)}${x.sec.at ? `<small>per ${hm(x.sec.at)} ∙ ${tgl(x.sec.at)}</small>` : ''}` : none}</td><td data-l="${SLOTS.pagi.label}">${pillSt(x.pagi)}</td><td data-l="${SLOTS.malam.label}">${pillSt(x.malam)}</td><td data-l="Aktivitas kapal">${x.usai ? `<span class="muted">${x.k.offStatus === 'setuju' && obTem(obKapal(x.k.id)).length ? 'Offboard dengan temuan' : 'Sudah offboard'}</span>` : x.kond ? kondisiSel(x.kond) : x.run.length ? x.run.map(r => `${esc(r.nama)} <small>sejak ${hm(r.at)}</small>`).join('') : `<span class="muted">${x.onb ? 'Belum tercatat' : 'Belum onboard'}</span>`}${x.sdg.map(sdgPill).join('')}</td><td data-l="Temuan">${nf ? `<span class="pill bad">${nf} terbuka</span>` : none}</td></tr>`;
    }).join('')}</tbody></table></div></section>
<aside><h2 class="sec">Temuan terbuka</h2>${fs.length ? fs.map(fcard).join('') : '<p class="empty">Tidak ada temuan terbuka.</p>'}
${nilaiHtml(now)}</aside></div>
${CLOUD ? '' : '<p class="note">Prototipe: kapal yang belum punya laporan dari perangkat ini memakai data contoh supaya dashboard terlihat terisi.</p>'}`,
  };
}

/* ---------- Rekap seluruh tanggal (halaman Laporan dan PDF Laporan Standar) ---------- */
// Total sejak laporan/onboard pertama sampai sekarang. Mode server: aplikasi hanya memuat laporan 7 hari terakhir, jadi untuk
// rekap diambil kolom ringan semua laporan (jenis, kapal, tanggal, shift; tanpa isi dan foto) ditambah titik laporan yang ada
// temuannya. Hasilnya di memori, diambil ulang tiap 15 menit; laporan yang termuat di HP ini (R) selalu menang karena lebih baru.
const REKAP_ULANG = 15 * 60000;
const rekap = { rows: null, lagi: 0, muat: null, err: '' }; // lagi = waktu boleh mengambil lagi
function pastikanRekap() {
  if (CLOUD && supOk() && !rekap.muat && navigator.onLine && Date.now() >= rekap.lagi) muatRekap();
}
// Untuk PDF: tunggu rekap selesai dimuat (dicoba lagi bila sebelumnya gagal). Hasil false = rekap tidak tersedia.
async function rekapSiap() {
  if (!CLOUD) return true;
  if (!rekap.muat && navigator.onLine && (!rekap.rows || Date.now() >= rekap.lagi)) muatRekap();
  if (rekap.muat) await rekap.muat;
  return !!rekap.rows;
}
function muatRekap() {
  rekap.muat = tarikRekap()
    .then(rows => { rekap.rows = rows; rekap.err = ''; rekap.lagi = Date.now() + REKAP_ULANG; },
      e => { console.warn('Rekap belum termuat', e); rekap.err = pesanAwan(e, 'Rekap belum termuat'); rekap.lagi = Date.now() + 50000; })
    .finally(() => { rekap.muat = null; if (['laporan', 'dashboard'].includes(route().r) && bolehRender()) render(); });
}
async function tarikRekap() {
  // Server memberi paling banyak 1000 baris per permintaan: ambil per halaman sampai habis.
  const semua = async (kolom, saring = q => q) => {
    const out = [];
    for (let i = 0; ; i += 1000) {
      const { data, error } = await saring(sbS.from('laporan').select(kolom)).order('dibuat', { ascending: true }).order('id', { ascending: true }).range(i, i + 999);
      if (error) throw error;
      out.push(...data);
      if (data.length < 1000) return out;
    }
  };
  const [baris, temuan, kejadian] = await Promise.all([
    semua('id, jenis, kapal_id, petugas_id, dibuat, tanggal:isi->data->>tanggal, shift:isi->data->>key, akt:isi->>akt, selesai:isi->data->selesai->>at, ref:isi->data->>akt, tahap:isi->data->>tahap, jenisDok:isi->data->>jenis, no:isi->data->>no, tgl:isi->data->>tgl'),
    semua('id, titik:isi->data->titik', q => q.contains('isi', { data: { titik: [{ status: 'temuan' }] } })),
    semua('id', q => q.contains('isi', { data: { selesai: { kejadian: 'ya' } } })),
  ]);
  const tem = new Map([...temuan.map(x => [x.id, temuanOf({ type: 'rutin', data: { titik: x.titik } })]), ...kejadian.map(x => [x.id, 1])]);
  return baris.map(x => ({ id: x.id, type: x.jenis, kapalId: x.kapal_id, day: x.jenis === 'rutin' ? x.tanggal : ymd(new Date(x.dibuat)), key: x.shift, tem: tem.get(x.id) || 0,
    pid: x.petugas_id, at: x.dibuat, akt: x.akt, selesai: x.selesai, ref: x.ref, tahap: x.tahap, jenisDok: x.jenisDok, no: x.no, tgl: x.tgl }));
}
// Semua laporan sebagai baris ringan: hasil tarikRekap, ditimpa laporan yang termuat di HP ini. Dipakai rekap dan penilaian.
// akt/selesai = jenis dan waktu selesai aktivitas; ref/tahap/jenisDok/no/tgl = isian dokumen (ref = id aktivitas terkait).
function barisRekap() {
  const per = new Map((rekap.rows || []).map(x => [x.id, x]));
  R.forEach(r => per.set(r.id, { id: r.id, type: r.type, kapalId: r.kapalId, day: tglLap(r), key: r.data.key, tem: temuanOf(r),
    pid: r.petugasId, at: r.createdAt, akt: r.akt, selesai: r.data.selesai?.at, ref: r.data.akt, tahap: r.data.tahap, jenisDok: r.data.jenis, no: r.data.no, tgl: r.data.tgl }));
  return [...per.values()];
}
// Shift selesai yang dihitung untuk kepatuhan, per kapal: [{ k, day, si, lapor }]. Tanpa lapor = missed. Isinya semua shift wajib,
// ditambah shift tidak wajib (mis. Toleransi onboard) yang tetap dilaporkan: dihitung sudah lapor, sama dengan dashboard.
// Mulai sehari sebelum onboard pertama: onboard pukul 00.00–06.00 = Toleransi onboard untuk Shift 2 tanggal sebelumnya.
function shiftDihitung(rows, now) {
  const lapor = new Set(rows.filter(x => x.type === 'rutin').map(x => `${x.kapalId}|${x.day}|${x.key}`)), hariIni = ymd(now), out = [];
  KAPAL.filter(mulaiPertama).forEach(k => {
    for (let d = geserHari(mulaiPertama(k), -1); d <= hariIni; d = geserHari(d, 1)) KEYS_SHIFT.forEach(key => {
      const si = slotInfo(key, d), ada = lapor.has(`${k.id}|${d}|${key}`); if (now < si.end || !(ada || wajibShift(k, si))) return;
      out.push({ k, day: d, si, lapor: ada });
    });
  });
  return out;
}
// Definisi angka sama dengan halaman Laporan: aman = laporan patroli tanpa temuan (shift missed tidak punya laporan, jadi tidak
// pernah ikut); temuan = jumlah temuan patroli dan kejadian
// aktivitas; missed = shift wajib yang sudah selesai tanpa laporan (belum onboard dan Toleransi onboard tidak dihitung);
// dokumen = sounding, Letter of Protest, dan dokumen lain.
function hitungRekap(now = new Date()) {
  const rows = barisRekap(), hariIni = ymd(now), n = t => rows.filter(x => x.type === t).length;
  const dihitung = shiftDihitung(rows, now), shift = dihitung.length, missed = dihitung.filter(x => !x.lapor).length;
  const awal = [hariIni, ...rows.map(x => x.day), ...KAPAL.map(mulaiPertama)].filter(Boolean).sort()[0];
  return { awal, hari: Math.round((fromYmd(hariIni) - fromYmd(awal)) / 864e5) + 1, shift, missed,
    patroli: n('rutin'), aman: rows.filter(x => x.type === 'rutin' && !x.tem).length, temuan: rows.reduce((a, x) => a + x.tem, 0),
    aktivitas: n('aktivitas'), sounding: n('sounding'), lop: n('lop'), lain: n('dokumen') };
}
// Isi kotak rekap, sama untuk halaman Laporan dan PDF. d = hasil hitungRekap, atau null selama belum termuat (hanya judulnya).
// rinci = halaman rincian yang dibuka kotak itu (lihat RINCI); kosong bila jumlahnya 0. ketPdf = keterangan lebih pendek untuk PDF.
function rekapIsi(d) {
  // Persen dibulatkan ke bawah supaya 100% hanya tertulis bila memang semuanya.
  const f = v => v.toLocaleString('id-ID'), pct = (a, b) => (b ? Math.floor((a / b) * 100) : 0), v = x => (d ? f(x) : null), z = d || {};
  return {
    sejak: d ? fromYmd(d.awal).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '', hari: v(z.hari),
    patroli: v(z.patroli), patuh: d ? pct(d.shift - d.missed, d.shift) : 0, shift: z.shift || 0,
    patuhKet: d ? (d.shift ? `${f(d.shift - d.missed)} dari ${f(d.shift)} shift sudah dilaporkan` : 'Belum ada shift wajib yang selesai') : '',
    kotak: [
      { cls: d ? 'ok' : '', ikon: 'check', label: 'Total aman', n: v(z.aman), ket: !z.patroli ? 'Belum ada patroli' : `${pct(z.aman, z.patroli)}% patroli tanpa temuan${z.missed ? `, tidak termasuk ${f(z.missed)} missed` : ''}`, ketPdf: z.missed && z.patroli ? `${pct(z.aman, z.patroli)}%, tidak termasuk ${f(z.missed)} missed` : '' },
      { cls: z.temuan ? 'bad' : '', ikon: 'alert', label: 'Total temuan', n: v(z.temuan), ket: z.temuan ? 'dari patroli dan aktifitas' : 'Tidak ada temuan' },
      { rinci: z.missed ? 'missed' : '', cls: z.missed ? 'warn' : '', ikon: 'clock', label: 'Total missed', n: v(z.missed), ket: z.missed ? 'shift wajib tidak dilaporkan' : 'Tidak ada shift terlewat' },
      { rinci: z.aktivitas ? 'aktivitas' : '', cls: '', ikon: 'anchor', label: 'Total aktifitas', n: v(z.aktivitas), ket: 'aktifitas kapal tercatat' },
      { rinci: z.sounding + z.lop + z.lain ? 'dokumen' : '', cls: '', ikon: 'doc', label: 'Total dokumen tersubmit', n: v(z.sounding + z.lop + z.lain), ket: d ? `${f(d.sounding)} sounding ∙ ${f(d.lop)} LoP ∙ ${f(d.lain)} dokumen lain` : '' },
    ],
  };
}
function rekapHtml(now) {
  pastikanRekap();
  const d = !CLOUD || rekap.rows ? hitungRekap(now) : null, x = rekapIsi(d), v = n => n ?? '<i class="rk-sk" aria-hidden="true"></i>';
  const info = d ? `${esc(x.sejak)} sampai sekarang ∙ ${x.hari} hari` : rekap.err ? esc(rekap.err) : navigator.onLine ? 'Memuat semua laporan dari server…' : 'Perlu sinyal untuk memuat rekap dari server.';
  return `<aside class="rk" aria-labelledby="rk-h"><div class="rk-h"><h2 class="sec" id="rk-h">Rekap seluruh tanggal</h2><p>${info}</p></div>
<dl class="rk-g"${d ? '' : ' aria-busy="true"'}>
<div class="rk-t rk-u"><dt><span class="rk-i">${ic('shield', 20)}</span>Total patroli rutin</dt><dd><b>${v(x.patroli)}</b><span class="rk-m"><i style="width:${x.patuh}%"></i></span><small>${!d ? '&nbsp;' : x.shift ? `Kepatuhan <strong>${x.patuh}%</strong> ∙ ${x.patuhKet}` : x.patuhKet}</small></dd></div>
${x.kotak.map(k => `<div class="rk-t ${k.cls}${k.rinci ? ' rk-l' : ''}"><dt><span class="rk-i">${ic(k.ikon, 18)}</span>${k.label}</dt><dd><b>${v(k.n)}</b><small>${d ? k.ket : '&nbsp;'}</small>${k.rinci ? `<a class="rk-go" href="#/laporan/rekap/${k.rinci}" aria-label="Lihat detail ${k.label}">Lihat detail${ic('chev', 16)}</a>` : ''}</dd></div>`).join('\n')}
</dl></aside>`;
}
// Ikon untuk PDF (jsPDF tidak bisa memakai SVG): garis di kotak 24 × 24, bentuknya sama dengan ICON di aplikasi.
// Tiap garis: [x awal, y awal, geseran (2 angka = lurus, 6 angka = lengkung), tertutup]; c = lingkaran [x, y, jari-jari].
const IKON_PDF = {
  shield: { g: [[12, 3, [[7.5, 3], [0, 5.5], [0, 4.6, -3.2, 8.2, -7.5, 9.5], [-4.3, -1.3, -7.5, -4.9, -7.5, -9.5], [0, -5.5]], 1], [8.8, 12, [[2.3, 2.3], [4.2, -4.6]]]] },
  check: { g: [[5, 12.5, [[4.5, 4.5], [9.5, -9.5]]]] },
  alert: { g: [[12, 3.5, [[9, 16], [-18, 0]], 1], [12, 10, [[0, 4.5]]], [12, 17, [[0, 0.3]]]] },
  clock: { g: [[12, 7.5, [[0, 4.5], [3, 2]]]], c: [[12, 12, 8.5]] },
  anchor: { g: [[12, 7, [[0, 14]]], [8, 10.5, [[8, 0]]], [4.5, 13.5, [[0, 4.14, 3.36, 7.5, 7.5, 7.5], [4.14, 0, 7.5, -3.36, 7.5, -7.5]]]], c: [[12, 5, 2]] },
  doc: { g: [[6, 3, [[8, 0], [4, 4], [0, 14], [-12, 0]], 1], [14, 3, [[0, 4], [4, 0]]], [9, 12, [[6, 0]]], [9, 16, [[6, 0]]]] },
};
function ikonPdf(doc, nama, x, y, sisi, warna) {
  const k = sisi / 24, I = IKON_PDF[nama];
  doc.setDrawColor(...warna); doc.setLineWidth(1.9 * k); doc.setLineCap('round'); doc.setLineJoin('round');
  I.g.forEach(([a, b, geser, tutup]) => doc.lines(geser, x + a * k, y + b * k, [k, k], 'S', !!tutup));
  (I.c || []).forEach(([a, b, r]) => doc.circle(x + a * k, y + b * k, r * k, 'S'));
  doc.setLineCap('butt'); doc.setLineJoin('miter');
}
// Rekap di PDF: kotak biru patroli di kiri (dua baris), lalu 3 + 2 kotak. y = tepi atas kotak; tinggi seluruhnya REKAP_PDF_T mm.
const REKAP_PDF_T = 55;
function gambarRekapPdf(doc, x, y0, M, lebar) {
  const NAVY = [11, 31, 75], INK = [10, 22, 48], MUTED = [78, 92, 116], LINE = [214, 220, 230], S2 = [242, 244, 248], PUTIH = [255, 255, 255];
  const WARNA = { ok: [10, 127, 90], bad: [232, 64, 28], warn: [184, 90, 0] }, celah = 3, t = (REKAP_PDF_T - celah) / 2, wu = 45, wk = lebar - wu - celah;
  const tulis = (s, a, b, ukuran, warna, tebal) => { doc.setFont('helvetica', tebal ? 'bold' : 'normal'); doc.setFontSize(ukuran); doc.setTextColor(...warna); doc.text(typeof s === 'string' ? pdfT(s) : s, a, b); };
  const chip = (nama, a, b, latar, warna) => { doc.setFillColor(...latar); doc.roundedRect(a, b, 6.4, 6.4, 1.6, 1.6, 'F'); ikonPdf(doc, nama, a + 1.3, b + 1.3, 3.8, warna); };
  doc.setFillColor(...NAVY); doc.roundedRect(M, y0, wu, REKAP_PDF_T, 2.6, 2.6, 'F');
  chip('shield', M + 4, y0 + 4, [41, 58, 103], PUTIH); tulis('Total patroli rutin', M + 12.4, y0 + 8.3, 8.8, PUTIH, 1);
  let fs = 40; doc.setFont('helvetica', 'bold'); doc.setFontSize(fs); while (fs > 18 && doc.getTextWidth(x.patroli) > wu - 8) doc.setFontSize(fs -= 1);
  tulis(x.patroli, M + 3.6, y0 + 32, fs, PUTIH, 1);
  doc.setFillColor(36, 78, 94); doc.roundedRect(M + 4, y0 + 37.4, wu - 8, 1.6, 0.8, 0.8, 'F');
  if (x.patuh) { doc.setFillColor(61, 220, 151); doc.roundedRect(M + 4, y0 + 37.4, Math.max(1.6, ((wu - 8) * x.patuh) / 100), 1.6, 0.8, 0.8, 'F'); }
  if (x.shift) tulis(`Kepatuhan ${x.patuh}%`, M + 4, y0 + 43.8, 7.8, PUTIH, 1);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7.4);
  tulis(doc.splitTextToSize(pdfT(x.patuhKet), wu - 8), M + 4, y0 + (x.shift ? 47.6 : 43.8), 7.4, [168, 183, 216]);
  x.kotak.forEach((k, i) => {
    const atas = i < 3, n = atas ? 3 : 2, w = (wk - celah * (n - 1)) / n, a = M + wu + celah + (atas ? i : i - 3) * (w + celah), b = y0 + (atas ? 0 : t + celah), c = WARNA[k.cls];
    doc.setFillColor(...PUTIH); doc.setDrawColor(...LINE); doc.setLineWidth(0.3); doc.roundedRect(a, b, w, t, 2.6, 2.6, 'FD');
    chip(k.ikon, a + 3.6, b + 3.6, c || S2, c ? PUTIH : MUTED); tulis(k.label, a + 12, b + 7.9, 8.6, INK, 1);
    tulis(k.n, a + 3.5, b + 18.4, 20, ['bad', 'warn'].includes(k.cls) ? c : INK, 1);
    const ket = k.ketPdf || k.ket; let uk = 7.4; doc.setFont('helvetica', 'normal'); doc.setFontSize(uk); while (uk > 5.5 && doc.getTextWidth(pdfT(ket)) > w - 6.4) doc.setFontSize(uk -= 0.1);
    tulis(ket, a + 3.6, b + 22.9, uk, MUTED);
  });
}

/* ---------- Penilaian: Best Petugas, Best Kapal, Best Reporting (dashboard, seluruh periode) ---------- */
// Yang dinilai persentase terhadap kesempatan masing-masing, bukan jumlah total, supaya hari onboard dan jumlah operasi
// yang berbeda tetap adil. Nilai ditarik ke rata-rata armada (tarik*): data sedikit tidak langsung 100%, dan kapal tanpa operasi
// tidak untung maupun rugi. Jumlah temuan dan koreksi sengaja tidak dinilai supaya petugas tidak enggan melapor.
const NILAI = {
  patroli: 70, sounding: 30, bonus: 10, // bobot; bonus = nilai plus dokumen (LoP dan dokumen lain), paling banyak
  perDok: 5, // bonus untuk 1 dokumen per operasi
  tarikKapal: 4, tarikPetugas: 2, tarikOps: 2, // shift / operasi bernilai rata-rata armada yang ditambahkan
  minKapal: 10, minPetugas: 5, // syarat ikut peringkat: shift wajib kapal, jatah shift petugas
  tungguSdg: 24 * 3600e3, // operasi tanpa sounding baru dinilai setelah selesai selama ini
  penuhRep: 4, // Best Reporting: dokumen per operasi untuk skor 100 (sounding Sebelum dan Sesudah + 2 dokumen lain)
};
// Dokumen unik: jenis + nomor (atau tanggal bila tanpa nomor) + aktivitas yang sama dihitung sekali, untuk pengirim pertama.
// Sounding hanya tahap Sebelum/Sesudah yang ditautkan ke operasi, satu per tahap.
function dokumenUnik(rows, ops) {
  const rapiT = v => String(v || '').trim().toUpperCase().replace(/\s+/g, ' '), ada = new Map();
  [...rows].sort((a, b) => new Date(a.at) - new Date(b.at)).forEach(x => {
    let k;
    if (x.type === 'sounding') { if (!['Sebelum', 'Sesudah'].includes(x.tahap) || !ops.has(x.ref)) return; k = [x.ref, x.tahap]; }
    else if (x.type === 'lop' || x.type === 'dokumen') k = [rapiT(x.jenisDok), rapiT(x.no) || x.tgl || '', x.ref || ''];
    else return;
    k = [x.kapalId, x.type, ...k].join('|');
    if (!ada.has(k)) ada.set(k, x);
  });
  return [...ada.values()];
}
function hitungNilai(now = new Date()) {
  const N = NILAI, rows = barisRekap(), hariIni = ymd(now), bagi = (a, b) => (b ? a / b : 0);
  const cache = {}, timBulan = (kid, m) => (cache[m] ??= tugasBulan(m))[kid] || [];
  const P = new Map(PETUGAS.map(p => [p.id, { id: p.id, nama: namaP(p), kapal: new Set(), jatah: 0, lapor: 0, missed: 0, ops: 0, opsN: 0, ses: 0, dok: 0 }]));
  const K = new Map(KAPAL.filter(mulaiPertama).map(k => [k.id, { id: k.id, nama: k.nama, k, wajib: 0, lapor: 0, ops: 0, opsN: 0, ses: 0, dok: 0, dokB: 0, lop: 0 }]));
  // Patroli: shift wajib yang sudah selesai. Satu shift dilaporkan beberapa petugas = nilainya dibagi rata.
  const lapor = new Map();
  rows.filter(x => x.type === 'rutin').forEach(x => { const k = `${x.kapalId}|${x.day}|${x.key}`; lapor.set(k, (lapor.get(k) || new Set()).add(x.pid)); });
  K.forEach(x => {
    for (let d = mulaiPertama(x.k); d <= hariIni; d = geserHari(d, 1)) KEYS_SHIFT.forEach(key => {
      const si = slotInfo(key, d); if (now < si.end || !wajibShift(x.k, si)) return;
      const oleh = lapor.get(`${x.id}|${d}|${key}`), tim = timBulan(x.id, d.slice(0, 7));
      x.wajib++; if (oleh) x.lapor++;
      tim.forEach(pid => { const p = P.get(pid); if (p) { p.jatah += 1 / tim.length; p.kapal.add(x.nama); if (!oleh) p.missed++; } });
      oleh?.forEach(pid => { const p = P.get(pid); if (p) p.lapor += 1 / oleh.size; });
    });
  });
  // Operasi (Loading, Discharge, Bunkering) dan sounding Sesudah-nya. Nilai sounding petugas = nilai tim kapalnya.
  const ops = new Map(rows.filter(x => x.type === 'aktivitas' && SDG_AKT.includes(x.akt) && K.has(x.kapalId)).map(x => [x.id, x]));
  const dok = dokumenUnik(rows.filter(x => K.has(x.kapalId)), ops), adaSes = new Set(dok.filter(x => x.type === 'sounding' && x.tahap === 'Sesudah').map(x => x.ref));
  ops.forEach(o => {
    const s = adaSes.has(o.id) ? 1 : 0, n = s || (o.selesai && now - new Date(o.selesai) > N.tungguSdg) ? 1 : 0, tim = timBulan(o.kapalId, bulanKey(new Date(o.at)));
    const k = K.get(o.kapalId); k.ops++; k.opsN += n; k.ses += s;
    tim.forEach(pid => { const p = P.get(pid); if (p) { p.ops += 1 / tim.length; p.opsN += n; p.ses += s; } });
  });
  dok.forEach(x => { const k = K.get(x.kapalId), b = x.type !== 'sounding'; k.dok++; if (x.type === 'lop') k.lop++; if (b) { k.dokB++; const p = P.get(x.pid); if (p) p.dok++; } });
  const ks = [...K.values()], jml = f => ks.reduce((a, x) => a + x[f], 0);
  const rP = bagi(jml('lapor'), jml('wajib')), rS = bagi(jml('ses'), jml('opsN')), rD = bagi(jml('dok'), jml('ops'));
  const skor = (x, lap, wjb, tarik, d) => {
    x.bonus = Math.min(N.bonus, (N.perDok * d) / Math.max(1, x.ops));
    x.pPat = (N.patroli * (lap + tarik * rP)) / (wjb + tarik); x.pSdg = (N.sounding * (x.ses + N.tarikOps * rS)) / (x.opsN + N.tarikOps);
    x.skor = x.pPat + x.pSdg + x.bonus;
  };
  ks.forEach(x => { skor(x, x.lapor, x.wajib, N.tarikKapal, x.dokB); x.indeks = (x.dok + N.tarikOps * rD) / (x.ops + N.tarikOps); x.skorRep = Math.min(100, (x.indeks / N.penuhRep) * 100); });
  const ps = [...P.values()].filter(p => p.jatah > 0);
  // Jatah dibulatkan ke bawah hanya bila tidak ada shift missed: 9 shift berdua = 4, supaya petugas yang kebagian 4 shift tidak
  // dirugikan. Bila ada missed, jatah tidak dibulatkan (11 shift = 5,5), supaya shift missed selalu mengurangi nilai.
  ps.forEach(p => { p.jatahAsli = p.jatah; if (!p.missed) p.jatah = Math.floor(p.jatah + 1e-6); skor(p, Math.min(p.lapor, p.jatah), p.jatah, N.tarikPetugas, p.dok); });
  // Urut skor (Best Reporting: indeks = dokumen per operasi sebelum dibatasi 100), lalu penentu seri: dokumen, shift dilaporkan, shift wajib. Masih sama = peringkat bersama.
  const urut = (arr, ikut, kunci) => {
    const l = arr.filter(ikut).map(x => ({ ...x, kunci: kunci(x).map(v => Math.round(v * 100) / 100) }));
    const beda = (a, b) => { const i = a.kunci.findIndex((v, j) => v !== b.kunci[j]); return i < 0 ? 0 : b.kunci[i] - a.kunci[i]; };
    l.sort((a, b) => beda(a, b) || a.nama.localeCompare(b.nama));
    l.forEach((x, i) => { x.no = i && !beda(l[i - 1], x) ? l[i - 1].no : i + 1; });
    return { urut: l, belum: arr.filter(x => !ikut(x)).sort((a, b) => a.nama.localeCompare(b.nama)) };
  };
  const satu = v => Math.round(v * 10) / 10;
  return {
    petugas: urut(ps, p => p.jatah >= N.minPetugas, p => [satu(p.skor), p.dok, p.lapor, p.jatahAsli]),
    kapal: urut(ks, x => x.wajib >= N.minKapal, x => [satu(x.skor), x.dokB, x.lapor, x.wajib]),
    reporting: urut(ks, x => x.wajib >= N.minKapal && x.ops > 0 && x.dok > 0, x => [x.indeks, x.dok, x.lapor, x.wajib]),
  };
}
const angkaId = (n, d = 1) => n.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
const angkaPas = n => n.toLocaleString('id-ID', { maximumFractionDigits: 1 });
// Gambar medali: pita dan warna lencana berbeda tiap penghargaan, lambangnya pet perwira, kapal tanker, dan dokumen bersegel.
// Gradien dipakai bersama (MEDALI_DEFS, sekali di bagian Penilaian).
const MEDALI_DEFS = `<svg width="0" height="0" class="bn-defs" aria-hidden="true"><defs>
${[['emas', '#fff3c4', '#f2c14e', '#a86a12'], ['perak', '#ffffff', '#c3ccd9', '#74829a'], ['perunggu', '#ffe0c2', '#d08a54', '#7d4318']].map(([n, x, y, z]) => `<linearGradient id="md-${n}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${x}"/><stop offset=".45" stop-color="${y}"/><stop offset="1" stop-color="${z}"/></linearGradient>`).join('')}
${[['petugas', '#3f7be0', '#143a86'], ['kapal', '#1fa3a8', '#075a63'], ['reporting', '#c9483d', '#7a1c20']].map(([n, x, y]) => `<radialGradient id="ml-${n}" cx=".38" cy=".3" r=".85"><stop offset="0" stop-color="${x}"/><stop offset="1" stop-color="${y}"/></radialGradient>`).join('')}
</defs></svg>`;
const MEDALI = {
  petugas: { pita: ['#1f56b5', '#ffffff', '#f2c14e'], g: `<path d="M27 81c0-10 9-15.500 21-15.500S69 71 69 81c0 3-3 5-6 6H33c-3-1-6-3-6-6Z" fill="#fff"/><path d="M27 81c2-7 10-9 21-9s19 2 21 9c0 3-3 5-6 6H33c-3-1-6-3-6-6Z" fill="#dbe4f3"/><path d="M33 86c9-2.500 21-2.500 30 0l1 7c-10-2.600-22-2.600-32 0Z" fill="#0b1f4b"/><path d="M32 92.500c10-2.800 22-2.800 32 0-1 6-8 9.500-16 9.500s-15-3.500-16-9.500Z" fill="#081633"/><path d="M34 95.500c8-2 20-2 28 0" fill="none" stroke="#f2c14e" stroke-width="1.600" stroke-linecap="round"/><path d="m48 75.500 2.200 4.300 4.800.7-3.500 3.300.9 4.700-4.400-2.300-4.400 2.300.9-4.700-3.500-3.300 4.800-.7Z" fill="url(#md-emas)" stroke="#a86a12" stroke-width=".5"/>` },
  kapal: { pita: ['#0b7c86', '#ffffff', '#0b1f4b'], g: `<path d="M57 72h8v12h-8z" fill="#f2c14e"/><path d="M57 72h8v3.500h-8z" fill="#0b1f4b"/><path d="M51 76h9v10h-9z" fill="#fff"/><path d="M53 78.500h5M53 81.500h5" stroke="#0b7c86" stroke-width="1.500"/><path d="M29 83h19v3H29z" fill="#dbe4f3"/><path d="M33 83v-5M39 83v-6M45 83v-5" stroke="#fff" stroke-width="1.800" stroke-linecap="round"/><path d="M24 86h47l-5 12H31Z" fill="#e8502a"/><path d="M24 86h47l-1.200 3H25.800Z" fill="#fff"/><path d="M23 99c4-3 7-3 10.500 0s7 3 10.500 0 7-3 10.500 0 7 3 10.500 0 5-2.500 8-1" fill="none" stroke="#fff" stroke-width="2.200" stroke-linecap="round"/><path d="M31 105c3.500-2.500 6-2.500 9 0s6 2.500 9 0 6-2.500 9 0 4 2 7 .5" fill="none" stroke="#9fe3e6" stroke-width="1.800" stroke-linecap="round"/>` },
  reporting: { pita: ['#b3362f', '#ffffff', '#b3362f'], g: `<path d="M36 67h17l9 9v28H36z" fill="#fff"/><path d="M53 67v9h9Z" fill="#c8d3e6"/><path d="M41 77h8M41 83h15M41 89h12" stroke="#7f8fae" stroke-width="2.200" stroke-linecap="round"/><path d="m55 99-2.500 9 5.500-2.500 5.500 2.500-2.500-9Z" fill="#0b1f4b"/><circle cx="58" cy="96" r="7.500" fill="url(#md-emas)" stroke="#a86a12" stroke-width=".7"/><path d="m54.700 96.200 2.300 2.300 4.300-4.600" fill="none" stroke="#5e3806" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round"/>` },
};
const GERIGI = Array.from({ length: 48 }, (_, i) => { const a = (i * Math.PI) / 24, r = i % 2 ? 36.5 : 40; return `${(48 + r * Math.cos(a)).toFixed(1)},${(87 + r * Math.sin(a)).toFixed(1)}`; }).join(' ');
function medali(j) {
  const { pita: [a, b, c], g } = MEDALI[j];
  return `<svg class="bn-m" viewBox="0 0 96 130" aria-hidden="true"><g><path d="M22 0h52L60 46H36Z" fill="${a}"/><path d="M31 0h8l5 46h-4.500ZM57 0h8l-8.500 46H52Z" fill="${b}"/><path d="M44 0h8l-1.500 46h-5Z" fill="${c}"/><path d="M36 41h24v5H36z" fill="url(#md-emas)"/>
<polygon points="${GERIGI}" fill="url(#md-emas)"/><circle cx="48" cy="87" r="33.500" fill="none" stroke="#8a5510" stroke-opacity=".45"/><circle cx="48" cy="87" r="30" fill="url(#ml-${j})" stroke="#fff3c4" stroke-width="1.500"/><svg x="18" y="57" width="60" height="60" viewBox="14 53 68 68">${g}</svg></g></svg>`;
}
// Medali kecil bernomor untuk peringkat 1 sampai 3; peringkat sesudahnya cukup angka.
const lencana = no => (no > 3 ? `<i class="bn-no">${no}</i>` : `<svg class="bn-r" viewBox="0 0 32 40" role="img" aria-label="Peringkat ${no}"><path d="M7 0h8l4 15h-7Z" fill="#1f56b5"/><path d="M25 0h-8l-4 15h7Z" fill="#b3362f"/><circle cx="16" cy="25" r="14" fill="url(#md-${['emas', 'perak', 'perunggu'][no - 1]})"/><circle cx="16" cy="25" r="10.500" fill="none" stroke="#0a1630" stroke-opacity=".28"/><text x="16" y="30.500" text-anchor="middle">${no}</text></svg>`);
// Ikon dua warna untuk rincian skor.
const BN_IK = {
  pat: '<path class="f" d="M12 2.500 20 5.500v6c0 5-3.400 8.400-8 10-4.600-1.600-8-5-8-10v-6Z"/><path d="m8.300 12 2.600 2.600 4.900-5.300"/>',
  sdg: '<path class="f" d="M12 2.500c3.800 4.600 6.500 7.900 6.500 11.500a6.500 6.500 0 0 1-13 0c0-3.600 2.700-6.900 6.500-11.500Z"/><path d="M8.700 14.200c1.100-1 2.200-1 3.300 0s2.200 1 3.300 0"/>',
  dok: '<path class="f" d="M6 2.500h8.500L19 7v14.500H6Z"/><path d="M9.500 10h6M9.500 13.500h6M9.500 17h3.500"/>',
  lop: '<path class="f" d="M3.500 5.500h17v13h-17Z"/><path d="m4.500 7 7.500 6 7.500-6"/>',
};
const bnIk = k => `<svg class="bn-ik bn-${k}" viewBox="0 0 24 24" aria-hidden="true">${BN_IK[k]}</svg>`;
// Rincian skor: [ikon, nama, angka, keterangan, porsi garis 0 sampai 1]
const rincian = (x, shift, dok) => [
  ['pat', 'Patroli', angkaId(x.pPat), shift, x.pPat / NILAI.patroli],
  ['sdg', 'Sounding', angkaId(x.pSdg), x.opsN ? `${x.ses} dari ${x.opsN} operasi` : 'belum ada operasi', x.pSdg / NILAI.sounding],
  ['dok', 'Bonus', `+${angkaId(x.bonus)}`, `${dok} dokumen`, x.bonus / NILAI.bonus],
];
const BEST = [
  { j: 'petugas', l: 'Best Petugas', skor: x => x.skor, sub: x => [...x.kapal].join(', '), rinci: x => rincian(x, `${angkaPas(x.lapor)} shift, jatah ${angkaPas(x.jatah)}`, x.dok),
    kosong: `Petugas ikut peringkat setelah jatahnya ${NILAI.minPetugas} shift wajib.`, kurang: x => `jatah ${angkaPas(x.jatah)} shift` },
  { j: 'kapal', l: 'Best Kapal', skor: x => x.skor, sub: x => x.k.jenis || '', rinci: x => rincian(x, `${x.lapor} dari ${x.wajib} shift${x.wajib > x.lapor ? `, ${x.wajib - x.lapor} missed` : ''}`, x.dokB),
    kosong: `Kapal ikut peringkat setelah ${NILAI.minKapal} shift wajib (sekitar 5 hari onboard).`, kurang: x => `${x.wajib} shift wajib` },
  { j: 'reporting', l: 'Best Reporting', skor: x => x.skorRep, sub: x => `${x.dok} dokumen dari ${x.ops} operasi`,
    rinci: x => [['sdg', 'Sounding', x.dok - x.dokB, 'laporan', (x.dok - x.dokB) / x.dok], ['lop', 'LoP', x.lop, 'Letter of Protest', x.lop / x.dok], ['dok', 'Lainnya', x.dokB - x.lop, 'dokumen lain', (x.dokB - x.lop) / x.dok]],
    kosong: `Kapal ikut peringkat setelah ${NILAI.minKapal} shift wajib, 1 operasi, dan 1 dokumen.`, kurang: x => `${x.wajib} shift wajib, ${x.ops} operasi, ${x.dok} dokumen` },
];
const rinciHtml = r => `<dl class="bn-g">${r.map(([k, l, n, ket, p]) => `<div class="bn-${k}"><dt>${bnIk(k)}${l}</dt><dd><b>${n}</b><span class="bn-bar"><i style="width:${Math.round(Math.min(1, p) * 100)}%"></i></span><small>${ket}</small></dd></div>`).join('')}</dl>`;
function nilaiHtml(now) {
  pastikanRekap();
  const d = !CLOUD || rekap.rows ? hitungNilai(now) : null;
  const info = d ? 'Seluruh periode, sejak onboard pertama sampai sekarang.' : rekap.err ? esc(rekap.err) : navigator.onLine ? 'Memuat semua laporan dari server…' : 'Perlu sinyal untuk memuat penilaian dari server.';
  return `<section class="bn" aria-labelledby="bn-h">${MEDALI_DEFS}<div class="bn-h"><div><h2 class="sec" id="bn-h">Penilaian terbaik</h2><p class="bn-p">${info}</p></div>${d ? `<button type="button" class="btn sm ghost" data-act="nilaiPdf">${ic('pdf', 18)} Unduh PDF</button>` : ''}</div>
${!d ? '' : BEST.map(b => {
    const l = d[b.j].urut, juara = l.filter(x => x.no === 1), lain = l.filter(x => x.no > 1 && x.no <= 3);
    return `<article class="bn-c${l.length ? '' : ' kosong'}"><div class="bn-t">${medali(b.j)}<div class="bn-w"><h3>${b.l}${juara.length > 1 ? ', juara bersama' : ''}</h3>${!l.length ? `<p>Belum cukup data. ${b.kosong}</p>`
      : juara.map(x => `<div class="bn-1"><div><b>${esc(x.nama)}</b>${b.sub(x) ? `<span>${esc(b.sub(x))}</span>` : ''}</div><p class="bn-n"><b>${angkaId(b.skor(x))}</b><small>skor</small></p></div>`).join('')}</div></div>
${juara.length === 1 ? rinciHtml(b.rinci(juara[0])) : ''}
${lain.length ? `<ol class="bn-l">${lain.map(x => `<li>${lencana(x.no)}<span>${esc(x.nama)}</span><b>${angkaId(b.skor(x))}</b></li>`).join('')}</ol>` : ''}
<button type="button" class="bn-all" data-act="nilaiSemua" data-j="${b.j}">Lihat semua peringkat${ic('chev', 18)}</button></article>`;
  }).join('')}</section>`;
}
// Cara menghitung, dipakai di lembar peringkat dan PDF (di PDF tanda <b> dibuang).
function caraNilai(j) {
  const N = NILAI, pt = j === 'petugas';
  return [...(j === 'reporting' ? [
    `Skor = dokumen dibagi jumlah operasi (Loading, Discharge, Bunkering). <b>Skor 100 berarti ${N.penuhRep} dokumen per operasi:</b> sounding Sebelum dan Sesudah, ditambah 2 dokumen lain.`,
    'Yang dihitung: sounding yang ditautkan ke operasinya, Letter of Protest, dan dokumen lain. Semua bernilai sama, dan dokumen kembar dihitung sekali.',
    `Nilai ditarik sedikit ke rata-rata semua kapal, setara ${N.tarikOps} operasi, supaya satu operasi saja tidak langsung menang.`,
  ] : [
    `<b>Patroli, ${N.patroli} poin:</b> shift yang dilaporkan dibagi ${pt ? 'jatah pribadi. Jatah = shift wajib kapal dibagi jumlah petugasnya. Shift yang dilaporkan berdua dihitung setengah untuk masing-masing. Melapor melebihi jatah tetap dihitung 100%.' : 'shift wajib kapal itu sendiri.'} Shift yang terlewat (missed) mengurangi nilai.`,
    `<b>Sounding, ${N.sounding} poin:</b> operasi yang punya laporan sounding Sesudah dibagi operasi yang dinilai${pt ? ' di kapalnya (nilai tim)' : ''}. Operasi tanpa sounding baru dinilai 24 jam setelah selesai.`,
    `<b>Bonus dokumen, paling banyak +${N.bonus}:</b> ${N.perDok} poin untuk tiap 1 dokumen per operasi (Letter of Protest dan dokumen lain${pt ? ' yang ia kirim sendiri' : ''}). Dokumen kembar dihitung sekali.`,
    'Nilai ditarik sedikit ke rata-rata semua kapal, supaya data yang masih sedikit tidak langsung 100%. Yang belum punya operasi mendapat nilai sounding rata-rata.',
  ]), 'Jumlah temuan dan koreksi laporan tidak memengaruhi nilai.', 'Bila seri, urutannya: dokumen terbanyak, shift dilaporkan, lalu shift wajib.'];
}
function nilaiSheet(j) {
  const d = hitungNilai(), b = BEST.find(x => x.j === j), { urut, belum } = d[j];
  pgSheet(`<div class="bn-sh">${medali(j)}<div class="sheet-h"><b>${b.l}</b><small>Seluruh periode, semua yang ikut peringkat</small></div></div>
<details class="bn-d"><summary>Cara menghitung</summary><ul>${caraNilai(j).map(t => `<li>${t}</li>`).join('')}</ul></details>
${urut.length ? `<ol class="bn-a">${urut.map(x => `<li>${lencana(x.no)}<div><b>${esc(x.nama)}</b>${b.sub(x) ? `<span>${esc(b.sub(x))}</span>` : ''}<p>${b.rinci(x).map(([k, l, n, ket]) => `<small title="${l}: ${n}">${bnIk(k)}<span class="sr">${l}: </span>${j === 'reporting' ? `${n} ${{ sdg: 'sounding', lop: 'LoP', dok: 'dokumen lain' }[k]}` : ket}</small>`).join('')}</p></div><b class="bn-s">${angkaId(b.skor(x))}</b></li>`).join('')}</ol>` : `<p class="empty">Belum cukup data. ${b.kosong}</p>`}
${belum.length ? `<details class="bn-d"><summary>Belum cukup data (${belum.length})</summary><p class="muted">${b.kosong}</p><ul>${belum.map(x => `<li>${esc(x.nama)}: ${b.kurang(x)}</li>`).join('')}</ul></details>` : ''}`);
}

// Medali sebagai PNG untuk PDF (jsPDF tidak bisa memakai SVG). Gagal digambar: PDF tetap dibuat tanpa medali.
async function medaliPng(j) {
  try {
    const defs = MEDALI_DEFS.match(/<defs>[\s\S]*<\/defs>/)[0], svg = medali(j).replace(/^<svg[^>]*>/, `<svg xmlns="http://www.w3.org/2000/svg" width="384" height="520" viewBox="0 0 96 130">${defs}`);
    const im = await loadSrc(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`), c = document.createElement('canvas');
    c.width = 384; c.height = 520; c.getContext('2d').drawImage(im, 0, 0, 384, 520);
    return c.toDataURL('image/png');
  } catch (e) { console.warn('Medali PDF tidak bisa digambar', e); return null; }
}
const loadSrc = src => new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('Gambar tidak bisa dimuat')); im.src = src; });
// PDF penilaian untuk dicetak (A4 tegak): ketiga penilaian, tiap penilaian mulai di halaman baru. Isinya juara, semua yang ikut
// peringkat beserta rincian poinnya, yang belum cukup data, dan cara menghitung.
async function pdfNilai() {
  const [{ jsPDF, autoTable }, logo, ada, ...gbr] = await Promise.all([muatPdf(), muatLogoPdf(), rekapSiap(), ...BEST.map(b => medaliPng(b.j))]), now = new Date();
  if (!ada) throw new Error(rekap.err || 'Laporan belum termuat dari server. Periksa sinyal lalu coba lagi.');
  const D = hitungNilai(now), doc = new jsPDF({ unit: 'mm', format: 'a4' }), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 12;
  const NAVY = [11, 31, 75], INK = [10, 22, 48], MUTED = [78, 92, 116], LINE = [214, 220, 230], S2 = [242, 244, 248], N = NILAI;
  const MEDAL = [[242, 193, 78], [195, 204, 217], [214, 150, 102]];
  const tulis = (s, x, y, uk, warna, tebal, o) => { doc.setFont('helvetica', tebal ? 'bold' : 'normal'); doc.setFontSize(uk); doc.setTextColor(...warna); doc.text(Array.isArray(s) ? s : pdfT(s), x, y, o); };
  const potong = (s, uk, lebar, tebal) => { doc.setFont('helvetica', tebal ? 'bold' : 'normal'); doc.setFontSize(uk); return doc.splitTextToSize(pdfT(s), lebar); };
  // Sisa halaman tidak cukup: lanjut di halaman baru.
  const ruang = (y, perlu) => { if (y + perlu <= H - 14) return y; doc.addPage(); return 18; };
  const tglP = d => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }), periode = `${tglP(fromYmd(hitungRekap(now).awal))} – ${tglP(now)}`;
  const gaya = { theme: 'grid', rowPageBreak: 'avoid', margin: { left: M, right: M, top: 16, bottom: 14 }, styles: { fontSize: 8.8, cellPadding: { top: 1.15, bottom: 1.15, left: 1.6, right: 1.6 }, valign: 'middle', lineColor: LINE, lineWidth: 0.2, textColor: INK, overflow: 'linebreak' },
    headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 8.2, halign: 'center' }, alternateRowStyles: { fillColor: [249, 250, 252] } };
  const kepala = (t, o = {}) => ({ content: t, ...o }), kiri = { styles: { halign: 'left' } };
  BEST.forEach((b, i) => {
    if (i) doc.addPage();
    const { urut, belum } = D[b.j], juara = urut.filter(x => x.no === 1), rep = b.j === 'reporting', pt = b.j === 'petugas';
    // Kop
    doc.setFillColor(...NAVY); doc.rect(0, 0, W, 30, 'F');
    tulis('SMARTPATROL OPR · PENILAIAN TERBAIK', M, 10, 8.5, [127, 178, 255], 1); tulis(b.l, M, 19, 18, [255, 255, 255], 1);
    if (logo) doc.addImage(logo, 'PNG', W - M - 11 * LOGO_PDF.rasio, 5, 11 * LOGO_PDF.rasio, 11, 'logo', LOGO_PDF.kompresi);
    tulis(`Periode ${periode}`, M, 25.5, 9.5, [200, 214, 240]); tulis(`Dibuat ${tglP(now)} ${hm(now)} ${tz()}`, W - M, 25.5, 8.5, [200, 214, 240], 0, { align: 'right' });
    // Juara: medali, nama, dan skor (lebih dari satu bila juara bersama)
    const isi = juara.map(x => ({ x, nama: potong(x.nama, 17, W - 2 * M - 66, 1), sub: b.sub(x) })), tinggi = isi.map(z => z.nama.length * 6.6 + (z.sub ? 5 : 0) + 3), jml = tinggi.reduce((a, v) => a + v, 0);
    const y0 = 36, t = Math.max(30, 12 + jml);
    doc.setFillColor(...S2); doc.setDrawColor(...LINE); doc.setLineWidth(0.3); doc.roundedRect(M, y0, W - 2 * M, t, 3, 3, 'FD');
    if (gbr[i]) doc.addImage(gbr[i], 'PNG', M + 7, y0 + 0.5, 20.5, 20.5 * (130 / 96), `medali-${b.j}`, 'FAST');
    tulis(!juara.length ? 'Belum ada juara' : juara.length > 1 ? 'Juara bersama' : 'Juara', M + 36, y0 + 8.5, 9.5, [150, 100, 10], 1);
    if (!juara.length) tulis(potong(`Belum cukup data. ${b.kosong}`, 10, W - 2 * M - 42), M + 36, y0 + 16, 10, MUTED);
    let yj = y0 + 16;
    isi.forEach((z, n) => {
      tulis(z.nama, M + 36, yj, 17, INK, 1); if (z.sub) tulis(z.sub, M + 36, yj + z.nama.length * 6.6 - 1, 10, MUTED);
      tulis(angkaId(b.skor(z.x)), W - M - 5, yj + 1, 24, NAVY, 1, { align: 'right' }); yj += tinggi[n];
    });
    let y = y0 + t + 8;
    // Semua peringkat
    const garis = (a, c) => (c ? `${angkaPas(a)} / ${angkaPas(c)}` : '-');
    if (urut.length) { tulis(`Semua peringkat (${urut.length} ${pt ? 'petugas' : 'kapal'})`, M, y, 12, INK, 1); y += 2.5; }
    const tengah = { halign: 'center' }, tebal = { halign: 'center', fontStyle: 'bold' };
    if (urut.length) autoTable(doc, { ...gaya, startY: y,
      head: rep ? [[kepala('No'), kepala('Kapal', kiri), 'Operasi', 'Sounding', 'Letter of Protest', 'Dokumen lain', 'Total dokumen', 'Skor']]
        : [[kepala('No', { rowSpan: 2 }), kepala(pt ? 'Petugas' : 'Kapal', { rowSpan: 2, ...kiri }), kepala(pt ? 'Kapal' : 'Jenis', { rowSpan: 2, ...kiri }), kepala(`Patroli (${N.patroli})`, { colSpan: 2 }), kepala(`Sounding (${N.sounding})`, { colSpan: 2 }), kepala(`Bonus (${N.bonus})`, { colSpan: 2 }), kepala('Skor', { rowSpan: 2 })],
          [pt ? 'Shift / jatah' : 'Shift / wajib', 'Poin', 'Ada / operasi', 'Poin', 'Dokumen', 'Poin']],
      body: urut.map(x => (rep ? [x.no, pdfT(x.nama), x.ops, x.dok - x.dokB, x.lop, x.dokB - x.lop, x.dok, angkaId(b.skor(x))]
        : [x.no, pdfT(x.nama), pdfT(b.sub(x) || '-'), garis(x.lapor, pt ? x.jatah : x.wajib), angkaId(x.pPat), garis(x.ses, x.opsN), angkaId(x.pSdg), pt ? x.dok : x.dokB, angkaId(x.bonus), angkaId(b.skor(x))])),
      columnStyles: rep ? { 0: { ...tebal, cellWidth: 13 }, 1: { fontStyle: 'bold' }, 2: tengah, 3: tengah, 4: tengah, 5: tengah, 6: tengah, 7: { ...tebal, cellWidth: 18, fontSize: 10.5 } }
        : { 0: { ...tebal, cellWidth: 11 }, 1: { fontStyle: 'bold' }, 2: { cellWidth: 28 }, 3: { ...tengah, cellWidth: 19 }, 4: { ...tengah, cellWidth: 12 }, 5: { ...tengah, cellWidth: 19 }, 6: { ...tengah, cellWidth: 12 }, 7: { ...tengah, cellWidth: 17 }, 8: { ...tengah, cellWidth: 12 }, 9: { ...tebal, cellWidth: 15, fontSize: 10.5 } },
      // Peringkat 1 sampai 3: angka di atas bulatan emas, perak, perunggu.
      willDrawCell: c => { const no = c.section === 'body' && c.column.index === 0 && c.row.raw[0]; if (no && no <= 3) c.cell.text = ['']; },
      didDrawCell: c => {
        const no = c.section === 'body' && c.column.index === 0 && c.row.raw[0]; if (!no || no > 3) return;
        const x = c.cell.x + c.cell.width / 2, yy = c.cell.y + c.cell.height / 2;
        doc.setFillColor(...MEDAL[no - 1]); doc.circle(x, yy, 2.5, 'F'); tulis(String(no), x, yy + 1.1, 8.8, INK, 1, { align: 'center' });
      } });
    if (urut.length) y = doc.lastAutoTable.finalY + 8;
    // Belum cukup data: tetap ditulis supaya semua kapal/petugas ada di dokumen ini.
    if (belum.length) {
      y = ruang(y, 30);
      tulis(`Belum cukup data (${belum.length} ${pt ? 'petugas' : 'kapal'})`, M, y, 12, INK, 1); tulis(b.kosong, M, y + 5, 9, MUTED);
      autoTable(doc, { ...gaya, startY: y + 7.5, headStyles: { ...gaya.headStyles, fillColor: S2, textColor: INK, halign: 'left' }, head: [[pt ? 'Petugas' : 'Kapal', ...(pt ? ['Kapal'] : []), 'Data sampai sekarang']],
        body: belum.map(x => [pdfT(x.nama), ...(pt ? [pdfT(b.sub(x) || '-')] : []), pdfT(b.kurang(x))]), columnStyles: { 0: { fontStyle: 'bold', cellWidth: 70 } } });
      y = doc.lastAutoTable.finalY + 8;
    }
    // Cara menghitung
    const cara = caraNilai(b.j).map(c => potong(c.replace(/<\/?b>/g, ''), 8.6, W - 2 * M - 8));
    y = ruang(y, 6 + cara.reduce((a, c) => a + c.length * 3.7 + 1.2, 0));
    tulis('Cara menghitung', M, y, 12, INK, 1); y += 6;
    cara.forEach(c => { doc.setFillColor(...NAVY); doc.circle(M + 1, y - 1.1, 0.7, 'F'); tulis(c, M + 5, y, 8.6, INK); y += c.length * 3.7 + 1.2; });
  });
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) { doc.setPage(p); tulis('Dihitung otomatis dari laporan petugas di SmartPatrol OPR', M, H - 7, 8, MUTED); tulis(`Halaman ${p} dari ${total}`, W - M, H - 7, 8, MUTED, 0, { align: 'right' }); }
  return { blob: doc.output('blob'), nama: `penilaian-terbaik_${ymd(now)}.pdf` };
}
// buat = fungsi yang menghasilkan { blob, nama }; sebut = nama PDF di pesan.
async function unduhLewatTombol(btn, buat, sebut) {
  const label = btn.innerHTML; btn.disabled = true; btn.textContent = 'Menyiapkan PDF…';
  try { const h = await buat(); unduhBlob(h.blob, h.nama); toast(`PDF ${sebut} diunduh`); }
  catch (e) { console.warn(`PDF ${sebut} gagal dibuat`, e); toast(String(e?.message || e).slice(0, 160)); }
  finally { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = label; } }
}

// Menu supervisor di header: pindah antara dashboard dan penugasan.
// Di layar sempit menu ini dilipat jadi tombol hamburger yang membuka lembar menu (supMenu).
const SUPNAV = [['dashboard', 'Dashboard', 'grid'], ['laporan', 'Laporan', 'doc'], ['penugasan', 'Penugasan petugas', 'users'], ['petugas', 'Data petugas', 'user'], ['kapal', 'Data kapal', 'anchor'], ['checkpoint', 'Checkpoint', 'pin'], ['boarding', 'Boarding', 'updown']];
const navN = k => (k === 'boarding' && obAntre().length ? `<i class="nav-n" aria-label="${obAntre().length} menunggu verifikasi">${obAntre().length}</i>` : '');
const supRight = cur => `<nav class="supnav">${SUPNAV.map(([k, l]) => `<a href="#/${k}"${k === cur ? ' aria-current="page"' : ''}>${l}${navN(k)}</a>`).join('')}</nav><a class="btn sm ghost supapp" href="${me ? '#/home' : '#/pilih'}">Aplikasi petugas</a><button type="button" class="ib supout" data-act="supOut" aria-label="Keluar dari dashboard" title="Keluar">${ic('logout')}</button><button type="button" class="ib suphb" data-act="supMenu" aria-label="Buka menu supervisor" aria-haspopup="dialog">${ic('menu', 24)}</button>`;
function supMenu() {
  const m = $('#menu'), cur = route().r;
  m.innerHTML = `<div class="grab"></div><div class="sheet-h"><b>Menu supervisor</b><small>SmartPatrol OPR</small></div><div class="supm">
${SUPNAV.map(([k, l, i]) => `<button type="button" class="mi" data-act="supGo" data-h="#/${k}"${k === cur ? ' aria-current="page"' : ''}>${ic(i)}${l}${navN(k)}</button>`).join('')}
<button type="button" class="mi" data-act="supGo" data-h="${me ? '#/home' : '#/pilih'}">${ic('user')}Aplikasi petugas</button>
<button type="button" class="mi danger" data-act="supOutM">${ic('logout')}Keluar dari dashboard</button></div>
<button type="button" class="btn ghost" style="width:100%;margin-top:12px" data-act="closeMenu">Tutup</button>`;
  m.showModal();
}

/* ---------- Tampilan: detail kapal dari dashboard (supervisor, hanya lihat) ---------- */
// Kartu kapal di dashboard membuka #/armada/<kapal>[/aktivitas|dokumen|riwayat|detail/<laporan>]: tampilan yang sama
// dengan HP petugas kapal itu (beranda, aktivitas, dokumen, riwayat, detail laporan), tanpa formulir dan tombol isi/kirim.
const ARMADA_TAB = ['home', 'aktivitas', 'dokumen', 'riwayat'];
function vArmada(kid, tab, id) {
  const k = KAPAL.find(x => x.id === kid);
  if (!k) return { back: '#/dashboard', title: 'Kapal tidak ditemukan', nav: false, ro: true, body: `<div class="emptyst">${ic('anchor', 32)}<b>Kapal tidak ditemukan</b><p>Kapal ini mungkin sudah dihapus dari Data kapal.</p><a class="btn primary" href="#/dashboard">Ke dashboard</a></div>` };
  const c = ctxLihat(k), sub = `${k.nama} ∙ hanya lihat`;
  const v = (t, o) => ({ ro: true, back: '#/dashboard', right: `<span class="rotag" title="Supervisor hanya bisa melihat, tidak bisa mengisi atau mengubah laporan">${ic('eye', 16)}<span>Hanya lihat</span></span>`, tabs: { base: c.base, cur: t }, ...o });
  if (tab === 'detail') {
    const r = c.reps.find(x => x.id === id);
    if (r) return v('riwayat', { back: `${c.base}/riwayat`, title: titleOf(r), sub, body: detailBody(r, true) });
    tab = 'riwayat';
  }
  if (!ARMADA_TAB.includes(tab)) tab = 'home';
  if (tab === 'aktivitas') return v(tab, { title: 'History aktivitas', sub, body: aktivitasBody(c) });
  if (tab === 'dokumen') return v(tab, { title: 'Dokumen', sub, body: dokumenBody(c) });
  if (tab === 'riwayat') return v(tab, { title: 'Riwayat', sub: `${k.nama} ∙ semua petugas`, body: riwayatBody(c) });
  return v('home', { title: k.nama, sub: `Hanya lihat ∙ ${k.jenis}`, body: beranda(c) });
}

/* ---------- Tampilan: laporan semua tanggal (supervisor) ---------- */
// #/laporan: semua laporan, disaring tanggal/kapal/jenis/status, dikelompokkan per tanggal lalu per kapal.
// #/laporan/<tanggal>/<kapal>: tampilan kapal itu pada tanggal tersebut (sama dengan klik kapal di dashboard, hanya lihat).
// #/laporan/<tanggal>/<kapal>/detail/<laporan>: detail satu laporan.
// #/laporan/rekap/<missed|aktivitas|dokumen>[/<laporan>]: rincian kotak rekap (vRinci).
// Tanggal laporan: patroli rutin = tanggal shift (Shift 2 yang dikirim lewat tengah malam tetap di tanggal mulainya); lainnya = tanggal dibuat.
const tglLap = r => (r.type === 'rutin' ? r.data.tanggal : ymd(new Date(r.createdAt)));
const JENIS_LAP = [['rutin', 'Patroli rutin'], ['aktivitas', 'Aktivitas'], ['sounding', 'Sounding'], ['lop', 'Letter of Protest'], ['dokumen', 'Dokumen lain'], ['offboard', 'Exit clearance']];
const STATUS_LAP = [['', 'Semua status'], ['temuan', 'Ada temuan'], ['terlambat', 'Patroli terlambat'], ['tidak', 'Patroli tidak lengkap']];
const LP_PRESET = [['hari', 'Hari ini'], ['7', '7 hari'], ['30', '30 hari'], ['bulan', 'Bulan ini'], ['semua', 'Semua']];
let lapAsal = '#/laporan'; // tujuan tombol kembali dari tampilan kapal: daftar laporan atau rincian missed
let lapF = null, lapHal = 1; // lapHal = halaman daftar (10 tanggal per halaman)
const LP_PER = 10;
const lapBuka = new Set(); // tanggal yang dibuka di daftar; bawaan semua tertutup
const lapKapal = new Set(); // '<tanggal>/<kapal>' yang daftar laporannya dibuka; bawaan tertutup
const lapFilter = () => (lapF ??= { dari: geserHari(ymd(new Date()), -6), sampai: ymd(new Date()), kapal: '', jenis: '', status: '', q: '', preset: '7' });
// Kapal yang sudah dihapus tetap bisa dilihat laporannya.
const kapalLap = kid => KAPAL.find(k => k.id === kid) || { id: kid, nama: 'Kapal dihapus', jenis: '' };
// Status satu shift patroli di satu kapal pada satu tanggal. Shift sebelum kapal onboard: Belum onboard (bukan terlewat).
// Shift yang sedang berjalan saat kapal onboard: Toleransi onboard (tol; tidak wajib, tidak dihitung tidak lapor).
function shiftLap(reps, day, key, now, k) {
  const x = slotInfo(key, day), rep = reps.find(r => r.type === 'rutin' && r.data.tanggal === day && r.data.key === key);
  if (rep) return { cls: clsLapor(rep), t: `${stLapor(rep)} ${hm(rep.createdAt)}`, rep, kor: korN(rep) > 0 };
  if (k && tolShift(k, x)) return { cls: 'tol', t: 'Toleransi onboard', off: true, tol: true };
  if (k && !wajibLap(k, x)) return { cls: 'off', t: offTeks(k, x), off: true, usai: offSi(k, x) };
  if (now < x.start) return { cls: '', t: 'Belum dibuka' };
  if (now < x.end) return { cls: 'open', t: 'Berjalan' };
  return { cls: 'bad', t: 'Terlewat', miss: true };
}
// Mode server: supervisor otomatis hanya memuat 7 hari terakhir. Rentang lain diambil saat dibuka di halaman ini,
// disimpan di memori saja (tidak di HP), dan foto baru ditandatangani saat detail laporannya dibuka.
const arsip = { hari: new Set(), muat: null, err: '', gagal: '', awal: null };
function pastikanArsip(dari, sampai) {
  if (!CLOUD || !supOk() || arsip.muat || !navigator.onLine) return;
  const kunci = `${dari}_${sampai}`, butuh = [];
  for (let d = dari; d <= sampai; d = geserHari(d, 1)) if (!arsip.hari.has(d)) butuh.push(d);
  if (!butuh.length || arsip.gagal === kunci) return;
  const a = butuh[0], b = butuh[butuh.length - 1];
  arsip.muat = tarikArsip(a, b)
    .then(() => { for (let d = a; d <= b; d = geserHari(d, 1)) arsip.hari.add(d); arsip.err = ''; arsip.gagal = ''; },
      e => { console.warn('Gagal memuat laporan lama', e); arsip.err = pesanAwan(e, 'Laporan belum termuat'); arsip.gagal = kunci; })
    .finally(() => { arsip.muat = null; if (route().r === 'laporan' && bolehRender()) render(); });
}
async function tarikArsip(a, b) {
  // Shift 2 tanggal b bisa dikirim esok paginya, jadi batas akhirnya 2 hari setelah b.
  const dari = fromYmd(a).toISOString(), sampai = fromYmd(geserHari(b, 2)).toISOString(), ada = new Set(R.map(r => r.id));
  for (let i = 0; i < 20000; i += 1000) {
    const { data, error } = await sbS.from('laporan').select('isi, diterima').gte('dibuat', dari).lt('dibuat', sampai).order('dibuat', { ascending: false }).range(i, i + 999);
    if (error) throw error;
    data.forEach(row => { if (row.isi?.id && !ada.has(row.isi.id)) { ada.add(row.isi.id); R.push({ ...row.isi, sync: 'terkirim', serverAt: row.diterima }); } });
    if (data.length < 1000) break;
  }
}
// Tanggal laporan paling awal (untuk pilihan "Semua").
async function awalLaporan() {
  if (!CLOUD) return [ymd(new Date()), ...R.map(tglLap)].sort()[0];
  if (arsip.awal) return arsip.awal;
  const { data, error } = await sbS.from('laporan').select('dibuat').order('dibuat', { ascending: true }).limit(1);
  if (error) throw error;
  return (arsip.awal = data[0] ? ymd(new Date(data[0].dibuat)) : ymd(new Date()));
}
const ditandai = new Set(); // laporan yang foto/dokumennya sudah dimintakan tautan
function pastikanBerkas(r) {
  if (!CLOUD || ditandai.has(r.id) || !berkasDi(r.data).some(f => f.path && !f.src)) return;
  ditandai.add(r.id);
  isiSrc(sbS, [r]).then(() => { if (route().r === 'laporan' && bolehRender()) render(); }, e => console.warn('Tautan foto gagal dibuat', e));
}
// Laporan yang lolos saringan, dikelompokkan: [{ day, ships: [{ k, reps, s1, s2, tem }] , n, tem, miss, pat }]
function grupLaporan(f, now) {
  const q = f.q.trim().toLowerCase(), hariIni = ymd(now), sampai = f.sampai > hariIni ? hariIni : f.sampai;
  const cocok = r => (!f.kapal || r.kapalId === f.kapal) && (!f.jenis || r.type === f.jenis)
    && (!q || [titleOf(r), r.petugasNama, kapalLap(r.kapalId).nama].some(v => String(v || '').toLowerCase().includes(q)))
    && (f.status !== 'temuan' || temuanOf(r) > 0) && (f.status !== 'terlambat' || (r.type === 'rutin' && r.data.terlambat));
  const semua = {}; // tanggal → kapal → semua laporan (untuk status shift)
  R.forEach(r => { const d = tglLap(r); if (d >= f.dari && d <= sampai) ((semua[d] ||= {})[r.kapalId] ||= []).push(r); });
  const out = [];
  for (let d = sampai; d >= f.dari; d = geserHari(d, -1)) {
    const per = semua[d] || {};
    // Kapal yang tampil: semua kapal aktif (untuk status patroli) + kapal terhapus yang punya laporan di tanggal ini.
    const kids = [...new Set([...KAPAL.map(k => k.id), ...Object.keys(per)])].filter(kid => !f.kapal || kid === f.kapal);
    const ships = kids.map(kid => {
      const k = kapalLap(kid), all = per[kid] || [], reps = all.filter(cocok).sort(byCreated), s1 = shiftLap(all, d, 'pagi', now, k), s2 = shiftLap(all, d, 'malam', now, k);
      return { k, reps, s1, s2, miss: s1.miss || s2.miss, tem: reps.reduce((n, r) => n + temuanOf(r), 0), hapus: !KAPAL.some(x => x.id === kid) };
    }).filter(x => (f.status === 'tidak' ? x.miss && !x.hapus && (!f.q.trim() || x.reps.length || x.k.nama.toLowerCase().includes(q)) : x.reps.length))
      .sort((a, b) => a.k.nama.localeCompare(b.k.nama, 'id'));
    // Shift patroli semua kapal di tanggal ini: ok = dilaporkan, miss = terlewat, sisa = belum selesai (belum onboard dan toleransi tidak dihitung).
    const pat = { ok: 0, miss: 0, sisa: 0 };
    let missN = 0;
    KAPAL.filter(k => !f.kapal || k.id === f.kapal).forEach(k => {
      const ss = KEYS_SHIFT.map(key => shiftLap(per[k.id] || [], d, key, now, k));
      ss.forEach(x => { if (x.rep) pat.ok++; else if (x.miss) pat.miss++; else if (!x.off) pat.sisa++; });
      if (ss.some(x => x.miss)) missN++;
    });
    if (ships.length) out.push({ day: d, ships, n: ships.reduce((a, x) => a + x.reps.length, 0), tem: ships.reduce((a, x) => a + x.tem, 0), miss: missN, pat });
  }
  return out;
}
// Durasi kondisi per kapal di rentang tanggal: bagian yang masuk rentang (kondisi berjalan dihitung sampai sekarang),
// jumlah kali, dan rata-rata durasi penuh kondisi yang selesai di rentang itu.
const K_URUT = ['berlayar', 'jangkar', 'loading', 'discharge', 'bunker'];
function durasiKondisi(f, now = new Date()) {
  const t0 = +fromYmd(f.dari), t1 = Math.min(+now, +fromYmd(geserHari(f.sampai, 1)));
  const segs = R.filter(r => r.type === 'aktivitas' && K_URUT.includes(r.akt) && r.data?.mulai?.at && (!f.kapal || r.kapalId === f.kapal));
  const rows = [...KAPAL].filter(k => !f.kapal || k.id === f.kapal).map(k => {
    const per = Object.fromEntries(K_URUT.map(a => [a, { ms: 0, n: 0 }]));
    segs.filter(r => r.kapalId === k.id).forEach(r => {
      const a = Math.max(+new Date(r.data.mulai.at), t0), b = Math.min(+(akhirAkt(r) || now), t1);
      if (b > a) { per[r.akt].ms += b - a; per[r.akt].n++; }
    });
    return { k, per };
  }).filter(x => K_URUT.some(a => x.per[a].n));
  const rata = Object.fromEntries(K_URUT.map(a => {
    const d = segs.filter(r => r.akt === a && r.data.selesai && +new Date(r.data.selesai.at) >= t0 && +new Date(r.data.selesai.at) < t1).map(r => new Date(r.data.selesai.at) - new Date(r.data.mulai.at));
    return [a, d.length ? { ms: d.reduce((x, y) => x + y, 0) / d.length, n: d.length } : null];
  }));
  return { rows, rata };
}
// Saringan di halaman Laporan bisa dilipat: bawaan tertutup, dan tetap terbuka selama aplikasi terbuka (tidak ikut tertutup
// saat halaman dirender ulang). Judul menampilkan saringan yang aktif; aksi = tombol yang sebaris dengan judul.
let lapSaring = false;
const lpSaring = (ringkas, aksi, isi) => `<section class="lp-pnl${lapSaring ? ' buka' : ''}"><div class="lp-bar"><button type="button" class="lp-ph" id="lpp-saring" data-act="lpSaring" aria-expanded="${lapSaring}" aria-controls="lpb-saring">${ic('chevd', 20)}<span class="lp-pt">Saringan</span><small>${ringkas}</small></button><div class="pg-tools">${aksi}</div></div><div id="lpb-saring"${lapSaring ? '' : ' hidden'}>${lapSaring ? isi : ''}</div></section>`;
// Tab di kolom kiri halaman Laporan: daftar laporan (bawaan) atau durasi aktivitas. Tetap terpilih selama aplikasi terbuka.
let lapTab = 'laporan';
const LP_TAB = [['laporan', 'Laporan'], ['durasi', 'Durasi']];
const lpTabs = () => `<div class="lp-tab" role="group" aria-label="Isi halaman">${LP_TAB.map(([k, l]) => `<button type="button" id="lptab-${k}" data-act="lpTab" data-k="${k}" aria-pressed="${k === lapTab}">${l}</button>`).join('')}</div>`;
const lpMuat = f => `<div class="emptyst">${ic('refresh', 32)}<b>Memuat laporan…</b><p>Mengambil laporan ${esc(tgl(fromYmd(f.dari)))} sampai ${esc(tgl(fromYmd(f.sampai)))} dari server.</p></div>`;
function durasiTabel(f) {
  const { rows, rata } = durasiKondisi(f), none = '<span class="muted">–</span>';
  if (!rows.length) return arsip.muat ? lpMuat(f) : `<div class="emptyst">${ic('clock', 32)}<b>Tidak ada aktivitas</b><p>Tidak ada aktivitas kapal yang tercatat di rentang tanggal ini.</p></div>`;
  // Warna tetap per aktivitas (--da di styles.css). Semua batang memakai satu skala: yang terlama di tabel = penuh.
  const maks = Math.max(...rows.flatMap(x => K_URUT.map(a => x.per[a].ms))), rentang = `${esc(tgl(fromYmd(f.dari)))}–${esc(tgl(fromYmd(f.sampai)))}`;
  const ikon = a => `<span class="du-i">${ic(AKT[a].ic, 18)}</span>`;
  const sel = x => (x.n ? `<b>${durHari(x.ms)}</b><small>${x.n} kali</small><span class="du-b" aria-hidden="true"><i style="width:${(x.ms / maks * 100).toFixed(1)}%"></i></span>` : none);
  return `<div class="lp-dur"><div class="du-h"><h2>Rata-rata per kali</h2><p>Aktivitas yang selesai pada ${rentang}</p></div>
<dl class="du-g">${K_URUT.map(a => `<div class="du-${a}"><dt>${ikon(a)}${esc(AKT[a].nama)}</dt><dd>${rata[a] ? `<b>${durHari(rata[a].ms)}</b><small>dari ${rata[a].n} kali</small>` : '<b class="muted">–</b><small>belum ada yang selesai</small>'}</dd></div>`).join('')}</dl>
<div class="du-h"><h2>Total per kapal</h2><p>${rows.length} kapal ∙ ${rentang}</p></div>
<div class="tw du-t"><table class="stack"><thead><tr><th>Kapal</th>${K_URUT.map(a => `<th class="du-${a}"><span>${ikon(a)}${esc(AKT[a].nama)}</span></th>`).join('')}</tr></thead><tbody>${rows.map(x => `<tr><td><b>${esc(x.k.nama)}</b>${x.k.jenis ? `<small>${esc(x.k.jenis)}</small>` : ''}</td>${K_URUT.map(a => `<td class="du-${a}" data-l="${esc(AKT[a].nama)}">${sel(x.per[a])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
<p class="pg-note">Durasi dihitung dari bagian yang masuk rentang tanggal; aktivitas yang masih berlangsung dihitung sampai sekarang. Mengikuti saringan tanggal dan kapal.</p></div>`;
}
const lpSel = (id, opts, v, label) => `<label class="lp-fl"><span>${label}</span><select id="${id}" aria-label="${label}">${opts.map(([k, l]) => `<option value="${esc(k)}"${k === v ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
function vLaporan(tanggal, kid, sub, id) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(tanggal || '') && kid) return vLaporanKapal(tanggal, decodeURIComponent(kid), sub, id);
  if (tanggal === 'rekap' && Object.hasOwn(RINCI, kid || '')) return vRinci(kid, sub);
  lapAsal = '#/laporan';
  const f = lapFilter(), now = new Date(), hariIni = ymd(now);
  if (f.dari > f.sampai) [f.dari, f.sampai] = [f.sampai, f.dari];
  pastikanArsip(geserHari(f.dari, -7), f.sampai > hariIni ? hariIni : f.sampai);
  const g = grupLaporan(f, now), reps = g.flatMap(x => x.ships.flatMap(s => s.reps));
  const aktif = f.preset; // diisi saat memilih rentang cepat, dikosongkan saat tanggal diubah manual
  const rentang = f.dari === f.sampai ? tgl(fromYmd(f.dari)) : `${tgl(fromYmd(f.dari))}–${tgl(fromYmd(f.sampai))}`;
  const ringkas = [`${LP_PRESET.find(([k]) => k === aktif)?.[1] || 'Tanggal'} ∙ ${rentang}`, f.kapal && kapalLap(f.kapal).nama,
    f.jenis && JENIS_LAP.find(([k]) => k === f.jenis)?.[1], f.status && STATUS_LAP.find(([k]) => k === f.status)?.[1], f.q && `"${f.q}"`].filter(Boolean).map(esc).join(' ∙ ');
  const pill = (x, l) => `<span class="pill ${x.cls}" title="${l}: ${esc(x.t)}">${l} ∙ ${esc(x.t)}</span>`;
  const shipG = (d, x) => {
    const href = `#/laporan/${d}/${encodeURIComponent(x.k.id)}`, key = `${d}/${x.k.id}`, buka = lapKapal.has(key), n = x.reps.length;
    return `<section class="lp-k${buka ? ' buka' : ''}"><div class="lp-kt"><a class="lp-kh" href="${href}" title="Lihat detail ${esc(x.k.nama)} pada ${esc(tgl(fromYmd(d)))}"><span class="ri">${ic('anchor')}</span><span class="rt"><b>${esc(x.k.nama)}</b><small>${x.k.jenis ? `${esc(x.k.jenis)} ∙ ` : ''}${x.reps.length} laporan</small></span><span class="pills">${pill(x.s1, SLOTS.pagi.label)}${pill(x.s2, SLOTS.malam.label)}${x.tem ? `<span class="pill bad">${x.tem} temuan</span>` : ''}</span></a>${n ? `<button type="button" class="lp-kb" id="lpk-${esc(key)}" data-act="lpKapal" data-k="${esc(key)}" aria-expanded="${buka}" aria-controls="lpr-${esc(key)}" aria-label="${n} laporan ${esc(x.k.nama)}" title="${buka ? 'Tutup' : 'Buka'} daftar laporan">${ic('chevd', 22)}</button>` : ''}</div>
${n ? `<div class="lp-r" id="lpr-${esc(key)}"${buka ? '' : ' hidden'}>${buka ? x.reps.map(r => itemRow(r, `${href}/detail/`)).join('') : ''}</div>` : ''}</section>`;
  };
  // Paginasi: 10 tanggal per halaman. Tiap tanggal bisa dilipat/dibuka.
  const nHal = Math.max(1, Math.ceil(g.length / LP_PER));
  if (lapHal > nHal) lapHal = nHal;
  const tampil = g.slice((lapHal - 1) * LP_PER, lapHal * LP_PER);
  const dateG = x => {
    const tutup = !lapBuka.has(x.day), lbl = dayLabel(fromYmd(x.day));
    const d = fromYmd(x.day), dekat = ['Hari ini', 'Kemarin'].includes(lbl), p = x.pat, tot = p.ok + p.miss + p.sisa;
    const ket = x.miss ? `<em class="bad">${x.miss} kapal tidak lengkap</em>` : p.sisa ? '<em>Masih berjalan</em>' : '<em class="ok">Semua lengkap</em>';
    const angka = (n, l, c = '') => `<span class="lp-n${c}"><b>${n}</b> ${l}</span>`;
    return `<section class="lp-g${tutup ? ' tutup' : ''}"><h2><button type="button" class="lp-tg" id="lpt-${x.day}" data-act="lpTog" data-d="${x.day}" aria-expanded="${!tutup}" aria-controls="lpd-${x.day}">
<span class="lp-cal${lbl === 'Hari ini' ? ' kini' : ''}" aria-hidden="true"><i>${esc(d.toLocaleDateString('id-ID', { month: 'short' }))}</i><b>${d.getDate()}</b></span>
<span class="lp-dt"><b>${esc(dekat ? lbl : d.toLocaleDateString('id-ID', { weekday: 'long' }))}</b> <small>${esc(dekat ? tglPanjang(d) : d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }))}</small></span>
<span class="lp-ns">${angka(x.n, 'laporan')} ${angka(x.ships.length, 'kapal')} ${x.tem ? angka(x.tem, 'temuan', ' bad') : ''}</span>
${tot ? `<span class="lp-pat"><span><span>Patroli <b>${p.ok}/${tot}</b> shift</span> ${ket}</span><span class="lp-mt" aria-hidden="true"><i class="ok" style="flex-grow:${p.ok}"></i><i class="bad" style="flex-grow:${p.miss}"></i><i style="flex-grow:${p.sisa}"></i></span></span>` : ''}
${ic('chevd', 22)}</button></h2>
<div class="lp-ks" id="lpd-${x.day}"${tutup ? ' hidden' : ''}>${tutup ? '' : x.ships.map(sh => shipG(x.day, sh)).join('')}</div></section>`;
  };
  // Nomor halaman: 1 … (sekitar halaman ini) … terakhir.
  const halNo = [...new Set([1, lapHal - 1, lapHal, lapHal + 1, nHal])].filter(n => n >= 1 && n <= nHal).sort((a, b) => a - b);
  const halBtn = n => `<button type="button" class="lp-pn" data-act="lpHal" data-n="${n}"${n === lapHal ? ' aria-current="page"' : ''} aria-label="Halaman ${n}">${n}</button>`;
  const pager = pos => (nHal < 2 ? '' : `<nav class="lp-pg ${pos}" aria-label="Halaman daftar tanggal"><button type="button" class="btn sm ghost" data-act="lpHal" data-n="${lapHal - 1}"${lapHal > 1 ? '' : ' disabled'}>${ic('back', 18)}<span>Sebelumnya</span></button><span class="lp-pns">${halNo.map((n, i) => (i && n - halNo[i - 1] > 1 ? '<span class="lp-el" aria-hidden="true">…</span>' : '') + halBtn(n)).join('')}</span><button type="button" class="btn sm ghost" data-act="lpHal" data-n="${lapHal + 1}"${lapHal < nHal ? '' : ' disabled'}><span>Berikutnya</span>${ic('chev', 18)}</button></nav>`);
  const semuaTutup = tampil.every(x => !lapBuka.has(x.day));
  const bar = g.length ? `<div class="lp-lh"><p>Tanggal <b>${(lapHal - 1) * LP_PER + 1}–${(lapHal - 1) * LP_PER + tampil.length}</b> dari <b>${g.length}</b>${nHal > 1 ? ` ∙ halaman ${lapHal} dari ${nHal}` : ''}</p><button type="button" class="btn sm ghost" data-act="lpTogAll" data-v="${semuaTutup ? 'buka' : 'tutup'}">${ic(semuaTutup ? 'chevd' : 'updown', 18)} ${semuaTutup ? 'Buka semua' : 'Tutup semua'}</button></div>` : '';
  const isi = arsip.muat && !g.length ? lpMuat(f)
    : !g.length ? `<div class="emptyst">${ic('doc', 32)}<b>Tidak ada laporan</b><p>Tidak ada laporan yang cocok dengan saringan ini. Coba perlebar rentang tanggal atau hapus saringan.</p><button type="button" class="btn ghost" data-act="lpReset">Hapus saringan</button></div>`
    : bar + tampil.map(dateG).join('') + pager('bawah');
  const aksi = `${f.kapal || f.jenis || f.status || f.q ? `<button type="button" class="btn sm ghost" data-act="lpReset">${ic('x', 18)} Hapus saringan</button>` : ''}<button type="button" class="btn sm ghost" data-act="lpCsv"${reps.length ? '' : ' disabled'}>${ic('load', 18)} Unduh CSV</button><button type="button" class="btn sm wa" data-act="waBuka" data-f="standar" title="Kirim laporan satu atau kedua shift ke grup WhatsApp">${ic('chat', 18)} Laporan Standar</button><button type="button" class="btn sm wa" data-act="waBuka" data-f="domker" title="Kirim Laporan Voyage semua kapal ke grup WhatsApp">${ic('chat', 18)} FORMAT DOMKER</button><button type="button" class="btn sm primary" data-act="lpPdf"${reps.length ? '' : ' disabled'} title="PDF berisi semua laporan ${esc(tgl(fromYmd(f.dari)))}–${esc(tgl(fromYmd(f.sampai)))} sesuai saringan">${ic('doc', 18)} Unduh PDF</button>`;
  return {
    wide: true, cls: 'dash pg', title: 'Laporan', sub: 'Supervisor', right: supRight('laporan'),
    body: `<section class="pg-h"><div><p class="eyebrow">${ic('doc', 16)} Semua tanggal</p><h1>Laporan</h1><p>Semua laporan kapal per tanggal. Klik kapal untuk melihat detailnya pada tanggal itu, atau klik panah di kanannya untuk membuka daftar laporannya.</p></div></section>
${lpSaring(ringkas, aksi, `<form class="lp-f" data-form="lp" role="search" aria-label="Saring laporan">
<div class="lp-pre" role="group" aria-label="Rentang cepat">${LP_PRESET.map(([k, l]) => `<button type="button" class="chip" data-act="lpPreset" data-p="${k}" aria-pressed="${k === aktif}">${l}</button>`).join('')}</div>
<div class="lp-fs">
<label class="lp-fl"><span>Dari tanggal</span><input id="lpDari" type="date" value="${f.dari}" max="${hariIni}"></label>
<label class="lp-fl"><span>Sampai tanggal</span><input id="lpSampai" type="date" value="${f.sampai}" max="${hariIni}"></label>
${lpSel('lpKapal', [['', 'Semua kapal'], ...[...KAPAL].sort((a, b) => a.nama.localeCompare(b.nama, 'id')).map(k => [k.id, k.nama])], f.kapal, 'Kapal')}
${lpSel('lpJenis', [['', 'Semua jenis'], ...JENIS_LAP], f.jenis, 'Jenis laporan')}
${lpSel('lpStatus', STATUS_LAP, f.status, 'Status')}
<label class="lp-fl"><span>Cari</span><span class="pg-q">${ic('search', 18)}<input id="lpQ" type="search" placeholder="Petugas, kapal, atau judul" value="${esc(f.q)}" autocomplete="off"></span></label>
</div></form>`)}
${arsip.err ? `<p class="callout bad lp-err" role="alert">${esc(arsip.err)} <button type="button" class="btn sm ghost" data-act="lpRetry">Coba lagi</button></p>` : arsip.muat && g.length ? `<p class="pg-note">${ic('refresh', 15)} Memuat laporan dari server…</p>` : ''}
<div class="lp-cols">${rekapHtml(now)}<div class="lp-body">${lpTabs()}${lapTab === 'durasi' ? durasiTabel(f) : isi}</div></div>
${CLOUD ? '' : '<p class="note">Prototipe: halaman ini hanya berisi laporan yang tersimpan di perangkat ini (tanpa data contoh dashboard).</p>'}`,
  };
}
// Detail satu kapal pada satu tanggal: tampilan yang sama dengan klik kapal di dashboard, untuk tanggal itu.
function vLaporanKapal(tanggal, kid, sub, id) {
  pastikanArsip(tanggal, tanggal);
  const k = kapalLap(kid), now = new Date(), hariIni = ymd(now), base = `#/laporan/${tanggal}/${encodeURIComponent(kid)}`;
  const c = { ...ctxLihat(k), tanggal, det: `${base}/detail/`, base };
  const rotag = `<span class="rotag" title="Supervisor hanya bisa melihat, tidak bisa mengisi atau mengubah laporan">${ic('eye', 16)}<span>Hanya lihat</span></span>`;
  const subT = `${tgl(fromYmd(tanggal))} ∙ hanya lihat`;
  if (sub === 'detail') {
    const r = c.reps.find(x => x.id === id);
    if (r) { pastikanBerkas(r); return { ro: true, back: base, right: rotag, title: titleOf(r), sub: `${k.nama} ∙ ${tgl(fromYmd(tglLap(r)))}`, body: detailBody(r, true) }; }
    if (arsip.muat) return { ro: true, back: base, right: rotag, title: 'Memuat…', sub: k.nama, body: `<div class="emptyst">${ic('refresh', 32)}<b>Memuat laporan…</b></div>` };
  }
  const prev = geserHari(tanggal, -1), next = geserHari(tanggal, 1), kidE = encodeURIComponent(kid);
  const navTgl = `<nav class="lp-day" aria-label="Pindah tanggal"><a class="btn sm ghost" href="#/laporan/${prev}/${kidE}">${ic('back', 18)} ${esc(tgl(fromYmd(prev)))}</a>${next <= hariIni ? `<a class="btn sm ghost" href="#/laporan/${next}/${kidE}">${esc(tgl(fromYmd(next)))} ${ic('chev', 18)}</a>` : '<span></span>'}</nav>
${KAPAL.some(x => x.id === kid) ? `<p class="meta"><a href="#/armada/${kidE}">Buka ${esc(k.nama)} hari ini (aktivitas, dokumen, riwayat)</a></p>` : ''}`;
  const muat = arsip.muat ? `<p class="callout" style="margin-top:16px">${ic('refresh', 16)} Memuat laporan tanggal ini dari server…</p>` : '';
  // Laporan Harian (PDF) kapal ini pada tanggal ini, beserta nomor Surat Perintah yang tercetak di dalamnya.
  const akhirS2 = slotInfo('malam', tanggal).end, vAktif = voyageSaat(kid, Math.min(+akhirS2, Date.now()));
  const harian = `<section class="lh-bar">${now >= akhirS2 ? `<button type="button" class="btn sm primary" data-act="lhPdf" data-k="${esc(kid)}" data-d="${tanggal}">${ic('doc', 18)} Unduh Laporan Harian (PDF)</button>` : `<span class="lh-tunggu">${ic('clock', 16)} Laporan Harian tersedia setelah Shift 2 selesai, ${tgl(akhirS2)} ${hm(akhirS2)}</span>`}${vAktif ? `<button type="button" class="btn sm primary" data-act="lvPdf" data-k="${esc(kid)}" data-v="${esc(vAktif.key)}">${ic('doc', 18)} Unduh Laporan Voyage${vAktif.label ? ` ${esc(vAktif.label)}` : ' (tanpa nomor)'} (PDF)</button>` : ''}<span class="lh-sp">Surat Perintah: <b>${esc(sprin() || 'belum diisi')}</b> <button type="button" class="btn sm ghost" data-act="lhSprin">Ubah</button></span></section>`;
  return { ro: true, back: lapAsal, right: rotag, title: k.nama, sub: subT, body: beranda({ ...c, bawahHero: harian }) + muat + navTgl };
}
function unduhCsv() {
  const f = lapFilter(), g = grupLaporan(f, new Date());
  const sel = v => { const s = String(v ?? ''); return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const lokasiOf = r => (r.type === 'rutin' ? r.data.header?.lokasi : r.type === 'aktivitas' ? r.data.mulai?.lokasi : '') || '';
  const rows = [['Tanggal', 'Kapal', 'Jenis', 'Laporan', 'Petugas', 'Waktu dibuat', 'Temuan', 'Terlambat', 'Lokasi', 'Status kirim']];
  g.forEach(x => x.ships.forEach(s => s.reps.forEach(r => rows.push([x.day, s.k.nama, (JENIS_LAP.find(j => j[0] === r.type) || [, r.type])[1], titleOf(r), r.petugasNama, `${ymd(new Date(r.createdAt))} ${hm(r.createdAt).replace('.', ':')}`, temuanOf(r), r.type === 'rutin' && r.data.terlambat ? 'Ya' : '', lokasiOf(r), r.sync === 'terkirim' ? 'Terkirim' : 'Antre']))));
  // Pemisah titik koma + BOM supaya langsung terbaca rapi di Excel berbahasa Indonesia.
  const blob = new Blob(['\ufeff' + rows.map(r => r.map(sel).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `laporan-smartpatrol_${f.dari}_${f.sampai}.csv`;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(`${rows.length - 1} laporan diunduh`);
}
// PDF laporan untuk rentang tanggal yang dipilih (semua halaman, mengikuti saringan yang aktif).
// jsPDF + AutoTable (vendor/, MIT) baru dimuat saat tombol ditekan, jadi HP petugas tidak ikut mengunduhnya.
let pdfLib = null;
const muatSkrip = src => new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = src; sc.onload = ok; sc.onerror = () => no(new Error(`Pustaka PDF tidak bisa dimuat (${src}). Periksa sinyal lalu coba lagi.`)); document.head.append(sc); });
const muatPdf = () => (pdfLib ??= muatSkrip('vendor/jspdf.umd.min.js').then(() => muatSkrip('vendor/jspdf.plugin.autotable.min.js'))
  .then(() => ({ jsPDF: window.jspdf.jsPDF, autoTable: window.autoTable }))
  .catch(e => { pdfLib = null; throw e; }));
// Logo putih untuk kop PDF (600 × 180 px). Bila gagal dimuat (mis. tanpa sinyal dan belum tersimpan), PDF dibuat tanpa logo.
// Gambar dengan transparansi disimpan jsPDF tanpa kompresi kecuali diminta: selalu pakai LOGO_PDF.kompresi (tanpa itu PDF ±1,7 MB).
const LOGO_PDF = { src: 'logo-ppn-putih.png', rasio: 600 / 180, kompresi: 'FAST' };
let logoPdf = null;
const muatLogoPdf = () => (logoPdf ??= fetch(LOGO_PDF.src).then(r => (r.ok ? r.blob() : Promise.reject(new Error(r.status)))).then(readURL)
  .catch(e => { console.warn('Logo PDF tidak bisa dimuat', e); logoPdf = null; return null; }));
// Font bawaan PDF hanya mengenal huruf Latin dasar: ganti tanda yang tidak dikenal.
const pdfT = v => String(v ?? '').replace(/∙/g, '·').replace(/→/g, '->').replace(/[≤]/g, '<=').replace(/[^\x09\x0a\x20-\x7e\xa0-\xff–—‘’“”…•]/g, '');
// Keterangan singkat satu laporan untuk kolom PDF.
function ketLap(r) {
  const d = r.data || {}, out = [];
  if (r.type === 'rutin') {
    const h = d.header || {};
    out.push([h.kondisi, h.lokasi, h.seclevel ? `Security Level ${h.seclevel}` : ''].filter(Boolean).join(', '));
    (d.titik || []).forEach(t => temuanTitik(t).forEach(x => out.push(`TEMUAN ${t.nama}${x.butir && !x.lama ? ` (${x.butir})` : ''}: ${x.apa || x.uraian || '-'}`)));
    if (d.terlambat) out.push('Terlambat');
    if (d.koreksi?.length) { const x = d.koreksi[d.koreksi.length - 1]; out.push(`Dikoreksi ${d.koreksi.length}x, terakhir ${tgl(x.at)} ${hm(x.at)} oleh ${x.petugasNama}: ${x.alasan}`); }
  } else if (r.type === 'aktivitas') {
    const m = d.mulai || {}, x = d.selesai;
    out.push(`${m.lokasi || ''}${m.at ? ` · mulai ${hm(m.at)}` : ''}${x ? ` · selesai ${tgl(x.at)} ${hm(x.at)}` : ' · masih berjalan'}`);
    if (x?.kejadian === 'ya') out.push(`KEJADIAN: ${x.tm?.apa || x.uraian || '-'}`);
    if (x?.sounding) out.push(`Dokumen sounding: ${x.sounding}${x.soundingSudah ? ` (ditandai sudah ${tgl(x.soundingSudah.at)} ${hm(x.soundingSudah.at)})` : ''}`);
  } else if (r.type === 'sounding') out.push(`Tahap ${d.tahap || '-'}${d.rows?.length ? ` · ${d.rows.length} titik` : ''}${klSounding(r) ? ` · ${klSounding(r)}` : ''}`);
  else if (r.type === 'offboard') out.push(`${obSt(r)[1]} · offboard ${tglJam(d.at)}`, ...(d.items || []).filter(x => x.kondisi !== 'baik').map(x => `${x.nama} ${x.pnama || ''}: ${OB_KON[x.kondisi]?.[0] || '-'}${x.catatan ? ` (${x.catatan})` : ''}`));
  else if (r.type === 'lop') out.push(`${d.oleh || ''} -> ${d.ke || ''}: ${d.perihal || ''}${d.status ? ` (${d.status})` : ''}`);
  else if (r.type === 'dokumen') out.push(`${d.jenis || ''}${d.no ? ` ${d.no}` : ''}${d.ket ? `: ${d.ket}` : ''}`);
  return out.filter(Boolean).join('\n');
}
async function unduhPdf(btn) {
  const f = lapFilter(), hariIni = ymd(new Date()), sampai = f.sampai > hariIni ? hariIni : f.sampai;
  const label = btn?.innerHTML; if (btn) { btn.disabled = true; btn.textContent = 'Menyiapkan PDF…'; }
  try {
    // Mode server: pastikan laporan seluruh rentang sudah termuat.
    await muatRentang(geserHari(f.dari, -7), sampai);
    if (arsip.err) throw new Error(arsip.err);
    const [{ jsPDF, autoTable }, logo] = await Promise.all([muatPdf(), muatLogoPdf()]), now = new Date(), g = grupLaporan(f, now);
    const reps = g.flatMap(x => x.ships.flatMap(s => s.reps));
    if (!reps.length && !g.length) { toast('Tidak ada laporan di rentang ini.'); return; }
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' }), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 12;
    const NAVY = [11, 31, 75], MUTED = [78, 92, 116], OK = [10, 127, 90], BAD = [232, 64, 28], WARN = [184, 90, 0];
    const periode = f.dari === sampai ? tglPanjang(fromYmd(f.dari)) : `${tglPanjang(fromYmd(f.dari))} – ${tglPanjang(fromYmd(sampai))}`;
    const saring = [f.kapal && `Kapal: ${shipName(f.kapal) || f.kapal}`, f.jenis && `Jenis: ${JENIS_LAP.find(j => j[0] === f.jenis)?.[1]}`, f.status && `Status: ${STATUS_LAP.find(j => j[0] === f.status)?.[1]}`, f.q.trim() && `Cari: "${f.q.trim()}"`].filter(Boolean).join(' · ');
    // Kop halaman pertama
    doc.setFillColor(...NAVY); doc.rect(0, 0, W, 30, 'F');
    doc.setTextColor(127, 178, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.text('SMARTPATROL OPR · LAPORAN SUPERVISOR', M, 10);
    doc.setTextColor(255, 255, 255); doc.setFontSize(18); doc.text('Laporan Pengamanan Kapal Operasional', M, 19);
    if (logo) { const lh = 12; doc.addImage(logo, 'PNG', W - M - lh * LOGO_PDF.rasio, 5, lh * LOGO_PDF.rasio, lh, 'logo', LOGO_PDF.kompresi); }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(200, 214, 240); doc.text(pdfT(`Periode: ${periode}`), M, 25.5);
    doc.text(pdfT(`Dibuat ${tglPanjang(now)} ${hm(now)} ${tz()}`), W - M, 25.5, { align: 'right' });
    let y = 37;
    // Baris saringan hanya tampil bila ada saringan aktif.
    if (saring) { doc.setTextColor(...MUTED); doc.setFontSize(9.5); doc.text(pdfT(`Saringan: ${saring}`), M, y); y += 4; }
    // Ringkasan
    // Jumlah dokumen = semua laporan di halaman Dokumen: sounding, Letter of Protest, dan dokumen lain.
    const nP = reps.filter(r => r.type === 'rutin').length, nT = reps.reduce((a, r) => a + temuanOf(r), 0), nTl = reps.filter(r => r.type === 'rutin' && r.data.terlambat).length;
    const nA = reps.filter(r => r.type === 'aktivitas').length, nD = reps.filter(r => ['sounding', 'lop', 'dokumen'].includes(r.type)).length;
    autoTable(doc, {
      startY: y, margin: { left: M, right: M }, theme: 'grid',
      head: [['Laporan', 'Patroli rutin', 'Patroli terlambat', 'Aktivitas', 'Temuan', 'Jumlah dokumen']],
      body: [[reps.length, nP, nTl, nA, nT, nD]],
      styles: { fontSize: 10, halign: 'center', cellPadding: 2.2, lineColor: [214, 220, 230] },
      headStyles: { fillColor: [242, 244, 248], textColor: MUTED, fontStyle: 'bold', fontSize: 8.5 },
      bodyStyles: { fontStyle: 'bold', fontSize: 13, textColor: NAVY },
      didParseCell: d => { if (d.section === 'body' && d.column.index === 4 && +d.cell.raw > 0) d.cell.styles.textColor = BAD; },
    });
    y = doc.lastAutoTable.finalY + 8;
    const dk = !f.jenis || f.jenis === 'aktivitas' ? durasiKondisi({ ...f, sampai }, now) : { rows: [] };
    if (dk.rows.length) {
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.setTextColor(...NAVY); doc.text('Durasi aktivitas kapal', M, y);
      const sel = x => (x.n ? `${durHari(x.ms)} (${x.n}x)` : '-');
      autoTable(doc, { startY: y + 3, margin: { left: M, right: M, top: 16, bottom: 14 }, theme: 'grid',
        head: [['Kapal', ...K_URUT.map(a => AKT[a].nama)]],
        body: [...dk.rows.map(x => [pdfT(x.k.nama), ...K_URUT.map(a => sel(x.per[a]))]), [{ content: 'Rata-rata per kali', styles: { fontStyle: 'bold' } }, ...K_URUT.map(a => (dk.rata[a] ? `${durHari(dk.rata[a].ms)} (${dk.rata[a].n} kali)` : '-'))]],
        styles: { fontSize: 8.8, cellPadding: 1.8, lineColor: [214, 220, 230], textColor: [10, 22, 48] }, headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold' },
        didParseCell: d => { if (d.section === 'body' && d.row.index === dk.rows.length) d.cell.styles.fillColor = [242, 244, 248]; } });
      y = doc.lastAutoTable.finalY + 4;
      doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
      doc.text('Durasi dihitung dari bagian yang masuk rentang tanggal; aktivitas yang masih berlangsung dihitung sampai saat PDF dibuat.', M, y + 2); y += 10;
    }
    const stWarna = x => (x.cls === 'ok' ? OK : x.cls === 'bad' ? BAD : x.cls === 'warn' ? WARN : MUTED);
    for (const x of g) {
      if (y > H - 55) { doc.addPage(); y = 16; } // judul tanggal tidak boleh tertinggal sendirian di bawah halaman
      doc.setFont('helvetica', 'bold'); doc.setFontSize(12.5); doc.setTextColor(...NAVY);
      doc.text(pdfT(tglPanjang(fromYmd(x.day))), M, y);
      doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...MUTED);
      doc.text(pdfT(`${x.n} laporan · ${x.ships.length} kapal${x.tem ? ` · ${x.tem} temuan` : ''}${x.miss ? ` · ${x.miss} kapal patroli tidak lengkap` : ''}`), W - M, y, { align: 'right' });
      const body = [];
      x.ships.forEach(sh => {
        const n = Math.max(1, sh.reps.length);
        const kapalC = { content: pdfT(`${sh.k.nama}${sh.k.jenis ? `\n${sh.k.jenis}` : ''}`), rowSpan: n, styles: { fontStyle: 'bold' } };
        const s1 = { content: pdfT(sh.s1.t), rowSpan: n, styles: { textColor: stWarna(sh.s1), fontStyle: 'bold' } };
        const s2 = { content: pdfT(sh.s2.t), rowSpan: n, styles: { textColor: stWarna(sh.s2), fontStyle: 'bold' } };
        if (!sh.reps.length) return body.push([kapalC, s1, s2, { content: 'Tidak ada laporan', colSpan: 4, styles: { textColor: MUTED, fontStyle: 'italic' } }]);
        sh.reps.forEach((r, i) => body.push([...(i ? [] : [kapalC, s1, s2]), hm(r.createdAt), pdfT(titleOf(r)), pdfT(r.petugasNama), { content: pdfT(ketLap(r)), styles: temuanOf(r) ? { textColor: BAD } : {} }]));
      });
      autoTable(doc, {
        startY: y + 3, margin: { left: M, right: M, top: 18, bottom: 14 }, theme: 'grid',
        // Tabel yang berlanjut ke halaman berikutnya: tulis lagi tanggalnya di atas.
        didDrawPage: d => { if (d.pageNumber > 1) { doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text(pdfT(`${tglPanjang(fromYmd(x.day))} (lanjutan)`), M, 13); } },
        head: [['Kapal', SLOTS.pagi.label, SLOTS.malam.label, 'Jam', 'Laporan', 'Petugas', 'Keterangan']],
        body, rowPageBreak: 'avoid',
        styles: { fontSize: 8.5, cellPadding: 1.8, valign: 'top', lineColor: [214, 220, 230], textColor: [10, 22, 48], overflow: 'linebreak' },
        headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold' },
        columnStyles: { 0: { cellWidth: 38 }, 1: { cellWidth: 28 }, 2: { cellWidth: 28 }, 3: { cellWidth: 13 }, 4: { cellWidth: 42 }, 5: { cellWidth: 42 }, 6: { cellWidth: 'auto' } },
      });
      y = doc.lastAutoTable.finalY + 4;
      // Kapal yang patrolinya tidak lengkap di tanggal ini (selain yang sudah tampil di tabel).
      if (x.miss && !f.jenis && !['temuan', 'terlambat'].includes(f.status) && !f.q.trim()) {
        const tampil = new Set(x.ships.map(sh => sh.k.id)), now2 = new Date();
        const lain = KAPAL.filter(k => !tampil.has(k.id) && (!f.kapal || k.id === f.kapal)).map(k => {
          const all = R.filter(r => r.kapalId === k.id && tglLap(r) === x.day), m = ['pagi', 'malam'].filter(key => shiftLap(all, x.day, key, now2, k).miss);
          return m.length ? `${k.nama} (${m.map(key => SLOTS[key].label).join(', ')})` : '';
        }).filter(Boolean);
        if (lain.length) {
          doc.setFontSize(8.5); doc.setTextColor(...BAD);
          const baris = doc.splitTextToSize(pdfT(`Tidak lapor patroli: ${lain.join(', ')}`), W - 2 * M);
          if (y + baris.length * 4 > H - 14) { doc.addPage(); doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...NAVY); doc.text(pdfT(`${tglPanjang(fromYmd(x.day))} (lanjutan)`), M, 13); doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...BAD); y = 16; }
          doc.text(baris, M, y + 3); y += baris.length * 3.8 + 3;
        }
      }
      y += 6;
    }
    // Kaki halaman: nomor halaman
    const total = doc.getNumberOfPages();
    for (let i = 1; i <= total; i++) {
      doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
      doc.text(pdfT(`SmartPatrol OPR · Laporan ${f.dari === sampai ? tgl(fromYmd(f.dari)) : `${tgl(fromYmd(f.dari))} – ${tgl(fromYmd(sampai))}`}`), M, H - 6);
      doc.text(`Halaman ${i} dari ${total}`, W - M, H - 6, { align: 'right' });
    }
    doc.save(`laporan-smartpatrol_${f.dari}_${sampai}.pdf`);
    toast(`PDF ${reps.length} laporan diunduh`);
  } catch (e) {
    console.warn('PDF gagal dibuat', e); toast(String(e?.message || e).slice(0, 160));
  } finally { if (btn?.isConnected) { btn.disabled = false; btn.innerHTML = label; } else if (route().r === 'laporan' && bolehRender()) render(); }
}

/* ---------- Rincian rekap seluruh tanggal: Total missed, Total aktifitas, Total dokumen tersubmit ---------- */
// Dibuka dari kotak rekap di halaman Laporan: daftar per kapal (terbanyak dulu) dan PDF berisi data yang sama.
// types = jenis laporan yang dirinci; missed tidak punya laporan, jadi dihitung dari shiftDihitung.
// angka = ringkasan di atas daftar; sub = keterangan kapal; baris = satu baris di layar; kolom + sel = tabel per kapal di PDF;
// ringkas = tabel Ringkasan per kapal di PDF, isi(zs) menghitung satu kapal atau semuanya (baris Total).
const jmlJenis = (zs, t) => zs.reduce((a, z) => a + z.isi.filter(r => r.type === t).length, 0);
const jmlAkt = (zs, a) => zs.reduce((n, z) => n + z.isi.filter(r => r.akt === a).length, 0);
const aktAda = zs => [...K_URUT, ...Object.keys(AKT).filter(a => !K_URUT.includes(a) && jmlAkt(zs, a))];
const shiftN = zs => zs.reduce((a, z) => a + z.shift, 0), isiN = zs => zs.reduce((a, z) => a + z.isi.length, 0);
const timShift = x => (tugasBulan(x.day.slice(0, 7))[x.k.id] || []).map(id => namaP(PETUGAS.find(p => p.id === id))).filter(Boolean).join(', ');
const jamShift = x => `${hm(x.si.start)}–${hm(x.si.end)}`;
const ketDok = r => (r.type === 'sounding' ? klSounding(r) : r.type === 'lop' ? `${r.data.oleh || '-'} → ${r.data.ke || '-'}: ${r.data.perihal || '-'}` : r.data.ket || '');
const RINCI = {
  missed: {
    label: 'Total missed', ket: 'Shift wajib yang sudah selesai tanpa laporan patroli. Belum onboard dan Toleransi onboard tidak dihitung missed, tetapi patroli yang dikirim saat Toleransi onboard ikut dihitung sudah lapor.',
    kosong: 'Semua shift wajib yang sudah selesai sudah dilaporkan.', urut: (a, b) => b.si.start - a.si.start,
    angka: D => [[isiN(D.ada), 'shift missed'], [D.ada.length, 'kapal'], [shiftN(D.kapal), 'shift dihitung']],
    sub: z => `dari ${z.shift} shift`,
    baris: x => ({ ikon: 'clock', judul: `${x.si.label} ∙ ${tglPanjang(fromYmd(x.day))}`, ket: [jamShift(x), timShift(x) && `Petugas kapal bulan itu: ${timShift(x)}`], href: `#/laporan/${x.day}/${encodeURIComponent(x.k.id)}` }),
    ringkas: D => ({ kapal: D.kapal, kepala: ['Jumlah shift', 'Dilaporkan', 'Missed', 'Kepatuhan'], isi: zs => { const w = shiftN(zs), m = isiN(zs); return [w, w - m, m, w ? `${Math.floor(((w - m) / w) * 100)}%` : '-']; } }),
    kolom: [['Tanggal', 48], ['Shift', 18], ['Jam', 26], ['Petugas kapal bulan itu', 'auto']],
    sel: x => [tglPanjang(fromYmd(x.day)), x.si.label, jamShift(x), timShift(x) || '-'],
  },
  aktivitas: {
    label: 'Total aktifitas', types: ['aktivitas'], ket: 'Semua aktifitas kapal yang dicatat petugas, sejak laporan pertama sampai sekarang.',
    kosong: 'Belum ada aktifitas kapal yang tercatat.', urut: byMulai,
    angka: D => [[isiN(D.ada), 'aktifitas'], [D.ada.length, 'kapal'], [D.ada.flatMap(z => z.isi).filter(r => !akhirAkt(r)).length, 'masih berjalan']],
    sub: z => aktAda([z]).filter(a => jmlAkt([z], a)).map(a => `${jmlAkt([z], a)} ${AKT[a].nama}`).join(' ∙ '),
    baris: r => { const x = akhirAkt(r); return { ikon: iconOf(r), judul: aktNama(r), ket: [`${tglJam(r.data.mulai.at)}${x ? ` – ${tglJam(x)}` : ''}`, durHari((x || Date.now()) - new Date(r.data.mulai.at)), r.data.mulai.lokasi, r.petugasNama], pil: `${temuanOf(r) ? '<span class="pill bad">Kejadian</span>' : ''}${x ? '' : '<span class="pill open">Berjalan</span>'}` }; },
    ringkas: D => { const a = aktAda(D.ada); return { kapal: D.ada, kepala: [...a.map(k => AKT[k].nama), 'Total'], isi: zs => [...a.map(k => jmlAkt(zs, k)), isiN(zs)] }; },
    kolom: [['Aktifitas', 24], ['Mulai', 30.5], ['Selesai', 30.5], ['Durasi', 18], ['Lokasi', 'auto'], ['Petugas', 34]],
    sel: r => { const x = akhirAkt(r); return [`${aktNama(r)}${temuanOf(r) ? ' (ada kejadian)' : ''}`, tglJam(r.data.mulai.at), !x ? 'Masih berjalan' : `${tglJam(x)}${r.data.selesai ? '' : ' (offboard)'}`, durHari((x || Date.now()) - new Date(r.data.mulai.at)), r.data.mulai.lokasi || '-', r.petugasNama]; },
  },
  dokumen: {
    label: 'Total dokumen tersubmit', types: ['sounding', 'lop', 'dokumen'], ket: 'Laporan sounding, Letter of Protest (LoP), dan dokumen lain yang dikirim petugas. Klik satu dokumen untuk membuka isi dan berkasnya.',
    kosong: 'Belum ada dokumen yang dikirim.', urut: byCreated,
    angka: D => [[isiN(D.ada), 'dokumen'], [D.ada.length, 'kapal'], [jmlJenis(D.ada, 'sounding'), 'sounding'], [jmlJenis(D.ada, 'lop'), 'LoP'], [jmlJenis(D.ada, 'dokumen'), 'dokumen lain']],
    sub: z => [['sounding', 'sounding'], ['lop', 'LoP'], ['dokumen', 'dokumen lain']].filter(([t]) => jmlJenis([z], t)).map(([t, l]) => `${jmlJenis([z], t)} ${l}`).join(' ∙ '),
    baris: r => ({ ikon: iconOf(r), judul: titleOf(r), ket: [tglJam(r.createdAt), ketDok(r), `${berkasDi(r.data).length || 'tanpa'} berkas`, r.petugasNama] }),
    ringkas: D => ({ kapal: D.ada, kepala: ['Sounding', 'Letter of Protest', 'Dokumen lain', 'Total'], isi: zs => [...['sounding', 'lop', 'dokumen'].map(t => jmlJenis(zs, t)), isiN(zs)] }),
    kolom: [['Dikirim', 30.5], ['Dokumen', 45], ['Keterangan', 'auto'], ['Berkas', 14], ['Petugas', 34]],
    sel: r => [tglJam(r.createdAt), titleOf(r), ketDok(r) || '-', berkasDi(r.data).length || '-', r.petugasNama],
  },
};
const rinciBuka = new Set(); // '<rincian>/<kapal>' yang daftarnya dibuka; bawaan tertutup
// kapal = semua kapal yang dihitung, ada = yang punya isi; keduanya terbanyak dulu.
function dataRinci(j, now = new Date()) {
  const C = RINCI[j], per = new Map(), kel = kid => per.get(kid) || per.set(kid, { k: kapalLap(kid), shift: 0, isi: [] }).get(kid);
  if (C.types) R.forEach(r => { if (C.types.includes(r.type)) kel(r.kapalId).isi.push(r); });
  else shiftDihitung(barisRekap(), now).forEach(x => { const z = kel(x.k.id); z.shift++; if (!x.lapor) z.isi.push(x); });
  const kapal = [...per.values()].sort((a, b) => b.isi.length - a.isi.length || a.k.nama.localeCompare(b.k.nama, 'id'));
  kapal.forEach(z => z.isi.sort(C.urut));
  return { kapal, ada: kapal.filter(z => z.isi.length) };
}
// Mode server: rekap hanya membawa kolom ringan, jadi isi laporan jenis itu diambil saat rinciannya dibuka (di memori saja, seperti
// arsip). dari = baris rekap yang rinciannya sudah diambil, supaya laporan yang sudah dihapus di server tidak dicari terus.
const rinci = { muat: null, err: '', lagi: 0, dari: {} };
function lengkapRinci(j) {
  const t = RINCI[j].types;
  if (!CLOUD) return true;
  if (!rekap.rows || !KAPAL.length) return false; // tanpa data kapal, shift missed belum bisa dihitung
  if (!t || rinci.dari[j] === rekap.rows) return true;
  const ada = new Set(R.map(r => r.id));
  return rekap.rows.every(x => !t.includes(x.type) || ada.has(x.id));
}
function pastikanRinci(j) {
  pastikanRekap();
  if (!supOk() || !rekap.rows || rinci.muat || !navigator.onLine || Date.now() < rinci.lagi || lengkapRinci(j)) return;
  const dari = rekap.rows;
  rinci.muat = tarikRinci(RINCI[j].types)
    .then(() => { rinci.dari[j] = dari; rinci.err = ''; }, e => { console.warn('Rincian rekap belum termuat', e); rinci.err = pesanAwan(e, 'Rincian belum termuat'); rinci.lagi = Date.now() + 50000; })
    .finally(() => { rinci.muat = null; if (route().r === 'laporan' && bolehRender()) render(); });
}
async function tarikRinci(types) {
  for (let i = 0; ; i += 1000) {
    const { data, error } = await sbS.from('laporan').select('isi, diterima').in('jenis', types).order('dibuat', { ascending: true }).order('id', { ascending: true }).range(i, i + 999);
    if (error) throw error;
    const ada = new Set(R.map(r => r.id));
    data.forEach(row => { if (row.isi?.id && !ada.has(row.isi.id)) R.push({ ...row.isi, sync: 'terkirim', serverAt: row.diterima }); });
    if (data.length < 1000) return;
  }
}
// Untuk PDF: tunggu rekap dan isi laporannya selesai dimuat.
async function rinciSiap(j) {
  if (!(await rekapSiap())) throw new Error(rekap.err || 'Rekap belum termuat dari server. Periksa sinyal lalu coba lagi.');
  rinci.lagi = 0;
  for (let i = 0; i < 3 && !lengkapRinci(j); i++) { pastikanRinci(j); if (!rinci.muat) break; await rinci.muat; }
  if (!lengkapRinci(j)) throw new Error(rinci.err || 'Rincian belum termuat dari server. Periksa sinyal lalu coba lagi.');
}
function vRinci(j, id) {
  const C = RINCI[j], base = `#/laporan/rekap/${j}`, r = id && R.find(x => x.id === id);
  pastikanRinci(j); lapAsal = base;
  if (r) {
    pastikanBerkas(r);
    return { ro: true, back: base, right: `<span class="rotag" title="Supervisor hanya bisa melihat, tidak bisa mengisi atau mengubah laporan">${ic('eye', 16)}<span>Hanya lihat</span></span>`, title: titleOf(r), sub: `${kapalLap(r.kapalId).nama} ∙ ${tgl(fromYmd(tglLap(r)))}`, body: detailBody(r, true) };
  }
  const now = new Date(), siap = lengkapRinci(j), err = rekap.rows || !CLOUD ? rinci.err : rekap.err;
  const D = siap ? dataRinci(j, now) : null, semua = D?.ada.every(z => rinciBuka.has(`${j}/${z.k.id}`)), f = n => n.toLocaleString('id-ID');
  const kartu = z => {
    const key = `${j}/${z.k.id}`, buka = rinciBuka.has(key);
    return `<section class="lp-k${buka ? ' buka' : ''}"><h2><button type="button" class="lp-kh" id="rkb-${esc(key)}" data-act="rkTog" data-k="${esc(key)}" aria-expanded="${buka}" aria-controls="rkr-${esc(key)}"><span class="ri">${ic('anchor')}</span><span class="rt"><b>${esc(z.k.nama)}</b><small>${esc(C.sub(z))}</small></span><span class="rkd-n">${f(z.isi.length)}</span>${ic('chevd', 22)}</button></h2>
<div class="lp-r" id="rkr-${esc(key)}"${buka ? '' : ' hidden'}>${buka ? z.isi.map(x => { const b = C.baris(x); return `<a class="row" href="${b.href || `${base}/${esc(x.id)}`}"><span class="ri">${ic(b.ikon)}</span><span class="rt"><b>${esc(b.judul)}</b><small>${b.ket.filter(Boolean).map(esc).join(' ∙ ')}</small></span>${b.pil ? `<span class="pills">${b.pil}</span>` : ''}${ic('chev', 18)}</a>`; }).join('') : ''}</div></section>`;
  };
  const isi = !siap ? (err ? `<p class="callout bad lp-err" role="alert">${esc(err)} <button type="button" class="btn sm ghost" data-act="rkUlang">Coba lagi</button></p>`
      : `<div class="emptyst">${ic('refresh', 32)}<b>${navigator.onLine ? 'Memuat rincian…' : 'Perlu sinyal'}</b><p>${navigator.onLine ? 'Mengambil semua laporan dari server.' : 'Rincian diambil dari server saat ada sinyal.'}</p></div>`)
    : !D.ada.length ? `<div class="emptyst">${ic('check', 32)}<b>Tidak ada data</b><p>${C.kosong}</p></div>`
    : `<div class="pg-bar"><p>${C.angka(D).map(([n, l]) => `<span><b>${f(n)}</b>${l}</span>`).join('')}</p><button type="button" class="btn sm ghost" data-act="rkSemua" data-v="${semua ? 'tutup' : 'buka'}">${ic(semua ? 'updown' : 'chevd', 18)} ${semua ? 'Tutup semua' : 'Buka semua'}</button></div>
<div class="rkd">${D.ada.map(kartu).join('')}</div>`;
  return {
    wide: true, cls: 'dash pg', back: '#/laporan', title: C.label, sub: 'Rekap seluruh tanggal', right: supRight('laporan'),
    body: `<section class="pg-h"><div><p class="eyebrow">${ic('doc', 16)} Rekap seluruh tanggal</p><h1>${C.label}</h1><p>${C.ket}</p></div>${D?.ada.length ? `<button type="button" class="btn onband2" data-act="rkPdf" data-j="${j}">${ic('pdf', 20)} Unduh PDF</button>` : ''}</section>
${isi}`,
  };
}
// PDF rincian (A4 tegak): ringkasan per kapal, lalu satu tabel per kapal.
async function pdfRinci(j) {
  const [{ jsPDF, autoTable }, logo] = await Promise.all([muatPdf(), muatLogoPdf(), rinciSiap(j)]), now = new Date(), C = RINCI[j], D = dataRinci(j, now), ringkas = C.ringkas(D);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' }), { W, H, M, NAVY, MUTED, INK, gaya, judul } = gayaLH(doc), f = n => (typeof n === 'number' ? (n ? n.toLocaleString('id-ID') : '-') : n);
  const tglP = d => d.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  kopLH(doc, logo, ['REKAP SELURUH TANGGAL', C.label.toUpperCase()], `${tglP(fromYmd(hitungRekap(now).awal))} – ${tglP(now)}`, now);
  const catatan = (t, y) => { doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...MUTED); const b = doc.splitTextToSize(pdfT(t), W - 2 * M); doc.text(b, M, y); return y + b.length * 4; };
  doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.setTextColor(...INK);
  doc.text(pdfT(C.angka(D).map(([n, l]) => `${n.toLocaleString('id-ID')} ${l}`).join(' · ')), M, 41);
  let y = judul(catatan(C.ket.replace(/ Klik .*$/, ''), 46.5) + 4.5, 'Ringkasan per kapal');
  const tengah = Object.fromEntries(ringkas.kepala.map((_, i) => [i + 2, { halign: 'center' }]));
  autoTable(doc, { ...gaya, startY: y, rowPageBreak: 'avoid', showFoot: 'lastPage', styles: { ...gaya.styles, cellPadding: 1.3, valign: 'middle' },
    head: [['No', 'Kapal', ...ringkas.kepala]], body: ringkas.kapal.map((z, i) => [i + 1, pdfT(z.k.nama), ...ringkas.isi([z]).map(f)]), foot: [['', 'Total', ...ringkas.isi(ringkas.kapal).map(f)]],
    footStyles: { fillColor: [242, 244, 248], textColor: INK, fontStyle: 'bold' }, columnStyles: { 0: { cellWidth: 10, halign: 'center' }, 1: { fontStyle: 'bold' }, ...tengah },
    didParseCell: c => { if (c.section !== 'body' && c.column.index > 1) c.cell.styles.halign = 'center'; } });
  const kolom = Object.fromEntries(C.kolom.map(([, w], i) => [i + 1, { cellWidth: w }]));
  D.ada.forEach((z, i) => {
    const nama = pdfT(`${z.k.nama}: ${z.isi.length.toLocaleString('id-ID')} ${C.angka(D)[0][1]}`);
    y = judul(doc.lastAutoTable.finalY + (i ? 7.5 : 9), nama);
    autoTable(doc, { ...gaya, startY: y, rowPageBreak: 'avoid', styles: { ...gaya.styles, fontSize: 8.6, cellPadding: 1.4 },
      // Tabel yang berlanjut ke halaman berikutnya: tulis lagi nama kapalnya di atas.
      didDrawPage: d => { if (d.pageNumber > 1) { doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(...NAVY); doc.text(`${nama} (lanjutan)`, M, 12.5); } },
      head: [['No', ...C.kolom.map(([l]) => l)]], body: z.isi.map((x, n) => [n + 1, ...C.sel(x).map(pdfT)]), columnStyles: { 0: { cellWidth: 10, halign: 'center' }, ...kolom } });
  });
  const total = doc.getNumberOfPages();
  for (let p = 1; p <= total; p++) {
    doc.setPage(p); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
    doc.text(pdfT(`SmartPatrol OPR · ${C.label}, rekap seluruh tanggal`), M, H - 6); doc.text(`Halaman ${p} dari ${total}`, W - M, H - 6, { align: 'right' });
  }
  return { blob: doc.output('blob'), nama: `rekap-${j}_${ymd(now)}.pdf` };
}

/* ---------- Laporan Standar (satu atau kedua shift) ke grup WhatsApp (supervisor) ---------- */
// WhatsApp tidak bisa dikirimi pesan otomatis lewat link undangan grup. Alurnya:
// - HP: menu Bagikan berisi PDF + teks; supervisor memilih WhatsApp lalu grupnya.
// - Laptop (tidak bisa membagikan berkas): PDF terunduh, teks tersalin, grup WhatsApp dibuka; tinggal tempel teks dan lampirkan PDF.
// Link grup disimpan di Supabase (pengaturan 'privat.wa_grup', hanya terbaca supervisor), tidak di repo.
const WA_RE = /^https:\/\/(chat\.whatsapp\.com\/[A-Za-z0-9]{10,}|wa\.me\/[0-9]{8,})\/?$/;
const waGrup = () => LS.get('waGrup', '') || '';
async function simpanWaGrup(v) {
  if (CLOUD) {
    const { error } = await sbS.from('pengaturan').upsert({ kunci: 'privat.wa_grup', nilai: v, diubah: new Date().toISOString() });
    if (error) throw error;
  }
  LS.diam = true; try { LS.set('waGrup', v); } finally { LS.diam = false; }
}
const nomorShift = key => (key === 'pagi' ? 1 : 2);
const KEYS_SHIFT = ['pagi', 'malam'];
// Nomor shift yang dipilih untuk Laporan Standar, mis. "1", "2", atau "1 & 2".
const nomorShifts = keys => keys.map(nomorShift).join(' & ');
const tglWa = tg => { const d = fromYmd(tg); return `${pad(d.getDate())}-${d.toLocaleDateString('id-ID', { month: 'long' })}-${d.getFullYear()}`; };
// Shift bawaan: shift yang sedang berjalan, kecuali baru dimulai < 2 jam (berarti laporan shift sebelumnya yang dikirim).
function shiftBawaan(now = new Date()) {
  const sn = slotNow(now), si = slotInfo(sn.key, sn.tanggal);
  if (now - si.start >= 2 * 3600e3) return { tg: sn.tanggal, key: sn.key };
  return sn.key === 'malam' ? { tg: sn.tanggal, key: 'pagi' } : { tg: geserHari(sn.tanggal, -1), key: 'malam' };
}
// Urutan kelompok aktivitas: Loading, Discharge (selalu tampil), lalu jenis lain yang ada isinya.
const WA_AKT = ['loading', 'discharge', 'bunker', 'jangkar', 'berlayar', 'sandar', 'lepas', 'sts', 'tamu', 'lain'];
// Kolom Aktifitas di PDF Laporan Standar: aktivitas kapal (Berlayar, Labuh Jangkar, Loading, ...) yang berlangsung selama shift
// yang dipilih, urut waktu mulai. Belum ada catatan aktivitas: dipakai aktivitas yang tertulis di laporan patrolinya.
function aktStandar(x, akt) {
  const dariAkt = akt.filter(r => r.kapalId === x.k.id && AKT_KONDISI.includes(r.akt)).map(aktNama);
  return [...new Set(dariAkt.length ? dariAkt : x.sh.map(s => s.rep?.data.header?.kondisi).filter(Boolean))];
}
// Data satu shift: status patroli tiap kapal dan aktivitas yang berlangsung selama jam shift.
function dataShift(tg, key) {
  const si = slotInfo(key, tg);
  // off = tidak wajib lapor dan belum ada laporan: kapal belum onboard pada shift ini (ditulis "Belum onboard", bukan "Belum"),
  // atau tol = Toleransi onboard (kapal onboard di tengah shift ini).
  const patroli = KAPAL.map(k => { const rep = R.find(r => r.type === 'rutin' && r.kapalId === k.id && r.data.tanggal === tg && r.data.key === key); return { k, rep, tem: rep ? temuanOf(rep) : 0, off: !rep && !wajibShift(k, si), usai: !rep && offSi(k, si), tol: !rep && tolShift(k, si) }; });
  const akt = R.filter(r => r.type === 'aktivitas' && AKT[r.akt] && KAPAL.some(k => k.id === r.kapalId) && r.data.mulai?.at
    && new Date(r.data.mulai.at) < si.end && (!akhirAkt(r) || akhirAkt(r) > si.start))
    .sort((a, b) => a.data.mulai.at.localeCompare(b.data.mulai.at));
  return { tg, key, si, patroli, akt };
}
// Laporan Standar untuk satu atau dua shift pada satu tanggal. Status tiap shift kapal (st): lapor (sudah patroli),
// belum (wajib tapi belum patroli), tol (Toleransi onboard, belum ada laporan), off (belum onboard).
// Kelompok kapal (grup) dari gabungan shift yang dipilih: ada shift belum = Belum Selesai Patroli; selain itu ada shift
// Toleransi onboard = Toleransi onboard; ada laporan = Selesai Patroli Rutin; semua shift belum onboard = Belum onboard.
function dataStandar(tg, keys) {
  const shifts = keys.map(k => dataShift(tg, k));
  const kapal = KAPAL.map((k, i) => {
    const sh = shifts.map(s => { const x = s.patroli[i]; return { ...x, key: s.key, st: x.rep ? 'lapor' : x.tol ? 'tol' : x.off ? 'off' : 'belum' }; });
    const ada = st => sh.some(x => x.st === st);
    return { k, sh, grup: ada('belum') ? 'belum' : ada('tol') ? 'tol' : ada('lapor') ? 'selesai' : sh.some(x => x.usai) ? 'usai' : 'off', tem: sh.reduce((n, x) => n + x.tem, 0) };
  });
  const akt = [...new Map(shifts.flatMap(s => s.akt).map(r => [r.id, r])).values()].sort((a, b) => a.data.mulai.at.localeCompare(b.data.mulai.at));
  kapal.forEach(x => { x.akt = aktStandar(x, akt); });
  const grup = WA_AKT.map(a => ({ a, list: akt.filter(r => r.akt === a) })).filter(x => x.list.length || x.a === 'loading' || x.a === 'discharge');
  return { tg, keys, shifts, kapal, grup, tem: kapal.reduce((n, x) => n + x.tem, 0) };
}
const grupStandar = (d, g) => d.kapal.filter(x => x.grup === g);
// Salam menurut jam teks dibuat: pagi 03.00–10.59, siang 11.00–17.59, malam 18.00–02.59.
const salamWa = (now = new Date()) => { const h = now.getHours(); return h >= 3 && h < 11 ? 'pagi' : h >= 11 && h < 18 ? 'siang' : 'malam'; };
// Musim NATARU dari tanggal laporan: Juli–Desember 2026 = 2026/2027, Januari–Juni 2027 = 2026/2027.
const nataru = tg => { const d = fromYmd(tg), y = d.getFullYear() - (d.getMonth() < 6 ? 1 : 0); return `${y}/${y + 1}`; };
// Status satu shift di teks WhatsApp, mis. "Aman", "2 temuan", "Belum melaksanakan patroli".
const stShiftWa = s => (s.st === 'lapor' ? `${s.tem ? `${s.tem} temuan` : 'Aman'}${korN(s.rep) ? ` (${stLapor(s.rep).toLowerCase()})` : ''}`
  : s.st === 'belum' ? 'Belum melaksanakan patroli' : s.st === 'tol' ? 'Toleransi waktu onboard' : s.usai ? 'Sudah offboard' : 'Belum onboard');
// Status kedua shift sama digabung: "Shift 1 dan 2: Aman". Berbeda: "Shift 1: Aman; Shift 2: Belum melaksanakan patroli".
const shiftWa = x => {
  const st = x.sh.map(stShiftWa);
  return st.length > 1 && st.every(t => t === st[0]) ? `Shift ${x.sh.map(s => nomorShift(s.key)).join(' dan ')}: ${st[0]}` : x.sh.map((s, i) => `${SLOTS[s.key].label}: ${st[i]}`).join('; ');
};
// Teks WhatsApp: salam, kalimat pembuka, lalu I. selesai patroli, II. belum selesai, III. belum onboard, IV. rekapitulasi,
// V. kesimpulan. Tiap kapal masuk tepat satu dari kelompok I–III, jadi jumlahnya selalu sama dengan total nominasi.
// Toleransi onboard dihitung sudah onboard: masuk I bila shift lain yang dipilih sudah dilaporkan, selain itu II.
// Persentase onboard/belum onboard dari total nominasi; persentase patroli selesai/belum selesai dari kapal onboard saja.
// Kesimpulan mengikuti data: "aman dan kondusif" hanya ditulis bila ada laporan patroli dan tidak ada temuan.
// Aktivitas kapal dan rincian temuan tidak ditulis di teks; ada di PDF Laporan Standar.
function teksWa(d, now = new Date()) {
  const selesai = d.kapal.filter(x => x.sh.some(s => s.st === 'lapor') && !x.sh.some(s => s.st === 'belum'));
  const off = grupStandar(d, 'off'), usai = grupStandar(d, 'usai'), belum = d.kapal.filter(x => !selesai.includes(x) && !off.includes(x) && !usai.includes(x));
  const n = d.kapal.length, onb = n - off.length - usai.length, persen = (v, dari) => `${v} kapal (${(dari ? (v / dari) * 100 : 0).toLocaleString('id-ID', { maximumFractionDigits: 1 })}%)`;
  const bagian = (judul, xs, baris) => ['', `${judul} (${xs.length} Kapal)`, '', ...(xs.length ? xs.map((x, i) => `${i + 1}. ${baris(x)}`) : ['NIHIL'])];
  const rinci = x => `${x.k.nama} – ${shiftWa(x)}.`;
  const adaTem = d.kapal.filter(x => x.tem), adaLapor = d.kapal.some(x => x.sh.some(s => s.st === 'lapor'));
  const hasil = 'Secara umum, berdasarkan hasil patroli dan pemantauan yang telah dilaksanakan,';
  const simpul = d.tem ? `${hasil} terdapat ${d.tem} temuan pada ${adaTem.length} kapal, yaitu ${adaTem.map(x => x.k.nama).join(', ')}.`
    : adaLapor ? `${hasil} situasi dan kondisi keamanan kapal terpantau aman dan kondusif, dengan nihil temuan.`
      : 'Sampai laporan ini dibuat, belum ada laporan patroli rutin yang diterima untuk periode tersebut.';
  const lanjut = [d.tem && 'tindak lanjut temuan', 'pelaksanaan patroli rutin', off.length && 'proses onboard personel pada kapal yang belum terealisasi'].filter(Boolean);
  const lanjutTeks = lanjut.length > 2 ? `${lanjut.slice(0, -1).join(', ')}, serta ${lanjut.at(-1)}` : lanjut.join(' serta ');
  return [`Selamat ${salamWa(now)} Capt.`, '',
    `Mohon izin menyampaikan Laporan Situasi dan Kondisi Pelaksanaan Pengamanan (PAM) NATARU ${nataru(d.tg)} oleh Personel TNI Angkatan Laut periode ${tglPanjang(fromYmd(d.tg))}${d.keys.length === 1 ? ` (${SLOTS[d.keys[0]].label})` : ''}, dengan rincian sebagai berikut:`,
    ...bagian('I. Kapal yang Telah Menyelesaikan Patroli Rutin', selesai, rinci),
    ...bagian('II. Kapal yang Belum Menyelesaikan Patroli Rutin', belum, rinci),
    ...bagian('III. Kapal yang Personel Pengamanannya Belum Onboard', off, x => x.k.nama),
    ...(usai.length ? bagian('Kapal yang Telah Selesai Pengamanan (Offboard)', usai, x => x.k.nama) : []),
    '', 'IV. Rekapitulasi Pelaksanaan Pengamanan', '',
    `* Total nominasi kapal pengamanan: ${n} kapal.`,
    `* Personel telah onboard: ${persen(onb, n)}.`,
    `* Patroli rutin telah selesai: ${persen(selesai.length, onb)}.`,
    `* Patroli rutin belum selesai: ${persen(belum.length, onb)}.`,
    `* Personel belum onboard: ${persen(off.length, n)}.`,
    ...(usai.length ? [`* Personel telah offboard: ${persen(usai.length, n)}.`] : []),
    `* Total temuan: ${d.tem || 'NIHIL'}.`,
    '', 'V. Kesimpulan dan Tindak Lanjut', '', simpul, '',
    `Monitoring dan koordinasi akan terus dilakukan terhadap ${lanjutTeks}.`, '',
    'Apabila terdapat perkembangan situasi, perubahan kondisi, maupun informasi signifikan lainnya, akan segera kami laporkan pada kesempatan pertama.', '',
    'Demikian disampaikan. Terima kasih, Capt. 🙏'].join('\n');
}
// PDF Laporan Standar (A4 tegak): ringkasan patroli, tabel kapal per kelompok (aktivitas, status tiap shift, temuan, keterangan petugas
// dan jam lapor), daftar kapal belum onboard, rincian temuan, aktivitas selama shift yang dipilih, dan rekap seluruh tanggal.
async function pdfStandar(d) {
  const [{ jsPDF, autoTable }, logo, adaRekap] = await Promise.all([muatPdf(), muatLogoPdf(), rekapSiap()]), now = new Date();
  const doc = new jsPDF({ unit: 'mm', format: 'a4' }), W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 12;
  const NAVY = [11, 31, 75], INK = [10, 22, 48], MUTED = [78, 92, 116], LINE = [214, 220, 230], S2 = [242, 244, 248];
  const OK = [10, 127, 90], OKS = [227, 243, 236], BAD = [232, 64, 28], BADS = [253, 236, 231], WARN = [184, 90, 0], WARNS = [251, 239, 224], TOL = [200, 150, 100];
  const nK = d.keys.length, shLbl = d.keys.map(k => SLOTS[k].label).join(' & '), shWin = d.keys.map(k => `${SLOTS[k].label} ${win(slotInfo(k, d.tg))}`).join(' · ');
  // Kop
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 34, 'F');
  doc.setTextColor(127, 178, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(8.5); doc.text(pdfT('LAPORAN STANDAR · SATGAS NATARU'), M, 10);
  // Logo putih di pojok kanan atas. Judul dikecilkan bila tidak muat di sebelah logo.
  const lh = 11, lw = lh * LOGO_PDF.rasio, judul = 'Pengamanan Kapal Operasional PT Pertamina Patra Niaga';
  if (logo) doc.addImage(logo, 'PNG', W - M - lw, 5, lw, lh, 'logo', LOGO_PDF.kompresi);
  let fs = 14.5; doc.setFontSize(fs);
  while (fs > 10 && doc.getTextWidth(judul) > W - 2 * M - (logo ? lw + 5 : 0)) doc.setFontSize(fs -= 0.5);
  doc.setTextColor(255, 255, 255); doc.text(judul, M, 18.5);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(200, 214, 240);
  doc.text(pdfT(`${tglPanjang(fromYmd(d.tg))} · ${shLbl}`), M, 26);
  doc.setFontSize(8.5); doc.text(pdfT(`Dibuat ${tglPanjang(now)} ${hm(now)} ${tz()}`), W - M, 26, { align: 'right' });

  // Ringkasan Patroli Rutin: kotak judul + empat angka.
  const nSel = grupStandar(d, 'selesai').length, nOn = nSel + grupStandar(d, 'belum').length, nTol = grupStandar(d, 'tol').length, off = grupStandar(d, 'off');
  const bx = M, bw = W - 2 * M, by = 40, hh = 9, th = 21;
  doc.setFillColor(...S2); doc.roundedRect(bx, by, bw, hh + 2, 2, 2, 'F'); doc.setFillColor(255, 255, 255); doc.rect(bx, by + hh, bw, 2, 'F');
  doc.setDrawColor(...LINE); doc.setLineWidth(0.3); doc.roundedRect(bx, by, bw, hh + th, 2, 2, 'S'); doc.line(bx, by + hh, bx + bw, by + hh);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...NAVY); doc.text('Patroli Rutin', bx + 4, by + 6);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED); doc.text(pdfT(`${shWin} · ${KAPAL.length} kapal dalam penugasan`), bx + bw - 4, by + 6, { align: 'right' });
  const fr = [1.5, 1, 1, 1], tw = fr.map(f => (bw * f) / 4.5);
  const tiles = [
    { v: String(nSel), sub: `dari ${nOn}`, c: OK, l: 'kapal onboard sudah patroli', bar: 1 },
    { v: String(nTol), c: nTol ? WARN : MUTED, l: 'kapal toleransi onboard' },
    { v: String(off.length), c: INK, l: 'kapal belum onboard' },
    { v: d.tem ? String(d.tem) : 'Nihil', c: d.tem ? BAD : MUTED, l: 'total temuan' },
  ];
  let tx = bx;
  tiles.forEach((t, i) => {
    if (i) doc.line(tx, by + hh, tx, by + hh + th);
    doc.setFont('helvetica', 'bold'); doc.setFontSize(19); doc.setTextColor(...t.c); doc.text(t.v, tx + 4, by + hh + 9);
    if (t.sub) { const vw = doc.getTextWidth(t.v); doc.setFontSize(10); doc.setTextColor(...MUTED); doc.text(t.sub, tx + 5.5 + vw, by + hh + 9); }
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED); doc.text(t.l, tx + 4, by + hh + 14);
    if (t.bar) {
      const bw2 = tw[i] - 8, p = nOn ? nSel / nOn : 0;
      doc.setFillColor(...(nOn ? WARNS : LINE)); doc.roundedRect(tx + 4, by + hh + 16.5, bw2, 1.6, 0.8, 0.8, 'F');
      if (p) { doc.setFillColor(...OK); doc.roundedRect(tx + 4, by + hh + 16.5, bw2 * p, 1.6, 0.8, 0.8, 'F'); }
    }
    tx += tw[i];
  });
  let y = by + hh + th + 8;

  // Judul kelompok: titik warna, judul, dan jumlah kapal.
  const judulGrup = (t, n, warna, satuan = 'kapal') => {
    if (y > H - 34) { doc.addPage(); y = 18; }
    doc.setFillColor(...warna); doc.circle(M + 1.3, y - 1.3, 1.3, 'F');
    doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.setTextColor(...INK); doc.text(pdfT(t), M + 4.5, y);
    const bxx = M + 6.5 + doc.getTextWidth(pdfT(t)), lb = `${n} ${satuan}`;
    doc.setFontSize(7.5); const bw3 = doc.getTextWidth(lb) + 4;
    doc.setFillColor(...S2); doc.setDrawColor(...LINE); doc.roundedRect(bxx, y - 3.4, bw3, 4.4, 2.2, 2.2, 'FD');
    doc.setTextColor(...MUTED); doc.text(lb, bxx + 2, y - 0.3);
    y += 2;
  };
  // Label berwarna tiap shift: [tulisan, warna tulisan, warna latar].
  const pil = s => (s.st === 'lapor' ? (s.tem ? [`${s.tem} temuan`, BAD, BADS] : ['Aman', OK, OKS])
    : s.st === 'belum' ? ['Belum', WARN, WARNS] : s.st === 'tol' ? ['Toleransi', WARN, [255, 246, 234]] : [s.usai ? 'Offboard' : 'Belum onboard', MUTED, S2]);
  // Keterangan: petugas yang melapor tiap shift beserta jam lapornya, lalu shift yang belum dilaporkan.
  const utuh = t => t.replace(/ /g, '\u00a0'); // "Shift 1 08.12" tidak terpotong antar baris
  const ket = x => {
    const lap = x.sh.filter(s => s.rep).map(s => `${s.rep.petugasNama} ${utuh(`${SLOTS[s.key].label} ${jamLH(s.rep.createdAt, d.tg)}`)}${korN(s.rep) ? ` (${stLapor(s.rep).toLowerCase()})` : s.rep.data.terlambat ? ' (terlambat)' : ''}`);
    const lain = x.sh.filter(s => s.st === 'belum' || s.st === 'tol').map(s => `${SLOTS[s.key].label} ${s.st === 'tol' ? 'toleransi onboard' : 'belum melapor'}`);
    return pdfT([...lap.map((t, i) => `${i ? 'dan ' : 'Dilaporkan oleh '}${t}`), ...lain].join('\n') || '-');
  };
  const cS = 3, cT = cS + nK, cK = cT + 1; // kolom: No, Kapal, Aktifitas, shift (mulai cS), Temuan, Keterangan
  const tabel = xs => {
    // rowPageBreak 'avoid': baris kapal tidak dipotong antar halaman (potongannya tidak punya nomor baris, sehingga label shift gagal digambar).
    autoTable(doc, { startY: y, theme: 'plain', rowPageBreak: 'avoid', margin: { left: M, right: M, top: 14, bottom: 14 },
      styles: { fontSize: 8.6, cellPadding: { top: 1.7, bottom: 1.7, left: 1.5, right: 1.5 }, valign: 'middle', textColor: INK, overflow: 'linebreak' },
      headStyles: { fontSize: 6.8, fontStyle: 'bold', textColor: MUTED, valign: 'bottom' },
      head: [['NO', 'KAPAL', 'AKTIFITAS', ...d.keys.map(k => `${SLOTS[k].label.toUpperCase()}\n${win(slotInfo(k, d.tg))}`), 'TEMUAN', 'KETERANGAN']],
      body: xs.map((x, i) => [i + 1, pdfT(x.k.nama) + (x.grup === 'tol' ? `\n${tolKet(x.k, slotInfo(x.sh.find(y => y.st === 'tol').key, d.tg))}` : ''), pdfT(x.akt.join('\n')) || '-', ...x.sh.map(s => pil(s)[0]), x.tem ? `${x.tem}` : 'Nihil', ket(x)]),
      columnStyles: { 0: { cellWidth: nK > 1 ? 7 : 8 }, 1: { cellWidth: nK > 1 ? 34 : 44 }, 2: { cellWidth: 24, fontSize: 8.2 }, ...Object.fromEntries(d.keys.map((_, j) => [cS + j, { cellWidth: 22, halign: 'center', fontStyle: 'bold', fontSize: 7.2 }])), [cT]: { cellWidth: 14 }, [cK]: { fontSize: nK > 1 ? 7.2 : 7.6, textColor: MUTED } },
      didParseCell: c => {
        if (c.section === 'head') { if (c.column.index >= cS && c.column.index < cT) c.cell.styles.halign = 'center'; return; }
        const x = xs[c.row.index], j = c.column.index - cS;
        if (c.column.index === 0) c.cell.styles.textColor = MUTED;
        if (c.column.index === 1 && x.grup === 'tol') c.cell.styles.fontSize = 8.2;
        if (c.column.index === 2 && !x.akt.length) c.cell.styles.textColor = MUTED;
        if (j >= 0 && j < nK) c.cell.styles.textColor = pil(x.sh[j])[1];
        if (c.column.index === cT) { c.cell.styles.textColor = x.tem ? BAD : MUTED; if (x.tem) c.cell.styles.fontStyle = 'bold'; }
      },
      willDrawCell: c => {
        const j = c.column.index - cS;
        if (c.section !== 'body' || j < 0 || j >= nK) return;
        const p = pil(xs[c.row.index].sh[j]); doc.setFont('helvetica', 'bold'); doc.setFontSize(7.2);
        const w = doc.getTextWidth(p[0]) + 4.5, h = 4.4;
        doc.setFillColor(...p[2]); doc.roundedRect(c.cell.x + (c.cell.width - w) / 2, c.cell.y + (c.cell.height - h) / 2, w, h, 2.2, 2.2, 'F');
      },
      didDrawCell: c => {
        const head = c.section === 'head'; doc.setDrawColor(...(head ? INK : LINE)); doc.setLineWidth(head ? 0.4 : 0.2);
        doc.line(c.cell.x, c.cell.y + c.cell.height, c.cell.x + c.cell.width, c.cell.y + c.cell.height);
      },
    });
    y = doc.lastAutoTable.finalY + 8;
  };
  const kosong = t => { doc.setFont('helvetica', 'italic'); doc.setFontSize(8.6); doc.setTextColor(...MUTED); doc.text(t, M + 4.5, y + 3.5); y += 11; };
  [['selesai', 'Selesai Patroli Rutin', OK], ['belum', 'Belum Selesai Patroli', WARN], ['tol', 'Toleransi Onboard', TOL]].forEach(([g, t, w]) => {
    const xs = grupStandar(d, g);
    if (g === 'tol' && !xs.length) return;
    judulGrup(t, xs.length, w);
    if (xs.length) tabel(xs); else kosong('Nihil');
  });
  // Belum onboard: nama kapal dalam tiga kolom (urut ke bawah).
  [['Belum Onboard', off], ['Sudah Offboard', grupStandar(d, 'usai')]].forEach(([jg, off], ig) => {
  if (ig && !off.length) return; // bagian Sudah Offboard hanya tampil bila ada
  judulGrup(jg, off.length, LINE);
  if (!off.length) kosong('Nihil');
  else {
    const kol = 3, gap = 5, cw = (W - 2 * M - gap * (kol - 1)) / kol, rows = Math.ceil(off.length / kol), rh = 6.2;
    y += 1;
    for (let r = 0; r < rows; r++) {
      if (y + rh > H - 16) { doc.addPage(); y = 18; }
      for (let c = 0; c < kol; c++) {
        const i = c * rows + r, x = off[i]; if (!x) continue;
        const cx = M + c * (cw + gap);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(8.6); doc.setTextColor(...MUTED); doc.text(String(i + 1), cx, y + 4);
        doc.setTextColor(...INK); doc.text(pdfT(x.k.nama), cx + 6, y + 4, { maxWidth: cw - 6 });
        doc.setDrawColor(...LINE); doc.setLineWidth(0.2); doc.line(cx, y + rh, cx + cw, y + rh);
      }
      y += rh;
    }
    y += 6;
  }
  });
  // Total temuan
  if (y > H - 26) { doc.addPage(); y = 18; }
  doc.setFillColor(...S2); doc.roundedRect(M, y, W - 2 * M, 10, 2, 2, 'F');
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9.5); doc.setTextColor(...INK); doc.text(pdfT(`Total temuan (${shLbl})`), M + 4, y + 6.4);
  doc.setFontSize(11); doc.setTextColor(...(d.tem ? BAD : MUTED)); doc.text(d.tem ? String(d.tem) : 'Nihil', W - M - 4, y + 6.6, { align: 'right' });
  y += 19;

  const sub = (yy, t) => { doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.setTextColor(...NAVY); doc.text(pdfT(t), M, yy); return yy + 2.5; };
  const gaya = { theme: 'grid', margin: { left: M, right: M, top: 14, bottom: 14 }, styles: { fontSize: 8.8, cellPadding: 1.8, valign: 'top', lineColor: LINE, textColor: INK }, headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold' } };
  const tms = d.kapal.flatMap(x => x.sh.flatMap(s => (s.rep?.data.titik || []).flatMap(t => temuanTitik(t).map(m => [pdfT(x.k.nama), ...(nK > 1 ? [SLOTS[s.key].label] : []), pdfT(t.nama), pdfT([m.butir && !m.lama ? m.butir : '', m.apa || m.uraian].filter(Boolean).join('\n')), pdfT([m.siapa && `Who: ${m.siapa}`, m.bagaimana && `How: ${m.bagaimana}`, m.tindakan && `Tindakan: ${m.tindakan}`].filter(Boolean).join('\n') || '-')]))));
  if (tms.length) {
    if (y > H - 40) { doc.addPage(); y = 18; }
    y = sub(y, `Rincian temuan (${tms.length})`);
    const o = nK > 1 ? 1 : 0;
    autoTable(doc, { ...gaya, startY: y, head: [['No', 'Kapal', ...(o ? ['Shift'] : []), 'Titik', 'Temuan', 'Keterangan']], body: tms.map((t, i) => [i + 1, ...t]),
      columnStyles: { 0: { cellWidth: 10, halign: 'right' }, 1: { cellWidth: 34 }, ...(o ? { 2: { cellWidth: 16 } } : {}), [2 + o]: { cellWidth: 28 }, [3 + o]: { textColor: BAD } } });
    y = doc.lastAutoTable.finalY + 9;
  }
  if (y > H - 40) { doc.addPage(); y = 18; }
  y = sub(y, 'Laporan Aktifitas');
  const ketAkt = r => { const m = r.data.mulai || {}; return pdfT(r.akt === 'tamu' ? [m.nama, m.instansi].filter(Boolean).join(' · ') : r.akt === 'sts' ? (m.mitra ? `Mitra: ${m.mitra}` : '') : r.akt === 'lain' ? m.namaAkt || '' : [m.muatan, m.voyage && `Voyage ${m.voyage}`].filter(Boolean).join(' · ')); };
  const body = d.grup.flatMap(x => [[{ content: AKT[x.a].nama, colSpan: 7, styles: { fillColor: S2, fontStyle: 'bold', textColor: NAVY, halign: 'left' } }],
    ...(x.list.length ? x.list.map((r, i) => [i + 1, pdfT(shipName(r.kapalId)), `${tgl(r.data.mulai.at)} ${hm(r.data.mulai.at)}`, akhirAkt(r) ? `${tgl(akhirAkt(r))} ${hm(akhirAkt(r))}` : 'Berjalan', durHari((akhirAkt(r) || now) - new Date(r.data.mulai.at)), pdfT(r.data.mulai.lokasi || '-'), ketAkt(r) || '-'])
      : [[{ content: 'Nihil', colSpan: 7, styles: { textColor: MUTED, fontStyle: 'italic', halign: 'left' } }]])]);
  autoTable(doc, { ...gaya, startY: y, head: [['No', 'Kapal', 'Mulai', 'Selesai', 'Durasi', 'Lokasi', 'Keterangan']], body,
    columnStyles: { 0: { cellWidth: 10, halign: 'right' }, 1: { cellWidth: 34 }, 2: { cellWidth: 23 }, 3: { cellWidth: 23 }, 4: { cellWidth: 18 } } });
  // Paling bawah: rekap seluruh tanggal sampai PDF dibuat (tidak terpotong antar halaman). Bila rekap tidak bisa dimuat dari
  // server, PDF tetap dibuat tanpa rekap dan lembar WhatsApp memberi tahu (tanpaRekap).
  if (adaRekap) {
    const x = rekapIsi(hitungRekap(now));
    y = doc.lastAutoTable.finalY + 12;
    if (y + 3 + REKAP_PDF_T > H - 14) { doc.addPage(); y = 18; }
    const yk = sub(y, 'Rekap seluruh tanggal') + 1.5;
    doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(...MUTED);
    doc.text(pdfT(`${x.sejak} sampai ${tgl(now)} ${now.getFullYear()} ${hm(now)} ${tz()} · ${x.hari} hari`), W - M, y, { align: 'right' });
    gambarRekapPdf(doc, x, yk, M, W - 2 * M);
  }
  const total = doc.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(...MUTED);
    doc.text(pdfT(`SmartPatrol OPR · Laporan Standar ${tglWa(d.tg)} shift ${nomorShifts(d.keys)}`), M, H - 6);
    doc.text(`Halaman ${i} dari ${total}`, W - M, H - 6, { align: 'right' });
  }
  return { blob: doc.output('blob'), halaman: total, tanpaRekap: !adaRekap };
}
// Mode server: muat laporan tanggal itu dan 7 hari sebelumnya (aktivitas panjang yang dimulai lebih awal).
async function muatRentang(a, b) {
  for (let i = 0; i < 3; i++) { pastikanArsip(a, b); if (!arsip.muat) break; await arsip.muat; }
  if (arsip.gagal === `${a}_${b}` && arsip.err) throw new Error(arsip.err);
}
// Lembar WhatsApp. wa.gen menandai pembuatan PDF terbaru supaya hasil lama yang terlambat tidak dipakai.
// Format PDF, dari tombol yang ditekan di halaman Laporan: 'standar' = PDF satu shift; 'domker' = Laporan Voyage semua kapal
// onboard (voyage yang berjalan pada tanggal itu, satu PDF).
const wa = { tg: '', keys: ['pagi'], format: 'standar', teks: '', pdf: null, gen: 0, err: '', ubahLink: false };
const waNama = () => (wa.format === 'domker' ? `laporan-voyage-domker_${wa.tg}.pdf` : `laporan-pengamanan_${wa.tg}_shift${wa.keys.map(nomorShift).join('-')}.pdf`);
// Shift bawaan: bila shift bawaan Shift 2, tanggal itu sudah lengkap, jadi kedua shift dipilih.
function waBuka(el) { const b = shiftBawaan(); Object.assign(wa, { tg: b.tg, keys: b.key === 'malam' ? [...KEYS_SHIFT] : ['pagi'], format: el?.dataset?.f === 'domker' ? 'domker' : 'standar', ubahLink: !waGrup() }); waSheet(); waSiapkan(); }
function waSheet() {
  const m = $('#menu'), hariIni = ymd(new Date()), link = waGrup(), share = !!navigator.canShare;
  const shiftB = k => `<button type="button" class="chip" data-act="waShift" data-k="${k}" aria-pressed="${wa.keys.includes(k)}">${SLOTS[k].label} <small>${win(slotInfo(k, wa.tg || hariIni))}</small></button>`;
  m.innerHTML = `<div class="grab"></div><div class="sheet-h"><b>${wa.format === 'domker' ? 'Kirim FORMAT DOMKER ke WhatsApp' : 'Kirim Laporan Standar ke WhatsApp'}</b><small>${wa.format === 'domker' ? 'Laporan Voyage semua kapal ∙ PDF + teks pesan' : 'Satu atau kedua shift ∙ PDF + teks pesan'}</small></div>
<div class="wa-f">
<div class="wa-row"><label class="lp-fl"><span>Tanggal</span><input id="waTgl" type="date" value="${wa.tg}" max="${hariIni}"></label>
<div class="lp-fl"><span>Shift (pilih satu atau keduanya)</span><div class="chips wa-sh">${shiftB('pagi')}${shiftB('malam')}</div></div></div>

<label class="lp-fl"><span>Teks pesan (bisa diubah sebelum dikirim)</span><textarea id="waTeks" rows="12" spellcheck="false">${esc(wa.teks)}</textarea></label>
<p class="wa-st" id="waSt" role="status">${waStatus()}</p>
<div class="wa-link">${wa.ubahLink ? `<label class="lp-fl"><span>Link grup WhatsApp</span><input id="waLinkIn" type="url" inputmode="url" placeholder="https://chat.whatsapp.com/…" value="${esc(link)}" autocomplete="off"></label><div class="wa-la"><button type="button" class="btn sm primary" data-act="waSimpanLink">Simpan link</button>${link ? '<button type="button" class="btn sm ghost" data-act="waBatalLink">Batal</button>' : ''}</div><small class="note-s">${CLOUD ? 'Tersimpan di server dan hanya terlihat oleh supervisor.' : 'Prototipe: tersimpan di perangkat ini saja.'}</small>`
    : `<span>${ic('users', 16)} Grup: <b>${esc(link.replace(/^https:\/\//, ''))}</b></span><button type="button" class="btn sm ghost" data-act="waUbahLink">Ubah</button>`}</div>
<button type="button" class="btn big wa" data-act="waKirim" id="waKirim"${wa.pdf ? '' : ' disabled'}>${ic('chat', 20)}<span>${waTombol()}</span></button>
<div class="wa-acts"><button type="button" class="btn sm ghost" data-act="waSalin">${ic('copy', 18)} Salin teks</button><button type="button" class="btn sm ghost" data-act="waUnduh" id="waUnduh"${wa.pdf ? '' : ' disabled'}>${ic('load', 18)} Unduh PDF</button></div>
<small class="note-s">${share ? 'Di HP: pilih <b>WhatsApp</b>, lalu pilih grupnya. Teks dikirim bersama PDF sebagai keterangan; bila kolom keterangan kosong, tempel teks (sudah disalin) di sana sebelum kirim.' : 'Di laptop: PDF diunduh, teks disalin, lalu grup WhatsApp dibuka. <b>Lampirkan PDF dulu</b>, lalu tempel teks (Ctrl+V) di kolom keterangan supaya PDF dan teks jadi satu pesan.'}</small>
</div>
<button type="button" class="btn ghost" style="width:100%;margin-top:12px" data-act="closeMenu">Tutup</button>`;
  if (!m.open) m.showModal();
}
// Tulisan tombol Kirim: PDF gagal dibuat (wa.err) tidak boleh terbaca "Menyiapkan PDF…" terus.
const waTombol = () => (wa.pdf ? 'Kirim ke WhatsApp' : wa.err ? 'PDF tidak bisa dibuat' : 'Menyiapkan PDF…');
const waStatus = () => (wa.err ? `<span class="tbad">${esc(wa.err)}</span>` : wa.pdf ? `${ic('check', 16)} PDF siap ∙ ${wa.pdf.kapal ? `${wa.pdf.kapal} kapal ∙ ` : ''}${wa.pdf.tanpaNomor ? `${wa.pdf.tanpaNomor} kapal belum ada nomor voyage ∙ ` : ''}${wa.pdf.halaman} halaman ∙ ${esc(waNama())}${wa.pdf.tanpaRekap ? ' ∙ <span class="tbad">Rekap seluruh tanggal tidak ikut (gagal dimuat dari server). Tutup lalu buka lagi lembar ini untuk mencoba lagi.</span>' : ''}` : `${ic('refresh', 16)} Menyiapkan ${wa.format === 'domker' ? `Laporan Voyage semua kapal ${esc(tglWa(wa.tg))}` : `laporan ${esc(tglWa(wa.tg))} shift ${nomorShifts(wa.keys)}`}…`);
// Perbarui bagian lembar tanpa menggambar ulang (supaya teks yang sedang diedit tidak hilang).
function waSegar() {
  const st = $('#waSt'); if (st) st.innerHTML = waStatus();
  const k = $('#waKirim'); if (k) { k.disabled = !wa.pdf; k.querySelector('span').textContent = waTombol(); }
  const u = $('#waUnduh'); if (u) u.disabled = !wa.pdf;
}
// Siapkan teks dan PDF lebih dulu, supaya saat tombol Kirim ditekan menu Bagikan langsung terbuka
// (Safari/Chrome hanya mengizinkan Bagikan tepat saat tombol diketuk, tanpa menunggu).
async function waSiapkan() {
  const g = ++wa.gen; wa.pdf = null; wa.err = '';
  try {
    await muatRentang(geserHari(wa.tg, -7), wa.tg);
    if (g !== wa.gen) return;
    const d = dataStandar(wa.tg, wa.keys); wa.teks = teksWa(d);
    const t = $('#waTeks'); if (t) t.value = wa.teks;
    const pdf = wa.format === 'domker' ? await pdfVoyageSemua(wa.tg) : await pdfStandar(d);
    if (g !== wa.gen) return;
    wa.pdf = pdf;
  } catch (e) { if (g !== wa.gen) return; console.warn('Laporan WhatsApp gagal disiapkan', e); wa.err = String(e?.message || e).slice(0, 240); }
  waSegar();
}
function waUnduhPdf() {
  const a = document.createElement('a'); a.href = URL.createObjectURL(wa.pdf.blob); a.download = waNama();
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const waSalinTeks = () => (navigator.clipboard?.writeText ? navigator.clipboard.writeText(wa.teks) : Promise.reject(new Error('clipboard')));
function waKirim() {
  if (!wa.pdf) return;
  wa.teks = $('#waTeks')?.value ?? wa.teks;
  const file = new File([wa.pdf.blob], waNama(), { type: 'application/pdf' });
  const salin = waSalinTeks().then(() => true, () => false);
  if (navigator.canShare?.({ files: [file] })) {
    navigator.share({ files: [file], text: wa.teks, title: `Laporan ${tglWa(wa.tg)} shift ${nomorShifts(wa.keys)}` })
      .then(() => toast('Bila kolom keterangan PDF di WhatsApp kosong, tempel teks (sudah disalin) di sana sebelum kirim.'))
      .catch(e => { if (e?.name !== 'AbortError') { toast('Bagikan gagal. PDF diunduh; kirim manual ke grup.'); waUnduhPdf(); } });
    return;
  }
  // Laptop: unduh PDF, salin teks, buka grup WhatsApp. WhatsApp tidak bisa dilampiri berkas dari aplikasi lain, jadi petugas
  // melampirkan PDF sendiri lalu menempel teks di kolom keterangannya (PDF dan teks jadi satu pesan).
  waUnduhPdf();
  const link = waGrup();
  if (link) window.open(link, '_blank', 'noopener');
  salin.then(ok => toast(`${ok ? 'Teks disalin dan PDF diunduh.' : 'PDF diunduh; salin teks dari kotak pesan.'} ${link ? 'Di grup WhatsApp: lampirkan PDF, lalu tempel teks di kolom keterangan.' : 'Isi link grup supaya grupnya terbuka otomatis.'}`));
}

/* ---------- Laporan Harian satu kapal (PDF) ---------- */
// Supervisor: tombol di tampilan kapal per tanggal (halaman Laporan). Petugas dan supervisor: ikon PDF di Riwayat.
// Mengikuti form "Laporan Harian Kegiatan Pengawalan dan Pengawasan Cargo, Bunker Kapal Sub Holding Downstream".
// Satu kapal satu hari = Shift 1 + Shift 2 (06.00 sampai 06.00 esok hari). Semua isian disusun dari laporan petugas.
// Nomor Surat Perintah disimpan di server (pengaturan 'privat.sprin', hanya terbaca supervisor), tidak di repo yang publik.
const JUDUL_LH = ['LAPORAN HARIAN KEGIATAN PENGAWALAN DAN PENGAWASAN', 'CARGO, BUNKER KAPAL SUB HOLDING DOWNSTREAM'];
const sprin = () => LS.get('sprin', '') || '';
async function simpanSprin(v) {
  if (CLOUD) {
    const { error } = await sbS.from('pengaturan').upsert({ kunci: 'privat.sprin', nilai: v, diubah: new Date().toISOString() });
    if (error) throw error;
  }
  LS.diam = true; try { LS.set('sprin', v); } finally { LS.diam = false; }
}
// Jam di laporan harian: lewat tengah malam (Shift 2) ditulis dengan tanggalnya.
const jamLH = (at, tg) => (ymd(new Date(at)) === tg ? hm(at) : `${tgl(at)} ${hm(at)}`);
const nomorDok = no => (no ? ` No. ${no}` : '');
const titik_ = t => (/[.!?]$/.test(t.trim()) ? t.trim() : `${t.trim()}.`);
const FOTO_LH = 4;
// Foto diperkecil (sisi terpanjang 480 px, JPEG) sebelum masuk PDF supaya ukuran berkas tetap kecil, juga untuk PDF semua kapal.
async function fotoKecil(src, maks = 480) {
  const bmp = await createImageBitmap(await (await fetch(src)).blob());
  const z = Math.min(1, maks / Math.max(bmp.width, bmp.height)), c = document.createElement('canvas');
  c.width = Math.round(bmp.width * z); c.height = Math.round(bmp.height * z);
  c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
  return { data: c.toDataURL('image/jpeg', 0.72), w: c.width, h: c.height };
}
// Foto dokumentasi (Laporan Harian dan Laporan Voyage), maksimal FOTO_LH, urut jam. Foto temuan dulu, bergiliran antar temuan
// supaya tiap temuan terwakili. Bila tidak ada foto temuan: foto patroli satu per titik, dipilih merata sepanjang waktu.
// temuan = [{ r, nama, fs }], patroli = [{ r, nama, f }], label(nama, jam) = keterangan di bawah foto.
function pilihFoto(temuan, patroli, label) {
  const foto = [], recs = new Set(), ok = f => f && f.type !== 'application/pdf';
  for (let i = 0; foto.length < FOTO_LH && temuan.some(x => x.fs.length > i); i++) temuan.forEach(x => {
    const f = x.fs[i]; if (!ok(f) || foto.length >= FOTO_LH) return;
    foto.push({ f, label: label(x.nama, f.at) }); recs.add(x.r);
  });
  if (!foto.length) {
    const pt = patroli.filter(x => ok(x.f)).sort((x, y) => (x.f.at || '').localeCompare(y.f.at || '')), n = Math.min(FOTO_LH, pt.length);
    for (let i = 0; i < n; i++) { const x = pt[Math.floor((i * pt.length) / n)]; foto.push({ f: x.f, label: label(x.nama, x.f.at) }); recs.add(x.r); }
  }
  foto.sort((x, y) => (x.f.at || '').localeCompare(y.f.at || ''));
  return { foto, fotoRecs: [...recs] };
}
// Bagian PDF bersama Laporan Harian dan Laporan Voyage (A4 tegak): ukuran, warna, judul bagian, gaya tabel.
function gayaLH(doc) {
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 12;
  const NAVY = [11, 31, 75], MUTED = [78, 92, 116], BAD = [232, 64, 28], INK = [10, 22, 48], GARIS = [190, 198, 212];
  const judul = (y, t) => { if (y > H - 40) { doc.addPage(); y = 18; } doc.setFont('helvetica', 'bold'); doc.setFontSize(11.5); doc.setTextColor(...NAVY); doc.text(pdfT(t), M, y); return y + 2.5; };
  const gaya = { theme: 'grid', margin: { left: M, right: M, top: 16, bottom: 14 }, styles: { fontSize: 9, cellPadding: 1.6, valign: 'top', lineColor: GARIS, lineWidth: 0.2, textColor: INK, overflow: 'linebreak' }, headStyles: { fillColor: NAVY, textColor: [255, 255, 255], fontStyle: 'bold' } };
  const daftar = xs => xs.map((t, i) => (xs.length > 1 ? `${i + 1}. ${t}` : t)).join('\n');
  return { W, H, M, NAVY, MUTED, BAD, INK, GARIS, judul, gaya, daftar };
}
// Kop biru tua dengan logo putih: dua baris judul, baris keterangan (kapal dan tanggal/voyage), jam dibuat.
function kopLH(doc, logo, baris, ket, now) {
  const { W, M, NAVY } = gayaLH(doc), lh = 11, lw = lh * LOGO_PDF.rasio;
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 32, 'F'); doc.setFont('helvetica', 'bold');
  if (logo) doc.addImage(logo, 'PNG', W - M - lw, 6.5, lw, lh, 'logo', LOGO_PDF.kompresi);
  let fs = 12.5; doc.setFontSize(fs);
  while (fs > 9 && Math.max(...baris.map(t => doc.getTextWidth(t))) > W - 2 * M - (logo ? lw + 5 : 0)) doc.setFontSize(fs -= 0.5);
  doc.setTextColor(255, 255, 255); doc.text(baris[0], M, 13); doc.text(baris[1], M, 18.5);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(200, 214, 240); doc.text(pdfT(ket), M, 26.5);
  doc.setFontSize(8.5); doc.text(pdfT(`Dibuat ${tglPanjang(now)} ${hm(now)} ${tz()}`), W - M, 26.5, { align: 'right' });
}
// Kotak Tindak lanjut temuan + Dokumentasi; foto (maksimal 4) diperkecil dan dijajarkan di bawah kotak Dokumentasi.
// alias = awalan nama gambar di PDF, unik per kapal/laporan (PDF semua kapal berisi banyak laporan).
async function tabelTindakDok(doc, autoTable, g, startY, d, alias) {
  if (CLOUD && d.fotoRecs.length) await isiSrc(supOk() ? sbS : sbP, d.fotoRecs).catch(e => console.warn('Tautan foto gagal dibuat', e));
  const img = (await Promise.all(d.foto.map(x => (x.f.src ? fotoKecil(x.f.src).then(o => ({ ...o, label: x.label }), () => null) : null)))).filter(Boolean);
  const PAD = 1.6, KOTAK = 30, KET = 3.6, JARAK = 2.5;
  autoTable(doc, { ...g.gaya, startY, rowPageBreak: 'avoid',
    body: [['Tindak lanjut temuan', pdfT(d.tindak.length ? g.daftar(d.tindak) : 'Tidak ada temuan yang memerlukan tindak lanjut.')], ['Dokumentasi', pdfT(d.dok.length ? g.daftar(d.dok) : 'Tidak ada dokumentasi tercatat.')]],
    columnStyles: { 0: { cellWidth: 62, fillColor: [242, 244, 248], fontStyle: 'bold' } },
    didParseCell: c => { if (img.length && c.section === 'body' && c.row.index === 1 && c.column.index === 1) c.cell.styles.cellPadding = { top: PAD, right: PAD, left: PAD, bottom: PAD + 2 + KOTAK + KET }; },
    didDrawCell: c => {
      if (!img.length || c.section !== 'body' || c.row.index !== 1 || c.column.index !== 1) return;
      const lebar = (c.cell.width - 2 * PAD - (FOTO_LH - 1) * JARAK) / FOTO_LH, y0 = c.cell.y + c.cell.height - PAD - KET - KOTAK;
      img.forEach((m, i) => {
        const x0 = c.cell.x + PAD + i * (lebar + JARAK), z = Math.min(lebar / m.w, KOTAK / m.h), w = m.w * z, h = m.h * z;
        doc.addImage(m.data, 'JPEG', x0 + (lebar - w) / 2, y0 + (KOTAK - h) / 2, w, h, `${alias}-foto${i}`);
        doc.setFont('helvetica', 'normal'); doc.setFontSize(6.8); doc.setTextColor(...g.MUTED);
        doc.text(doc.splitTextToSize(pdfT(m.label), lebar)[0], x0 + lebar / 2, y0 + KOTAK + 2.8, { align: 'center' });
      });
    } });
}
// Tabel personel untuk tanda tangan basah setelah dicetak (seperti form: tanpa judul). Tabel tidak dipisah dari kepalanya.
function tabelTtd(doc, autoTable, g, personel) {
  const ttd = personel.length ? personel : [{ nama: '', ket: '' }, { nama: '', ket: '' }], tinggi = 11;
  let y = doc.lastAutoTable.finalY + 5;
  if (y + 8 + ttd.length * tinggi > g.H - 14) { doc.addPage(); y = 18; }
  autoTable(doc, { ...g.gaya, startY: y, rowPageBreak: 'avoid', head: [['No.', 'Nama', 'Keterangan', 'Tanda Tangan']],
    body: ttd.map((p, i) => [i + 1, pdfT(p.nama), pdfT(p.ket), '']),
    headStyles: { ...g.gaya.headStyles, halign: 'center' }, bodyStyles: { minCellHeight: tinggi, valign: 'middle' },
    columnStyles: { 0: { cellWidth: 12, halign: 'center' }, 3: { cellWidth: 48 } } });
}
function dataHarian(kid, tg) {
  const k = kapalLap(kid), kAktif = KAPAL.find(x => x.id === kid), now = new Date();
  const a = slotInfo('pagi', tg).start, b = slotInfo('malam', tg).end, di = at => { const x = new Date(at); return x >= a && x < b; };
  const reps = R.filter(r => r.kapalId === kid);
  // pats = semua laporan patroli shift itu (bisa lebih dari satu, mis. dua petugas mengirim untuk shift yang sama), urut jam kirim.
  const shift = ['pagi', 'malam'].map(key => ({ key, label: SLOTS[key].label, st: shiftLap(reps, tg, key, now, kAktif),
    pats: reps.filter(r => r.type === 'rutin' && r.data.tanggal === tg && r.data.key === key).sort((x, y) => x.createdAt.localeCompare(y.createdAt)) }));
  const semuaPat = shift.flatMap(s => s.pats);
  const akt = reps.filter(r => r.type === 'aktivitas' && r.data.mulai?.at && new Date(r.data.mulai.at) < b && (!akhirAkt(r) || akhirAkt(r) > a));
  const lain = reps.filter(r => ['sounding', 'lop', 'dokumen'].includes(r.type) && di(r.createdAt)).sort(byCreated).reverse();
  const nanti = now < a; // tanggal yang belum dimulai: tanpa kesimpulan situasi

  // Personel: petugas yang ditugaskan di kapal ini bulan itu, ditambah petugas lain yang mengirim laporan hari itu.
  const ids = tugasBulan(bulanKey(fromYmd(tg)))[kid] || [], personel = ids.map(id => PETUGAS.find(p => p.id === id)).filter(Boolean).map(p => ({ id: p.id, nama: namaP(p) }));
  [...semuaPat, ...lain].forEach(r => { if (!personel.some(p => p.id === r.petugasId || p.nama === r.petugasNama)) personel.push({ id: r.petugasId, nama: r.petugasNama }); });
  personel.forEach(p => {
    const s = shift.filter(x => x.pats.some(r => r.petugasId === p.id || r.petugasNama === p.nama)).map(x => x.label);
    p.ket = s.length ? `Patroli ${s.join(' dan ')}` : 'Petugas pengamanan';
  });

  // Cuaca dan situasi umum per shift, dari kepala laporan patroli.
  const perShift = f => { const t = shift.map(s => [s.label, s.pats.length ? [...new Set(s.pats.map(r => f(r.data.header || {})))].join(' / ') : s.st.tol ? `toleransi onboard (kapal ${tolKet(kAktif, slotInfo(s.key, tg))}), patroli tidak wajib` : s.st.off ? `kapal ${s.st.usai ? 'sudah offboard' : 'belum onboard'}` : s.st.miss ? 'tidak ada laporan patroli' : 'belum ada laporan patroli']); return t[0][1] === t[1][1] ? `${t[0][1]} (Shift 1 dan 2)` : t.map(([l, v]) => `${l}: ${v}`).join('\n'); };
  const cuaca = perShift(h => [h.cuaca, h.wx && `${h.wx.suhu}°C, angin ${h.wx.angin} km/j dari ${h.wx.arah}${h.wx.gelombang != null ? `, gelombang ${h.wx.gelombang} m` : ''}`].filter(Boolean).join(', ') || '-');

  // Hal menonjol: temuan, kejadian, penghentian sementara, security level 2–3, patroli tidak dilaporkan.
  // Letter of Protest bukan temuan: hanya tercatat di Deskripsi Kegiatan dan Dokumentasi.
  const menonjol = [], tindak = [];
  shift.forEach(s => {
    if (s.st.miss) menonjol.push(`Patroli ${s.label} tidak dilaporkan.`);
    const lv = [...new Set(s.pats.map(r => r.data.header?.seclevel).filter(x => +x >= 2))];
    if (lv.length) menonjol.push(`Security Level ${lv.join(' dan ')} saat patroli ${s.label}.`);
    s.pats.forEach(rep => {
      const oleh = s.pats.length > 1 ? ` (${rep.petugasNama})` : '';
      if (rep.data.terlambat) menonjol.push(`Patroli ${s.label}${oleh} dikirim terlambat (${hm(rep.createdAt)}).`);
      (rep.data.titik || []).forEach(t => temuanTitik(t).forEach(x => {
        const nm = `${t.nama}${x.butir && !x.lama ? ` (${x.butir})` : ''}`;
        menonjol.push(`Temuan patroli ${s.label}${oleh}, ${nm}: ${x.apa || x.uraian || '-'}`);
        tindak.push(`${nm}: ${titik_(x.bagaimana || x.tindakan || '-')}${x.lapor?.length ? ` Dilaporkan ke ${x.lapor.join(', ')}.` : ''}`);
      }));
    });
  });
  akt.forEach(r => {
    const x = r.data.selesai; if (!x || !di(x.at)) return;
    if (x.kejadian === 'ya') {
      menonjol.push(`Kejadian selama ${aktNama(r)}: ${x.tm?.apa || x.uraian || '-'}`);
      tindak.push(`Kejadian ${aktNama(r)}: ${titik_(x.tm?.bagaimana || '-')}${x.tm?.lapor?.length ? ` Dilaporkan ke ${x.tm.lapor.join(', ')}.` : ''}`);
    }
    if (x.stop === 'ya') menonjol.push(`Penghentian sementara ${aktNama(r)}: ${x.stopAlasan || '-'}`);
  });

  const situasi = perShift(h => [`${h.kondisi || 'Aktivitas kapal belum dicatat'}${h.lokasi ? ` di ${h.lokasi}` : ''}`, h.seclevel && `Security Level ${h.seclevel}`].filter(Boolean).join(', '))
    + (nanti ? '' : menonjol.length ? `\nTerdapat ${menonjol.length} hal menonjol.` : '\nSituasi aman dan terkendali.');

  // Deskripsi kegiatan: urut jam.
  const ev = [], ket = o => Object.entries(o).filter(([, v]) => v).map(([l, v]) => `${l} ${v}`).join(', ');
  // Patroli rutin: satu titik satu baris. Jam titik = foto pertama di titik itu (foto langsung dari kamera, berjam);
  // tanpa foto berjam: jam temuan, lalu jam laporan dikirim.
  semuaPat.forEach(r => {
    (r.data.titik || []).forEach(t => {
      const jam = [...(t.foto || []).map(f => f.at), ...temuanTitik(t).map(x => x.kapan && new Date(x.kapan).toISOString())].filter(Boolean).sort()[0] || r.createdAt;
      const tem = temuanTitik(t).length || t.status === 'temuan';
      ev.push({ at: jam, t: `Patroli ke ${t.nama} kondisi ${tem ? 'ada temuan' : t.status === 'aman' ? 'aman' : 'belum lengkap'}`, p: r.petugasNama, tem });
    });
    (r.data.koreksi || []).forEach(x => ev.push({ at: x.at, t: `Laporan patroli ${SLOTS[r.data.key]?.label || ''} dikoreksi (${x.ubah.join(', ')}): ${x.alasan}`, p: x.petugasNama })); });
  akt.forEach(r => {
    // Aktivitas kapal (Berlayar, Labuh Jangkar, Loading, Discharge, Bunkering) dinarasikan sebagai pengawasan petugas.
    const m = r.data.mulai, x = r.data.selesai, nm = K_URUT.includes(r.akt) ? `Pengawasan saat ${AKT[r.akt].nama.toLowerCase()}` : aktNama(r);
    const rinci = ket({ 'posisi': m.posisi === 'STS' ? `STS dengan ${m.mitra || '-'}` : m.posisi, 'muatan': m.muatan, 'voyage': m.voyage, 'BBM': m.bbm, 'pemasok': m.pemasok, 'segel': m.segel });
    if (di(m.at)) ev.push({ at: m.at, t: `${nm} dimulai${m.lokasi ? ` di ${m.lokasi}` : ''}${rinci ? ` (${rinci})` : ''}.`, p: m.petugasNama || r.petugasNama });
    else ev.push({ at: a.toISOString(), t: `${nm} berlangsung sejak ${tgl(m.at)} ${hm(m.at)}${m.lokasi ? ` di ${m.lokasi}` : ''}.`, p: '' });
    if (x && di(x.at)) ev.push({ at: x.at, t: `${nm} selesai, durasi ${durHari(new Date(x.at) - new Date(m.at))}${x.segel ? `, segel ${x.segel}` : ''}.`, p: x.petugasNama || '' });
  });
  lain.forEach(r => ev.push({ at: r.createdAt, p: r.petugasNama, t: r.type === 'sounding' ? `Pengawasan saat sounding tahap ${r.data.tahap || '-'}${r.data.rows?.length ? `, ${r.data.rows.length} titik` : ''}${klSounding(r) ? `, volume ${klSounding(r)}` : ''}.`
    : r.type === 'lop' ? `Letter of Protest${nomorDok(r.data.no)} kepada ${r.data.ke || '-'}: ${r.data.perihal || '-'}.` : `Dokumen ${r.data.jenis || '-'}${nomorDok(r.data.no)} diunggah.` }));
  ev.sort((x, y) => new Date(x.at) - new Date(y.at));

  // Dokumentasi: jumlah foto dan daftar dokumen.
  const nFoto = rs => rs.reduce((n, r) => n + (r.type === 'rutin' ? (r.data.titik || []).reduce((m, t) => m + (t.foto?.length || 0), 0) : (r.data.mulai?.foto?.length || 0) + (r.data.selesai?.foto?.length || 0)), 0);
  const pat = semuaPat, dok = [];
  if (pat.length) dok.push(`Checklist patroli: ${pat.length} laporan (${shift.filter(s => s.pats.length).map(s => `${s.label}${s.pats.length > 1 ? ` ${s.pats.length}x` : ''}${s.pats.some(korN) ? ' dikoreksi' : ''}`).join(', ')}), ${nFoto(pat)} foto titik patroli.`);
  const fa = nFoto(akt.filter(r => di(r.data.mulai.at) || (r.data.selesai && di(r.data.selesai.at)))); if (fa) dok.push(`Foto aktivitas kapal: ${fa} foto.`);
  lain.forEach(r => dok.push(r.type === 'sounding' ? `Laporan sounding tahap ${r.data.tahap || '-'}${angkaKL(r.data.kl) != null ? `: ${teksKL(angkaKL(r.data.kl))}` : ''} (${r.data.dok?.length ? `${r.data.dok.length} berkas` : 'tanpa dokumen'}).`
    : r.type === 'lop' ? `Letter of Protest${nomorDok(r.data.no)} (${r.data.dok?.length || 0} berkas).` : `${r.data.jenis || 'Dokumen'}${nomorDok(r.data.no)} (${r.data.dok?.length || 0} berkas).`));
  if (dok.length) dok.push('Foto dan berkas asli tersimpan di aplikasi SmartPatrol OPR.');

  // Foto dokumentasi: foto temuan, atau foto patroli bila tidak ada temuan (lihat pilihFoto).
  const temuanF = [], patroliF = [];
  semuaPat.forEach(r => (r.data.titik || []).forEach(t => {
    patroliF.push({ r, nama: t.nama, f: (t.foto || []).find(f => f.type !== 'application/pdf') });
    if (temuanTitik(t).length || t.status === 'temuan') temuanF.push({ r, nama: t.nama, fs: t.foto || [] });
  }));
  akt.forEach(r => { const x = r.data.selesai; if (x?.kejadian === 'ya' && di(x.at)) temuanF.push({ r, nama: aktNama(r), fs: x.foto || [] }); });
  const { foto, fotoRecs } = pilihFoto(temuanF, patroliF, (nama, at) => `${nama}${at ? ` · ${jamLH(at, tg)}` : ''}`);

  const sumberLap = [...semuaPat, ...akt, ...lain];
  // stShift: status tiap shift (mis. Belum onboard / tidak lapor), ikut sidik PDF karena bisa berubah saat start onboard diubah.
  return { k, tg, a, b, cuaca, situasi, menonjol, tindak, ev, dok, personel, foto, fotoRecs, sumberLap, stShift: shift.map(s => s.st.cls) };
}
// Satu kapal ditulis ke doc, mulai di halaman baru bila baru = true. Hasil: halaman awal dan akhir kapal ini (untuk nomor halaman).
async function tulisHarian(doc, autoTable, logo, kid, tg, now, baru) {
  if (baru) doc.addPage();
  const awal = doc.getNumberOfPages(), d = dataHarian(kid, tg), g = gayaLH(doc), { judul, gaya, daftar, BAD, MUTED } = g;
  kopLH(doc, logo, JUDUL_LH, `${d.k.nama} · ${tglPanjang(fromYmd(tg))}`, now);
  const s1 = slotInfo('pagi', tg), s2 = slotInfo('malam', tg);

  let y = judul(40, 'Informasi Umum');
  autoTable(doc, { ...gaya, startY: y,
    body: [
      ['Nama Kapal', `${d.k.nama}${d.k.jenis ? ` (${d.k.jenis})` : ''}`],
      ['Surat Perintah', sprin() || '...'],
      ['Hari & Tanggal', tglPanjang(fromYmd(tg))],
      ['Waktu', `${SLOTS.pagi.label} ${win(s1)}, ${SLOTS.malam.label} ${win(s2)} ${tz()}`],
      ['Cuaca', d.cuaca],
      ['Situasi Umum', d.situasi],
      ['Hal Menonjol', d.menonjol.length ? daftar(d.menonjol) : 'Nihil'],
      ['Personel Pengamanan yang Bertugas', d.personel.length ? daftar(d.personel.map(p => p.nama)) : '-'],
    ].map(([l, v]) => [l, pdfT(v)]),
    columnStyles: { 0: { cellWidth: 62, fillColor: [242, 244, 248], fontStyle: 'bold' } },
    didParseCell: c => { if (c.section === 'body' && c.row.index === 6 && c.column.index === 1 && d.menonjol.length) c.cell.styles.textColor = BAD; },
  });

  y = judul(doc.lastAutoTable.finalY + 7.5, 'Deskripsi Kegiatan');
  autoTable(doc, { ...gaya, startY: y, head: [['Jam', 'Kegiatan', 'Petugas']],
    body: d.ev.length ? d.ev.map(e => [jamLH(e.at, tg), { content: pdfT(e.t), styles: e.tem ? { textColor: BAD } : {} }, pdfT(e.p || '-')]) : [[{ content: 'Tidak ada kegiatan tercatat.', colSpan: 3, styles: { textColor: MUTED, fontStyle: 'italic' } }]],
    columnStyles: { 0: { cellWidth: 24 }, 2: { cellWidth: 46 } } });

  await tabelTindakDok(doc, autoTable, g, judul(doc.lastAutoTable.finalY + 7.5, 'Tindak Lanjut & Dokumentasi'), d, `lh-${kid}-${tg}`);
  tabelTtd(doc, autoTable, g, d.personel);
  return { awal, akhir: doc.getNumberOfPages(), d };
}
// Kaki halaman. Nomor halaman dihitung per kapal (PDF semua kapal: tiap kapal mulai dari Halaman 1).
function kakiHarian(doc, bagian) {
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 12;
  bagian.forEach(({ awal, akhir }) => { for (let i = awal; i <= akhir; i++) {
    doc.setPage(i); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.setTextColor(78, 92, 116);
    doc.text('Laporan ini dihasilkan dari aplikasi SMARTPATROL langsung tanpa proses editing manual', M, H - 6);
    doc.text(`Halaman ${i - awal + 1} dari ${akhir - awal + 1}`, W - M, H - 6, { align: 'right' });
  } });
}
// PDF Laporan Harian yang sudah jadi disimpan di HP (IndexedDB terpisah dari laporan), kunci = kapal|tanggal.
// Diklik lagi: PDF yang tersimpan langsung dipakai (tanpa sinyal pun bisa), kecuali isinya sudah berubah (lihat sidikHarian).
// Laporan Harian hanya untuk hari yang sudah selesai (Shift 2 berakhir 06.00 esok harinya): ikon/tombolnya baru muncul saat itu.
const LH_VERSI = 4; // naikkan bila tampilan PDF berubah, supaya PDF lama dibuat ulang
const PDF_SIMPAN = 40; // PDF terbanyak yang disimpan (Laporan Harian dan Voyage); yang paling lama dibuat dibuang
let pdbp;
const pdfDb = () => (pdbp ??= new Promise((res, rej) => {
  const r = indexedDB.open(CLOUD ? 'smartpatrol-cloud-pdf' : 'smartpatrol-opr-pdf', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('pdf', { keyPath: 'kunci' });
  r.onsuccess = () => res(r.result);
  r.onerror = () => { pdbp = null; rej(r.error); };
}));
const pdfTx = async (mode, fn) => { const d = await pdfDb(); return new Promise((res, rej) => { const t = d.transaction('pdf', mode), q = fn(t.objectStore('pdf')); t.oncomplete = () => res(q?.result); t.onerror = () => rej(t.error); }); };
const ambilPdfHarian = kunci => pdfTx('readonly', s => s.get(kunci)).catch(() => null);
async function simpanPdfHarian(x) {
  try {
    await pdfTx('readwrite', s => s.put(x));
    if ((await pdfTx('readonly', s => s.count())) > PDF_SIMPAN) {
      const lama = (await pdfTx('readonly', s => s.getAll())).sort((p, q) => (q.dibuat || '').localeCompare(p.dibuat || '')).slice(PDF_SIMPAN).map(y => y.kunci);
      await pdfTx('readwrite', s => { lama.forEach(k => s.delete(k)); });
    }
  } catch (e) { console.warn('PDF Laporan Harian tidak tersimpan di HP', e); }
}
const hapusPdfHarian = () => pdfTx('readwrite', s => s.clear()).catch(() => {});
// Sidik isi: berubah bila laporan sumbernya bertambah/berubah, nomor Surat Perintah, personel, status shift (start onboard
// diubah: tidak lapor ↔ Belum onboard), atau versi tampilan PDF.
function sidikHarian(d) {
  const t = JSON.stringify([LH_VERSI, sprin(), d.personel.map(p => `${p.nama}|${p.ket}`), d.sumberLap.map(r => `${r.id}@${r.updatedAt || r.createdAt}`).sort(), d.stShift, d.k.kapasitasKl ?? '']);
  let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}
function unduhBlob(blob, nama) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nama;
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
// Satu kapal satu hari. Hasil: 'tersimpan' (PDF lama dipakai) atau 'baru'. o.buat dipanggil sebelum PDF dibuat baru.
async function pdfHarian(kid, tg, o = {}) {
  const kunci = `${kid}|${tg}`, akhir = slotInfo('malam', tg).end;
  if (new Date() < akhir) throw new Error(`Laporan Harian tersedia setelah Shift 2 selesai (${tgl(akhir)} ${hm(akhir)}).`);
  const c = await ambilPdfHarian(kunci);
  if (c?.blob && c.sidik === sidikHarian(dataHarian(kid, tg))) { unduhBlob(c.blob, c.nama); return 'tersimpan'; }
  o.buat?.();
  // Laporan tanggal itu diambil dari server dulu. HP petugas tanpa sinyal: tanggal 3 hari terakhir memakai data di HP
  // (diperbarui otomatis tiap 5 menit); tanggal yang lebih lama ditolak supaya PDF tidak keliru menulis "tidak dilaporkan".
  if (CLOUD && supOk()) await muatRentang(geserHari(tg, -7), tg);
  else if (CLOUD) {
    const baru = tg >= geserHari(ymd(new Date()), -2), perlu = 'Perlu sinyal untuk mengambil laporan tanggal ini dari server. Coba lagi saat ada sinyal.';
    if (sesiPutus) throw new Error('Sesi login terputus. Masukkan NRP dulu, lalu coba lagi.');
    if (!online()) { if (!baru) throw new Error(perlu); }
    else await tarikHari(kid, tg).catch(e => { console.warn('Laporan tanggal ini gagal diambil', e); if (!baru) throw new Error(perlu); });
  }
  const [{ jsPDF, autoTable }, logo] = await Promise.all([muatPdf(), muatLogoPdf()]), doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const b = await tulisHarian(doc, autoTable, logo, kid, tg, new Date(), false);
  kakiHarian(doc, [b]);
  const blob = doc.output('blob'), nama = `laporan-harian_${b.d.k.nama.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}_${tg}.pdf`;
  await simpanPdfHarian({ kunci, sidik: sidikHarian(b.d), blob, nama, dibuat: new Date().toISOString() });
  unduhBlob(blob, nama);
  return 'baru';
}
// Kapal yang sudah onboard pada tanggal itu (seluruh shift atau Toleransi onboard).
const kapalHarian = tg => KAPAL.filter(k => ['pagi', 'malam'].some(key => onbShift(k, slotInfo(key, tg))));

/* ---------- Laporan Voyage satu kapal (PDF, Format DOMKER) ---------- */
// Satu voyage = laporan patroli dengan nomor voyage yang sama (langkah Kondisi), ditambah aktivitas, sounding, LoP, dan dokumen
// dalam rentang waktunya. Rentang voyage: awal shift patroli pertamanya (atau Loading/Discharge yang mencatat nomor itu, bila
// lebih awal) sampai voyage berikutnya dimulai; voyage terakhir masih berjalan. Bisa diunduh kapan saja.
// FORMAT DOMKER di WhatsApp = Laporan Voyage semua kapal. Laporan Harian tetap ada (Riwayat dan halaman Laporan).
const JUDUL_LV = ['LAPORAN VOYAGE KEGIATAN PENGAWALAN DAN PENGAWASAN', 'CARGO, BUNKER KAPAL SUB HOLDING DOWNSTREAM'];
const LV_VERSI = 7; // naikkan bila tampilan Laporan Voyage berubah, supaya PDF lama dibuat ulang
const voyKey = v => String(v || '').trim().toUpperCase().replace(/\s+/g, ' ');
// Voyage satu kapal dari laporan di HP, urut mulai: [{ key, label, pats, mulai (ms), akhir (ms; null = voyage terakhir) }].
// Patroli tanpa nomor voyage (dikirim sebelum isian voyage ada, atau dari HP yang belum diperbarui) ikut voyage bernomor yang
// berjalan saat itu. Yang lebih awal dari voyage bernomor pertama menjadi satu voyage TANPA NOMOR (nomor voyage dikosongkan),
// begitu pula kapal onboard yang belum punya laporan patroli sama sekali (mulai dari start onboard).
const TANPA_VOY = '(TANPA NOMOR)';
function daftarVoyage(kid) {
  const reps = R.filter(r => r.kapalId === kid), by = new Map(), awalShift = r => +slotInfo(r.data.key, r.data.tanggal).start;
  const rutin = reps.filter(r => r.type === 'rutin');
  rutin.filter(r => voyKey(r.data.header?.voyage)).forEach(r => {
    const key = voyKey(r.data.header.voyage), v = by.get(key) || { key, pats: [], mulai: Infinity };
    v.pats.push(r); v.mulai = Math.min(v.mulai, awalShift(r)); by.set(key, v);
  });
  reps.filter(r => r.type === 'aktivitas' && by.has(voyKey(r.data.mulai?.voyage))).forEach(r => { const v = by.get(voyKey(r.data.mulai.voyage)); v.mulai = Math.min(v.mulai, +new Date(r.data.mulai.at)); });
  const vs = [...by.values()].sort((x, y) => x.mulai - y.mulai), awal = vs[0]?.mulai ?? Infinity, tanpa = { key: TANPA_VOY, label: '', pats: [], mulai: Infinity };
  rutin.filter(r => !voyKey(r.data.header?.voyage)).forEach(r => {
    const t = awalShift(r);
    if (t >= awal) vs.filter(v => v.mulai <= t).pop().pats.push(r); else { tanpa.pats.push(r); tanpa.mulai = Math.min(tanpa.mulai, t); }
  });
  if (!vs.length && !tanpa.pats.length) { const k = masaJaga(KAPAL.find(x => x.id === kid))[0]; if (k) tanpa.mulai = +(jamOnb(k) || slotInfo('pagi', k.mulaiJaga).start); }
  if (tanpa.mulai !== Infinity) vs.unshift(tanpa);
  vs.forEach((v, i) => {
    v.pats.sort((x, y) => x.createdAt.localeCompare(y.createdAt)); v.akhir = vs[i + 1]?.mulai ?? null;
    if (v.key !== TANPA_VOY) v.label = [...v.pats].reverse().find(r => voyKey(r.data.header?.voyage)).data.header.voyage.trim();
  });
  return vs;
}
const namaVoy = v => (v.label ? `Voyage ${v.label}` : 'Tanpa nomor voyage');
// Voyage yang berjalan pada suatu saat (ms): voyage terakhir yang sudah dimulai.
const voyageSaat = (kid, t) => daftarVoyage(kid).filter(v => v.mulai < t).pop() || null;
const jamV = at => `${tgl(at)} ${hm(at)}`;
function dataVoyage(kid, key, penyusun) {
  const now = new Date(), vs = daftarVoyage(kid), v = vs.find(x => x.key === key);
  if (!v) throw new Error('Data voyage ini belum ada di perangkat.');
  const k = kapalLap(kid), kAktif = KAPAL.find(x => x.id === kid), a = v.mulai, berjalan = v.akhir == null, b = berjalan ? +now : v.akhir;
  const di = at => { const x = +new Date(at); return x >= a && x < b; };
  const reps = R.filter(r => r.kapalId === kid), lainKey = new Set(vs.map(x => x.key).filter(x => x !== key)), pats = v.pats;
  // Aktivitas: yang mencatat nomor voyage ini, atau (tanpa nomor voyage lain) yang berlangsung dalam rentang voyage.
  const akt = reps.filter(r => {
    if (r.type !== 'aktivitas' || !r.data.mulai?.at) return false;
    const kv = voyKey(r.data.mulai.voyage); if (kv === key) return true; if (kv && lainKey.has(kv)) return false;
    return +new Date(r.data.mulai.at) < b && (!akhirAkt(r) || +akhirAkt(r) > a);
  }).sort((x, y) => x.data.mulai.at.localeCompare(y.data.mulai.at));
  const aktId = new Set(akt.map(r => r.id));
  const lain = reps.filter(r => ['sounding', 'lop', 'dokumen'].includes(r.type) && (r.type === 'sounding' && r.data.akt && r.data.akt !== '-' ? aktId.has(r.data.akt) : di(r.createdAt)))
    .sort((x, y) => x.createdAt.localeCompare(y.createdAt));
  const akhirIsi = f => String([...pats].reverse().find(r => String(r.data.header?.[f] ?? '').trim())?.data.header[f] ?? '').trim();
  const nmAkt = r => (K_URUT.includes(r.akt) ? AKT[r.akt].nama.toLowerCase() : aktNama(r));

  // Pelabuhan, keberangkatan, kedatangan, muatan.
  const ofAkt = t => akt.filter(r => r.akt === t), loading = ofAkt('loading'), discharge = ofAkt('discharge'), layar = ofAkt('berlayar');
  // Port asal: isian petugas (langkah Kondisi); kosong = lokasi Loading, lalu lokasi mulai Berlayar, lalu lokasi patroli pertama.
  const portAsal = akhirIsi('asal') || loading[0]?.data.mulai.lokasi || layar.find(r => di(r.data.mulai.at))?.data.mulai.lokasi || pats[0]?.data.header?.lokasi || '';
  const layarDlm = layar.filter(r => di(r.data.mulai.at));
  const berangkat = (loading.length ? layarDlm.find(r => r.data.mulai.at >= loading[0].data.mulai.at) : null) || layarDlm[0] || layar[0] || null;
  const layarAkhir = layar[layar.length - 1], tibaAt = layarAkhir?.data.selesai?.at || null;
  const tibaDi = tibaAt ? akt.find(r => r.akt !== 'berlayar' && r.data.mulai.at >= tibaAt)?.data.mulai.lokasi || '' : '';
  const portTujuan = akhirIsi('tujuan') || tibaDi || discharge[discharge.length - 1]?.data.mulai.lokasi || '';
  // Muatan = spesifikasi kapal dari Data kapal (jenis muatan dan kapasitas KL), bukan laporan muatan.
  // Isian petugas di patroli voyage ini dipakai lebih dulu; bila belum ada, dari Data kapal.
  const kapKL = angkaKapasitas(akhirIsi('kapasitasKl')) > 0 ? angkaKapasitas(akhirIsi('kapasitasKl')) : kapasitasKapal(kid);
  const muatan = [akhirIsi('muatan') || kAktif?.muatan, kapKL ? teksKL(kapKL) : ''].filter(Boolean).join(' · ');
  const crew = akhirIsi('crew'), kapten = akhirIsi('kapten');

  // Shift patroli dalam rentang voyage yang sudah berakhir (untuk patroli tidak dilaporkan).
  const slot = [];
  for (let d = ymd(new Date(a)); d <= ymd(new Date(Math.min(b, +now))); d = geserHari(d, 1)) ['pagi', 'malam'].forEach(key2 => {
    const si = slotInfo(key2, d), rep = reps.find(r => r.type === 'rutin' && r.data.tanggal === d && r.data.key === key2);
    if (+si.start < a || +si.start >= b || si.end > now) return;
    // Shift Toleransi onboard (kapal naik di tengah shift) tidak wajib: dihitung hanya bila patrolinya dikirim.
    if (kAktif && !wajibShift(kAktif, si) && !(rep && tolShift(kAktif, si))) return;
    slot.push({ si, d, key: key2, rep });
  });
  const temTitik = t => temuanTitik(t).length || (t.status === 'temuan' ? 1 : 0);

  // Cuaca: rangkuman semua patroli voyage.
  const hitung = {}; pats.forEach(r => { const c = r.data.header?.cuaca; if (c) hitung[c] = (hitung[c] || 0) + 1; });
  const wx = pats.map(r => r.data.header?.wx).filter(Boolean), suhu = wx.map(x => +x.suhu).filter(x => !isNaN(x)), angin = wx.map(x => +x.angin).filter(x => !isNaN(x)), gel = wx.map(x => +x.gelombang).filter(x => !isNaN(x));
  const cuaca = [Object.entries(hitung).sort((x, y) => y[1] - x[1]).map(([c, n]) => `${c} (${n}x)`).join(', ') || '-',
    suhu.length ? `suhu ${Math.min(...suhu)}–${Math.max(...suhu)}°C` : '', angin.length ? `angin hingga ${Math.max(...angin)} km/j` : '', gel.length ? `gelombang hingga ${Math.max(...gel)} m` : ''].filter(Boolean).join(', ')
    + (pats.length ? ` (dari ${pats.length} laporan patroli)` : '');

  // Hal menonjol dan tindak lanjut selama voyage. Letter of Protest bukan temuan.
  const menonjol = [], tindak = [];
  // Patroli yang tidak dilaporkan diringkas dalam satu baris.
  const miss = slot.filter(x => !x.rep).map(x => `${SLOTS[x.key].label} ${tgl(fromYmd(x.d))}`);
  if (miss.length) menonjol.push(`Patroli tidak dilaporkan di ${miss.length} shift: ${miss.length > 6 ? `${miss.slice(0, 6).join(', ')}, dan ${miss.length - 6} shift lainnya` : miss.join(', ')}.`);
  pats.forEach(r => {
    const lb = `${SLOTS[r.data.key].label} ${tgl(fromYmd(r.data.tanggal))}`, h = r.data.header || {};
    if (+h.seclevel >= 2) menonjol.push(`Security Level ${h.seclevel} saat patroli ${lb}.`);
    (r.data.titik || []).forEach(t => temuanTitik(t).forEach(x => {
      const nm = `${t.nama}${x.butir && !x.lama ? ` (${x.butir})` : ''}`;
      menonjol.push(`Temuan patroli ${lb}, ${nm}: ${x.apa || x.uraian || '-'}`);
      tindak.push(`${lb}, ${nm}: ${titik_(x.bagaimana || x.tindakan || '-')}${x.lapor?.length ? ` Dilaporkan ke ${x.lapor.join(', ')}.` : ''}`);
    }));
  });
  akt.forEach(r => {
    const x = r.data.selesai; if (!x || !di(x.at)) return;
    if (x.kejadian === 'ya') { menonjol.push(`Kejadian selama ${nmAkt(r)} (${tgl(x.at)}): ${x.tm?.apa || x.uraian || '-'}`); tindak.push(`Kejadian ${nmAkt(r)} ${tgl(x.at)}: ${titik_(x.tm?.bagaimana || '-')}${x.tm?.lapor?.length ? ` Dilaporkan ke ${x.tm.lapor.join(', ')}.` : ''}`); }
    if (x.stop === 'ya') menonjol.push(`Penghentian sementara ${nmAkt(r)} (${tgl(x.at)}): ${x.stopAlasan || '-'}`);
  });

  // Situasi umum.
  const run = berjalan ? akt.filter(r => !akhirAkt(r)).pop() : null, sl = [...new Set(pats.map(r => r.data.header?.seclevel).filter(Boolean))].sort();
  const situasi = [berjalan ? `Voyage masih berjalan${run ? `; saat ini ${nmAkt(run)}${run.data.mulai.lokasi ? ` di ${run.data.mulai.lokasi}` : ''}` : ''}.` : 'Voyage selesai.',
    sl.length ? `Security Level ${sl.join(' dan ')} selama voyage.` : '',
    `${slot.filter(x => x.rep).length} dari ${slot.length} shift patroli dilaporkan.`,
    menonjol.length ? `Terdapat ${menonjol.length} hal menonjol.` : 'Situasi aman dan terkendali.'].filter(Boolean).join(' ');

  // Personel: penugasan bulan-bulan selama voyage, ditambah petugas lain yang melapor.
  const bulan = [...new Set([new Date(a), new Date(Math.min(b, +now))].map(d => bulanKey(d)))];
  const personel = [...new Set(bulan.flatMap(m => tugasBulan(m)[kid] || []))].map(id => PETUGAS.find(p => p.id === id)).filter(Boolean).map(p => ({ id: p.id, nama: namaP(p) }));
  [...pats, ...lain].forEach(r => { if (!personel.some(p => p.id === r.petugasId || p.nama === r.petugasNama)) personel.push({ id: r.petugasId, nama: r.petugasNama }); });
  personel.forEach(p => { const n = pats.filter(r => r.petugasId === p.id || r.petugasNama === p.nama).length; p.ket = n ? `Patroli ${n} shift` : 'Petugas pengamanan'; });

  // Deskripsi kegiatan: satu paragraf ringkas per hari.
  const hari = [];
  for (let d = ymd(new Date(a)); d <= ymd(new Date(Math.min(b, +now))); d = geserHari(d, 1)) {
    const kal = [], pt = [];
    ['pagi', 'malam'].forEach(key2 => {
      // Semua laporan patroli shift itu (dua petugas bisa melapor untuk shift yang sama).
      const rs = pats.filter(y => y.data.tanggal === d && y.data.key === key2), x = slot.find(y => y.d === d && y.key === key2);
      const satu = r => { const tt = r.data.titik || [], tm = tt.filter(temTitik); return `${r.petugasNama} (${tt.length} titik, ${tm.length ? `temuan di ${tm.map(t => t.nama).join(', ')}` : 'aman'}${korN(r) ? ', laporan dikoreksi' : ''})`; };
      if (rs.length) pt.push(`${SLOTS[key2].label} oleh ${rs.map(satu).join(' dan ')}`);
      else if (x) pt.push(`${SLOTS[key2].label} tidak dilaporkan`);
    });
    if (pt.length) kal.push(`Patroli rutin ${pt.join('; ')}.`);
    const ev = [];
    akt.forEach(r => {
      const m = r.data.mulai, x = r.data.selesai, nm = K_URUT.includes(r.akt) ? `Pengawasan saat ${nmAkt(r)}` : aktNama(r);
      const rinci = [m.posisi === 'STS' ? `STS dengan ${m.mitra || '-'}` : m.posisi, m.muatan && `muatan ${m.muatan}`, m.bbm && `BBM ${m.bbm}`].filter(Boolean).join(', ');
      if (di(m.at) && ymd(new Date(m.at)) === d) ev.push([m.at, `${nm} dimulai pukul ${hm(m.at)}${m.lokasi ? ` di ${m.lokasi}` : ''}${rinci ? ` (${rinci})` : ''}.`]);
      else if (!di(m.at) && d === ymd(new Date(a))) ev.push([new Date(a).toISOString(), `${nm} berlangsung sejak ${jamV(m.at)}${m.lokasi ? ` di ${m.lokasi}` : ''}.`]);
      if (x && di(x.at) && ymd(new Date(x.at)) === d) ev.push([x.at, `${nm} selesai pukul ${hm(x.at)} setelah ${durHari(new Date(x.at) - new Date(m.at))}.`]);
    });
    lain.filter(r => ymd(new Date(r.createdAt)) === d).forEach(r => ev.push([r.createdAt, r.type === 'sounding' ? `Pengawasan saat sounding tahap ${r.data.tahap || '-'} pukul ${hm(r.createdAt)}${klSounding(r) ? `, volume ${klSounding(r)}` : ''}.`
      : r.type === 'lop' ? `Letter of Protest${nomorDok(r.data.no)} kepada ${r.data.ke || '-'} perihal ${r.data.perihal || '-'} pukul ${hm(r.createdAt)}.` : `Dokumen ${r.data.jenis || '-'}${nomorDok(r.data.no)} diunggah pukul ${hm(r.createdAt)}.`]));
    ev.sort((x, y) => x[0].localeCompare(y[0])).forEach(e => kal.push(e[1]));
    if (kal.length) hari.push({ d, teks: kal.join(' '), kosong: !ev.length && !pats.some(x => x.data.tanggal === d) });
  }
  // Hari berturut-turut tanpa laporan patroli maupun kegiatan digabung jadi satu paragraf.
  const hariRingkas = [];
  hari.forEach(h => { const q = hariRingkas[hariRingkas.length - 1]; if (h.kosong && q?.kosong) { q.d2 = h.d; q.n = (q.n || 1) + 1; q.teks = `Tidak ada laporan patroli maupun kegiatan tercatat (${q.n} hari).`; } else hariRingkas.push({ ...h }); });

  // Ringkasan voyage: rute, durasi, kondisi keamanan per kegiatan.
  const rute = []; const tambah = t => { if (t && rute[rute.length - 1] !== t) rute.push(t); };
  tambah(portAsal);
  // Port asal diisi petugas: Loading pertama sebelum keberangkatan dianggap bagian dari port asal (tidak ditulis dua kali).
  const muatAsal = akhirIsi('asal') && loading[0] && (!berangkat || loading[0].data.mulai.at <= berangkat.data.mulai.at) ? loading[0] : null;
  akt.filter(r => r.akt !== 'berlayar' && r !== muatAsal && di(r.data.mulai.at)).forEach(r => tambah(r.akt === 'jangkar' ? (r.data.mulai.lokasi ? `labuh jangkar ${r.data.mulai.lokasi}` : 'labuh jangkar') : r.data.mulai.lokasi));
  if (portTujuan && !rute.includes(portTujuan)) rute.push(`${portTujuan}${tibaAt ? '' : ' (tujuan)'}`);
  const durasi = !berangkat ? 'Kapal belum berangkat (belum ada catatan berlayar dalam voyage ini).'
    : tibaAt ? `Berangkat ${jamV(berangkat.data.mulai.at)}${portAsal ? ` dari ${portAsal}` : ''}, tiba ${jamV(tibaAt)}${tibaDi || portTujuan ? ` di ${tibaDi || portTujuan}` : ''}: total ${durHari(new Date(tibaAt) - new Date(berangkat.data.mulai.at))}.`
    : `Berangkat ${jamV(berangkat.data.mulai.at)}${portAsal ? ` dari ${portAsal}` : ''}, masih berlayar: ${durHari(now - new Date(berangkat.data.mulai.at))} sampai laporan dibuat.`;
  const fase = K_URUT.map(t => {
    const rs = ofAkt(t); if (!rs.length) return '';
    const ms = rs.reduce((n, r) => n + Math.max(0, Math.min(+(akhirAkt(r) || now), b) - Math.max(+new Date(r.data.mulai.at), a)), 0);
    const pp = pats.filter(r => voyKey(r.data.header?.kondisi) === voyKey(AKT[t].nama)), tm = pp.reduce((n, r) => n + (r.data.titik || []).reduce((m, x) => m + temTitik(x), 0), 0);
    return `Selama ${AKT[t].nama.toLowerCase()} (${durHari(ms)}${pp.length ? `, ${pp.length} patroli` : ''}): ${tm ? `${tm} temuan` : 'aman'}.`;
  }).filter(Boolean);
  const keamanan = [...fase, menonjol.length ? `Terdapat ${menonjol.length} hal menonjol selama voyage (lihat Informasi Umum).` : 'Secara umum situasi aman dan terkendali selama voyage.'].join(' ');

  // Dokumentasi dan foto (foto temuan, atau foto patroli bila tidak ada temuan).
  const nFoto = rs => rs.reduce((n, r) => n + (r.type === 'rutin' ? (r.data.titik || []).reduce((m, t) => m + (t.foto?.length || 0), 0) : (r.data.mulai?.foto?.length || 0) + (r.data.selesai?.foto?.length || 0)), 0);
  const dok = [];
  if (pats.length) dok.push(`Checklist patroli: ${pats.length} laporan, ${nFoto(pats)} foto titik patroli.`);
  const fa = nFoto(akt.filter(r => di(r.data.mulai.at) || (r.data.selesai && di(r.data.selesai.at)))); if (fa) dok.push(`Foto aktivitas kapal: ${fa} foto.`);
  lain.forEach(r => dok.push(r.type === 'sounding' ? `Laporan sounding tahap ${r.data.tahap || '-'} ${tgl(r.createdAt)}${angkaKL(r.data.kl) != null ? `: ${teksKL(angkaKL(r.data.kl))}` : ''} (${r.data.dok?.length ? `${r.data.dok.length} berkas` : 'tanpa dokumen'}).`
    : r.type === 'lop' ? `Letter of Protest${nomorDok(r.data.no)} (${r.data.dok?.length || 0} berkas).` : `${r.data.jenis || 'Dokumen'}${nomorDok(r.data.no)} (${r.data.dok?.length || 0} berkas).`));
  if (dok.length) dok.push('Foto dan berkas asli tersimpan di aplikasi SmartPatrol OPR.');
  const temuanF = [], patroliF = [];
  pats.forEach(r => (r.data.titik || []).forEach(t => {
    patroliF.push({ r, nama: t.nama, f: (t.foto || []).find(f => f.type !== 'application/pdf') });
    if (temTitik(t)) temuanF.push({ r, nama: t.nama, fs: t.foto || [] });
  }));
  akt.forEach(r => { const x = r.data.selesai; if (x?.kejadian === 'ya' && di(x.at)) temuanF.push({ r, nama: aktNama(r), fs: x.foto || [] }); });
  const { foto, fotoRecs } = pilihFoto(temuanF, patroliF, (nama, at) => `${nama}${at ? ` · ${jamV(at)}` : ''}`);

  return { k, v, berjalan, portAsal, portTujuan, berangkat, tibaAt, muatan, crew, kapten, cuaca, situasi, menonjol, tindak, personel, penyusun,
    hari: hariRingkas, rute, durasi, keamanan, dok, foto, fotoRecs, sumberLap: [...pats, ...akt, ...lain], stSlot: slot.map(x => `${x.d}${x.key}${x.rep ? 1 : 0}`) };
}
// Sidik isi Laporan Voyage (lihat sidikHarian). Voyage yang masih berjalan dibuat ulang tiap shift (durasi "sampai laporan dibuat").
function sidikVoyage(d) {
  const sn = slotNow(), t = JSON.stringify([LV_VERSI, sprin(), d.muatan, kapasitasKapal(d.k.id) ?? '', d.penyusun, d.personel.map(p => `${p.nama}|${p.ket}`), d.sumberLap.map(r => `${r.id}@${r.updatedAt || r.createdAt}`).sort(), d.stSlot, d.berjalan ? `${sn.tanggal}|${sn.key}` : '']);
  let h = 2166136261; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0).toString(16);
}
async function tulisVoyage(doc, autoTable, logo, kid, key, now, baru, penyusun) {
  if (baru) doc.addPage();
  const awal = doc.getNumberOfPages(), d = dataVoyage(kid, key, penyusun), g = gayaLH(doc), { judul, gaya, daftar, BAD, INK, M } = g;
  kopLH(doc, logo, JUDUL_LV, d.v.label ? `${d.k.nama} · Voyage ${d.v.label}` : `${d.k.nama} · ${tgl(d.v.mulai)} – ${d.berjalan ? 'sekarang' : tgl(d.v.akhir)}`, now);
  const tgJam = at => `${tglPanjang(at)} ${hm(at)}`;
  let y = judul(40, '1. Informasi Umum');
  const baris = [
    ['Nama Kapal', `${d.k.nama}${d.k.jenis ? ` (${d.k.jenis})` : ''}`],
    ['Surat Perintah', sprin() || '...'],
    ['Nomor Voyage', d.v.label],
    ['Port Asal', d.portAsal || '-'],
    ['Port Tujuan', d.portTujuan || 'Belum diisi'],
    ['Tanggal Keberangkatan', d.berangkat ? tgJam(d.berangkat.data.mulai.at) : 'Belum berangkat'],
    ['Tanggal Tiba', d.tibaAt ? tgJam(d.tibaAt) : d.berangkat ? 'Belum tiba (masih berlayar)' : '-'],
    ['Muatan', d.muatan || '-'],
    ['Cuaca', d.cuaca],
    ['Situasi Umum', d.situasi],
    ['Hal Menonjol', d.menonjol.length ? daftar(d.menonjol) : 'Nihil'],
    ['Personel Pengamanan on board', d.personel.length ? daftar(d.personel.map(p => p.nama)) : '-'],
    ['Crew On Board', d.crew ? `${d.crew} orang` : '-'],
    ['Disusun Oleh', d.penyusun],
    ['Tanggal Laporan', tgJam(now)],
  ];
  const iMen = baris.findIndex(x => x[0] === 'Hal Menonjol');
  autoTable(doc, { ...gaya, startY: y, body: baris.map(([l, v]) => [l, pdfT(v)]),
    columnStyles: { 0: { cellWidth: 62, fillColor: [242, 244, 248], fontStyle: 'bold' } },
    didParseCell: c => { if (c.section === 'body' && c.row.index === iMen && c.column.index === 1 && d.menonjol.length) c.cell.styles.textColor = BAD; } });

  // Paragraf tanpa garis tabel (deskripsi kegiatan dan ringkasan voyage).
  const paragraf = (startY, rows) => autoTable(doc, { startY, theme: 'plain', margin: { left: M + 4, right: M, top: 16, bottom: 14 }, styles: { fontSize: 9.2, cellPadding: { top: 0.8, bottom: 0.8, left: 0, right: 0 }, textColor: INK, overflow: 'linebreak' }, body: rows });
  y = judul(doc.lastAutoTable.finalY + 7.5, '2. Deskripsi Kegiatan');
  paragraf(y + 1, d.hari.length ? d.hari.flatMap(x => [[{ content: pdfT(x.d2 ? `${tglPanjang(fromYmd(x.d))} – ${tglPanjang(fromYmd(x.d2))}` : tglPanjang(fromYmd(x.d))), styles: { fontStyle: 'bold', cellPadding: { top: 2, bottom: 0.4, left: 0, right: 0 } } }], [pdfT(x.teks)]]) : [[{ content: 'Belum ada kegiatan tercatat.', styles: { fontStyle: 'italic' } }]]);

  y = judul(doc.lastAutoTable.finalY + 7.5, '3. Ringkasan Voyage');
  paragraf(y + 1, [['a. Rute Perjalanan', d.rute.length ? d.rute.join(' » ') : '-'], ['b. Durasi Perjalanan', d.durasi], ['c. Kondisi Keamanan Umum Selama Voyage', d.keamanan]]
    .flatMap(([l, v]) => [[{ content: l, styles: { fontStyle: 'bold', cellPadding: { top: 2, bottom: 0.4, left: 0, right: 0 } } }], [{ content: pdfT(v), styles: { cellPadding: { top: 0.4, bottom: 0.8, left: 4, right: 0 } } }]]));

  await tabelTindakDok(doc, autoTable, g, judul(doc.lastAutoTable.finalY + 7.5, '4. Tindak Lanjut & Dokumentasi'), d, `lv-${kid}-${key}`);
  tabelTtd(doc, autoTable, g, d.personel);

  // Mengetahui, Kapten Kapal: ruang tanda tangan basah, nama kapten dari langkah Kondisi patroli.
  let yy = doc.lastAutoTable.finalY + 9;
  if (yy + 34 > g.H - 14) { doc.addPage(); yy = 20; }
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...INK); doc.text('Mengetahui,', M, yy);
  if (d.kapten) { doc.setFont('helvetica', 'bold'); doc.text(pdfT(d.kapten), M, yy + 24); }
  doc.setFont('helvetica', 'normal'); doc.text('(Kapten Kapal)', M, yy + (d.kapten ? 29 : 24));
  return { awal, akhir: doc.getNumberOfPages(), d };
}
// HP petugas dan supervisor: laporan seluruh voyage diambil dari server. Voyage bernomor: patroli bernomor itu menentukan
// rentangnya. Voyage tanpa nomor: rentang waktunya dari HP ini.
async function tarikRentangKapal(sb, kid, dari, sampai) {
  const semua = [];
  for (let i = 0; i < 20000; i += 1000) {
    const { data, error } = await sb.from('laporan').select('isi, diterima').eq('kapal_id', kid).gte('dibuat', dari).lt('dibuat', sampai).order('dibuat', { ascending: false }).range(i, i + 999);
    if (error) throw error;
    semua.push(...data); if (data.length < 1000) break;
  }
  return gabungLaporan(sb, semua);
}
async function tarikVoyage(sb, kid, v) {
  const iso = ms => new Date(ms).toISOString();
  if (v.key === TANPA_VOY) return tarikRentangKapal(sb, kid, iso(v.mulai - 7 * 864e5), iso((v.akhir ?? Date.now()) + 2 * 864e5));
  const { data: p, error } = await sb.from('laporan').select('dibuat').eq('kapal_id', kid).eq('jenis', 'rutin').ilike('isi->data->header->>voyage', v.label.trim()).order('dibuat', { ascending: true }).limit(1000);
  if (error) throw error;
  if (!p.length) return 0;
  return tarikRentangKapal(sb, kid, iso(+new Date(p[0].dibuat) - 7 * 864e5), iso(+new Date(p[p.length - 1].dibuat) + 2 * 864e5));
}
// Satu kapal satu voyage. Hasil: 'tersimpan' (PDF lama dipakai) atau 'baru'. Simpanan HP sama dengan Laporan Harian.
async function pdfVoyage(kid, key, o = {}) {
  const penyusun = me ? namaP(me) : 'Supervisor', kunci = `V|${kid}|${key}`, lokal = daftarVoyage(kid).find(v => v.key === key);
  if (lokal) { const c = await ambilPdfHarian(kunci); if (c?.blob && c.sidik === sidikVoyage(dataVoyage(kid, key, penyusun))) { unduhBlob(c.blob, c.nama); return 'tersimpan'; } }
  o.buat?.();
  if (CLOUD) {
    const baru = !!lokal && lokal.mulai >= +fromYmd(geserHari(ymd(new Date()), -2)), perlu = 'Perlu sinyal untuk mengambil laporan voyage ini dari server. Coba lagi saat ada sinyal.';
    if (!supOk() && sesiPutus) throw new Error('Sesi login terputus. Masukkan NRP dulu, lalu coba lagi.');
    if (!online()) { if (!baru) throw new Error(perlu); }
    else await tarikVoyage(supOk() ? sbS : sbP, kid, lokal || { key, label: key }).catch(e => { console.warn('Laporan voyage gagal diambil', e); if (!baru) throw new Error(perlu); });
  }
  const [{ jsPDF, autoTable }, logo] = await Promise.all([muatPdf(), muatLogoPdf()]), doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const b = await tulisVoyage(doc, autoTable, logo, kid, key, new Date(), false, penyusun);
  kakiHarian(doc, [b]);
  const slug = t => t.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const blob = doc.output('blob'), nama = `laporan-voyage_${slug(b.d.k.nama)}_${slug(b.d.v.label) || 'tanpa-nomor'}.pdf`;
  await simpanPdfHarian({ kunci, sidik: sidikVoyage(b.d), blob, nama, dibuat: new Date().toISOString() });
  unduhBlob(blob, nama);
  return 'baru';
}
// FORMAT DOMKER (WhatsApp): Laporan Voyage tiap kapal onboard untuk voyage yang berjalan pada tanggal itu, satu PDF, tiap kapal
// mulai di halaman baru. Kapal tanpa nomor voyage tetap dibuat (nomor voyage dikosongkan). Laporan 30 hari terakhir dimuat dulu.
async function pdfVoyageSemua(tg) {
  await muatRentang(geserHari(tg, -30), tg);
  const [{ jsPDF, autoTable }, logo] = await Promise.all([muatPdf(), muatLogoPdf()]), doc = new jsPDF({ unit: 'mm', format: 'a4' }), now = new Date();
  const akhir = +slotInfo('malam', tg).end, ks = kapalHarian(tg), isi = ks.map(k => ({ k, v: voyageSaat(k.id, akhir) })).filter(x => x.v);
  if (!isi.length) throw new Error('Belum ada kapal onboard pada tanggal ini.');
  const bagian = [];
  for (const x of isi) bagian.push(await tulisVoyage(doc, autoTable, logo, x.k.id, x.v.key, now, bagian.length > 0, 'Supervisor'));
  kakiHarian(doc, bagian);
  return { blob: doc.output('blob'), halaman: doc.getNumberOfPages(), kapal: isi.length, tanpaNomor: isi.filter(x => x.v.key === TANPA_VOY).length };
}
// Tombol/ikon unduh: Laporan Voyage bila ada data-v, selain itu Laporan Harian (data-d).
async function unduhLaporanPdf(btn) {
  const { k: kid, d: tg, v: key } = btn.dataset, label = btn.innerHTML, ikon = btn.classList.contains('rw-pdf'), jenis = key ? 'Laporan Voyage' : 'Laporan Harian';
  btn.disabled = true; if (ikon) btn.classList.add('busy'); else btn.textContent = 'Menyiapkan PDF…';
  const o = { buat: () => { if (ikon) toast(`Menyiapkan ${jenis}…`); } };
  try { const h = await (key ? pdfVoyage(kid, key, o) : pdfHarian(kid, tg, o)); toast(h === 'tersimpan' ? `${jenis} dibuka dari simpanan HP` : `${jenis} diunduh`); }
  catch (e) { console.warn(`${jenis} gagal dibuat`, e); toast(String(e?.message || e).slice(0, 160)); }
  finally { if (btn.isConnected) { btn.disabled = false; btn.classList.remove('busy'); btn.innerHTML = label; } }
}

/* ---------- Tampilan: penugasan petugas (supervisor) ---------- */
// Bulan lalu hanya bisa dilihat. Bulan berjalan dan bulan depan bisa diubah; "Kosongkan semua" hanya untuk bulan perencanaan.
let pgM = null, pgQ = '';
const inisial = n => n.split(/\s+/).filter(Boolean).map(w => w[0]).slice(0, 2).join('').toUpperCase();
const pChip = (p, kid, edit) => `<div class="pc"${edit ? ` draggable="true" data-drag="${p.id}"` : ''}><button type="button" class="pc-b" data-act="pgPick" data-p="${p.id}"${edit ? '' : ' disabled'} aria-label="Atur penugasan ${esc(p.nama)}"><i class="av" style="--h:${Math.round(hash01(p.id) * 360)}">${esc(inisial(p.nama))}</i><span><b>${esc(namaP(p))}</b><small>${esc(p.nip || '')}</small></span></button>${edit && kid ? `<button type="button" class="pc-x" data-act="pgSet" data-p="${p.id}" data-k="" aria-label="Jadikan ${esc(p.nama)} off duty" title="Jadikan off duty">${ic('x', 16)}</button>` : edit ? `<span class="pc-g" aria-hidden="true">${ic('grip', 16)}</span>` : ''}</div>`;
function vPenugasan() {
  const m = (pgM ||= bulanKey()), st = bulanStatus(m), edit = st !== 'lalu', map = tugasBulan(m);
  const on = new Set(KAPAL.flatMap(k => map[k.id] || [])), off = PETUGAS.filter(p => !on.has(p.id)).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
  const P = id => PETUGAS.find(p => p.id === id), filled = KAPAL.filter(k => map[k.id]?.length).length;
  const q = pgQ.trim().toLowerCase(), ships = KAPAL.filter(k => !q || k.nama.toLowerCase().includes(q));
  const [bl, th] = new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).toLocaleDateString('id-ID', { month: 'long', year: 'numeric' }).split(' ');
  const stL = { lalu: 'Bulan lalu ∙ hanya lihat', jalan: 'Bulan berjalan', rencana: 'Perencanaan' }[st];
  const card = k => {
    const ps = (map[k.id] || []).map(P).filter(Boolean), n = ps.length;
    return `<section class="pk${n ? '' : ' empty'}"${edit ? ` data-drop="${k.id}"` : ''}><div class="pk-h"><b>${esc(k.nama)}</b><small>${esc(k.jenis)}</small><span class="pk-n"><b>${n}</b> petugas</span></div>
<div class="pk-l">${ps.map(p => pChip(p, k.id, edit)).join('')}${edit ? `<button type="button" class="pk-add" data-act="pgAdd" data-k="${k.id}" aria-label="Tambah petugas ke ${esc(k.nama)}" title="Tambah petugas">${ic('plus', 22)}</button>` : ''}${!n ? '<span class="pk-e">Belum ada petugas</span>' : ''}</div></section>`;
  };
  return {
    wide: true, cls: 'dash pg', title: 'Penugasan petugas', sub: 'Supervisor', right: supRight('penugasan'),
    body: `<section class="pg-h"><div><p class="eyebrow">${ic('users', 16)} Penugasan</p><h1>Jadwal penugasan petugas</h1><p>Atur petugas security yang berjaga di setiap kapal untuk tiap bulan.</p></div>
<div class="pg-m"><button type="button" class="pg-arr" data-act="pgMonth" data-n="-1" aria-label="Bulan sebelumnya">${ic('back', 22)}</button><div class="pg-mt"><b>${esc(bl)} <span>${esc(th)}</span></b><small class="${st}">${ic('clock', 14)} ${stL}</small></div><button type="button" class="pg-arr" data-act="pgMonth" data-n="1" aria-label="Bulan berikutnya">${ic('chev', 22)}</button></div></section>
<div class="pg-bar"><p><span><b>${on.size}</b> bertugas</span><span><b>${off.length}</b> off duty</span><span><b>${filled}</b> dari ${KAPAL.length} kapal terisi</span></p>
<div class="pg-tools"><button type="button" class="btn sm ghost danger" data-act="pgClear"${st === 'rencana' ? '' : ' disabled'}>${ic('trash', 18)} Kosongkan semua</button><label class="pg-q">${ic('search', 18)}<input id="pgq" type="search" placeholder="Cari kapal" value="${esc(pgQ)}" aria-label="Cari kapal" autocomplete="off"></label></div></div>
<p class="pg-note">${st === 'lalu' ? 'Bulan yang sudah lewat hanya bisa dilihat.' : 'Seret nama ke kapal lain, atau ketuk nama untuk memindahkan. "Kosongkan semua" hanya untuk bulan perencanaan.'}</p>
<div class="pg-grid"><div class="pg-ships">${ships.map(card).join('') || '<p class="empty">Tidak ada kapal dengan nama itu.</p>'}</div>
<aside class="pg-side"><section class="pk off"${edit ? ' data-drop=""' : ''}><div class="off-h"><h2>Off duty</h2><span class="cnt">${off.length}</span></div><p class="muted">${off.length ? `Belum ditugaskan di ${esc(bl)} ${esc(th)}.${edit ? ' Seret nama ke kapal, atau ketuk untuk menugaskan.' : ''}` : 'Semua petugas sudah ditugaskan.'}</p><div class="pk-l col">${off.map(p => pChip(p, '', edit)).join('')}</div></section>
<form class="pk pg-form" data-form="petugas" novalidate><h2>Input data petugas</h2><p class="muted">Petugas baru masuk ke daftar off duty, lalu bisa ditugaskan ke kapal.</p>
${pgErr ? `<p class="pw-err" role="alert">${ic('alert', 16)}${esc(pgErr)}</p>` : ''}
<label class="lbl" for="pgNama">Nama lengkap <b class="req">*</b></label><input id="pgNama" autocomplete="off" placeholder="Contoh: Fajar Nugroho">
<label class="lbl" for="pgNip">NRP <b class="req">*</b></label><input id="pgNip" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="Contoh: ${esc(nipBaru())}"><small class="note-s">Dipakai petugas untuk masuk aplikasi.</small>
<button type="submit" class="btn primary">${ic('plus', 18)} Tambah petugas</button></form></aside></div>
${CLOUD ? '' : `<p class="note">Prototipe: penugasan tersimpan di perangkat ini. Untuk dipakai ${KAPAL.length} kapal, simpan penugasan di server supaya HP petugas ikut berubah.</p>`}`,
  };
}
let pgErr = '';
const nipBaru = () => `PTG-${String(Math.max(0, ...PETUGAS.map(p => +(/PTG-(\d+)/.exec(p.nip || '')?.[1] || 0))) + 1).padStart(3, '0')}`;
// Lembar pilihan: tambah petugas ke kapal (dari daftar off duty) atau pindahkan satu petugas.
function pgSheet(html) { const m = $('#menu'); m.innerHTML = `<div class="grab"></div>${html}<button type="button" class="btn ghost" style="width:100%;margin-top:12px" data-act="closeMenu">Tutup</button>`; m.showModal(); }
function pgSetDone(pid, kid) {
  const p = PETUGAS.find(x => x.id === pid); aturTugas(pgM, pid, kid);
  if ($('#menu').open) $('#menu').close(); render();
  toast(kid ? `${p.nama} ditugaskan ke ${shipName(kid)}` : `${p.nama} jadi off duty`);
}

/* ---------- Tampilan: data kapal (supervisor) ---------- */
let kpQ = '';
const kapalLapor = id => R.filter(r => r.kapalId === id).length;
function vKapal() {
  const map = tugasBulan(bulanKey()), q = kpQ.trim().toLowerCase();
  const list = KAPAL.filter(k => !q || [k.nama, k.jenis, k.lokasiJaga, k.imo, k.callsign, ...(k.rute || [])].some(v => (v || '').toLowerCase().includes(q)));
  const jenis = [...new Set(KAPAL.map(k => k.jenis))].sort().map(j => `<span><b>${KAPAL.filter(k => k.jenis === j).length}</b> ${esc(j)}</span>`).join('');
  const none = '<span class="muted">–</span>';
  const row = k => {
    const n = (map[k.id] || []).length;
    // Start onboard: tanggal dan jam mulai dijaga + lama dijaga (hari ke-N, dihitung sejak tanggal itu) + siapa yang mencatat.
    // Data lama tanpa jam ditandai, supaya supervisor melengkapinya.
    const hari = k.mulaiJaga ? Math.round((fromYmd(ymd(new Date())) - fromYmd(k.mulaiJaga)) / 864e5) + 1 : 0;
    const mulai = k.mulaiJaga ? `${esc(tglOnb(k))}${offAt(k) ? `<small>offboard ${esc(tglJam(offAt(k)))}${k.offStatus !== 'setuju' ? ', belum disetujui' : obTem(obKapal(k.id)).length ? ', dengan temuan' : ''}</small>` : hari > 0 ? `<small>hari ke-${hari}</small>` : ''}${k.masaLalu?.length ? `<small title="${esc(masaLaluTeks(k))}">masa jaga ke-${k.masaLalu.length + 1}</small>` : ''}<small class="kp-oleh">${esc(onbOleh(k))}${jamOnb(k) ? '' : ', jam belum diisi'}</small>` : '<span class="pill off">Belum onboard</span>';
    return `<tr><td><b>${esc(k.nama)}</b><small>${esc(k.jenis)}</small></td><td data-l="Start onboard">${mulai}</td><td data-l="Start location">${k.lokasiJaga ? `<span class="kp-lok">${ic('pin', 15)}${esc(k.lokasiJaga)}</span>` : none}</td><td data-l="Petugas">${n ? `${n} petugas` : '<span class="pill bad">Belum ada</span>'}</td>
<td class="kp-act"><button type="button" class="btn sm ghost" data-act="kapalEdit" data-id="${k.id}" aria-label="Ubah ${esc(k.nama)}">${ic('edit', 18)} Ubah</button><button type="button" class="btn sm ghost danger" data-act="kapalDel" data-id="${k.id}" aria-label="Hapus ${esc(k.nama)}">${ic('trash', 18)} Hapus</button></td></tr>`;
  };
  return {
    wide: true, cls: 'dash pg', title: 'Data kapal', sub: 'Supervisor', right: supRight('kapal'),
    body: `<section class="pg-h"><div><p class="eyebrow">${ic('anchor', 16)} Armada</p><h1>Data kapal</h1><p>Tambah, ubah, atau hapus kapal yang dipantau. Perubahan langsung dipakai di dashboard, penugasan, dan aplikasi petugas.</p></div>
<button type="button" class="btn primary kp-add" data-act="kapalAdd">${ic('plus', 20)} Tambah kapal</button></section>
<div class="pg-bar"><p><span><b>${KAPAL.length}</b> kapal</span>${jenis}</p>
<div class="pg-tools"><label class="pg-q">${ic('search', 18)}<input id="kpq" type="search" placeholder="Cari kapal, lokasi, atau IMO" value="${esc(kpQ)}" aria-label="Cari kapal" autocomplete="off"></label></div></div>
<div class="kp-list">${list.length ? `<div class="tw"><table class="stack"><thead><tr><th>Kapal</th><th>Start onboard</th><th>Start location</th><th>Petugas bulan ini</th><th><span class="sr">Aksi</span></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>` : `<p class="empty">${KAPAL.length ? 'Tidak ada kapal yang cocok dengan pencarian.' : 'Belum ada kapal. Tambahkan kapal pertama.'}</p>`}</div>
<p class="note">${CLOUD ? '' : 'Prototipe: data kapal tersimpan di perangkat ini. '}Menghapus kapal tidak menghapus laporan lamanya.</p>`,
  };
}
// Lembar tambah / ubah kapal. v = isian terakhir (saat ada kesalahan), supaya ketikan tidak hilang.
function kapalSheet(id, err = '', v = null) {
  const k = KAPAL.find(x => x.id === id), d = v || k || {}, m = $('#menu');
  // Jam start onboard: isian terakhir, atau jam yang tersimpan (kosong untuk data lama yang hanya bertanggal).
  const jamLama = jamOnb(k) ? jamIsi(jamOnb(k)) : '', jam = v ? v.jamJaga || '' : jamLama;
  // Rute: daftar pelabuhan berurutan, boleh lebih dari 2. Selalu ada minimal 2 baris isian.
  const rute = [...(d.rute || [])]; while (rute.length < 2) rute.push('');
  const stop = (p, i) => `<li><span class="kr-n">${i + 1}</span><input name="rute" id="k-rute-${i}" value="${esc(p)}" list="dl-pel" autocomplete="off" placeholder="${i === 0 ? 'Pelabuhan asal' : i === rute.length - 1 ? 'Pelabuhan tujuan' : 'Pelabuhan singgah'}" aria-label="Pelabuhan ke-${i + 1}">${rute.length > 2 ? `<button type="button" class="kr-x" data-act="kapalRuteDel" data-i="${i}" aria-label="Hapus pelabuhan ke-${i + 1}">${ic('x', 18)}</button>` : ''}</li>`;
  const f = (key, label, o = {}) => `<div class="fld"><label class="lbl" for="k-${key}">${label}${o.req ? ' <b class="req">*</b>' : ''}</label><input id="k-${key}" name="${key}" value="${esc(d[key] || '')}" autocomplete="off"${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}${o.list ? ` list="${o.list}"` : ''}${o.im ? ` inputmode="${o.im}"${o.im === 'numeric' ? ' maxlength="7"' : ''}` : ''}></div>`;
  m.innerHTML = `<div class="grab"></div><form class="kform" data-form="kapal" data-id="${k ? k.id : ''}" novalidate>
<div class="sheet-h"><b>${k ? 'Ubah data kapal' : 'Tambah kapal'}</b><small>${k ? esc(k.nama) : 'Kapal baru langsung muncul di dashboard dan penugasan.'}</small></div>
${err ? `<p class="pw-err" role="alert">${ic('alert', 16)}${esc(err)}</p>` : ''}
${f('nama', 'Nama kapal', { req: 1, ph: 'Contoh: MT Arunika' })}${f('jenis', 'Jenis kapal', { req: 1, ph: 'Pilih atau ketik jenis', list: 'dl-jenis' })}${dl('dl-jenis', JENIS_KAPAL)}
${offAt(k) ? `<p class="callout">${k.offStatus === 'setuju' ? `Kapal ini offboard ${esc(tglJam(offAt(k)))}. Bila dijaga lagi, isi tanggal dan jam onboard yang baru: masa jaga baru dimulai, yang lama tetap tersimpan.` : `Kapal ini offboard ${esc(tglJam(offAt(k)))}. Exit clearance-nya belum disetujui, jadi masa jaga baru belum bisa dimulai.`}</p>` : ''}
${k?.masaLalu?.length ? `<small class="note-s">Dijaga sebelumnya: ${esc(masaLaluTeks(k))}</small>` : ''}
<div class="grid2"><div class="fld"><label class="lbl" for="k-mulaiJaga">Start onboard</label><input id="k-mulaiJaga" name="mulaiJaga" type="date" value="${esc(d.mulaiJaga || '')}" max="${ymd(new Date())}"><small>${k?.mulaiJaga && k.mulaiJagaOleh && d.mulaiJaga === k.mulaiJaga && jam === jamLama ? `${esc(onbOleh(k))}. ` : ''}Tanggal kapal mulai dijaga. Kosong = Belum onboard.</small></div>
<div class="fld"><label class="lbl" for="k-jamJaga">Jam onboard</label><input id="k-jamJaga" name="jamJaga" type="time" value="${esc(jam)}"><small>Wajib bila tanggal diisi. Shift yang sedang berjalan pada jam ini = Toleransi onboard (tidak wajib lapor); shift sesudahnya wajib.</small></div></div>
<div class="fld"><label class="lbl" for="k-lokasiJaga">Start location</label><input id="k-lokasiJaga" name="lokasiJaga" value="${esc(d.lokasiJaga || '')}" list="dl-pel" autocomplete="off" placeholder="Pilih atau ketik lokasi"><small>Tempat kapal mulai dijaga</small></div>
<div class="grid2">${f('imo', 'Nomor IMO', { ph: '7 angka', im: 'numeric' })}${f('callsign', 'Call sign', { ph: 'Contoh: PNAB' })}</div>
<div class="grid2">${f('muatan', 'Jenis muatan', { ph: 'Pilih atau ketik', list: 'dl-muatan' })}${f('kapasitasKl', 'Kapasitas muatan (KL)', { ph: 'Contoh: 30000', im: 'decimal' })}</div>${dl('dl-muatan', MUATAN)}
<small class="note-s kmuat">${k?.muatanOleh ? `Diisi petugas ${esc(k.muatanOleh)}${k.muatanAt ? ` pada ${tgl(k.muatanAt)} ${hm(k.muatanAt)}` : ''}. ` : ''}Petugas mengisi jenis dan kapasitas muatan di langkah Kondisi patroli; isian petugas menggantikan isian di sini.</small>
<div class="fld"><span class="lbl" id="k-rute-l">Rute</span><ol class="krute" aria-labelledby="k-rute-l">${rute.map(stop).join('')}</ol>${dl('dl-pel', PELABUHAN)}
<button type="button" class="btn sm ghost kr-add" data-act="kapalRuteAdd">${ic('plus', 18)} Tambah pelabuhan</button><small>Urutkan dari pelabuhan asal sampai tujuan. Boleh lebih dari 2 pelabuhan.</small></div>
<div class="row-btns"><button type="button" class="btn ghost" data-act="closeMenu">Batal</button><button type="submit" class="btn primary grow">${ic('check', 18)} ${k ? 'Simpan perubahan' : 'Tambah kapal'}</button></div></form>`;
  if (!m.open) m.showModal();
}
const rapi = x => x.trim().replace(/\s+/g, ' ');
// Baca isian formulir kapal (baris rute kosong tetap ikut, supaya bisa ditampilkan ulang).
const bacaKapal = form => {
  const get = n => rapi(form.elements[n].value);
  return { nama: get('nama'), jenis: get('jenis'), muatan: get('muatan'), kapasitasKl: get('kapasitasKl').replace(/[.\s]/g, '').replace(',', '.'), mulaiJaga: form.elements.mulaiJaga.value, jamJaga: form.elements.jamJaga.value.slice(0, 5), lokasiJaga: get('lokasiJaga'), imo: get('imo'), callsign: get('callsign').toUpperCase(), rute: [...form.querySelectorAll('[name=rute]')].map(i => rapi(i.value)) };
};
// Tambah / kurangi baris rute tanpa menghilangkan isian lain.
function ubahRute(fn) { const form = $('.kform'); if (!form) return; const v = bacaKapal(form); fn(v.rute); kapalSheet(form.dataset.id, '', v); }
function simpanKapalForm(form) {
  const id = form.dataset.id, v = bacaKapal(form), isi = v.rute.filter(Boolean);
  const dobel = v.rute.findIndex((x, i) => x && x.toLowerCase() === v.rute.slice(0, i).filter(Boolean).pop()?.toLowerCase());
  const lain = KAPAL.filter(k => k.id !== id), k = KAPAL.find(x => x.id === id);
  // Start onboard = tanggal + jam. Jam boleh kosong hanya untuk data lama (tanggal tidak diubah dan memang belum ada jamnya).
  const jamLama = jamOnb(k) ? jamIsi(jamOnb(k)) : '', tglSama = (k?.mulaiJaga || '') === v.mulaiJaga;
  const at = /^\d{4}-\d{2}-\d{2}$/.test(v.mulaiJaga) && /^\d{2}:\d{2}$/.test(v.jamJaga) ? new Date(`${v.mulaiJaga}T${v.jamJaga}`) : null;
  // Kapal yang sudah offboard: tanggal onboard setelah offboard = masa jaga baru (hanya bila exit clearance sudah disetujui).
  const off = offAt(k), lalu = (k?.masaLalu || []).map(offAt).pop(), jagaUbah = !tglSama || (!!v.mulaiJaga && v.jamJaga !== jamLama), baru = !!off && jagaUbah && at > off;
  const err = v.nama.length < 3 ? ['nama', 'Nama kapal minimal 3 huruf.']
    : lain.some(k => k.nama.toLowerCase() === v.nama.toLowerCase()) ? ['nama', `Kapal bernama ${v.nama} sudah ada.`]
    : !v.jenis ? ['jenis', 'Jenis kapal belum diisi.']
    : v.mulaiJaga && !/^\d{4}-\d{2}-\d{2}$/.test(v.mulaiJaga) ? ['mulaiJaga', 'Tanggal start onboard belum lengkap.']
    : v.mulaiJaga > ymd(new Date()) ? ['mulaiJaga', 'Tanggal start onboard tidak boleh setelah hari ini.']
    : v.mulaiJaga && !v.jamJaga && !(tglSama && !jamLama) ? ['jamJaga', 'Jam start onboard belum diisi.']
    : v.mulaiJaga && v.jamJaga && (!at || isNaN(at)) ? ['jamJaga', 'Jam start onboard belum lengkap.']
    : at && at > new Date(Date.now() + 5 * 60000) ? ['jamJaga', 'Jam start onboard tidak boleh setelah sekarang.']
    : off && !v.mulaiJaga ? ['mulaiJaga', 'Kapal ini sudah offboard, jadi start onboard tidak bisa dikosongkan.']
    : baru && k.offStatus !== 'setuju' ? ['mulaiJaga', 'Exit clearance kapal ini belum disetujui. Setujui dulu di halaman Boarding, tab Offboarding, sebelum memulai masa jaga baru.']
    : lalu && at && at <= lalu ? ['mulaiJaga', `Start onboard harus setelah offboard sebelumnya (${tglJam(lalu)}).`]
    : v.kapasitasKl && !(/^\d+(\.\d+)?$/.test(v.kapasitasKl) && +v.kapasitasKl > 0) ? ['kapasitasKl', 'Kapasitas muatan harus angka KL, mis. 30000.']
    : v.imo && !/^\d{7}$/.test(v.imo) ? ['imo', 'Nomor IMO harus 7 angka.']
    : v.imo && lain.some(k => k.imo === v.imo) ? ['imo', `Nomor IMO ${v.imo} sudah dipakai kapal lain.`]
    : isi.length === 1 ? [`rute-${v.rute.findIndex(x => !x)}`, 'Rute minimal 2 pelabuhan: asal dan tujuan.']
    : dobel > -1 ? [`rute-${dobel}`, 'Dua pelabuhan berurutan tidak boleh sama.']
    : null;
  if (err) { kapalSheet(id, err[1], v); return $(`#k-${err[0]}`)?.focus(); }
  v.rute = isi;
  const nid = k ? k.id : 'k' + Date.now().toString(36);
  // Start onboard (tanggal atau jam) yang diubah supervisor: jam diganti isian supervisor, nama petugas pencatat dihapus,
  // dan kapal ini ditandai supaya start onboard-nya ikut dikirim ke server (lihat dorong).
  const ubahTgl = jagaUbah, ubahLok = (k?.lokasiJaga || '') !== v.lokasiJaga;
  // Muatan diubah supervisor (dicek sebelum isian disalin ke kapal): dikirim ke server lewat kirimMuatanKapal, keterangan
  // "diisi petugas" dihapus.
  const ubahMuat = (k?.muatan || '') !== v.muatan || String(k?.kapasitasKl ?? '') !== String(v.kapasitasKl);
  Reflect.deleteProperty(v, 'jamJaga');
  if (baru) tutupMasa(k);
  if (k && ubahTgl) { Reflect.deleteProperty(k, 'mulaiJagaAt'); Reflect.deleteProperty(k, 'mulaiJagaOleh'); }
  if (ubahTgl && at) v.mulaiJagaAt = at.toISOString();
  if (!v.mulaiJaga) Reflect.deleteProperty(v, 'mulaiJaga');
  if (!v.lokasiJaga) Reflect.deleteProperty(v, 'lokasiJaga');
  if (k) { ['bendera', 'mulaiJaga', 'lokasiJaga'].forEach(p => Reflect.deleteProperty(k, p)); Object.assign(k, v); } else KAPAL.push({ id: nid, ...v });
  if (k && ubahMuat) { Reflect.deleteProperty(k, 'muatanOleh'); Reflect.deleteProperty(k, 'muatanAt'); }
  if (CLOUD && ubahMuat) { const u = LS.get('kapalUbahMuatan', {}); u[nid] = 1; LS.set('kapalUbahMuatan', u); }
  if (CLOUD && (ubahTgl || ubahLok)) { const u = LS.get('kapalUbahJaga', {}); u[nid] = { tgl: !!(u[nid]?.tgl || ubahTgl), lok: !!(u[nid]?.lok || ubahLok) }; LS.set('kapalUbahJaga', u); }
  simpanKapal(); $('#menu').close(); render(); toast(k ? `Data ${v.nama} disimpan` : `${v.nama} ditambahkan`);
}
function hapusKapal(id) {
  const k = KAPAL.find(x => x.id === id); if (!k) return;
  if (KAPAL.length === 1) return toast('Minimal harus ada satu kapal.');
  const cur = bulanKey(), n = (tugasBulan(cur)[id] || []).length, r = kapalLapor(id);
  if (!confirm(`Hapus ${k.nama} dari daftar kapal?${n ? `\n\n${n} petugas yang ditugaskan di kapal ini jadi off duty.` : ''}${r ? `\n\n${r} laporan lama kapal ini tetap tersimpan.` : ''}`)) return;
  // Bulan berjalan dan bulan depan: petugas di kapal ini jadi off duty. Bulan lalu tidak diubah.
  const all = LS.get('tugas', {}); all[cur] = structuredClone(tugasBulan(cur));
  Object.keys(all).forEach(m => { if (m >= cur) delete all[m][id]; });
  LS.set('tugas', all);
  KAPAL.splice(KAPAL.indexOf(k), 1); simpanKapal(); render(); toast(`${k.nama} dihapus`);
}

/* ---------- Tampilan: data petugas (supervisor) ---------- */
// Kolom mengikuti daftar personel pengawalan: nama, pangkat, NRP, no HP, tempat/tgl lahir, no KTP, ukuran wearpack dan sepatu,
// satuan, dan kapal (penugasan bulan berjalan). NRP disimpan di field nip dan dipakai petugas untuk masuk.
let ptQ = '', ptErr = '';
const WEARPACK = ['S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
// No HP: 4 angka awal, lalu 3 atau 4 angka, lalu sisanya (0812 345 678, 0812 345 6789, 0812 3456 7890). Huruf o dibaca 0, +62 jadi 0.
const fmtHp = v => {
  const d = String(v || '').replace(/[oO]/g, '0').replace(/\D/g, '').replace(/^62/, '0').replace(/^8/, '08'), r = d.slice(4), k = r.length <= 7 ? 3 : 4;
  return [d.slice(0, 4), r.slice(0, k), r.slice(k)].filter(Boolean).join(' ');
};
const maskKtp = v => (v && v.length > 4 ? `${'•'.repeat(4)} ${v.slice(-4)}` : v || '');
function vPetugas() {
  const map = tugasBulan(bulanKey()), q = ptQ.trim().toLowerCase();
  const kid = p => KAPAL.find(k => (map[k.id] || []).includes(p.id))?.id;
  const list = PETUGAS.map((p, i) => ({ p, no: i + 1 })).filter(({ p }) => !q || [p.nama, p.nip, p.pangkat, p.satuan, shipName(kid(p))].some(v => (v || '').toLowerCase().includes(q)));
  const on = PETUGAS.filter(kid).length, none = '<span class="muted">–</span>', v = x => (x ? esc(x) : none);
  const row = ({ p, no }) => {
    const k = kid(p);
    return `<tr><td data-l="No" class="pt-no">${no}</td><td><b>${esc(p.nama)}</b></td><td data-l="Pangkat">${v(p.pangkat)}</td><td data-l="NRP" class="pt-num">${v(p.nip)}</td><td data-l="No HP" class="pt-num">${p.hp ? `<a href="tel:${esc(p.hp.replace(/\s/g, ''))}">${esc(p.hp)}</a>` : none}</td><td data-l="Tempat/tgl lahir">${v(p.ttl)}</td><td data-l="No KTP" class="pt-num" title="${p.ktpCek ? 'Dari Excel berupa angka: digit terakhir mungkin salah. Periksa lewat Ubah.' : 'Nomor lengkap ada di formulir Ubah'}">${p.ktp ? `${esc(maskKtp(p.ktp))}${p.ktpCek ? ' <span class="tbad">⚠</span>' : ''}` : none}</td><td data-l="Wearpack">${v(p.wearpack)}</td><td data-l="Sepatu">${v(p.sepatu)}</td><td data-l="Satuan">${v(p.satuan)}</td><td data-l="Kapal">${k ? esc(shipName(k)) : '<span class="pill">Off duty</span>'}</td>
<td class="kp-act"><button type="button" class="btn sm ghost" data-act="ptEdit" data-id="${p.id}" aria-label="Ubah ${esc(p.nama)}" title="Ubah">${ic('edit', 18)}<span class="pt-bl">Ubah</span></button></td></tr>`;
  };
  return {
    wide: true, cls: 'dash pg', title: 'Data petugas', sub: 'Supervisor', right: supRight('petugas'),
    body: `<section class="pg-h"><div><p class="eyebrow">${ic('user', 16)} Personel</p><h1>Data petugas</h1><p>Daftar personel pengawalan kapal. NRP di sini dipakai petugas untuk masuk aplikasi; kapal mengikuti penugasan bulan ini.</p></div>
<div class="pt-acts"><button type="button" class="btn ghost onband" data-act="ptImp">${ic('up', 20)} Impor Excel</button><button type="button" class="btn primary kp-add" data-act="ptAdd">${ic('plus', 20)} Tambah petugas</button></div></section>
<div class="pg-bar"><p><span><b>${PETUGAS.length}</b> petugas</span><span><b>${on}</b> bertugas bulan ini</span><span><b>${PETUGAS.length - on}</b> off duty</span></p>
<div class="pg-tools"><label class="pg-q">${ic('search', 18)}<input id="ptq" type="search" placeholder="Cari nama, NRP, atau kapal" value="${esc(ptQ)}" aria-label="Cari petugas" autocomplete="off"></label></div></div>
<div class="kp-list">${list.length ? `<div class="tw"><table class="stack pt-t"><thead><tr><th>No</th><th>Nama</th><th>Pangkat</th><th>NRP</th><th>No HP</th><th>Tempat/tgl lahir</th><th>No KTP</th><th>Wearpack</th><th>Sepatu</th><th>Satuan</th><th>Kapal</th><th><span class="sr">Aksi</span></th></tr></thead><tbody>${list.map(row).join('')}</tbody></table></div>` : `<p class="empty">${PETUGAS.length ? 'Tidak ada petugas yang cocok dengan pencarian.' : 'Belum ada petugas. Tambahkan satu per satu atau impor dari Excel.'}</p>`}</div>
<p class="note">Impor Excel membaca kolom NO, NAMA, PANGKAT, NRP, NO HP, TEMPAT/TGL LAHIR, NO KTP, UKURAN WEARPACK, UKURAN SEPATU, SATUAN, dan KAPAL; kolom lain (mis. RUTE) dilewati. ${CLOUD ? 'No KTP, HP, dan NRP hanya bisa dibuka akun supervisor; HP petugas hanya menerima nama dan pangkat.' : 'Prototipe: data petugas, termasuk No KTP dan HP, tersimpan di perangkat ini saja.'}</p>`,
  };
}
// Lembar tambah / ubah petugas. v = isian terakhir saat ada kesalahan.
function petugasSheet(id, err = '', v = null) {
  const p = PETUGAS.find(x => x.id === id), d = v || (p ? { ...p, kapal: kapalOf(p.id) || '' } : {}), m = $('#menu');
  const f = (key, label, o = {}) => `<div class="fld"><label class="lbl" for="pt-${key}">${label}${o.req ? ' <b class="req">*</b>' : ''}</label><input id="pt-${key}" name="${key}" value="${esc(d[key] || '')}" autocomplete="off"${o.ph ? ` placeholder="${esc(o.ph)}"` : ''}${o.list ? ` list="${o.list}"` : ''}${o.im ? ` inputmode="${o.im}"` : ''}${o.max ? ` maxlength="${o.max}"` : ''}></div>`;
  const satuan = [...new Set(PETUGAS.map(x => x.satuan).filter(Boolean))].sort(), pangkat = [...new Set(PETUGAS.map(x => x.pangkat).filter(Boolean))].sort();
  m.innerHTML = `<div class="grab"></div><form class="kform" data-form="pt" data-id="${p ? p.id : ''}" novalidate>
<div class="sheet-h"><b>${p ? 'Ubah data petugas' : 'Tambah petugas'}</b><small>${p ? esc(p.nama) : 'Petugas baru bisa langsung ditugaskan ke kapal.'}</small></div>
${err ? `<p class="pw-err" role="alert">${ic('alert', 16)}${esc(err)}</p>` : ''}
${f('nama', 'Nama lengkap', { req: 1, ph: 'Contoh: Fajar Nugroho' })}
<div class="grid2">${f('pangkat', 'Pangkat', { ph: 'Contoh: Kopka Mar', list: 'dl-pangkat' })}${f('nip', 'NRP', { req: 1, ph: 'Nomor registrasi', im: 'numeric' })}</div>${dl('dl-pangkat', pangkat)}
<div class="grid2">${f('hp', 'No HP', { ph: '0813 1234 5678', im: 'tel' })}${f('ktp', 'No KTP', { ph: '16 angka', im: 'numeric', max: 16 })}</div>
${f('ttl', 'Tempat/tgl lahir', { ph: 'Contoh: Surabaya, 19 Mei 1974' })}
<div class="grid2">${f('wearpack', 'Ukuran wearpack', { ph: 'S, M, L, XL…', list: 'dl-wp' })}${f('sepatu', 'Ukuran sepatu', { ph: 'Contoh: 42', im: 'numeric', max: 2 })}</div>${dl('dl-wp', WEARPACK)}
${f('satuan', 'Satuan', { ph: 'Contoh: Brigif 1 Mar', list: 'dl-satuan' })}${dl('dl-satuan', satuan)}
<div class="fld"><label class="lbl" for="pt-kapal">Kapal bulan ini</label><select id="pt-kapal" name="kapal"><option value="">Off duty</option>${KAPAL.map(k => `<option value="${k.id}"${k.id === d.kapal ? ' selected' : ''}>${esc(k.nama)}</option>`).join('')}</select><small>Bulan lain diatur di halaman Penugasan petugas.</small></div>
<div class="row-btns"><button type="button" class="btn ghost" data-act="closeMenu">Batal</button><button type="submit" class="btn primary grow">${ic('check', 18)} ${p ? 'Simpan perubahan' : 'Tambah petugas'}</button></div>
${p ? `<button type="button" class="btn ghost danger pt-del" data-act="ptDel" data-id="${p.id}">${ic('trash', 18)} Hapus petugas ini</button>` : ''}</form>`;
  if (!m.open) m.showModal();
}
function simpanPtForm(form) {
  const id = form.dataset.id, get = n => rapi(form.elements[n].value);
  const v = { nama: get('nama'), pangkat: get('pangkat'), nip: get('nip').toUpperCase(), hp: fmtHp(get('hp')), ktp: get('ktp').replace(/\D/g, ''), ttl: get('ttl'), wearpack: get('wearpack').toUpperCase(), sepatu: get('sepatu'), satuan: get('satuan'), kapal: form.elements.kapal.value };
  const lain = PETUGAS.filter(x => x.id !== id);
  const err = v.nama.length < 3 ? ['nama', 'Nama petugas minimal 3 huruf.']
    : !normNrp(v.nip) ? ['nip', 'NRP belum diisi. NRP dipakai petugas untuk masuk aplikasi.']
    : lain.some(x => normNrp(x.nip) === normNrp(v.nip)) ? ['nip', `NRP ${v.nip} sudah dipakai ${lain.find(x => normNrp(x.nip) === normNrp(v.nip)).nama}.`]
    : v.hp && !/^0\d{8,13}$/.test(v.hp.replace(/\s/g, '')) ? ['hp', 'No HP tidak valid. Contoh: 0813 1234 5678.']
    : v.ktp && v.ktp.length !== 16 ? ['ktp', `No KTP harus 16 angka (sekarang ${v.ktp.length}).`]
    : v.sepatu && !/^\d{2}$/.test(v.sepatu) ? ['sepatu', 'Ukuran sepatu berupa angka, contoh 42.']
    : null;
  if (err) { petugasSheet(id, err[1], v); return $(`#pt-${err[0]}`)?.focus(); }
  const { kapal: kid, ...data } = v, p = PETUGAS.find(x => x.id === id);
  if (p) { Object.assign(p, data); delete p.ktpCek; } else PETUGAS.push({ id: 'n' + Date.now().toString(36), ...data });
  const x = p || PETUGAS[PETUGAS.length - 1];
  if ((kapalOf(x.id) || '') !== kid) aturTugas(bulanKey(), x.id, kid || null);
  if (me?.id === x.id) me = asMe(x);
  simpanPetugas(); $('#menu').close(); render(); toast(p ? `Data ${v.nama} disimpan` : `${v.nama} ditambahkan`);
}
function hapusPetugas(id) {
  const p = PETUGAS.find(x => x.id === id); if (!p) return;
  const k = kapalOf(id);
  if (!confirm(`Hapus ${p.nama} (NRP ${p.nip || '–'}) dari data petugas?${k ? `\n\nPetugas ini sedang ditugaskan di ${shipName(k)}.` : ''}\n\nLaporan lama yang dibuatnya tetap tersimpan.`)) return;
  const cur = bulanKey(), all = LS.get('tugas', {}); all[cur] = structuredClone(tugasBulan(cur));
  Object.keys(all).forEach(m => { if (m >= cur) Object.keys(all[m]).forEach(kid => { all[m][kid] = all[m][kid].filter(x => x !== id); }); });
  LS.set('tugas', all);
  PETUGAS.splice(PETUGAS.indexOf(p), 1); simpanPetugas(); if ($('#menu').open) $('#menu').close();
  if (me?.id === id) { me = null; LS.del('petugas'); }
  render(); toast(`${p.nama} dihapus`);
}

/* ---------- Impor Excel (.xlsx) tanpa library ---------- */
// .xlsx = arsip zip berisi XML. Dibaca dengan DecompressionStream bawaan browser; sel gabungan (merge) diisi nilai sel kirinya.
async function bacaXlsx(file) {
  const buf = new Uint8Array(await file.arrayBuffer()), dv = new DataView(buf.buffer), td = new TextDecoder();
  let e = buf.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error('Bukan berkas .xlsx');
  const files = {}; let o = dv.getUint32(e + 16, true);
  for (let i = 0, n = dv.getUint16(e + 10, true); i < n; i++) {
    const nl = dv.getUint16(o + 28, true), el = dv.getUint16(o + 30, true), cl = dv.getUint16(o + 32, true);
    files[td.decode(buf.subarray(o + 46, o + 46 + nl))] = { method: dv.getUint16(o + 10, true), size: dv.getUint32(o + 20, true), off: dv.getUint32(o + 42, true) };
    o += 46 + nl + el + cl;
  }
  const xml = async name => {
    const f = files[name]; if (!f) return null;
    const start = f.off + 30 + dv.getUint16(f.off + 26, true) + dv.getUint16(f.off + 28, true), data = buf.subarray(start, start + f.size);
    const txt = f.method === 0 ? td.decode(data) : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
    return new DOMParser().parseFromString(txt, 'application/xml');
  };
  const teks = el => [...el.getElementsByTagName('t')].filter(t => t.parentNode.nodeName !== 'rPh').map(t => t.textContent).join('');
  const ss = [...((await xml('xl/sharedStrings.xml'))?.getElementsByTagName('si') || [])].map(teks);
  const wb = await xml('xl/workbook.xml'), rels = await xml('xl/_rels/workbook.xml.rels');
  const target = rid => { const t = [...rels.getElementsByTagName('Relationship')].find(r => r.getAttribute('Id') === rid)?.getAttribute('Target') || ''; return t.startsWith('/') ? t.slice(1) : 'xl/' + t; };
  const kol = ref => [...ref.replace(/\d+/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const sheets = [];
  for (const sh of wb.getElementsByTagName('sheet')) {
    const doc = await xml(target(sh.getAttribute('r:id'))); if (!doc) continue;
    const rows = [];
    for (const c of doc.getElementsByTagName('c')) {
      const ref = c.getAttribute('r'), r = +ref.replace(/\D/g, '') - 1, t = c.getAttribute('t'), vEl = c.getElementsByTagName('v')[0];
      let v = t === 'inlineStr' ? teks(c) : vEl ? vEl.textContent : '', num = false;
      if (t === 's') v = ss[+v] ?? '';
      else if (!t || t === 'n') { num = v !== ''; if (/e/i.test(v)) v = BigInt(Math.round(Number(v))).toString(); }
      (rows[r] ||= [])[kol(ref)] = { v: String(v).trim(), num };
    }
    for (const mc of doc.getElementsByTagName('mergeCell')) {
      const [a, b = a] = mc.getAttribute('ref').split(':'), r1 = +a.replace(/\D/g, '') - 1, r2 = +b.replace(/\D/g, '') - 1, c1 = kol(a), c2 = kol(b), src = rows[r1]?.[c1];
      if (src) for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (r !== r1 || c !== c1) (rows[r] ||= [])[c] = src;
    }
    sheets.push({ nama: sh.getAttribute('name'), rows: [...rows].map(r => [...(r || [])].map(x => x || { v: '', num: false })) });
  }
  return sheets;
}
// Cari lembar yang punya baris judul NAMA + NRP, lalu ambil baris-baris personelnya.
const KOLOM = [['nama', h => h === 'NAMA'], ['pangkat', h => h.includes('PANGKAT')], ['nip', h => h.includes('NRP')], ['hp', h => h.includes('HP')], ['ttl', h => h.includes('LAHIR')], ['ktp', h => h.includes('KTP')], ['wearpack', h => h.includes('WEARPACK')], ['sepatu', h => h.includes('SEPATU')], ['satuan', h => h.includes('SATUAN')], ['kapal', h => h.includes('KAPAL')]];
function bacaPersonel(sheets) {
  for (const sh of sheets) {
    const hi = sh.rows.findIndex(r => r.some(c => c.v.toUpperCase() === 'NAMA') && r.some(c => c.v.toUpperCase().includes('NRP'))); if (hi < 0) continue;
    const head = sh.rows[hi].map(c => c.v.toUpperCase().replace(/\s+/g, ' ')), col = {};
    KOLOM.forEach(([k, fn]) => { const i = head.findIndex(fn); if (i > -1) col[k] = i; });
    const out = [], lewat = []; let ktpAngka = 0;
    sh.rows.slice(hi + 1).forEach((r, i) => {
      const g = k => (col[k] === undefined ? '' : rapi(r[col[k]]?.v || ''));
      const x = { nama: g('nama'), pangkat: g('pangkat'), nip: g('nip').toUpperCase(), hp: fmtHp(g('hp')), ttl: g('ttl'), ktp: g('ktp').replace(/\D/g, ''), wearpack: g('wearpack').toUpperCase(), sepatu: g('sepatu'), satuan: g('satuan'), kapalNama: g('kapal') };
      if (!/[a-z]/i.test(x.nama)) return; // baris kosong / nomor kolom
      if (!normNrp(x.nip)) return lewat.push(`Baris ${hi + i + 2}: ${x.nama} (NRP kosong)`);
      if (out.some(y => normNrp(y.nip) === normNrp(x.nip))) return lewat.push(`Baris ${hi + i + 2}: ${x.nama} (NRP ${x.nip} dobel)`);
      if (x.ktp && r[col.ktp]?.num) { ktpAngka++; x.ktpCek = 1; }
      out.push(x);
    });
    return { sheet: sh.nama, list: out, lewat, ktpAngka };
  }
  return null;
}
let impor = null; // hasil baca berkas, menunggu konfirmasi supervisor
function imporSheet() {
  const x = impor, m = $('#menu'), cari = nm => KAPAL.find(k => k.nama.toLowerCase() === nm.toLowerCase());
  const lama = x.list.filter(y => PETUGAS.some(p => normNrp(p.nip) === normNrp(y.nip))).length;
  const kapalFile = [...new Set(x.list.map(y => y.kapalNama).filter(Boolean))], baru = kapalFile.filter(nm => !cari(nm));
  const luar = KAPAL.filter(k => !kapalFile.some(nm => nm.toLowerCase() === k.nama.toLowerCase()));
  const opt = (v, t, d) => `<button type="button" class="opt" data-act="impMode" data-m="${v}" aria-pressed="${x.mode === v}"><i></i><span><b>${t}</b><small>${d}</small></span></button>`;
  m.innerHTML = `<div class="grab"></div><div class="sheet-h"><b>Impor data petugas</b><small>${esc(x.file)} ∙ lembar ${esc(x.sheet)}</small></div>
<ul class="imp"><li><b>${x.list.length}</b> petugas terbaca${lama ? ` (${lama} NRP sudah ada)` : ''}</li><li><b>${kapalFile.length}</b> kapal${baru.length ? `, <b>${baru.length}</b> belum ada di Data kapal dan akan ditambahkan` : ''}</li></ul>
${x.lewat.length ? `<div class="callout warn"><b>${x.lewat.length} baris dilewati</b><ul>${x.lewat.slice(0, 6).map(l => `<li>${esc(l)}</li>`).join('')}</ul></div>` : ''}
${x.ktpAngka ? `<div class="callout warn">${x.ktpAngka} No KTP di Excel tersimpan sebagai angka, bukan teks. Excel hanya menyimpan 15 digit angka, jadi digit terakhirnya bisa berubah jadi 0. Periksa lagi No KTP petugas yang bertanda ⚠ setelah impor.</div>` : ''}
<div class="opts2">${opt('ganti', 'Ganti semua data petugas', `Daftar petugas jadi persis isi file (${PETUGAS.length} petugas sekarang diganti). Penugasan bulan ini mengikuti kolom KAPAL.`)}${opt('gabung', 'Tambahkan dan perbarui', 'Petugas dengan NRP sama diperbarui, yang baru ditambahkan, yang lain tetap.')}</div>
${luar.length ? `<button type="button" class="check" data-act="impKapal" aria-pressed="${!!x.hapusKapal}"><i>${ic('check', 14)}</i><span>Hapus ${luar.length} kapal yang tidak ada di file<small class="muted"> (${esc(luar.slice(0, 3).map(k => k.nama).join(', '))}${luar.length > 3 ? ', …' : ''})</small></span></button>` : ''}
<div class="row-btns"><button type="button" class="btn ghost" data-act="closeMenu">Batal</button><button type="button" class="btn primary grow" data-act="impGo"${x.list.length ? '' : ' disabled'}>${ic('check', 18)} Impor ${x.list.length} petugas</button></div>`;
  if (!m.open) m.showModal();
}
async function imporFile(file) {
  if (!file) return;
  if (!('DecompressionStream' in window)) return toast('Browser ini belum bisa membaca Excel. Perbarui browser.');
  try {
    const hasil = bacaPersonel(await bacaXlsx(file));
    if (!hasil) return toast('Kolom NAMA dan NRP tidak ditemukan di berkas ini.');
    impor = { ...hasil, file: file.name, mode: 'ganti', hapusKapal: false }; imporSheet();
  } catch { toast('Berkas tidak bisa dibaca. Pastikan formatnya .xlsx.'); }
}
function jalankanImpor() {
  const x = impor, cur = bulanKey(), all = LS.get('tugas', {});
  const kapalFile = [...new Set(x.list.map(y => y.kapalNama).filter(Boolean))];
  const cari = nm => KAPAL.find(k => k.nama.toLowerCase() === nm.toLowerCase());
  kapalFile.forEach(nm => { if (!cari(nm)) KAPAL.push({ id: 'k' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), nama: nm, jenis: 'Tanker', rute: [] }); });
  if (x.hapusKapal) KAPAL.filter(k => !kapalFile.some(nm => nm.toLowerCase() === k.nama.toLowerCase())).forEach(k => {
    KAPAL.splice(KAPAL.indexOf(k), 1); Object.keys(all).forEach(m => { if (m >= cur) delete all[m][k.id]; });
  });
  const rows = x.list.map(y => {
    const { kapalNama, ktpCek, ...d } = y, ada = PETUGAS.find(p => normNrp(p.nip) === normNrp(y.nip));
    const p = { ...(x.mode === 'gabung' && ada ? ada : {}), ...d, id: ada?.id || 'r' + normNrp(y.nip), kapal: kapalNama ? cari(kapalNama)?.id : undefined };
    if (ktpCek) p.ktpCek = 1; else delete p.ktpCek;
    return p;
  });
  if (x.mode === 'ganti') {
    PETUGAS.splice(0, PETUGAS.length, ...rows);
    // Penugasan bulan ini persis kolom KAPAL; susunan bulan depan yang sudah dibuat dibuang karena berisi petugas lama.
    all[cur] = Object.fromEntries(KAPAL.map(k => [k.id, rows.filter(p => p.kapal === k.id).map(p => p.id)]));
    Object.keys(all).forEach(m => { if (m > cur) delete all[m]; });
  } else {
    rows.forEach(p => { const i = PETUGAS.findIndex(q => q.id === p.id); if (i > -1) PETUGAS[i] = p; else PETUGAS.push(p); });
    all[cur] = structuredClone(tugasBulan(cur));
    rows.filter(p => p.kapal).forEach(p => { Object.keys(all[cur]).forEach(k => { all[cur][k] = all[cur][k].filter(id => id !== p.id); }); (all[cur][p.kapal] ||= []).push(p.id); });
  }
  LS.set('tugas', all); simpanKapal(); simpanPetugas();
  if (me && !PETUGAS.some(p => p.id === me.id)) { me = null; LS.del('petugas'); }
  const n = rows.length; impor = null; $('#menu').close(); ptQ = ''; render(); toast(`${n} petugas diimpor`);
}

/* ---------- Tampilan: checkpoint patroli (supervisor) ---------- */
const KOND = { '': 'Selalu', s: 'Hanya saat sandar', m: 'Hanya shift malam' };
function vCheckpoint() {
  const nb = TITIK.reduce((n, T) => n + T.items.length, 0);
  const card = (T, i) => `<article class="cp"><div class="cp-h"><span class="cp-n">${i + 1}</span><div class="cp-t"><b>${esc(T.nama)}</b>${T.isps ? `<small>${esc(T.isps)}</small>` : ''}</div>${T.cctv ? '<span class="pill">CCTV</span>' : ''}</div>
<ol class="cp-items">${T.items.map(([, l, c]) => `<li><span>${esc(l)}</span>${c ? `<i class="cp-tag">${KOND[c]}</i>` : ''}</li>`).join('')}</ol>
<div class="cp-act"><span class="cp-mv"><button type="button" class="ib" data-act="cpMove" data-i="${i}" data-d="-1"${i ? '' : ' disabled'} aria-label="Naikkan urutan ${esc(T.nama)}">${ic('up', 20)}</button><button type="button" class="ib" data-act="cpMove" data-i="${i}" data-d="1"${i < NT() - 1 ? '' : ' disabled'} aria-label="Turunkan urutan ${esc(T.nama)}"><span class="flip">${ic('up', 20)}</span></button></span>
<button type="button" class="btn sm ghost" data-act="cpEdit" data-k="${T.key}">${ic('edit', 18)} Ubah</button><button type="button" class="btn sm ghost danger" data-act="cpDel" data-k="${T.key}">${ic('trash', 18)} Hapus</button></div></article>`;
  return {
    wide: true, cls: 'dash pg', title: 'Checkpoint', sub: 'Supervisor', right: supRight('checkpoint'),
    body: `<section class="pg-h"><div><p class="eyebrow">${ic('pin', 16)} Patroli rutin</p><h1>Checkpoint patroli</h1><p>Atur titik yang diperiksa petugas saat patroli rutin beserta daftar periksanya. Urutan di sini sama dengan urutan di aplikasi petugas.</p></div>
<button type="button" class="btn primary kp-add" data-act="cpAdd">${ic('plus', 20)} Tambah checkpoint</button></section>
<div class="cp-map">${shipSVG({}, null, {})}</div>
<div class="pg-bar"><p><span><b>${NT()}</b> checkpoint</span><span><b>${nb}</b> butir periksa</span></p></div>
<div class="cp-list">${TITIK.map(card).join('')}</div>
<p class="note">${CLOUD ? '' : 'Prototipe: checkpoint tersimpan di perangkat ini. '}Laporan yang sudah dikirim tetap memakai daftar periksa saat laporan itu dibuat.</p>`,
  };
}
// Lembar tambah / ubah checkpoint. v = isian terakhir (saat ada kesalahan / tambah butir), supaya ketikan tidak hilang.
function cpSheet(key, err = '', v = null) {
  const T = TITIK.find(x => x.key === key), m = $('#menu');
  const d = v || (T ? { nama: T.nama, isps: T.isps || '', cctv: !!T.cctv, pos: T.pos || null, items: T.items.map(([k, l, c]) => [k, l, c || '']) } : { nama: '', isps: '', cctv: false, pos: null, items: [['', '', '']] });
  const lain = TITIK.filter(x => x.key !== key).map(x => { const [px, py, ly] = x.pos || [180, 80, 56]; return `<g class="cp-o"><circle cx="${px}" cy="${py}" r="7"/><text x="${px}" y="${ly}">${esc(x.nama)}</text></g>`; }).join('');
  const [x, y, ly] = d.pos || [];
  const me1 = d.pos ? `<g class="cp-me"><circle class="ring" cx="${x}" cy="${y}" r="14"/><circle cx="${x}" cy="${y}" r="9.5"/><text x="${x}" y="${ly}">${esc(d.nama || 'Checkpoint baru')}</text></g>` : '';
  const row = ([k, l, c], i, a) => `<li data-k="${esc(k)}"><span class="kr-n">${i + 1}</span><div class="cp-ef"><input name="butir" id="cp-b-${i}" value="${esc(l)}" autocomplete="off" placeholder="Contoh: Pintu tertutup dan terkunci" aria-label="Butir periksa ke-${i + 1}"><select name="kond" aria-label="Kapan butir ke-${i + 1} diperiksa">${Object.entries(KOND).map(([kv, kl]) => `<option value="${kv}"${kv === c ? ' selected' : ''}>${kl}</option>`).join('')}</select><span class="cp-eb"><button type="button" class="kr-x" data-act="cpItemMove" data-i="${i}" data-d="-1"${i ? '' : ' disabled'} aria-label="Naikkan butir ke-${i + 1}">${ic('up', 18)}</button><button type="button" class="kr-x" data-act="cpItemDel" data-i="${i}"${a.length > 1 ? '' : ' disabled'} aria-label="Hapus butir ke-${i + 1}">${ic('x', 18)}</button></span></div></li>`;
  m.innerHTML = `<div class="grab"></div><form class="kform cpform" data-form="cp" data-k="${T ? T.key : ''}" novalidate>
<div class="sheet-h"><b>${T ? 'Ubah checkpoint' : 'Tambah checkpoint'}</b><small>${T ? esc(T.nama) : 'Checkpoint baru langsung muncul di patroli rutin petugas.'}</small></div>
${err ? `<p class="pw-err" role="alert">${ic('alert', 16)}${esc(err)}</p>` : ''}
<div class="fld"><label class="lbl" for="cp-nama">Nama checkpoint <b class="req">*</b></label><input id="cp-nama" name="nama" value="${esc(d.nama)}" maxlength="24" autocomplete="off" placeholder="Contoh: Buritan"><small>Maksimal 24 huruf, tampil di denah kapal.</small></div>
<div class="fld"><label class="lbl" for="cp-isps">Keterangan / acuan ISPS</label><input id="cp-isps" name="isps" value="${esc(d.isps)}" autocomplete="off" placeholder="Contoh: Area terbatas ∙ ISPS A/7.2.4"></div>
<div class="fld"><span class="lbl" id="cp-pos-l">Posisi di denah kapal <b class="req">*</b></span>
<input type="hidden" name="pos" value="${d.pos ? d.pos.join(',') : ''}">
<div class="cp-pick${d.pos ? '' : ' none'}"><svg class="ship cp-pos" id="cp-pos" viewBox="0 0 360 160" role="img" aria-labelledby="cp-pos-l">${BP_FRAME}${shipBody()}${lain}${me1}</svg></div>
<small>${d.pos ? 'Ketuk denah lagi untuk memindahkan titik.' : 'Ketuk denah untuk menaruh titik checkpoint.'}</small></div>
<label class="cp-cb"><input type="checkbox" name="cctv"${d.cctv ? ' checked' : ''}><span><b>Titik monitor CCTV</b><small>Petugas mengisi jumlah kamera total dan yang menyala.</small></span></label>
<div class="fld"><span class="lbl" id="cp-el-l">Daftar periksa <b class="req">*</b></span><ol class="krute cp-el" aria-labelledby="cp-el-l">${d.items.map(row).join('')}</ol>
<button type="button" class="btn sm ghost kr-add" data-act="cpItemAdd">${ic('plus', 18)} Tambah butir</button><small>Petugas menjawab tiap butir dengan Sesuai atau Tidak. "Tidak" menjadi temuan.</small></div>
<div class="row-btns"><button type="button" class="btn ghost" data-act="closeMenu">Batal</button><button type="submit" class="btn primary grow">${ic('check', 18)} ${T ? 'Simpan perubahan' : 'Tambah checkpoint'}</button></div></form>`;
  if (!m.open) m.showModal();
}
const bacaCp = form => ({
  nama: rapi(form.elements.nama.value), isps: rapi(form.elements.isps.value), cctv: form.elements.cctv.checked,
  pos: form.elements.pos.value ? form.elements.pos.value.split(',').map(Number) : null,
  items: [...form.querySelectorAll('.cp-el li')].map(li => [li.dataset.k, rapi(li.querySelector('input').value), li.querySelector('select').value]),
});
function ubahCp(fn) { const form = $('.cpform'); if (!form) return; const v = bacaCp(form); fn(v); cpSheet(form.dataset.k, '', v); }
// Ketuk denah di lembar checkpoint → taruh titik di posisi itu (label di atas titik bila di sisi kiri kapal, di bawah bila di sisi kanan).
document.addEventListener('click', e => {
  const sv = e.target.closest?.('#cp-pos'); if (!sv) return;
  const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(sv.getScreenCTM().inverse());
  const x = Math.round(Math.min(340, Math.max(34, pt.x))), y = Math.round(Math.min(114, Math.max(46, pt.y)));
  ubahCp(v => { v.pos = [x, y, y <= 80 ? Math.max(16, y - 24) : Math.min(150, y + 28)]; });
});
function simpanCpForm(form) {
  const key = form.dataset.k, v = bacaCp(form), isi = v.items.filter(([, l]) => l);
  const lain = TITIK.filter(x => x.key !== key), dobel = isi.findIndex(([, l], i) => isi.findIndex(([, m]) => m.toLowerCase() === l.toLowerCase()) !== i);
  const err = v.nama.length < 3 ? ['cp-nama', 'Nama checkpoint minimal 3 huruf.']
    : lain.some(x => x.nama.toLowerCase() === v.nama.toLowerCase()) ? ['cp-nama', `Checkpoint bernama ${v.nama} sudah ada.`]
    : !v.pos ? ['cp-nama', 'Ketuk denah kapal untuk menaruh posisi checkpoint.']
    : !isi.length ? ['cp-b-0', 'Isi minimal 1 butir daftar periksa.']
    : dobel > -1 ? [`cp-b-${v.items.indexOf(isi[dobel])}`, `Butir "${isi[dobel][1]}" tertulis dua kali.`]
    : null;
  if (err) { cpSheet(key, err[1], v); return $(`#${err[0]}`)?.focus(); }
  const stamp = Date.now().toString(36);
  const items = isi.map(([k, l, c], i) => (c ? [k || `b${stamp}${i}`, l, c] : [k || `b${stamp}${i}`, l]));
  const T = TITIK.find(x => x.key === key), data = { nama: v.nama, isps: v.isps, pos: v.pos, items };
  if (T) { Object.assign(T, data); if (v.cctv) T.cctv = true; else Reflect.deleteProperty(T, 'cctv'); }
  else TITIK.push({ key: 'c' + stamp, ...data, ...(v.cctv ? { cctv: true } : {}) });
  simpanTitik(); $('#menu').close(); render(); toast(T ? `Checkpoint ${v.nama} disimpan` : `Checkpoint ${v.nama} ditambahkan`);
}
function hapusCp(key) {
  const T = TITIK.find(x => x.key === key); if (!T) return;
  if (NT() === 1) return toast('Minimal harus ada satu checkpoint.');
  if (!confirm(`Hapus checkpoint ${T.nama}?\n\nPetugas tidak lagi memeriksa titik ini. Isian draf yang belum dikirim untuk titik ini ikut hilang. Laporan yang sudah dikirim tetap tersimpan.`)) return;
  TITIK.splice(TITIK.indexOf(T), 1); simpanTitik(); render(); toast(`Checkpoint ${T.nama} dihapus`);
}

/* ---------- Offboard: exit clearance ---------- */
// Alur: petugas mengisi exit clearance (#/clearance) → menunggu verifikasi → supervisor memeriksa tiap barang (#/boarding/offboard/<id>):
// semua sesuai = disetujui; ada yang tidak sesuai = dikembalikan ke petugas untuk diperbaiki. Disimpan sebagai laporan berjenis
// 'offboard', jadi foto, antrean tanpa sinyal, dan riwayat perubahannya sama dengan laporan lain.
const obSemua = () => R.filter(r => r.type === 'offboard' && r.data.status !== 'batal').sort(byCreated);
const obKapal = kid => obSemua().find(r => r.kapalId === kid && masaIni(r)) || null;
const obAntre = () => obSemua().filter(r => r.data.status === 'menunggu' && masaIni(r));
const obJml = x => (x.jumlah > 1 ? ` <span class="muted">${x.jumlah} unit</span>` : '');
// Barang dikelompokkan per pemegang: tiap petugas, lalu barang kapal. Hasil: [{ judul, xs: [[barang, nomor urut]] }].
function obGrup(items) {
  const g = new Map();
  items.forEach((x, i) => { const k = x.pid || ''; if (!g.has(k)) g.set(k, { judul: x.pid ? x.pnama : 'Barang kapal', kapal: !x.pid, xs: [] }); g.get(k).xs.push([x, i]); });
  return [...g.values()].sort((a, b) => a.kapal - b.kapal);
}
// Baris tombol di bawah beranda petugas.
// Tombol Offboard baru aktif setelah supervisor menyalakan toggle Mulai offboard kapal ini (offBuka, halaman Boarding).
const obMulai = k => `<section class="ob-go"><div><b>Selesai bertugas di kapal ini?</b><small>${k.offBuka ? 'Supervisor sudah membuka offboard. Isi exit clearance: waktu offboard dan barang yang dikembalikan.' : 'Tombol ini aktif setelah supervisor membuka offboard untuk kapal ini.'}</small></div>${k.offBuka ? `<a class="btn primary" href="#/clearance">${ic('logout', 18)} Offboard</a>` : `<button type="button" class="btn ghost" disabled>${ic('lock', 18)} Offboard</button>`}</section>`;
// Kartu status offboard di beranda (petugas dan supervisor).
function obKartu(k, ro) {
  if (!offAt(k)) return '';
  const st = OB_ST[k.offStatus] ? k.offStatus : 'menunggu', r = obKapal(k.id), tem = st === 'setuju' ? obTem(r) : [];
  const isi = { menunggu: ro ? 'Petugas sudah mengirim exit clearance. Periksa barang yang dikembalikan.' : 'Supervisor sedang memeriksa barang yang dikembalikan. Patroli tidak perlu diisi lagi.',
    kembali: ro ? 'Menunggu petugas memperbaiki barang yang tidak sesuai.' : 'Supervisor meminta perbaikan. Buka exit clearance, perbaiki barang yang ditandai, lalu kirim lagi.',
    setuju: tem.length ? `Rusak atau hilang: ${esc(tem.map(x => `${x.nama}${x.pnama ? ` (${x.pnama})` : ''}`).join(', '))}.` : ro ? 'Barang yang dikembalikan sudah diverifikasi.' : 'Barang yang dikembalikan sudah diverifikasi. Terima kasih atas tugas Anda.' }[st];
  const href = ro ? (r ? `#/boarding/offboard/${esc(r.id)}` : '#/boarding/offboard') : '#/clearance';
  return `<section class="ob-card ${st}${tem.length ? ' tem' : ''}"><span class="onb-i">${ic(tem.length ? 'alert' : st === 'setuju' ? 'check' : st === 'kembali' ? 'alert' : 'clock', 22)}</span><div class="onb-t"><b>${{ menunggu: 'Offboard menunggu verifikasi', kembali: 'Exit clearance perlu diperbaiki', setuju: tem.length ? 'Offboard dengan temuan' : 'Kapal sudah offboard' }[st]}</b><small>Offboard ${esc(tglJam(offAt(k)))}. ${isi}</small></div><a class="btn sm ${st === 'setuju' ? 'ghost' : 'primary'}" href="${href}">${st === 'kembali' && !ro ? 'Perbaiki' : st === 'menunggu' && ro ? 'Periksa' : 'Lihat'}</a>${st === 'setuju' && !ro ? `<div class="ob-lagi"><span>Kapal ini dijaga lagi? Tekan saat Anda sudah naik ke kapal.</span><button type="button" class="btn sm primary" data-act="onbBuka">${ic('anchor', 18)} Mulai onboard lagi</button></div>` : ''}</section>`;
}
// Isi exit clearance, hanya baca: status, waktu, barang per pemegang, riwayat.
function obIsi(r) {
  const d = r.data, st = obSt(r);
  const brg = ([x]) => `<li class="ob-i${x.cek === 'tidak' ? ' no' : ''}"><div class="ob-ih"><b>${esc(x.nama)}${obJml(x)}</b><span class="pills"><span class="pill ${OB_KON[x.kondisi]?.[1] || ''}">${OB_KON[x.kondisi]?.[0] || '–'}</span>${x.cek ? `<span class="ob-ck ${x.cek}">${ic(x.cek === 'sesuai' ? 'check' : 'x', 16)}${x.cek === 'sesuai' ? 'Sesuai' : 'Tidak sesuai'}</span>` : ''}</span></div>${x.catatan ? `<p>${esc(x.catatan)}</p>` : ''}${x.cek === 'tidak' && x.cekCat ? `<p class="ob-sup">${ic('alert', 16)}<span><b>Supervisor:</b> ${esc(x.cekCat)}</span></p>` : ''}${gallery(x.foto)}</li>`;
  return `<dl class="kv"><dt>Status</dt><dd><span class="pill ${st[0]}">${st[1]}</span></dd><dt>Kapal</dt><dd>${esc(shipName(r.kapalId) || '–')}</dd>${(j => (j ? `<dt>Penjemputan</dt><dd>${esc(j)} ${tz()}</dd>` : ''))(jemputTeks(KAPAL.find(k => k.id === r.kapalId), d.at))}<dt>Waktu offboard</dt><dd>${esc(tglJam(d.at))} ${tz()}</dd>${d.lokasi ? `<dt>Lokasi</dt><dd>${esc(d.lokasi)}</dd>` : ''}${d.catatan ? `<dt>Catatan</dt><dd>${esc(d.catatan)}</dd>` : ''}</dl>
${obGrup(d.items).map(g => `<section class="ob-g"><h3>${ic(g.kapal ? 'anchor' : 'user', 18)}${esc(g.judul)}</h3><ul>${g.xs.map(brg).join('')}</ul></section>`).join('')}
${obRiwayat(d)}`;
}
const obRiwayat = d => (d.riwayat?.length ? `<section class="ob-rw"><h3>Riwayat</h3><ol>${d.riwayat.map(x => `<li><b>${esc(x.aksi)}</b><small>${esc(tglJam(x.at))} ∙ ${esc(x.oleh)}</small>${x.ket ? `<span>${esc(x.ket)}</span>` : ''}</li>`).join('')}</ol></section>` : '');

// Barang yang harus dikembalikan: barang yang dicatat supervisor diserahkan saat onboard (tab Onboarding). Kapal, atau petugas
// pengganti, yang belum tercatat di data onboarding memakai ceklist umum.
function obBarang(k) {
  const pt = petugasKapal(k.id), ps = pt.length ? pt : [me], its = onbRec(k.id, masaKini(k))?.data.items || [], dari = its.some(x => x.ada) ? its : [];
  const isi = (c, foto) => ({ key: c.key, nama: c.nama, jumlah: +c.jumlah || 1, wajibFoto: !!foto, kondisi: '', catatan: '', foto: [], cek: '', cekCat: '' });
  const umum = CEKLIST.filter(c => c.per === 'petugas'), serah = x => ({ ...isi(x, CEKLIST.find(c => c.key === x.key)?.foto ?? true), ...(x.pid ? { pid: x.pid, pnama: x.pnama } : {}) });
  return [...dari.filter(x => x.ada && x.pid).map(serah), ...ps.filter(p => !dari.some(x => x.pid === p.id)).flatMap(p => umum.map(c => ({ ...isi(c, c.foto), pid: p.id, pnama: namaP(p) }))),
    ...(dari.length ? dari.filter(x => x.ada && !x.pid).map(serah) : CEKLIST.filter(c => c.per === 'kapal').map(c => isi(c, c.foto)))];
}
function vClearance() {
  const k = kapal(), r = obKapal(k.id), hal = { back: '#/home', title: 'Exit clearance', sub: k.nama };
  if (!k.mulaiJaga) return { ...hal, body: `<div class="emptyst">${ic('anchor', 32)}<b>Kapal belum onboard</b><p>Offboard baru bisa diisi setelah kapal onboard.</p><a class="btn primary" href="#/home">Ke beranda</a></div>` };
  if (r && r.data.status !== 'kembali') { if (F?.kind === 'clearance') F = null; return { ...hal, body: `${r.sync === 'antri' ? `<p class="callout">${ic('up', 16)} ${online() ? 'Sedang dikirim ke server.' : 'Tersimpan di HP. Dikirim otomatis saat ada sinyal.'}</p>` : ''}${obIsi(r)}${r.data.status === 'setuju' ? '' : `<p class="ob-nt">Salah menekan offboard? Selama belum disetujui, offboard masih bisa dibatalkan.</p><button type="button" class="btn ghost danger" data-act="obBatal" data-id="${esc(r.id)}">Batalkan offboard</button>`}` }; }
  // Isian yang sedang dikerjakan tetap tersimpan di F bila supervisor mematikan toggle lalu menyalakannya lagi.
  if (!r && !k.offBuka) return { ...hal, body: `<div class="emptyst">${ic('lock', 32)}<b>Offboard belum dibuka</b><p>Exit clearance bisa diisi setelah supervisor membuka offboard untuk kapal ini.</p><a class="btn primary" href="#/home">Ke beranda</a></div>` };
  if (F?.kind !== 'clearance' || F.id !== (r?.id || '')) {
    const w = r ? new Date(r.data.at) : new Date();
    F = { kind: 'clearance', id: r?.id || '', d: { tgl: ymd(w), jam: jamIsi(w), lokasi: r ? r.data.lokasi : env?.tempat || lastLokasi() || '', catatan: r?.data.catatan || '', items: r ? structuredClone(r.data.items) : obBarang(k) } };
  }
  const d = F.d, isi = x => x.kondisi && !errBrg(x).length, n = d.items.filter(x => x.cek === 'sesuai' || isi(x)).length;
  // Pekerjaan yang sebaiknya dibereskan dulu, karena formulirnya terkunci setelah offboard dikirim.
  const reps = mine(), sisa = r ? [] : [...sdgTunggu(reps).map(x => `Dokumen sounding ${AKT[x.akt].nama} (selesai ${tgl(x.data.selesai.at)} ${hm(x.data.selesai.at)}) belum diunggah`), ...(LS.get(draftKey()) && statusDraf(LS.get(draftKey())) ? ['Patroli yang sedang diisi belum dikirim'] : [])];
  const brg = ([x, i]) => {
    const p = `d.items.${i}`;
    if (x.cek === 'sesuai') return `<li class="ob-i sudah"><div class="ob-ih"><b>${esc(x.nama)}${obJml(x)}</b><span class="ob-ck sesuai">${ic('check', 16)}Sesuai</span></div></li>`;
    return `<li class="ob-i${x.cek === 'tidak' ? ' no' : ''}"><div class="ob-ih"><b>${esc(x.nama)}${obJml(x)}</b>${isi(x) && x.cek !== 'tidak' ? `<span class="ob-ck sesuai">${ic('check', 16)}Terisi</span>` : ''}</div>
${x.cek === 'tidak' ? `<p class="ob-sup">${ic('alert', 16)}<span><b>Supervisor:</b> ${esc(x.cekCat)}</span></p>` : ''}
<div class="ob-kon">${chips(`${p}.kondisi`, Object.entries(OB_KON).map(([v, [l]]) => [v, l]), x.kondisi)}</div>
${x.kondisi && x.kondisi !== 'hilang' ? fld('Foto bukti', photos(`${p}.foto`, x.foto, 3, `${x.nama}${x.pnama ? ` ${x.pnama}` : ''}`), { req: x.wajibFoto }) : ''}
${x.kondisi === 'rusak' || x.kondisi === 'hilang' ? fld(x.kondisi === 'hilang' ? 'Kronologi hilang' : 'Keterangan kerusakan', ta(`${p}.catatan`, x.catatan, x.kondisi === 'hilang' ? 'Contoh: jatuh ke laut saat patroli Shift 2 tanggal 24' : 'Contoh: tali dagu helm putus'), { req: 1, for: idOf(`${p}.catatan`) }) : ''}</li>`;
  };
  return {
    ...hal,
    body: `${r ? `<p class="callout warn">${ic('alert', 16)} Perbaiki barang yang ditandai supervisor, lalu kirim lagi.</p>` : ''}
${sisa.length ? `<div class="callout"><b>Sebaiknya dibereskan sebelum offboard</b><ul>${sisa.map(t => `<li>${esc(t)}</li>`).join('')}</ul></div>` : ''}
<div class="grid2">${fi('Tanggal offboard', 'd.tgl', d.tgl, { req: 1, type: 'date' })}${fi('Jam offboard', 'd.jam', d.jam, { req: 1, type: 'time' })}</div>
${fi('Lokasi', 'd.lokasi', d.lokasi, { req: 1, list: 'dl-pel', ph: 'Pelabuhan / perairan' })}${dl('dl-pel', PELABUHAN)}
<div class="ob-hd"><h2 class="sec">Barang yang dikembalikan</h2><span>${n}/${d.items.length} terisi</span></div>
${obGrup(d.items).map(g => `<section class="ob-g"><h3>${ic(g.kapal ? 'anchor' : 'user', 18)}${esc(g.judul)}</h3><ul>${g.xs.map(brg).join('')}</ul></section>`).join('') || '<p class="empty">Belum ada barang di ceklist. Offboard tetap bisa dikirim.</p>'}
${fld('Catatan untuk supervisor', ta('d.catatan', d.catatan, 'Opsional'), { for: idOf('d.catatan') })}
${errBox()}`,
    bar: `<button type="button" class="btn primary grow" data-act="obKirim">${r ? 'Kirim perbaikan' : 'Kirim untuk diverifikasi'}</button>`,
  };
}
// Yang belum lengkap pada satu barang.
const errBrg = x => [!x.kondisi && 'kondisi', x.kondisi && x.kondisi !== 'hilang' && x.wajibFoto && !x.foto.length && 'foto', ['rusak', 'hilang'].includes(x.kondisi) && !x.catatan.trim() && 'keterangan'].filter(Boolean);
async function obKirim() {
  if (!F.id && !kapal().offBuka) { render(); return toast('Offboard kapal ini ditutup supervisor. Isian Anda belum dikirim.'); }
  const d = F.d, k = kapal(), now = new Date(), at = /^\d{4}-\d{2}-\d{2}$/.test(d.tgl) && /^\d{2}:\d{2}/.test(d.jam) ? new Date(`${d.tgl}T${d.jam}`) : null, lama = R.find(r => r.id === F.id);
  const e = [(!at || isNaN(at)) && 'Tanggal dan jam offboard', at > new Date(+now + 5 * 60000) && 'Jam offboard tidak boleh setelah sekarang', at && at <= onboardAt(k) && `Jam offboard harus setelah start onboard (${tglOnb(k)})`, !d.lokasi.trim() && 'Lokasi',
    ...d.items.filter(x => x.cek !== 'sesuai' && errBrg(x).length).map(x => `${x.nama}${x.pnama ? ` ${x.pnama}` : ''}: ${errBrg(x).join(', ')}`)].filter(Boolean);
  if (e.length) return showErr(e);
  if (!lama && !confirm(`Kirim exit clearance ${k.nama}?\n\nSetelah dikirim, patroli, aktivitas, dan dokumen kapal ini tidak bisa diisi lagi.`)) return;
  const t = now.toISOString(), rec = lama ? { ...lama, sync: 'antri', updatedAt: t } : base('offboard');
  // Barang yang sudah dinyatakan sesuai tidak diperiksa ulang; foto barang hilang dibuang.
  const items = d.items.map(x => (x.cek === 'sesuai' ? x : { ...x, catatan: x.kondisi === 'baik' ? '' : x.catatan.trim(), foto: x.kondisi === 'hilang' ? [] : x.foto, cek: '', cekCat: '' }));
  rec.data = { at: new Date(Math.min(+at, +now)).toISOString(), lokasi: d.lokasi.trim(), catatan: d.catatan.trim(), items, status: 'menunggu', riwayat: [...(lama?.data.riwayat || []), { at: t, oleh: namaP(me), aksi: lama ? 'Perbaikan dikirim' : 'Exit clearance dikirim' }] };
  await save(rec); terapkanOff(rec); simpanKapalDiam(); F = null; render(); scrollTo(0, 0); done('Exit clearance tersimpan. Menunggu verifikasi supervisor.');
}
async function obBatal(id) {
  const r = R.find(x => x.id === id); if (!r || r.data.status === 'setuju') return;
  if (!confirm('Batalkan offboard?\n\nKapal kembali tercatat onboard dan patroli wajib diisi lagi, termasuk shift yang sudah lewat sejak jam offboard.')) return;
  const t = new Date().toISOString(), rec = { ...r, sync: 'antri', updatedAt: t, data: { ...r.data, status: 'batal', riwayat: [...(r.data.riwayat || []), { at: t, oleh: namaP(me), aksi: 'Offboard dibatalkan' }] } };
  await save(rec); terapkanOff(rec); simpanKapalDiam(); F = null; go('#/home'); done('Offboard dibatalkan. Kapal kembali onboard.');
}

/* ---------- Tampilan: offboard (supervisor) ---------- */
let obV = null; // pemeriksaan yang sedang diisi: { id, ver, cek: { nomor: 'sesuai' | 'tidak' }, cat: { nomor: catatan }, at, err }
function tabOffboard() {
  const xs = obSemua().filter(r => KAPAL.some(k => k.id === r.kapalId)), kel = st => xs.filter(r => r.data.status === st);
  const kartu = r => {
    const d = r.data, tdk = obTem(r).length, st = obSt(r);
    return `<a class="ob-kp ${d.status}" href="#/boarding/offboard/${esc(r.id)}"><span class="ob-kh"><b>${esc(shipName(r.kapalId))}</b><span class="pill ${st[0]}">${st[1]}</span></span><span class="ob-kd">Offboard ${esc(tglJam(d.at))} ∙ ${esc(d.lokasi)}</span><span class="ob-kd">Dikirim oleh ${esc(r.petugasNama)}</span><span class="ob-kf"><span>${d.items.length} barang${tdk ? `, <b class="tbad">${tdk} rusak atau hilang</b>` : ', semua dikembalikan'}</span><i>${d.status === 'menunggu' ? 'Periksa' : 'Lihat'}${ic('chev', 18)}</i></span></a>`;
  };
  const bag = (st, judul, kosong) => { const l = kel(st); return l.length || kosong ? `<h2 class="sec">${judul}${l.length ? ` <small>${l.length}</small>` : ''}</h2>${l.length ? `<div class="ob-kl">${l.map(kartu).join('')}</div>` : `<p class="empty">${kosong}</p>`}` : ''; };
  return `${bag('menunggu', 'Perlu diperiksa', 'Tidak ada exit clearance yang menunggu.')}${bag('kembali', 'Menunggu perbaikan petugas')}${obToggle()}${bag('setuju', 'Sudah offboard')}`;
}
// Ceklist umum, dipakai kedua tab.
const ckPanel = () => `<aside><div class="ob-hd"><h2 class="sec">Ceklist barang</h2><button type="button" class="btn sm primary" data-act="ckAdd">${ic('plus', 18)} Tambah</button></div>
<p class="ob-nt">Barang yang diserahkan saat onboard dan dikembalikan saat offboard. Data yang sudah tersimpan tidak ikut berubah.</p>
${CEKLIST.length ? `<ul class="ck-l">${CEKLIST.map(c => `<li><div><b>${esc(c.nama)}${obJml(c)}</b><small>${c.per === 'petugas' ? 'Tiap petugas' : 'Satu untuk kapal'} ∙ foto ${c.foto ? 'wajib' : 'tidak wajib'}</small></div><button type="button" class="ib" data-act="ckEdit" data-k="${esc(c.key)}" aria-label="Ubah ${esc(c.nama)}">${ic('edit', 20)}</button><button type="button" class="ib danger" data-act="ckDel" data-k="${esc(c.key)}" aria-label="Hapus ${esc(c.nama)}">${ic('trash', 20)}</button></li>`).join('')}</ul>` : '<p class="empty">Ceklist kosong.</p>'}</aside>`;
// Halaman Boarding: tab Onboarding (diisi supervisor) dan Offboarding (exit clearance petugas).
function vBoarding(tab, id, masa) {
  const off = tab === 'offboard';
  if (off && id) return vVerifikasi(id);
  if (id) return vOnboarding(id, masa);
  obV = null; if (F?.kind === 'onboard') F = null;
  const t = (h, l, on, n) => `<a href="#/boarding/${h}"${on ? ' aria-current="page"' : ''}>${l}${n ? `<i class="nav-n">${n}</i>` : ''}</a>`;
  return {
    wide: true, cls: 'dash pg', title: 'Boarding', sub: 'Supervisor', right: supRight('boarding'),
    body: `<section class="pg-h bd-h"><div><p class="eyebrow">${ic('anchor', 16)} Naik dan turun kapal</p><h1>Boarding</h1><p>${off ? 'Buka offboard per kapal, lalu periksa barang yang dikembalikan petugas.' : 'Catat penjemputan, naik kapal, barang yang diserahkan, dan foto buktinya.'}</p></div></section>
<nav class="bd-tab" aria-label="Bagian Boarding">${t('onboard', 'Onboarding', !off)}${t('offboard', 'Offboarding', off, obAntre().length)}</nav>
<div class="ob-pg"><section>${off ? tabOffboard() : tabOnboard()}</section>${ckPanel()}</div>`,
  };
}

/* ---------- Tampilan: onboarding (supervisor) ---------- */
// Satu catatan per kapal per masa jaga: { jemputAt, items: [{ key, nama, jumlah, pid, pnama, ada }], foto, catatan, riwayat }.
// Waktu naik kapal tidak disalin: itu start onboard di data kapal (dicatat petugas lewat Mulai onboard, atau diisi di sini).
const onbId = (kid, n) => `onb-${kid}-${n}`;
const onbRec = (kid, n) => ONB.find(r => r.id === onbId(kid, n)) || null;
const onbSerah = r => (r?.data.items || []).filter(x => x.ada);
const onbKurang = (k, n) => { const r = onbRec(k.id, n); return [!r?.data.jemputAt && 'waktu penjemputan', !masaKe(k, n) && 'waktu naik kapal', !onbSerah(r).length && 'barang', !r?.data.foto.length && 'foto'].filter(Boolean); };
const onbSt = (k, n) => (onbKurang(k, n).length ? ['warn', 'Belum lengkap'] : ['ok', 'Lengkap']);
function tabOnboard() {
  const xs = KAPAL.flatMap(k => { const n = masaKini(k); return [{ k, n }, ...(k.mulaiJaga && bisaOnb(k) && onbRec(k.id, n + 1) ? [{ k, n: n + 1 }] : [])]; }).sort((a, b) => a.k.nama.localeCompare(b.k.nama, 'id'));
  const kel = ({ k, n }) => (!masaKe(k, n) ? 'belum' : onbKurang(k, n).length ? 'kurang' : offAt(k) ? 'off' : 'ok');
  const kartu = ({ k, n }) => {
    const r = onbRec(k.id, n), m = masaKe(k, n), kr = onbKurang(k, n), st = onbSt(k, n), nB = onbSerah(r).length, nF = r?.data.foto.length || 0, b = (l, v) => `<div><dt>${l}</dt><dd${v ? '' : ' class="no"'}>${v || 'Belum diisi'}</dd></div>`;
    return `<a class="ob-kp" href="#/boarding/onboard/${esc(k.id)}/${n}"${kr.length && !r ? ` data-act="onbIsi" data-id="${esc(k.id)}" data-n="${n}"` : ''}><span class="ob-kh"><b>${esc(k.nama)}</b><span class="pill ${st[0]}">${st[1]}</span></span>${n > 1 ? `<span class="ob-kd">Masa jaga ke-${n}</span>` : ''}
<dl class="bd-d">${b('Penjemputan', r?.data.jemputAt && esc(tglJam(r.data.jemputAt)))}${b('Naik kapal', m && esc(tglOnb(m)))}${b('Barang', nB && `${nB} diserahkan`)}${b('Foto', nF && `${nF} foto`)}</dl><span class="ob-kf"><span></span><i>${kr.length ? 'Lengkapi' : 'Lihat'}${ic('chev', 18)}</i></span></a>`;
  };
  const bag = (j, judul) => { const l = xs.filter(x => kel(x) === j); return l.length ? `<h2 class="sec">${judul} <small>${l.length}</small></h2><div class="ob-kl">${l.map(kartu).join('')}</div>` : ''; };
  return bag('kurang', 'Perlu dilengkapi') + bag('belum', 'Belum naik kapal') + bag('ok', 'Lengkap') + bag('off', 'Sudah offboard') || '<p class="empty">Belum ada kapal. Tambahkan di Data kapal.</p>';
}
// Barang di formulir: yang sudah tersimpan + ceklist umum untuk petugas kapal ini yang belum tercatat (belum dicentang).
function onbItems(k, n) {
  const lama = (onbRec(k.id, n)?.data.items || []).filter(x => x.ada || CEKLIST.some(c => c.key === x.key)), out = structuredClone(lama);
  if (n >= masaKini(k)) {
    const tambah = (c, p) => { if (!lama.some(x => x.key === c.key && (x.pid || '') === (p?.id || ''))) out.push({ key: c.key, nama: c.nama, jumlah: c.jumlah || 1, ...(p ? { pid: p.id, pnama: namaP(p) } : {}), ada: false }); };
    petugasKapal(k.id).forEach(p => CEKLIST.filter(c => c.per === 'petugas').forEach(c => tambah(c, p)));
    CEKLIST.filter(c => c.per === 'kapal').forEach(c => tambah(c));
  }
  return out;
}
function onbMulaiIsi(kid, n) {
  const k = KAPAL.find(x => x.id === kid), r = onbRec(kid, n), m = masaKe(k, n), naik = m ? localDT(onboardAt(m)) : '';
  F = { kind: 'onboard', id: onbId(kid, n), kapal: kid, n, ver: r?.diubah || '', d: { jemput: r?.data.jemputAt ? localDT(new Date(r.data.jemputAt)) : '', naik, naik0: naik, items: onbItems(k, n), foto: structuredClone(r?.data.foto || []), catatan: r?.data.catatan || '' } };
}
function vOnboarding(kid, masa) {
  const k = KAPAL.find(x => x.id === kid), n = +masa || (k ? masaKini(k) : 1), hal = { wide: true, cls: 'dash pg', title: 'Onboarding', sub: k?.nama || 'Supervisor', back: '#/boarding/onboard', right: supRight('boarding') };
  if (!k || n < 1 || n > masaKini(k) + 1) return { ...hal, body: `<div class="emptyst">${ic('anchor', 32)}<b>Data tidak ditemukan</b><p>Kapalnya mungkin sudah dihapus dari Data kapal.</p><a class="btn primary" href="#/boarding/onboard">Ke daftar onboarding</a></div>` };
  const r = onbRec(kid, n), m = masaKe(k, n), st = onbSt(k, n), isi = F?.kind === 'onboard' && F.id === onbId(kid, n);
  const kop = `<section class="pg-h"><div><p class="eyebrow">${ic('anchor', 16)} Onboarding${n > 1 || k.masaLalu?.length ? ` ∙ masa jaga ke-${n}` : ''}</p><h1>${esc(k.nama)}</h1><p>${esc(k.jenis)}</p></div><span class="pill ${st[0]}">${st[1]}</span></section>`;
  if (isi) return { ...hal, body: kop + onbForm(k, n, m) };
  const d = r?.data, kr = onbKurang(k, n), ada = onbSerah(r), kosong = '<span class="muted">Belum diisi</span>';
  const lain = [...Array(masaKini(k)).keys()].map(i => i + 1).filter(i => i !== n && masaKe(k, i)), lanjut = n === masaKini(k) && k.mulaiJaga && bisaOnb(k);
  return {
    ...hal,
    body: `${kop}<div class="ob-vf"><section>
${kr.length ? `<p class="callout">${ic('alert', 16)} Belum diisi: ${kr.join(', ')}.</p>` : ''}
<dl class="kv"><dt>Penjemputan</dt><dd>${d?.jemputAt ? `${esc(tglJam(d.jemputAt))} ${tz()}` : kosong}</dd><dt>Naik kapal</dt><dd>${m ? `${esc(tglOnb(m))}${jamOnb(m) ? ` ${tz()}` : ''} <small class="bd-by">${esc(onbOleh(m))}</small>` : kosong}</dd>${m && offAt(m) ? `<dt>Offboard</dt><dd>${esc(tglJam(offAt(m)))} ${tz()}</dd>` : ''}${d?.catatan ? `<dt>Catatan</dt><dd>${esc(d.catatan)}</dd>` : ''}</dl>
<h2 class="sec">Barang yang diserahkan</h2>${ada.length ? obGrup(ada).map(x => `<section class="ob-g"><h3>${ic(x.kapal ? 'anchor' : 'user', 18)}${esc(x.judul)}</h3><ul>${x.xs.map(([y]) => `<li class="ob-i"><div class="ob-ih"><b>${esc(y.nama)}</b><span>${y.jumlah} unit</span></div></li>`).join('')}</ul></section>`).join('') : '<p class="empty">Belum ada barang yang dicatat.</p>'}
<h2 class="sec">Foto bukti</h2>${d?.foto.length ? gallery(d.foto) : '<p class="empty">Belum ada foto.</p>'}</section>
<aside class="ob-sd"><button type="button" class="btn primary grow" data-act="onbIsi" data-id="${esc(kid)}" data-n="${n}">${ic('edit', 18)} ${r ? 'Ubah data onboarding' : 'Isi data onboarding'}</button>
${lanjut ? `<a class="btn ghost" href="#/boarding/onboard/${esc(kid)}/${n + 1}">Siapkan onboard berikutnya</a><p class="ob-nt">Kapal ini sudah offboard dan bisa dijaga lagi.</p>` : ''}
${lain.length ? `<h3 class="bd-l">Masa jaga lain</h3><ul class="bd-m">${lain.map(i => `<li><a href="#/boarding/onboard/${esc(kid)}/${i}">Ke-${i}, onboard ${esc(tglOnb(masaKe(k, i)))}</a></li>`).join('')}</ul>` : ''}${d ? obRiwayat(d) : ''}</aside></div>`,
  };
}
function onbForm(k, n, m) {
  const d = F.d, lalu = n < masaKini(k), nA = d.items.filter(x => x.ada).length;
  const brg = ([x, i]) => `<li class="ob-i bd-i"><button type="button" class="bd-c" role="checkbox" aria-checked="${!!x.ada}" data-act="onbItem" data-i="${i}"><i>${x.ada ? ic('check', 16) : ''}</i><b>${esc(x.nama)}</b></button>${x.ada ? `<label><span class="sr">Jumlah ${esc(x.nama)}</span>${inp(`d.items.${i}.jumlah`, x.jumlah, { type: 'number' })}<span>unit</span></label>` : '<span class="muted">Tidak diserahkan</span>'}</li>`;
  return `<div class="ob-vf"><section>
<div class="grid2 bd-w">${fi('Waktu penjemputan', 'd.jemput', d.jemput, { type: 'datetime-local' })}
${lalu ? fld('Waktu naik kapal', `<p class="bd-ro">${esc(tglOnb(m))}</p>`, { hint: 'Masa jaga ini sudah selesai, jadi waktunya tidak bisa diubah.' })
    : fi('Waktu naik kapal', 'd.naik', d.naik, { type: 'datetime-local', hint: m ? `Dari sistem. ${onbOleh(m)}.` : 'Boleh dikosongkan. Terisi otomatis bila petugas menekan Mulai onboard.' })}</div>
<div class="ob-hd"><h2 class="sec">Barang yang diserahkan <small>${nA} dari ${d.items.length}</small></h2>${d.items.length ? `<button type="button" class="btn sm ghost" data-act="onbSemua">${nA === d.items.length ? 'Kosongkan semua' : 'Centang semua'}</button>` : ''}</div>
<p class="ob-nt">Barang yang dicentang menjadi daftar yang harus dikembalikan petugas saat offboard.</p>
${obGrup(d.items).map(x => `<section class="ob-g"><h3>${ic(x.kapal ? 'anchor' : 'user', 18)}${esc(x.judul)}</h3><ul>${x.xs.map(brg).join('')}</ul></section>`).join('') || '<p class="empty">Belum ada petugas yang ditugaskan di kapal ini bulan ini, atau ceklist barang masih kosong.</p>'}
${fld('Foto bukti', photos('d.foto', d.foto, 10, 'Onboard', true), { hint: 'Contoh: serah terima barang dan saat naik kapal. Paling banyak 10 foto.' })}
${fld('Catatan', ta('d.catatan', d.catatan, 'Opsional'), { for: idOf('d.catatan') })}${errBox()}</section>
<aside class="ob-sd"><button type="button" class="btn primary grow" data-act="onbSimpan">${ic('check', 18)} Simpan</button><button type="button" class="btn ghost" data-act="onbBatal">Batal</button><p class="ob-nt">Boleh disimpan walau belum lengkap, lalu dilanjutkan nanti.</p></aside></div>`;
}
// Ubah start onboard dari halaman Boarding. Setelah offboard yang disetujui = masa jaga baru (sama seperti di Data kapal).
function aturNaik(k, at) {
  const baru = !!offAt(k) && at > offAt(k);
  if (baru) tutupMasa(k);
  Reflect.deleteProperty(k, 'mulaiJagaOleh'); Object.assign(k, { mulaiJaga: ymd(at), mulaiJagaAt: at.toISOString() });
  if (CLOUD) { const u = LS.get('kapalUbahJaga', {}); u[k.id] = { tgl: true, lok: !!(u[k.id]?.lok || baru) }; LS.set('kapalUbahJaga', u); }
  simpanKapal();
}
async function onbSimpan(btn) {
  const { d, n, id, ver } = F, k = KAPAL.find(x => x.id === F.kapal), now = new Date(), w = v => (v ? new Date(v) : null), jemput = w(d.jemput), naik = w(d.naik), ubahNaik = d.naik !== d.naik0;
  if (!k) return go('#/boarding/onboard');
  const kini = n === masaKini(k), batas = n > masaKini(k) ? offAt(k) : k.masaLalu?.length ? offAt(k.masaLalu[k.masaLalu.length - 1]) : null, off = kini ? offAt(k) : null;
  const e = [jemput && isNaN(jemput) && 'Waktu penjemputan belum lengkap', naik && isNaN(naik) && 'Waktu naik kapal belum lengkap', jemput && naik && jemput > naik && 'Waktu penjemputan harus sebelum waktu naik kapal',
    ubahNaik && !naik && 'Waktu naik kapal yang sudah tercatat tidak bisa dikosongkan di sini', ubahNaik && naik > new Date(+now + 5 * 60000) && 'Waktu naik kapal tidak boleh setelah sekarang',
    ubahNaik && batas && naik <= batas && `Waktu naik kapal harus setelah offboard sebelumnya (${tglJam(batas)})`, ubahNaik && off && naik >= off && `Waktu naik kapal harus sebelum offboard (${tglJam(off)})`,
    ubahNaik && n > masaKini(k) && !bisaOnb(k) && 'Exit clearance masa jaga sebelumnya belum disetujui',
    ...d.items.filter(x => x.ada && !(Number.isInteger(+x.jumlah) && +x.jumlah >= 1 && +x.jumlah <= 99)).map(x => `Jumlah ${x.nama}${x.pnama ? ` ${x.pnama}` : ''} harus 1 sampai 99`)].filter(Boolean);
  if (e.length) return showErr(e);
  const lama = onbRec(k.id, n), t = now.toISOString(), html = btn.innerHTML;
  const rec = { id, type: 'onboard', kapalId: k.id, masa: n, diubah: t, data: { jemputAt: jemput ? jemput.toISOString() : '', items: d.items.map(x => ({ ...x, jumlah: +x.jumlah || 1 })), foto: d.foto, catatan: d.catatan.trim(),
    riwayat: [...(lama?.data.riwayat || []), { at: t, oleh: 'Supervisor', aksi: lama ? 'Data onboarding diubah' : 'Data onboarding diisi', ...(ubahNaik ? { ket: `Naik kapal ${tglJam(naik)}` } : {}) }] } };
  btn.disabled = true; btn.textContent = 'Menyimpan…';
  try {
    if (CLOUD) {
      for (const f of rec.data.foto) {
        if (f.path || !f.src?.startsWith('data:')) continue;
        f.pid ||= uid();
        const path = `${k.id}/${id}/${f.pid}.${extOf(f.type)}`, { error } = await sbS.storage.from('laporan').upload(path, await (await fetch(f.src)).blob(), { contentType: f.type, upsert: true });
        if (error) throw error;
        f.path = path;
      }
      // Hanya berlaku bila catatannya di server belum diubah sejak formulir ini dibuka.
      const isi = isiServer(rec); delete isi.srcAt;
      const q = ver ? sbS.from('onboarding').update({ isi, diubah: t }).eq('id', id).eq('diubah', ver) : sbS.from('onboarding').insert({ id, kapal_id: k.id, masa: n, isi, diubah: t });
      const { data, error } = await q.select('diubah');
      if (error?.code === '23505' || (!error && !data.length)) { await tarikOnboarding(sbS); btn.disabled = false; btn.innerHTML = html; F.ver = onbRec(k.id, n)?.diubah || ''; return showErr(['Data ini baru saja diubah di perangkat lain. Tekan Simpan lagi untuk menggantinya dengan isian Anda, atau Batal untuk melihat isinya']); }
      if (error) throw error;
      rec.diubah = data[0].diubah; rec.srcAt = lama?.srcAt || Date.now();
    }
    await simpanOnbR(rec);
    if (ubahNaik) aturNaik(k, naik);
    F = null; go('#/boarding/onboard'); toast(`Data onboarding ${k.nama} disimpan`);
  } catch (x) { console.warn('Data onboarding gagal disimpan', x); btn.disabled = false; btn.innerHTML = html; toast(pesanAwan(x, 'Belum tersimpan')); }
}
// Toggle Mulai offboard per kapal yang sedang dijaga. Mati (bawaan) = tombol Offboard di HP petugas tidak bisa ditekan.
function obToggle() {
  const ks = KAPAL.filter(aktifJaga).sort((a, b) => a.nama.localeCompare(b.nama, 'id')), n = ks.filter(k => k.offBuka).length, semua = ks.length && n === ks.length;
  return `<div class="ob-hd"><h2 class="sec">Mulai offboard <small>${n} dari ${ks.length} kapal dibuka</small></h2>${ks.length > 1 ? `<button type="button" class="btn sm ghost" data-act="obBukaSemua" data-v="${semua ? '' : 1}">${semua ? 'Matikan semua' : 'Nyalakan semua'}</button>` : ''}</div>
<p class="ob-nt">Nyalakan bila petugas kapal itu sudah boleh mengisi data offboard. Selama mati, tombol Offboard di HP petugas tidak bisa ditekan.</p>
${ks.length ? `<ul class="ob-tg">${ks.map(k => `<li><button type="button" class="tgl" role="switch" aria-checked="${!!k.offBuka}" data-act="obToggle" data-id="${esc(k.id)}"><span><b>${esc(k.nama)}</b><small>${k.offBuka ? 'Petugas bisa mengisi offboard' : `Onboard sejak ${esc(tglOnb(k))}`}</small></span><i class="tgl-s"></i></button></li>`).join('')}</ul>` : '<p class="empty">Tidak ada kapal yang sedang dijaga.</p>'}`;
}
async function setOffBuka(ids, v) {
  if (!ids.length) return;
  if (CLOUD) {
    try {
      const { data, error } = await sbS.from('kapal').update({ offboard_buka: v }).in('id', ids).select('id');
      if (error) throw error;
      ids = data.map(x => x.id);
      if (!ids.length) throw new Error('kapal tidak ditemukan di server');
    } catch (e) { console.warn('Toggle offboard gagal disimpan', e); render(); return toast(pesanAwan(e, 'Belum tersimpan')); }
  }
  KAPAL.filter(k => ids.includes(k.id)).forEach(k => { if (v) k.offBuka = true; else Reflect.deleteProperty(k, 'offBuka'); });
  simpanKapalDiam();
  const a = document.activeElement?.dataset.id; render(); if (a) $(`.tgl[data-id="${CSS.escape(a)}"]`)?.focus();
  toast(ids.length > 1 ? `Offboard ${ids.length} kapal ${v ? 'dibuka' : 'ditutup'}` : `Offboard ${shipName(ids[0])} ${v ? 'dibuka' : 'ditutup'}`);
}
function vVerifikasi(id) {
  const r = R.find(x => x.id === id && x.type === 'offboard'), hal = { wide: true, nav: false, cls: 'dash pg', title: 'Offboarding', sub: r ? shipName(r.kapalId) : 'Supervisor', back: '#/boarding/offboard', right: supRight('boarding') };
  if (!r) return { ...hal, body: `<div class="emptyst">${ic('logout', 32)}<b>Exit clearance tidak ditemukan</b><p>Mungkin belum termuat dari server. Coba lagi sebentar.</p><a class="btn primary" href="#/boarding/offboard">Ke daftar offboard</a></div>` };
  const d = r.data, k = KAPAL.find(x => x.id === r.kapalId), kop = `<section class="pg-h"><div><p class="eyebrow">${ic('logout', 16)} Exit clearance</p><h1>${esc(shipName(r.kapalId) || 'Kapal dihapus')}</h1><p>Dikirim oleh ${esc(r.petugasNama)}, ${esc(tglJam(r.updatedAt && d.status !== 'setuju' ? r.updatedAt : r.createdAt))}</p></div><span class="pill ${obSt(r)[0]}">${obSt(r)[1]}</span></section>`;
  if (d.status !== 'menunggu') return { ...hal, body: `${kop}<div class="ob-vf baca">${obIsi(r)}<div class="row-btns">${d.status === 'setuju' ? `<button type="button" class="btn primary" data-act="obPdf" data-id="${esc(r.id)}">${ic('pdf', 18)} Unduh bukti serah terima</button>${obKapal(r.kapalId)?.id === r.id ? '<button type="button" class="btn ghost danger" data-act="obBuka">Batalkan persetujuan</button>' : ''}` : ''}</div>${d.status === 'setuju' && k && !masaIni(r) ? '<p class="ob-nt">Kapal ini sudah dijaga lagi, jadi persetujuannya tidak bisa dibatalkan.</p>' : ''}</div>` };
  const ver = r.updatedAt || r.createdAt;
  if (obV?.id !== id || obV.ver !== ver) obV = { id, ver, cek: Object.fromEntries(d.items.map((x, i) => [i, x.cek || ''])), cat: {}, at: localDT(new Date(d.at)), err: '' };
  const V = obV, sisa = d.items.filter((_, i) => !V.cek[i]).length, tdk = d.items.filter((_, i) => V.cek[i] === 'tidak').length, sd = V.cek, tem = obTem(r).length;
  const brg = ([x, i]) => `<li class="ob-i${sd[i] === 'tidak' ? ' no' : ''}"><div class="ob-ih"><b>${esc(x.nama)}${obJml(x)}</b><span class="pill ${OB_KON[x.kondisi][1]}">${OB_KON[x.kondisi][0]}</span></div>
${x.catatan ? `<p>${esc(x.catatan)}</p>` : ''}${x.foto.length ? gallery(x.foto) : `<p class="muted">${x.kondisi === 'hilang' ? 'Barang hilang, tanpa foto.' : 'Tanpa foto.'}</p>`}
<div class="yn tone" role="group" aria-label="Hasil pemeriksaan ${esc(x.nama)} ${esc(x.pnama || '')}"><button type="button" class="y" data-act="obCek" data-i="${i}" data-v="sesuai" aria-pressed="${sd[i] === 'sesuai'}">Sesuai</button><button type="button" class="n" data-act="obCek" data-i="${i}" data-v="tidak" aria-pressed="${sd[i] === 'tidak'}">Tidak sesuai</button></div>
${sd[i] === 'tidak' ? `<div class="fld"><label for="ob-c-${i}">Yang harus diperbaiki petugas <b class="req">*</b></label><textarea id="ob-c-${i}" data-ob="${i}" rows="2" placeholder="Contoh: foto buram, ambil ulang">${esc(V.cat[i] || '')}</textarea></div>` : ''}</li>`;
  return {
    ...hal,
    body: `${kop}<div class="ob-vf"><section>${obGrup(d.items).map(g => `<section class="ob-g"><h3>${ic(g.kapal ? 'anchor' : 'user', 18)}${esc(g.judul)}</h3><ul>${g.xs.map(brg).join('')}</ul></section>`).join('') || '<p class="empty">Exit clearance ini tidak memuat barang.</p>'}</section>
<aside class="ob-sd"><div class="fld"><label for="ob-at">Waktu offboard</label><input id="ob-at" type="datetime-local" data-ob="at" value="${esc(V.at)}" max="${localDT(new Date())}"><small>Shift setelah jam ini tidak wajib lapor. Ubah bila keliru.</small></div>
<dl class="kv sm">${jemputTeks(k, d.at) ? `<dt>Penjemputan</dt><dd>${esc(jemputTeks(k, d.at))}</dd>` : ''}<dt>Naik kapal</dt><dd>${k?.mulaiJaga ? esc(tglOnb(masaPada(k, d.at))) : '–'}</dd><dt>Lokasi</dt><dd>${esc(d.lokasi)}</dd>${d.catatan ? `<dt>Catatan</dt><dd>${esc(d.catatan)}</dd>` : ''}</dl>
${V.err ? `<p class="pw-err" role="alert">${ic('alert', 16)}${esc(V.err)}</p>` : ''}
${tdk ? `<button type="button" class="btn primary grow" data-act="obKembali"${sisa ? ' disabled' : ''}>Kembalikan ke petugas</button>` : `<button type="button" class="btn primary grow" data-act="obSetuju"${sisa ? ' disabled' : ''}>${ic('check', 18)} ${tem ? 'Setujui dengan temuan' : 'Setujui offboard'}</button>`}
<p class="ob-nt">${sisa ? `${sisa} barang belum diperiksa.` : tdk ? `${tdk} barang tidak sesuai. Petugas memperbaiki barang itu saja, lalu mengirim lagi.` : tem ? `${tem} barang rusak atau hilang. Statusnya menjadi Offboard dengan temuan.` : 'Semua barang dikembalikan dengan baik.'}</p>
${obRiwayat(d)}</aside></div>`,
  };
}
// Keputusan supervisor. st: setuju, kembali (perlu diperbaiki), menunggu (persetujuan dibatalkan).
async function obPutus(st, btn) {
  const r = R.find(x => x.id === route().a[1]), k = r && KAPAL.find(x => x.id === r.kapalId), V = obV; if (!r) return;
  const gagal = (m, id) => { V.err = m; render(); if (id) $(id)?.focus(); }, t = new Date();
  let d = structuredClone(r.data), aksi = 'Persetujuan dibatalkan', ket = '';
  if (st === 'menunggu') { if (!confirm('Batalkan persetujuan offboard ini?\n\nStatusnya kembali Menunggu verifikasi.')) return; }
  else {
    const at = new Date(V.at), kurang = d.items.findIndex((_, i) => V.cek[i] === 'tidak' && !(V.cat[i] || '').trim());
    if (isNaN(at)) return gagal('Waktu offboard belum lengkap.', '#ob-at');
    if (at > new Date(+t + 5 * 60000)) return gagal('Waktu offboard tidak boleh setelah sekarang.', '#ob-at');
    if (st !== 'menunggu' && onboardAt(k) && at <= onboardAt(k)) return gagal('Waktu offboard harus setelah start onboard.', '#ob-at');
    if (kurang > -1) return gagal('Tulis apa yang harus diperbaiki petugas.', `#ob-c-${kurang}`);
    if (localDT(at) !== localDT(new Date(d.at))) { ket = `Waktu offboard diubah dari ${tglJam(d.at)} menjadi ${tglJam(at)}`; d.at = at.toISOString(); }
    d.items.forEach((x, i) => { x.cek = V.cek[i]; x.cekCat = V.cek[i] === 'tidak' ? V.cat[i].trim() : ''; });
    aksi = st === 'setuju' ? (obTem(r).length ? 'Disetujui dengan temuan' : 'Disetujui') : 'Dikembalikan ke petugas';
  }
  d = { ...d, status: st, riwayat: [...(d.riwayat || []), { at: t.toISOString(), oleh: 'Supervisor', aksi, ...(ket ? { ket } : {}) }] };
  const rec = { ...r, updatedAt: t.toISOString(), data: d };
  btn.disabled = true;
  try {
    if (CLOUD) {
      // Hanya berlaku bila statusnya di server belum berubah (mis. petugas baru saja membatalkan offboard).
      const { data, error } = await sbS.from('laporan').update({ isi: isiServer(rec), diubah: rec.updatedAt }).eq('id', r.id).eq('isi->data->>status', r.data.status).select('id');
      if (error) throw error;
      if (!data?.length) { await tarikOffboard(sbS); render(); return toast('Exit clearance ini baru saja berubah. Periksa lagi isinya.'); }
      Object.assign(rec, { sync: 'terkirim', serverAt: t.toISOString() });
    }
    await save(rec); terapkanOff(rec); simpanKapalDiam(); obV = null;
    if (st === 'menunggu') render(); else go('#/boarding/offboard');
    toast({ setuju: `Offboard ${shipName(r.kapalId)} disetujui`, kembali: 'Dikembalikan ke petugas untuk diperbaiki', menunggu: 'Persetujuan dibatalkan' }[st]);
  } catch (e) { console.warn('Keputusan offboard gagal disimpan', e); btn.disabled = false; toast(pesanAwan(e, 'Belum tersimpan')); }
}
// Lembar tambah / ubah barang di ceklist.
function ckSheet(key, err = '', v = null) {
  const c = CEKLIST.find(x => x.key === key), d = v || c || { nama: '', per: 'petugas', jumlah: 1, foto: true }, m = $('#menu');
  m.innerHTML = `<div class="grab"></div><form class="kform" data-form="ck" data-k="${esc(c?.key || '')}" novalidate>
<div class="sheet-h"><b>${c ? 'Ubah barang' : 'Tambah barang'}</b><small>Diserahkan saat onboard, dikembalikan saat offboard</small></div>
${err ? `<p class="pw-err" role="alert">${ic('alert', 16)}${esc(err)}</p>` : ''}
<div class="fld"><label class="lbl" for="ck-nama">Nama barang <b class="req">*</b></label><input id="ck-nama" name="nama" value="${esc(d.nama)}" maxlength="60" autocomplete="off" placeholder="Contoh: Radio HT"></div>
<div class="grid2"><div class="fld"><label class="lbl" for="ck-per">Dikembalikan oleh</label><select id="ck-per" name="per"><option value="petugas"${d.per === 'petugas' ? ' selected' : ''}>Tiap petugas</option><option value="kapal"${d.per === 'kapal' ? ' selected' : ''}>Satu untuk kapal</option></select></div>
<div class="fld"><label class="lbl" for="ck-jml">Jumlah</label><input id="ck-jml" name="jumlah" type="number" inputmode="numeric" min="1" max="99" value="${esc(d.jumlah || 1)}"></div></div>
<label class="cp-cb"><input type="checkbox" name="foto"${d.foto ? ' checked' : ''}><span><b>Foto wajib</b><small>Petugas tidak bisa mengirim tanpa foto barang ini, kecuali barangnya hilang.</small></span></label>
<div class="row-btns"><button type="button" class="btn ghost" data-act="closeMenu">Batal</button><button type="submit" class="btn primary grow">${ic('check', 18)} ${c ? 'Simpan perubahan' : 'Tambah barang'}</button></div></form>`;
  if (!m.open) m.showModal();
}
function simpanCkForm(form) {
  const key = form.dataset.k, e = form.elements, v = { nama: rapi(e.nama.value), per: e.per.value, jumlah: +e.jumlah.value, foto: e.foto.checked };
  const err = v.nama.length < 2 ? ['nama', 'Nama barang minimal 2 huruf.'] : CEKLIST.some(x => x.key !== key && x.nama.toLowerCase() === v.nama.toLowerCase()) ? ['nama', `${v.nama} sudah ada di ceklist.`]
    : !Number.isInteger(v.jumlah) || v.jumlah < 1 || v.jumlah > 99 ? ['jml', 'Jumlah harus angka 1 sampai 99.'] : null;
  if (err) { ckSheet(key, err[1], v); return $(`#ck-${err[0]}`)?.focus(); }
  const c = CEKLIST.find(x => x.key === key); if (c) Object.assign(c, v); else CEKLIST.push({ key: 'b' + Date.now().toString(36), ...v });
  LS.set('ceklist', CEKLIST); $('#menu').close(); render(); toast(`${v.nama} ${c ? 'disimpan' : 'ditambahkan ke ceklist'}`);
}
function hapusCk(key) {
  const c = CEKLIST.find(x => x.key === key); if (!c || !confirm(`Hapus ${c.nama} dari ceklist?\n\nExit clearance yang sudah dikirim tidak berubah.`)) return;
  CEKLIST = CEKLIST.filter(x => x !== c); LS.set('ceklist', CEKLIST); render(); toast(`${c.nama} dihapus dari ceklist`);
}
// Waktu penjemputan pada masa jaga yang mencakup waktu t, atau '' bila belum dicatat.
const jemputTeks = (k, t) => { const j = k?.mulaiJaga && onbRec(k.id, nomorMasa(k, t))?.data.jemputAt; return j ? tglJam(j) : ''; };
// Bukti serah terima (PDF A4 tegak): data kapal, tabel barang, hasil verifikasi, dan foto bukti.
async function pdfOffboard(r) {
  const [{ jsPDF, autoTable }, logo] = await Promise.all([muatPdf(), muatLogoPdf()]), d = r.data, k = kapalLap(r.kapalId), now = new Date();
  const fs = d.items.flatMap(x => x.foto.map(f => ({ f, l: `${x.nama}${x.pnama ? `, ${x.pnama}` : ''}` })));
  const gb = await Promise.all(fs.map(x => fotoKecil(x.f.src, 640).then(o => ({ ...o, l: x.l }), () => ({ l: x.l }))));
  const doc = new jsPDF({ unit: 'mm', format: 'a4' }), { W, H, M, NAVY, MUTED, INK, gaya, judul } = gayaLH(doc), LINE = [214, 220, 230];
  const tulis = (t, x, y, uk, warna, tebal, o) => { doc.setFont('helvetica', tebal ? 'bold' : 'normal'); doc.setFontSize(uk); doc.setTextColor(...warna); doc.text(pdfT(t), x, y, o); };
  const ok = [...(d.riwayat || [])].reverse().find(x => x.aksi.startsWith('Disetujui')), tem = obTem(r);
  doc.setFillColor(...NAVY); doc.rect(0, 0, W, 30, 'F');
  tulis('SMARTPATROL OPR · EXIT CLEARANCE', M, 10, 8.5, [127, 178, 255], 1); tulis('Bukti serah terima offboard', M, 19, 17, [255, 255, 255], 1); tulis(k.nama, M, 25.5, 10, [200, 214, 240]);
  if (logo) doc.addImage(logo, 'PNG', W - M - 11 * LOGO_PDF.rasio, 5, 11 * LOGO_PDF.rasio, 11, 'logo', LOGO_PDF.kompresi);
  autoTable(doc, { ...gaya, startY: 36, body: [['Status', tem.length ? `Offboard dengan temuan: ${tem.length} barang rusak atau hilang` : obSt(r)[1]], ['Kapal', pdfT(`${k.nama}${k.jenis ? ` (${k.jenis})` : ''}`)], ...(jemputTeks(k, d.at) ? [['Penjemputan', pdfT(`${jemputTeks(k, d.at)} ${tz()}`)]] : []), ['Naik kapal', k.mulaiJaga ? pdfT(tglOnb(masaPada(k, d.at))) : '-'], ['Waktu offboard', pdfT(`${tglJam(d.at)} ${tz()}`)], ['Lokasi offboard', pdfT(d.lokasi)], ['Diserahkan oleh', pdfT(r.petugasNama)], ['Diverifikasi', ok ? pdfT(`${ok.oleh}, ${tglJam(ok.at)} ${tz()}`) : '-'], ...(d.catatan ? [['Catatan', pdfT(d.catatan)]] : [])], columnStyles: { 0: { cellWidth: 42, fontStyle: 'bold', fillColor: [242, 244, 248] } } });
  let y = judul(doc.lastAutoTable.finalY + 9, 'Barang yang dikembalikan');
  autoTable(doc, { ...gaya, startY: y, head: [['No', 'Barang', 'Pemegang', 'Jumlah', 'Kondisi', 'Keterangan', 'Verifikasi']], columnStyles: { 0: { cellWidth: 10, halign: 'center' }, 3: { cellWidth: 16, halign: 'center' }, 4: { cellWidth: 26 }, 6: { cellWidth: 22 } },
    body: obGrup(d.items).flatMap(g => g.xs.map(([x]) => x)).map((x, i) => [i + 1, pdfT(x.nama), pdfT(x.pnama || 'Kapal'), x.jumlah || 1, OB_KON[x.kondisi][0], pdfT(x.catatan || '-'), x.cek === 'sesuai' ? 'Sesuai' : '-']) });
  if (gb.length) {
    y = judul(doc.lastAutoTable.finalY + 9, 'Foto bukti') + 2;
    const n = 3, gap = 5, w = (W - 2 * M - gap * (n - 1)) / n, h = 44;
    gb.forEach((x, i) => {
      if (i && i % n === 0) y += h + 9;
      if (i % n === 0 && y + h + 6 > H - 14) { doc.addPage(); y = 18; }
      const px = M + (i % n) * (w + gap); doc.setDrawColor(...LINE); doc.setFillColor(242, 244, 248); doc.rect(px, y, w, h, 'FD');
      if (x.data) { const z = Math.min(w / x.w, h / x.h); doc.addImage(x.data, 'JPEG', px + (w - x.w * z) / 2, y + (h - x.h * z) / 2, x.w * z, x.h * z); } else tulis('Foto tidak bisa dimuat', px + w / 2, y + h / 2, 8, MUTED, 0, { align: 'center' });
      doc.setFontSize(8); tulis(doc.splitTextToSize(pdfT(x.l), w)[0], px, y + h + 4, 8, INK);
    });
  }
  const nH = doc.getNumberOfPages();
  for (let p = 1; p <= nH; p++) { doc.setPage(p); tulis(`Dibuat ${tglJam(now)} ${tz()} dari SmartPatrol OPR`, M, H - 7, 8, MUTED); tulis(`Halaman ${p} dari ${nH}`, W - M, H - 7, 8, MUTED, 0, { align: 'right' }); }
  return { blob: doc.output('blob'), nama: `exit-clearance_${k.nama.toLowerCase().replace(/[^a-z0-9]+/g, '-')}_${ymd(new Date(d.at))}.pdf` };
}
async function unduhObPdf(btn) {
  const r = R.find(x => x.id === btn.dataset.id), label = btn.innerHTML; if (!r) return;
  btn.disabled = true; btn.textContent = 'Menyiapkan PDF…';
  try { const h = await pdfOffboard(r); unduhBlob(h.blob, h.nama); toast('Bukti serah terima diunduh'); }
  catch (e) { console.warn('PDF exit clearance gagal dibuat', e); toast(String(e?.message || e).slice(0, 160)); }
  finally { if (btn.isConnected) { btn.disabled = false; btn.innerHTML = label; } }
}

// Kunci dashboard supervisor. Hanya hash SHA-256 password yang disimpan di kode.
// Catatan: ini penghalang di sisi HP saja. Untuk pemakaian resmi, kunci data di server (mis. Supabase Auth).
const SUP_HASH = '8ea2a5e5c0baa0a0a6ca5ae889f9ccf34b533712cead4e49436e3d825c87cae1';
const supOk = () => (CLOUD ? supAktif : sessionStorage.getItem('sp.sup') === SUP_HASH);
let supErr = '';
const sha256 = async s => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map(b => b.toString(16).padStart(2, '0')).join('');
const vSupLogin = () => ({
  nav: false, top: '',
  body: `<section class="hero login"><div class="brand"><img class="logo" src="logo.svg" alt="" width="44" height="44">SmartPatrol OPR<button type="button" class="ib" data-act="theme" style="margin-left:auto" aria-label="Ganti tema">${ic(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}</button></div>${shipSVG({}, null, { bare: 1 })}<h1>Dashboard supervisor</h1><p>Pantau kepatuhan patroli dan temuan ${KAPAL.length ? `dari ${KAPAL.length} kapal` : 'di seluruh armada'}.</p></section>
<form class="login-card" data-form="sup" novalidate>
${CLOUD ? `<label class="lbl" for="em">Email supervisor</label><div class="pw-f">${ic('user')}<input id="em" type="email" autocomplete="username" inputmode="email" placeholder="nama@perusahaan.co.id" required></div>` : ''}
<label class="lbl" for="pw">Password supervisor</label>
<div class="pw-f">${ic('lock')}<input id="pw" type="password" autocomplete="current-password" placeholder="Masukkan password" required><button type="button" class="caret" data-act="pwShow" aria-label="Tampilkan password">${ic('eye')}</button></div>
${supErr ? `<p class="pw-err" role="alert">${ic('alert', 16)}${esc(supErr)}</p>` : ''}
<button type="submit" class="btn primary big"><span>Masuk dashboard</span>${ic('chev')}</button>
</form>
<p class="foot"><a href="${me ? '#/home' : '#/pilih'}">${ic('back', 18)} Kembali ke aplikasi petugas</a></p>`,
});
document.addEventListener('submit', async e => {
  if (e.target.dataset.form === 'kapal') { e.preventDefault(); return simpanKapalForm(e.target); }
  if (e.target.dataset.form === 'onb') { e.preventDefault(); return simpanOnbForm(e.target); }
  if (e.target.dataset.form === 'pt') { e.preventDefault(); return simpanPtForm(e.target); }
  if (e.target.dataset.form === 'cp') { e.preventDefault(); return simpanCpForm(e.target); }
  if (e.target.dataset.form === 'ck') { e.preventDefault(); return simpanCkForm(e.target); }
  if (e.target.dataset.form === 'lp') { e.preventDefault(); return; }
  if (e.target.dataset.form === 'petugas') {
    e.preventDefault();
    const nama = $('#pgNama').value.trim().replace(/\s+/g, ' '), nip = $('#pgNip').value.trim().toUpperCase();
    if (nama.length < 3) { pgErr = 'Nama petugas minimal 3 huruf.'; render(); return $('#pgNama')?.focus(); }
    if (PETUGAS.some(p => p.nama.toLowerCase() === nama.toLowerCase())) { pgErr = `Petugas bernama ${nama} sudah ada.`; render(); return $('#pgNama')?.focus(); }
    if (!normNrp(nip)) { pgErr = 'NRP petugas belum diisi.'; render(); return $('#pgNip')?.focus(); }
    if (PETUGAS.some(p => normNrp(p.nip) === normNrp(nip))) { pgErr = `NRP ${nip} sudah dipakai petugas lain.`; render(); return $('#pgNip')?.focus(); }
    const p = { id: 'n' + Date.now().toString(36), nip, nama };
    PETUGAS.push(p); simpanPetugas();
    pgErr = ''; render(); toast(`${nama} ditambahkan ke daftar off duty`); return;
  }
  if (e.target.dataset.form !== 'sup') return;
  e.preventDefault();
  if (CLOUD) return masukSupervisor($('#em').value.trim(), $('#pw').value, e.target.querySelector('[type=submit]'));
  const v = $('#pw').value;
  if (!v) { supErr = 'Password belum diisi.'; return render(); }
  if (!crypto.subtle) { supErr = 'Buka aplikasi lewat https supaya password bisa diperiksa.'; return render(); }
  if (await sha256(v) === SUP_HASH) { sessionStorage.setItem('sp.sup', SUP_HASH); supErr = ''; render(); scrollTo(0, 0); toast('Masuk sebagai supervisor'); }
  else { supErr = 'Password salah. Coba lagi.'; render(); $('#pw')?.focus(); }
});

// Mode server: login supervisor dengan akun Supabase yang terdaftar di tabel supervisor.
async function masukSupervisor(email, pw, btn) {
  const gagal = m => { supErr = m; render(); $(supErr.includes('Email') ? '#em' : '#pw')?.focus(); };
  if (!email || !pw) return gagal(!email ? 'Email belum diisi.' : 'Password belum diisi.');
  if (!navigator.onLine) return gagal('Perlu sinyal untuk masuk sebagai supervisor.');
  if (btn) { btn.disabled = true; btn.querySelector('span').textContent = 'Memeriksa…'; }
  try {
    const { error } = await sbS.auth.signInWithPassword({ email, password: pw });
    if (error) return gagal(/invalid|credentials/i.test(error.message) ? 'Email atau password salah.' : pesanAwan(error, 'Gagal masuk'));
    const ok = await cekSupervisor();
    if (!ok) { await sbS.auth.signOut(); return gagal('Akun ini belum terdaftar sebagai supervisor. Minta admin menambahkannya.'); }
    supAktif = true; supErr = '';
    await tarikMaster(); await tarikLaporan(sbS, 7).catch(() => 0);
    render(); scrollTo(0, 0); toast('Masuk sebagai supervisor');
  } catch (e) { gagal(pesanAwan(e, 'Gagal masuk')); }
}
// Akun supervisor = punya baris di tabel supervisor (RLS: hanya baris milik sendiri yang terbaca).
// Hasil: true / false, atau null bila server tidak bisa dihubungi.
async function cekSupervisor() {
  const { data, error } = await sbS.from('supervisor').select('user_id').limit(1);
  return error ? null : data.length > 0;
}
async function keluarSupervisor() {
  if (antreAwan.size && !confirm('Ada perubahan yang belum tersimpan di server. Tetap keluar? Perubahan itu akan hilang.')) return;
  await sbS.auth.signOut().catch(() => {});
  supAktif = false; antreAwan.clear(); LS.del('antreAwan'); LS.del('kapalUbahJaga');
  // Data pribadi petugas tidak disimpan di HP setelah supervisor keluar.
  LS.diam = true; LS.del('dataPetugas'); LS.del('waGrup'); LS.del('sprin'); hapusPdfHarian(); PETUGAS.length = 0; LS.diam = false;
  render(); toast('Keluar dari dashboard supervisor');
  tarikMaster().then(render).catch(() => {});
}
// Mode server: cek NRP di server (fungsi masuk_petugas). Mengisi nrpErr bila gagal.
async function cekNrpServer(p) {
  const v = $('#nrp')?.value || '';
  if (!normNrp(v)) { nrpErr = 'NRP belum diisi.'; return false; }
  if (!navigator.onLine) { nrpErr = 'Perlu sinyal untuk masuk. Coba lagi saat ada sinyal.'; return false; }
  const btn = $('[data-act=masuk]'); if (btn) { btn.disabled = true; btn.querySelector('span').textContent = 'Memeriksa NRP…'; }
  nrpErr = await nrpServer(p, v);
  return !nrpErr;
}
// Cocokkan NRP di server dan hubungkan sesi HP ini ke petugas p. Hasil: '' bila berhasil, atau pesan kesalahan.
async function nrpServer(p, v) {
  try {
    await sesiPetugas();
    const { data, error } = await sbP.rpc('masuk_petugas', { p_petugas: p.id, p_nrp: v });
    if (error) throw error;
    if (data.ok) return '';
    return data.alasan === 'terkunci' ? `Terlalu banyak percobaan. Coba lagi dalam ${Math.ceil(data.detik / 60)} menit.`
      : data.alasan === 'tidak_ada' ? 'Nama ini sudah tidak terdaftar. Muat ulang halaman.'
      : `NRP tidak cocok dengan ${namaP(p)}.${data.sisa <= 5 ? ` Sisa ${data.sisa} percobaan.` : ''}`;
  } catch (e) {
    return /anonymous/i.test(e?.message || '') ? 'Login petugas belum diaktifkan di server (anonymous sign-in). Hubungi admin.' : pesanAwan(e, 'Tidak bisa memeriksa NRP');
  }
}
// Sesi terputus (sesiPutus): petugas mengisi NRP lagi tanpa keluar, jadi laporan di antrean tidak hilang lalu langsung dikirim.
let sambungErr = '';
const putusTeks = () => { const q = R.filter(r => r.sync === 'antri').length; return q ? `${q} laporan belum terkirim dan tetap aman di HP ini.` : 'Laporan baru belum bisa dikirim.'; };
const putusBanner = () => `<section class="putus"><span class="putus-i">${ic('lock', 20)}</span><div class="putus-t"><b>Sesi login terputus</b><small>${putusTeks()} Masukkan NRP Anda untuk menyambung lagi.</small></div><button type="button" class="btn sm putus-b" data-act="sambung">Masukkan NRP</button></section>`;
function bukaSambung() {
  const m = $('#menu');
  if (!CLOUD || !sesiPutus || !me || m.open) return;
  m.innerHTML = `<div class="grab"></div><div class="sheet-h"><b>Sesi login terputus</b><small>${esc(namaP(me))} ∙ ${esc(kapal()?.nama || '')}</small></div>
<p class="callout bad">${ic('alert', 16)} Server tidak lagi mengenali HP ini. ${putusTeks()} Masukkan NRP Anda untuk menyambung lagi.</p>
<label class="lbl" for="nrpS">NRP</label>
<div class="pw-f">${ic('lock')}<input id="nrpS" type="password" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" inputmode="numeric" placeholder="Masukkan NRP Anda" aria-describedby="nrpS-h"${sambungErr ? ' aria-invalid="true"' : ''}><button type="button" class="caret" data-act="pwShow" aria-label="Tampilkan NRP">${ic('eye')}</button></div>
${sambungErr ? `<p class="pw-err" id="nrpS-h" role="alert">${ic('alert', 16)}${esc(sambungErr)}</p>` : '<small class="note-s nrp-h" id="nrpS-h">Laporan di antrean tidak dihapus.</small>'}
<button type="button" class="btn primary big" data-act="sambungKirim"><span>Sambungkan dan kirim</span>${ic('chev')}</button>
<button type="button" class="btn ghost" style="width:100%;margin-top:8px" data-act="closeMenu">Nanti</button>`;
  m.showModal();
  if (!matchMedia('(pointer:coarse)').matches) $('#nrpS')?.focus();
}
async function sambungKirim() {
  const v = $('#nrpS')?.value || '', btn = $('[data-act=sambungKirim]');
  if (!normNrp(v)) { sambungErr = 'NRP belum diisi.'; $('#menu').close(); return bukaSambung(); }
  if (!navigator.onLine) { sambungErr = 'Perlu sinyal untuk menyambung. Coba lagi saat ada sinyal.'; $('#menu').close(); return bukaSambung(); }
  if (btn) { btn.disabled = true; btn.querySelector('span').textContent = 'Memeriksa NRP…'; }
  sambungErr = await nrpServer(me, v);
  $('#menu').close();
  if (sambungErr) return bukaSambung();
  toast('HP tersambung lagi. Mengirim laporan…');
  tandaiPutus(false);
}

/* ---------- Kerangka & router ---------- */
const NAV = [['home', 'Beranda', 'home'], ['aktivitas', 'History', 'anchor'], ['dokumen', 'Dokumen', 'doc'], ['riwayat', 'Riwayat', 'clock']];
const VIEWS = { home: vHome, pilih: vPilih, rutin: vRutin, lihat: vLihat, aktivitas: vAktivitas, mulai: vAktivitas, kondisi: vKondisi, selesai: vSelesai, dokumen: vDokumen, sounding: vSounding, lop: vLop, doklain: vDokLain, riwayat: vRiwayat, detail: vDetail, koreksi: vKoreksi, susulan: vSusulan, clearance: vClearance };
const SUP = { dashboard: vDashboard, laporan: vLaporan, armada: vArmada, penugasan: vPenugasan, petugas: vPetugas, kapal: vKapal, checkpoint: vCheckpoint, boarding: vBoarding };
const app = $('#app');
const route = () => { const [r = '', ...a] = location.hash.replace(/^#\/?/, '').split('/'); return { r, a }; };
const go = h => { if (location.hash === h) render(); else location.hash = h; };
function top(v) {
  const dark = document.documentElement.dataset.theme === 'dark', full = me && !v.wide && !v.ro;
  return `<header class="top"><img class="hlogo" src="logo.svg" alt="SmartPatrol OPR" width="36" height="36">${v.back ? `<a class="ib" href="${v.back}" aria-label="Kembali">${ic('back', 22)}</a>` : ''}<div class="tt">${v.title ? `<b>${esc(v.title)}</b>` : ''}${v.sub ? `<small>${esc(v.sub)}</small>` : ''}</div>${full ? `<span id="sync" class="sync">${syncBadge()}</span>` : ''}<button type="button" class="ib" data-act="theme" aria-label="${dark ? 'Ganti ke mode terang' : 'Ganti ke mode gelap'}">${ic(dark ? 'sun' : 'moon')}</button>${v.right || (full ? `<button type="button" class="ib" data-act="menu" aria-label="Menu">${ic('dots')}</button>` : '')}</header>`;
}
function render() {
  const { r, a } = route();
  if (me && FORM_LAPOR.includes(r) && kunciOnb() && !(['koreksi', 'susulan'].includes(r) && offAt(kapal()))) { history.replaceState(null, '', '#/home'); toast(offAt(kapal()) ? 'Kapal sudah offboard, jadi laporan baru tidak bisa diisi.' : 'Kapal belum onboard. Tekan Mulai onboard di Beranda dulu.'); return render(); }
  // Kapal petugas bisa saja dihapus supervisor: hitung ulang penugasannya, atau kembali ke pilih nama.
  if (me && !kapal()) { me = asMe(me); if (!me.kapal) { me = null; F = null; } }
  const v = SUP[r] ? (supOk() ? SUP[r](...a) : vSupLogin()) : !me ? vPilih() : (VIEWS[r] || vHome)(...a);
  const act = document.activeElement, aid = act && act !== document.body ? act.id : '', caret = act?.selectionStart;
  document.body.classList.toggle('wide', !!v.wide);
  const tab = { kondisi: 'home', mulai: 'aktivitas', selesai: 'aktivitas', sounding: 'dokumen', lop: 'dokumen', doklain: 'dokumen', rutin: 'home', lihat: 'home', detail: 'riwayat', koreksi: 'riwayat', susulan: 'riwayat', clearance: 'home' }[r] || r || 'home';
  // Menu bawah tetap tampil di semua halaman petugas; tombol aksi (Kirim/Simpan) duduk tepat di atasnya.
  // Supervisor yang membuka kapal dari dashboard (v.tabs) mendapat menu bawah yang sama, menuju tampilan hanya-lihat.
  const tabs = v.tabs, showNav = !!tabs || (!!me && !SUP[r] && !v.wide);
  const nav = showNav ? `<nav class="nav" aria-label="${tabs ? 'Menu kapal (hanya lihat)' : 'Menu petugas'}">${NAV.map(([k, l, i]) => `<a href="${tabs ? (k === 'home' ? tabs.base : `${tabs.base}/${k}`) : `#/${k}`}"${(tabs ? tabs.cur : tab) === k ? ' aria-current="page"' : ''}>${ic(i, 22)}<span>${l}</span></a>`).join('')}</nav>` : '';
  document.body.classList.toggle('hasnav', showNav);
  document.body.classList.toggle('hasbar', !!v.bar);
  app.innerHTML = `${v.top ?? top(v)}<main id="main" class="${v.cls || ''}">${v.body}</main>${v.bar ? `<div class="bar">${v.bar}</div>` : ''}${nav}`;
  if (aid) { const el = document.getElementById(aid); if (el && el !== document.activeElement) { el.focus({ preventScroll: true }); try { if (caret != null) el.setSelectionRange(caret, caret); } catch { /* input tanpa caret */ } } }
}

/* ---------- Umpan balik ---------- */
let ttimer;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(ttimer); ttimer = setTimeout(() => t.classList.remove('show'), 3400); }
function done(msg) { toast(CLOUD && sesiPutus ? 'Tersimpan di HP. Laporan terkirim setelah NRP dimasukkan lagi (tombol Perlu NRP di atas).' : msg || (online() ? 'Laporan tersimpan, sedang dikirim…' : 'Tersimpan di HP. Akan dikirim otomatis saat ada sinyal.')); sync(); }
function showErr(e) { F.err = e; render(); requestAnimationFrame(() => $('[role=alert]')?.scrollIntoView({ block: 'center', behavior: 'smooth' })); }
function changed() { if (F) F.err = null; saveDraft(); render(); }

function openMenu() {
  const m = $('#menu'), off = LS.get('offline', false);
  m.innerHTML = `<div class="grab"></div><div class="sheet-h"><b>${esc(namaP(me))}</b><small>${esc(kapal().nama)} ∙ ${esc(kapal().jenis)}</small></div>
<button type="button" class="mi" data-act="ganti">${ic('user')}Ganti petugas</button>
${CLOUD ? '' : `<button type="button" class="mi" data-act="offline" aria-pressed="${off}">${ic('wifi')}Simulasikan tanpa sinyal<span class="tog${off ? ' on' : ''}"></span></button>`}
<a class="mi" href="#/dashboard">${ic('grid')}Dashboard supervisor</a>
${CLOUD ? '' : `<button type="button" class="mi danger" data-act="reset">${ic('trash')}Hapus data prototipe di HP ini</button>`}
<button type="button" class="btn ghost" style="width:100%;margin-top:12px" data-act="closeMenu">Tutup</button>`;
  m.showModal();
}

const ACT = {
  theme: () => { const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'; LS.set('theme', t); document.documentElement.dataset.theme = t; $('meta[name=theme-color]').content = t === 'dark' ? '#0a1630' : '#0b1f4b'; render(); },
  menu: openMenu,
  closeMenu: () => $('#menu').close(),
  nilaiSemua: el => nilaiSheet(el.dataset.j),
  nilaiPdf: el => unduhLewatTombol(el, pdfNilai, 'penilaian'),
  sambung: () => { sambungErr = ''; bukaSambung(); },
  sambungKirim,
  onbBuka: () => onbSheet(),
  masuk: async () => {
    const p = asMe(PETUGAS.find(x => x.id === pickId)); if (!p) return;
    if (!p.kapal) return toast('Petugas ini off duty bulan ini.');
    if (!(CLOUD ? await cekNrpServer(p) : cekNrp(p))) { $('#assign').innerHTML = assignBox(); return $('#nrp')?.focus(); }
    me = p; sesiPutus = false; if (CLOUD) tarikLaporan(sbP, 3).then(n => { if (n) render(); }).catch(() => {}); LS.set('petugas', me.id); LS.set('lastPetugas', me.id); F = null; go('#/home'); toast(`Selamat bertugas, ${namaP(me)}. Kapal: ${kapal().nama}`); setTimeout(() => cekKondisi(), 2500);
  },
  toggleOpts: () => { const wasOpen = $('#combo').hasAttribute('data-open'); $('#q').focus(); openOpts(!wasOpen); },
  ganti: () => {
    const q = R.filter(r => r.sync === 'antri').length;
    if (CLOUD && q) return toast(`Masih ada ${q} laporan yang belum terkirim. Tunggu sampai terkirim sebelum ganti petugas.`);
    if (CLOUD) sbP.rpc('keluar_petugas').then(() => {}, () => {});
    $('#menu').close(); LS.del('petugas'); sesiPutus = false; pickId = me?.id || null; Q = namaP(me); me = null; F = null; go('#/pilih'); },
  supMenu,
  supGo: el => { $('#menu').close(); go(el.dataset.h); scrollTo(0, 0); },
  supOutM: () => { $('#menu').close(); ACT.supOut(); },
  cpAdd: () => cpSheet(''),
  cpEdit: el => cpSheet(el.dataset.k),
  cpDel: el => hapusCp(el.dataset.k),
  cpMove: el => { const i = +el.dataset.i, j = i + +el.dataset.d; if (j < 0 || j >= NT()) return; [TITIK[i], TITIK[j]] = [TITIK[j], TITIK[i]]; simpanTitik(); render(); toast(`Urutan ${TITIK[j].nama} diubah`); },
  cpItemAdd: () => { ubahCp(v => v.items.push(['', '', ''])); [...document.querySelectorAll('.cp-el input')].pop()?.focus(); },
  cpItemDel: el => ubahCp(v => v.items.splice(+el.dataset.i, 1)),
  cpItemMove: el => ubahCp(v => { const i = +el.dataset.i, j = i + +el.dataset.d; if (j >= 0 && j < v.items.length) [v.items[i], v.items[j]] = [v.items[j], v.items[i]]; }),
  supOut: () => { if (CLOUD) return keluarSupervisor(); sessionStorage.removeItem('sp.sup'); render(); toast('Keluar dari dashboard supervisor'); },
  pwShow: el => { const i = el.parentElement.querySelector('input'), show = i.type === 'password', apa = i.id.startsWith('nrp') ? 'NRP' : 'password'; i.type = show ? 'text' : 'password'; el.setAttribute('aria-label', `${show ? 'Sembunyikan' : 'Tampilkan'} ${apa}`); el.innerHTML = ic(show ? 'eyeoff' : 'eye'); i.focus(); },
  setMaps: el => { const tm = getP(F, el.dataset.p); tm.pos = posisi(); tm.dimana = mapsUrl(tm.pos); changed(); },
  refreshEnv: () => { toast('Memperbarui lokasi dan cuaca…'); locate(); },
  offline: () => { const off = !LS.get('offline', false); LS.set('offline', off); $('#menu').close(); render(); toast(off ? 'Mode tanpa sinyal aktif. Laporan baru akan antre di HP.' : 'Sinyal kembali. Mengirim antrean…'); sync(); },
  reset: async () => { if (!confirm('Hapus semua laporan prototipe di HP ini? Tindakan ini tidak bisa dibatalkan.')) return; await clearR(); hapusPdfHarian(); R = []; ONB = []; LS.del('closed'); LS.del(draftKey()); F = null; $('#menu').close(); render(); toast('Data prototipe dihapus'); },
  // Simpan bagian patroli: isian tetap divalidasi; kalau lengkap, simpan ke draf lalu kembali ke beranda.
  simpanBagian: async () => {
    if (new Date() >= slotInfo(F.key, F.tanggal).end) { toast('Waktu shift sudah habis. Laporan tidak bisa disimpan.'); F = null; return go('#/home'); }
    const e = errRutin(F.step); if (e.length) return showErr(e);
    const n = ['Kondisi', ...TITIK.map(T => T.nama)][F.step];
    // Bagian Kondisi: pergantian aktivitas kapal (jawaban "Tidak") langsung dicatat ke aktivitas kapal dan badge Beranda.
    const ganti = F.step === 0 && F.h.ganti?.kondisi && (F.h.masih === 'Tidak' || !kondisiJalan(mine()));
    if (F.step === 0 && !(await terapkanAktPatroli())) return;
    F.err = null; saveDraft(); go('#/home'); scrollTo(0, 0); if (!ganti) toast(`${n} tersimpan`);
  },
  korLanjut: () => { const e = errRutin(F.step); if (e.length) return showErr(e); F.err = null; F.step = Math.min(NT() + 1, F.step + 1); saveDraft(); render(); scrollTo(0, 0); },
  kirimKoreksi: () => kirimKoreksi(),
  korMulai: () => { const e = errKorMulai(); if (e.length) return showErr(e); F.mulai = true; F.step = 0; F.err = null; saveDraft(); render(); scrollTo(0, 0); },
  korUbahJ: () => { F.mulai = false; F.err = null; saveDraft(); render(); scrollTo(0, 0); },
  korBatal: () => { if (!confirm('Batalkan koreksi? Perubahan yang belum dikirim dihapus.')) return; const id = F?.id; LS.del(korKey()); F = null; go(id ? `#/detail/${id}` : '#/riwayat'); },
  prev: () => { F.err = null; F.step = Math.max(0, F.step - 1); saveDraft(); render(); scrollTo(0, 0); },
  pickShift: el => { homeShift = el.dataset.k; render(); },
  lihatShift: el => { lihatShift = { kid: el.dataset.kid, tg: el.dataset.tg, key: el.dataset.k }; render(); },
  // Penugasan petugas
  pgMonth: el => { pgM = geserBulan(pgM || bulanKey(), +el.dataset.n); pgErr = ''; render(); },
  pgClear: () => {
    if (bulanStatus(pgM) !== 'rencana' || !confirm('Kosongkan semua penugasan di bulan ini? Semua petugas jadi off duty.')) return;
    const all = LS.get('tugas', {}); all[pgM] = Object.fromEntries(KAPAL.map(k => [k.id, []])); LS.set('tugas', all); render(); toast('Penugasan bulan ini dikosongkan');
  },
  pgSet: el => pgSetDone(el.dataset.p, el.dataset.k),
  kapalAdd: () => kapalSheet(''),
  ptAdd: () => petugasSheet(''),
  ptEdit: el => petugasSheet(el.dataset.id),
  ptDel: el => hapusPetugas(el.dataset.id),
  ptImp: () => { const i = $('#xlsin'); i.value = ''; i.click(); },
  impMode: el => { impor.mode = el.dataset.m; imporSheet(); },
  impKapal: () => { impor.hapusKapal = !impor.hapusKapal; imporSheet(); },
  impGo: jalankanImpor,
  kapalEdit: el => kapalSheet(el.dataset.id),
  kapalDel: el => hapusKapal(el.dataset.id),
  kapalRuteAdd: () => { ubahRute(r => r.push('')); [...document.querySelectorAll('.krute input')].pop()?.focus(); },
  kapalRuteDel: el => ubahRute(r => r.splice(+el.dataset.i, 1)),
  pgAdd: el => {
    const kid = el.dataset.k, map = tugasBulan(pgM), on = new Set(Object.values(map).flat());
    const off = PETUGAS.filter(p => !on.has(p.id)).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    pgSheet(`<div class="sheet-h"><b>Tambah petugas</b><small>${esc(shipName(kid))} ∙ pilih dari daftar off duty</small></div>${off.length ? off.map(p => `<button type="button" class="mi" data-act="pgSet" data-p="${p.id}" data-k="${kid}">${ic('user')}<span>${esc(namaP(p))} <small class="muted">${esc(p.nip || '')}</small></span></button>`).join('') : '<p class="empty">Tidak ada petugas off duty. Ketuk nama petugas di kapal lain untuk memindahkannya, atau tambahkan petugas baru.</p>'}`);
  },
  pgPick: el => {
    const p = PETUGAS.find(x => x.id === el.dataset.p), cur = kapalOf(p.id, pgM), map = tugasBulan(pgM);
    pgSheet(`<div class="sheet-h"><b>${esc(namaP(p))}</b><small>${esc(p.nip || '')} ∙ ${cur ? `sekarang di ${esc(shipName(cur))}` : 'off duty'}</small></div><div class="pg-pick">${KAPAL.map(k => `<button type="button" class="mi" data-act="pgSet" data-p="${p.id}" data-k="${k.id}"${k.id === cur ? ' aria-current="true" disabled' : ''}>${ic('anchor')}<span>${esc(k.nama)} <small class="muted">${(map[k.id] || []).length} petugas</small></span></button>`).join('')}</div>${cur ? `<button type="button" class="mi danger" data-act="pgSet" data-p="${p.id}" data-k="">${ic('x')}Jadikan off duty</button>` : ''}`);
  },
  goto: el => { const sv = el.closest('svg')?.dataset || {}; if (sv.k) return go(sv.t ? `#/lihat/${sv.k}/${sv.t}/${el.dataset.s}` : `#/rutin/${sv.k}/${el.dataset.s}`); F.err = null; F.step = +el.dataset.s; saveDraft(); render(); scrollTo(0, 0); },
  editJam: el => { const d = getP(F, el.dataset.p), n = new Date(); d.jamEdit = true; d.jamManual = `${pad(n.getHours())}:${pad(n.getMinutes())}`; render(); $(`#${idOf(el.dataset.p + '.jamAlasan')}`)?.focus(); },
  addRow: () => { F.d.rows.push({ n: '', v: '', s: '', foto: [] }); render(); $(`#${idOf(`d.rows.${F.d.rows.length - 1}.n`)}`)?.focus(); },
  rmRow: el => { F.d.rows.splice(+el.dataset.i, 1); render(); },
  copyRows: () => { const p = prevSoundings()[0]; F.d.rows = p.data.rows.map(x => ({ n: x.n, v: '', s: '', foto: [] })); render(); toast(`${F.d.rows.length} titik disalin. Tinggal isi nilainya.`); },
  view: el => { const v = $('#viewer'); v.querySelector('img').src = el.querySelector('img').src; v.showModal(); },
  closeViewer: () => $('#viewer').close(),
  closeF: el => { const c = LS.get('closed', []); c.push(el.dataset.id); LS.set('closed', c); render(); toast('Temuan ditandai selesai ditindaklanjuti'); },
  // Halaman Laporan (supervisor)
  lpPreset: async el => {
    const f = lapFilter(), t = ymd(new Date()), p = el.dataset.p;
    if (p === 'semua') {
      try { f.dari = await awalLaporan(); } catch (e) { return toast(pesanAwan(e, 'Tanggal awal belum termuat')); }
    } else f.dari = { hari: t, 7: geserHari(t, -6), 30: geserHari(t, -29), bulan: t.slice(0, 8) + '01' }[p];
    f.sampai = t; f.preset = p; lapHal = 1; render();
  },
  lpSaring: () => { lapSaring = !lapSaring; render(); },
  lpTab: el => { lapTab = el.dataset.k; render(); },
  lpHal: el => { lapHal = Math.max(1, +el.dataset.n); render(); $('.lp-body')?.scrollIntoView({ block: 'start' }); },
  lpTog: el => { const d = el.dataset.d; if (lapBuka.has(d)) lapBuka.delete(d); else lapBuka.add(d); render(); },
  lpKapal: el => { const k = el.dataset.k; if (lapKapal.has(k)) lapKapal.delete(k); else lapKapal.add(k); render(); },
  // Buka/tutup semua tanggal di halaman yang sedang tampil.
  lpTogAll: el => { document.querySelectorAll('.lp-tg').forEach(b => (el.dataset.v === 'buka' ? lapBuka.add(b.dataset.d) : lapBuka.delete(b.dataset.d))); render(); },
  lpPdf: el => unduhPdf(el),
  // Rincian rekap
  rkTog: el => { const k = el.dataset.k; if (rinciBuka.has(k)) rinciBuka.delete(k); else rinciBuka.add(k); render(); },
  rkSemua: el => { document.querySelectorAll('.rkd [data-act=rkTog]').forEach(b => (el.dataset.v === 'buka' ? rinciBuka.add(b.dataset.k) : rinciBuka.delete(b.dataset.k))); render(); },
  rkUlang: () => { rekap.lagi = rinci.lagi = 0; render(); },
  rkPdf: el => unduhLewatTombol(el, () => pdfRinci(el.dataset.j), RINCI[el.dataset.j].label.toLowerCase()),
  // Laporan Standar / FORMAT DOMKER ke WhatsApp
  waBuka,
  // Shift bisa dipilih satu atau keduanya; minimal satu tetap terpilih.
  waShift: el => {
    const k = el.dataset.k, on = wa.keys.includes(k);
    if (on && wa.keys.length === 1) return toast('Pilih minimal satu shift');
    wa.keys = KEYS_SHIFT.filter(x => (x === k ? !on : wa.keys.includes(x)));
    document.querySelectorAll('.wa-sh .chip').forEach(b => b.setAttribute('aria-pressed', wa.keys.includes(b.dataset.k)));
    waSiapkan(); waSegar();
  },
  waUbahLink: () => { wa.teks = $('#waTeks')?.value ?? wa.teks; wa.ubahLink = true; waSheet(); $('#waLinkIn')?.focus(); },
  waBatalLink: () => { wa.teks = $('#waTeks')?.value ?? wa.teks; wa.ubahLink = false; waSheet(); },
  waSimpanLink: async el => {
    const v = ($('#waLinkIn')?.value || '').trim().replace(/^http:\/\//, 'https://');
    if (v && !WA_RE.test(v)) { toast('Link grup harus seperti https://chat.whatsapp.com/XXXX'); return $('#waLinkIn')?.focus(); }
    el.disabled = true;
    try { await simpanWaGrup(v); wa.teks = $('#waTeks')?.value ?? wa.teks; wa.ubahLink = !v; waSheet(); toast(v ? 'Link grup WhatsApp disimpan' : 'Link grup dihapus'); }
    catch (e) { el.disabled = false; toast(pesanAwan(e, 'Link belum tersimpan')); }
  },
  waKirim,
  lhPdf: el => unduhLaporanPdf(el),
  lvPdf: el => unduhLaporanPdf(el),
  lhSprin: async () => {
    const v = prompt('Nomor Surat Perintah untuk Laporan Harian (kosongkan untuk menghapus):', sprin());
    if (v == null) return;
    try { await simpanSprin(v.trim()); render(); toast(v.trim() ? 'Surat Perintah disimpan' : 'Surat Perintah dihapus'); }
    catch (e) { toast(pesanAwan(e, 'Surat Perintah belum tersimpan')); }
  },
  waSalin: () => { wa.teks = $('#waTeks')?.value ?? wa.teks; waSalinTeks().then(() => toast('Teks pesan disalin'), () => toast('Tidak bisa menyalin otomatis; pilih teksnya lalu salin manual.')); },
  waUnduh: () => { if (wa.pdf) waUnduhPdf(); },
  lpReset: () => { Object.assign(lapFilter(), { kapal: '', jenis: '', status: '', q: '' }); lapHal = 1; render(); },
  lpRetry: () => { arsip.gagal = ''; arsip.err = ''; render(); },
  lpCsv: unduhCsv,
  simpanKondisi,
  konfYa: async () => { const run = kondisiJalan(mine()); $('#menu').close(); if (!run) return; await save(konfirmasiRec(run, 'cek')); LS.del('tundaCek'); render(); done(`${AKT[run.akt].nama} dikonfirmasi masih berlangsung`); },
  konfGanti: () => { $('#menu').close(); F = null; go('#/kondisi'); },
  konfTunda: () => { LS.set('tundaCek', Date.now() + 15 * 60000); $('#menu').close(); },
  // Pengingat sounding → Sudah: pengingat hilang (juga di HP rekan dan dashboard supervisor), lalu halaman Laporan sounding dibuka.
  sdgSudah: async el => {
    const r = R.find(x => x.id === el.dataset.id); if (!r?.data.selesai) return;
    const now = new Date().toISOString(), rec = { ...r, sync: 'antri', updatedAt: now, data: { ...r.data, selesai: { ...r.data.selesai, soundingSudah: { at: now, petugasNama: namaP(me) } } } };
    await save(rec); sync(); bukaSounding(rec, '#/home');
  },
  // Onboarding
  onbIsi: el => { onbMulaiIsi(el.dataset.id, +el.dataset.n); go(`#/boarding/onboard/${el.dataset.id}/${el.dataset.n}`); scrollTo(0, 0); },
  onbItem: el => { const x = F.d.items[+el.dataset.i]; x.ada = !x.ada; changed(); $(`.bd-c[data-i="${el.dataset.i}"]`)?.focus({ preventScroll: true }); },
  onbSemua: () => { const v = !F.d.items.every(x => x.ada); F.d.items.forEach(x => { x.ada = v; }); changed(); },
  onbBatal: () => { F = null; if (onbRec(route().a[1], +route().a[2])) { render(); scrollTo(0, 0); } else go('#/boarding/onboard'); }, onbSimpan,
  // Exit clearance (offboard)
  obKirim, obBatal: el => obBatal(el.dataset.id), obPdf: el => unduhObPdf(el),
  obCek: el => { obV.cek[el.dataset.i] = obV.cek[el.dataset.i] === el.dataset.v ? '' : el.dataset.v; obV.err = ''; render(); },
  obSetuju: el => obPutus('setuju', el), obKembali: el => obPutus('kembali', el), obBuka: el => obPutus('menunggu', el),
  obToggle: el => { el.disabled = true; return setOffBuka([el.dataset.id], el.getAttribute('aria-checked') !== 'true'); },
  obBukaSemua: el => { const v = !!el.dataset.v, ids = KAPAL.filter(k => aktifJaga(k) && !!k.offBuka !== v).map(k => k.id); if (confirm(v ? `Buka offboard untuk ${ids.length} kapal?\n\nPetugas kapal-kapal itu bisa langsung mengisi data offboard.` : `Tutup offboard untuk ${ids.length} kapal?`)) return setOffBuka(ids, v); },
  ckAdd: () => ckSheet(''), ckEdit: el => ckSheet(el.dataset.k), ckDel: el => hapusCk(el.dataset.k),
  kirimRutin, simpanSelesai, simpanSounding, simpanSusulan, simpanLop, simpanDok,
};

/* ---------- Event ---------- */
document.addEventListener('click', e => {
  const li = e.target.closest('#opts li[data-pid]');
  if (li) return choose(li.dataset.pid);
  const el = e.target.closest('[data-chip],[data-act],[data-cam],[data-doc],[data-rm]');
  if (!el) return;
  const ds = el.dataset;
  if (ds.chip !== undefined) {
    if (el.hasAttribute('data-multi')) { const arr = [...(getP(F, ds.chip) || [])], i = arr.indexOf(ds.val); if (i >= 0) arr.splice(i, 1); else arr.push(ds.val); setP(F, ds.chip, arr); }
    else setP(F, ds.chip, getP(F, ds.chip) === ds.val ? '' : ds.val);
    if (ds.chip === 'h.cuaca') F.h.cuacaManual = true;
    // Butir ditandai "Tidak" / temuan lain / kejadian → buka blok 5W 1H dan isi When otomatis.
    const m = ds.chip.match(/^t\.(\d+)\.(?:items\.(\w+)|lain)$/), on = getP(F, ds.chip) === (ds.chip.endsWith('.lain') ? 'ya' : 'tidak');
    if (m && on) { const k = m[2] || 'lain', tm = F.t[m[1]].tm; seedTm(tm[k] ??= {}); F._open = `t.${m[1]}.tm.${k}`; }
    if (ds.chip === 'd.kejadian' && F.d.kejadian === 'ya') { seedTm(F.d.tm ??= {}); F._open = 'd.tm'; }
    if (ds.chip === 'h.aks.kejadian' && F.h.aks.kejadian === 'ya') { seedTm(F.h.aks.tm ??= {}); F._open = 'h.aks.tm'; }
    changed(); delete F?._open; return;
  }
  if (ds.cam !== undefined || ds.doc !== undefined) {
    pending = { p: ds.cam ?? ds.doc, label: ds.label, max: +ds.max };
    const input = $(ds.cam !== undefined ? '#cam' : '#docin'); input.value = ''; input.click();
    return;
  }
  if (ds.rm !== undefined) { getP(F, ds.rm).splice(+ds.i, 1); return changed(); }
  const fn = ACT[ds.act];
  if (fn) { e.preventDefault(); fn(el); }
});
document.addEventListener('input', e => {
  const el = e.target;
  if (el.id === 'pgq') { pgQ = el.value; return render(); }
  if (el.id === 'kpq') { kpQ = el.value; return render(); }
  if (el.id === 'ptq') { ptQ = el.value; return render(); }
  if (el.dataset.ob && obV) { if (el.dataset.ob === 'at') obV.at = el.value; else obV.cat[el.dataset.ob] = el.value; return; }
  if (el.id === 'waTeks') { wa.teks = el.value; return; }
  if (el.id === 'lpQ') { lapFilter().q = el.value; lapHal = 1; return render(); }
  if (el.id === 'q') { Q = el.value; if (pickId && namaP(PETUGAS.find(p => p.id === pickId)) !== Q) { pickId = null; nrpErr = ''; $('#assign').innerHTML = assignBox(); } openOpts(true); return; }
  if (el.dataset.bind && F) { setP(F, el.dataset.bind, el.value); saveDraftSoon(); }
});
// Dropdown nama: buka saat fokus, tutup saat klik di luar, navigasi dengan panah/Enter/Esc.
document.addEventListener('focusin', e => { if (e.target.id === 'q' && $('#opts')?.hidden) openOpts(true); });
document.addEventListener('mousedown', e => { if (e.target.closest('#opts')) e.preventDefault(); });
document.addEventListener('pointerdown', e => { if ($('#combo') && !e.target.closest('#combo')) openOpts(false); });
// Penugasan: seret nama petugas ke kartu kapal (atau ke Off duty).
document.addEventListener('dragstart', e => { const d = e.target.closest?.('[data-drag]'); if (d) { e.dataTransfer.setData('text/plain', d.dataset.drag); e.dataTransfer.effectAllowed = 'move'; d.classList.add('dragging'); } });
document.addEventListener('dragend', e => { e.target.closest?.('[data-drag]')?.classList.remove('dragging'); document.querySelectorAll('.over').forEach(x => x.classList.remove('over')); });
document.addEventListener('dragover', e => { const z = e.target.closest?.('[data-drop]'); if (!z) return; e.preventDefault(); document.querySelectorAll('.over').forEach(x => x !== z && x.classList.remove('over')); z.classList.add('over'); });
document.addEventListener('drop', e => {
  const z = e.target.closest?.('[data-drop]'); if (!z) return; e.preventDefault();
  const pid = e.dataTransfer.getData('text/plain'); if (!PETUGAS.some(p => p.id === pid) || kapalOf(pid, pgM) === (z.dataset.drop || null)) return render();
  pgSetDone(pid, z.dataset.drop);
});
// Titik di blueprint (SVG role=button) bisa dibuka dengan Enter/Spasi.
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches?.('g[role=button][data-act]')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true })); }
});
document.addEventListener('keydown', e => {
  if (e.target.id === 'nrp' && e.key === 'Enter') { e.preventDefault(); return ACT.masuk(); }
  if (e.target.id === 'nrpS' && e.key === 'Enter') { e.preventDefault(); return sambungKirim(); }
  if (e.target.id !== 'q') return;
  const list = optList();
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    if ($('#opts').hidden) openOpts(true);
    optIdx = Math.max(0, Math.min(list.length - 1, optIdx + (e.key === 'ArrowDown' ? 1 : -1))); renderOpts();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    if (list[optIdx]) choose(list[optIdx].id); else if (list.length === 1) choose(list[0].id); else if (pickId) $('#nrp')?.focus();
  } else if (e.key === 'Escape') openOpts(false);
});
// Field yang memengaruhi tampilan lain dirender ulang setelah selesai diisi; jeda singkat agar fokus sudah pindah dulu.
// Saringan halaman Laporan.
const LP_FIELD = { lpDari: 'dari', lpSampai: 'sampai', lpKapal: 'kapal', lpJenis: 'jenis', lpStatus: 'status' };
document.addEventListener('change', e => {
  if (e.target.id === 'waTgl') { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) { wa.tg = e.target.value; waSiapkan(); waSegar(); } return; }
  const k = LP_FIELD[e.target.id]; if (!k) return;
  const f = lapFilter(), v = e.target.value;
  if ((k === 'dari' || k === 'sampai') && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return; // tanggal belum lengkap diketik
  f[k] = v; if (k === 'dari' || k === 'sampai') f.preset = ''; lapHal = 1; render();
});
document.addEventListener('change', e => {
  if (!e.target.hasAttribute?.('data-re') || !F) return;
  setTimeout(() => {
    // CCTV: butir "Semua kamera menyala" mengikuti jumlah kamera yang diisi.
    const b = e.target.dataset.bind, c = /^t\.(\d+)\.(total|menyala)$/.exec(b);
    if (c && (F.kind === 'rutin' || F.kind === 'koreksi')) {
      const t = F.t[c[1]];
      if (t.total !== '' && t.menyala !== '') {
        const v = num(t.menyala) < num(t.total) ? 'tidak' : 'ya';
        if (t.items.nyala !== v) { t.items.nyala = v; if (v === 'tidak') { const tm = seedTm(t.tm.nyala ??= {}); tm.apa ||= `${num(t.total) - num(t.menyala)} dari ${num(t.total)} kamera mati: `; F._open = `t.${c[1]}.tm.nyala`; } }
      }
    }
    F.err = null; saveDraft(); render(); delete F._open;
  }, 120);
});

$('#cam').addEventListener('change', async e => {
  const f = e.target.files[0]; if (!f || !pending || !F) return;
  toast('Memproses foto…');
  try { const arr = getP(F, pending.p) || []; if (arr.length < pending.max) arr.push(await stamp(f, pending.label, true)); setP(F, pending.p, arr); changed(); toast('Foto ditambahkan'); }
  catch { toast('Foto tidak bisa dibaca. Coba ambil ulang.'); }
});
$('#docin').addEventListener('change', async e => {
  if (!pending || !F) return;
  const arr = getP(F, pending.p) || [];
  for (const f of [...e.target.files]) {
    if (arr.length >= pending.max) break;
    try {
      if (f.type === 'application/pdf') { if (f.size > 5e6) { toast('PDF maksimal 5 MB'); continue; } arr.push({ pid: uid(), type: f.type, name: f.name, src: await readURL(f) }); }
      else arr.push({ ...(await stamp(f, '', false)), name: f.name });
    } catch { toast(`Berkas ${f.name} tidak bisa dibaca`); }
  }
  setP(F, pending.p, arr); changed();
});
$('#xlsin').addEventListener('change', e => imporFile(e.target.files[0]));
$('#menu').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });
$('#viewer').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.close(); });
window.addEventListener('hashchange', () => { if ($('#menu').open) $('#menu').close(); render(); scrollTo(0, 0); });
window.addEventListener('online', () => { updSync(); sync(); if (CLOUD) segarkan(); });
window.addEventListener('offline', updSync);
// Segarkan jam/status tiap menit; halaman password tidak ikut (agar ketikan tidak terhapus).
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') return; setTimeout(() => cekKondisi(), 600); if (CLOUD && me) cekSesi().catch(() => {}); });
setInterval(() => { cekKondisi(); const r = route().r; if ((me && ['home', 'aktivitas', ''].includes(r)) || (['dashboard', 'armada'].includes(r) && supOk()) || (r === 'laporan' && supOk() && bolehRender())) render(); }, 60000);
setInterval(locate, 180000);
// Mode server: ambil data terbaru (supervisor tiap menit, HP petugas tiap 5 menit) dan kirim yang tertunda.
// Halaman berisi formulir tidak dirender ulang supaya isian tidak hilang.
// Halaman Laporan tidak dirender ulang saat saringannya sedang dipakai (supaya pemilih tanggal/daftar tidak tertutup).
const bolehRender = () => !$('#menu').open && !document.activeElement?.closest?.('.lp-f') && (['home', 'riwayat', 'aktivitas', 'dokumen', 'dashboard', 'laporan', 'armada', 'penugasan', 'kapal', 'petugas', 'checkpoint'].includes(route().r) || (route().r === 'boarding' && (!route().a[1] || (route().a[0] === 'onboard' && F?.kind !== 'onboard'))) || (!me && !pickId && ['pilih', ''].includes(route().r)));
let segarKe = 0, awanErr = '';
async function segarkan() {
  if (!CLOUD || !navigator.onLine) return;
  try {
    if (supOk()) { await dorongAwan(); await tarikMaster(); await tarikLaporan(sbS, 7); await tarikOffboard(sbS); await tarikOnboarding(sbS); }
    else { await tarikMaster(); if (me) { await tarikLaporan(sbP, 3); await tarikOffboard(sbP); await tarikOnboarding(sbP); } }
    if (me) await cekSesi();
    awanErr = ''; sync(); if (bolehRender()) render();
  } catch (e) {
    console.warn('Gagal mengambil data server', e);
    awanErr = /anonymous/i.test(e?.message || '') ? 'Login petugas belum diaktifkan di server (anonymous sign-in). Hubungi admin.' : pesanAwan(e, 'Data dari server belum termuat');
    if (!PETUGAS.length && bolehRender()) render();
  }
}
if (CLOUD) setInterval(() => { segarKe++; if (supOk() || segarKe % 5 === 0) segarkan(); }, 60000);

/* ---------- Mulai ---------- */
// Batas waktu: IndexedDB di Safari iPhone dan kunci sesi Supabase kadang tidak pernah menjawab.
// Layar pertama tidak boleh menunggu tanpa batas; jawaban yang terlambat tetap dipakai saat datang.
const LEWAT = Symbol('lewat');
const batas = (p, ms) => Promise.race([Promise.resolve(p), new Promise(res => setTimeout(() => res(LEWAT), ms))]);
(async () => {
  me = asMe(PETUGAS.find(p => p.id === LS.get('petugas'))); if (me && !me.kapal) me = null; // off duty bulan ini
  if (document.documentElement.dataset.theme === 'dark') $('meta[name=theme-color]').content = '#0a1630';
  if (!me) { const last = PETUGAS.find(p => p.id === LS.get('lastPetugas')); if (last) { pickId = last.id; Q = namaP(last); } }
  // Laporan di HP dan sesi supervisor dibaca bersamaan, masing-masing paling lama 4 detik.
  const pLaporan = allR(), pSesi = CLOUD ? sbS.auth.getSession() : null;
  const terima = (lap, lambat) => {
    const onb = lap.filter(r => r.type === 'onboard'); lap = lap.filter(r => r.type !== 'onboard'); ONB = [...onb.filter(r => !ONB.some(x => x.id === r.id)), ...ONB];
    const ada = new Set(lap.map(r => r.id)); R = [...lap, ...R.filter(r => !ada.has(r.id))];
    if (lambat) { sync(); if (bolehRender()) render(); }
  };
  const sesi = ({ data }, lambat) => {
    if (!data?.session) return;
    supAktif = true; cekSupervisor().then(ok => { if (ok === false) keluarSupervisor(); });
    if (lambat && SUP[route().r]) render();
  };
  const [lap, ses] = await Promise.all([
    batas(pLaporan.catch(() => { toast('Penyimpanan HP tidak tersedia; laporan tidak akan tersimpan.'); return []; }), 4000),
    pSesi ? batas(pSesi.catch(() => ({ data: {} })), 4000) : null,
  ]);
  if (lap === LEWAT) {
    console.warn('IndexedDB belum menjawab setelah 4 detik');
    toast('Penyimpanan HP lambat merespons. Kalau laporan lama tidak muncul, tutup Safari/Chrome lalu buka lagi.');
    pLaporan.then(x => terima(x, true), () => {});
  } else terima(lap, false);
  if (ses === LEWAT) { console.warn('Sesi supervisor belum terbaca setelah 4 detik'); pSesi.then(x => sesi(x, true), () => {}); }
  else if (ses) sesi(ses, false);
  if (!location.hash) history.replaceState(null, '', me ? '#/home' : '#/pilih');
  render(); locate(); sync(); setTimeout(() => cekKondisi(), 1500);
  if (CLOUD) segarkan();
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
})().catch(e => { console.error('Gagal memulai aplikasi', e); window.SP_BOOT_FAIL?.(e); });
}
