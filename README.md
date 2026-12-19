# SmartPatrol OPR

Aplikasi web (PWA) pelaporan pengamanan kapal: patroli rutin 2× sehari, aktivitas kapal, laporan sounding, dan Letter of Protest, plus dashboard supervisor.

Dua mode, diatur di `config.js`:
- **Mode server (Supabase)**: `config.js` berisi URL proyek dan kunci publishable. Laporan, foto, login, dan data master tersimpan di Supabase. Langkah deploy: **[DEPLOY-SUPABASE.md](DEPLOY-SUPABASE.md)**.
- **Mode prototipe**: kosongkan nilai di `config.js`. Semua data hanya di perangkat, pengiriman disimulasikan, memakai data contoh dari `data.js`.

## Menjalankan

```
node serve.js
```

Buka http://localhost:5173. Di HP, buka alamat IP komputer ini (satu jaringan Wi-Fi), lalu "Tambahkan ke layar utama".

## Isi folder

| Berkas | Fungsi |
|---|---|
| `index.html` | Kerangka halaman |
| `styles.css` | Tampilan (mode terang default, mode gelap lewat tombol di header) |
| `app.js` | Semua layar, validasi, penyimpanan offline, kirim/ambil data Supabase |
| `config.js` | Alamat dan kunci publishable Supabase (kosong = mode prototipe) |
| `vendor/supabase.js` | Library supabase-js 2.120.0 (MIT), disimpan lokal supaya jalan offline |
| `vendor/jspdf*.js` | jsPDF 4.2.1 dan jsPDF-AutoTable 5.0.9 (MIT) untuk unduh PDF laporan supervisor |
| `supabase/migrations/` | Skema database, aturan akses (RLS), dan bucket Storage |
| `data.js` | Data dasar: pelabuhan, muatan, kategori; kapal & petugas contoh untuk mode prototipe |
| `sw.js`, `manifest.webmanifest`, `icon.svg` | Supaya bisa dipasang dan dibuka tanpa sinyal |

## Lokasi dan cuaca otomatis (gratis, tanpa API key)

- Nama tempat: BigDataCloud `reverse-geocode-client`. Kalau GPS HP mati, posisi diperkirakan dari jaringan dan ditandai "perkiraan jaringan".
- Cuaca, suhu, dan angin: Open-Meteo. Tinggi gelombang: Open-Meteo Marine (kosong kalau posisi di darat).
- Tanpa internet: dipakai data terakhir yang tersimpan, atau petugas mengisi sendiri.
- Koordinat kapal dikirim ke kedua layanan ini saat mengambil data. Pastikan hal ini disetujui IT/HSSE sebelum dipakai resmi.

## Masuk petugas

- Petugas memilih namanya, lalu kolom **NRP** muncul. NRP berfungsi sebagai password: tersamar saat diketik (bisa ditampilkan lewat ikon mata). Aplikasi baru masuk kalau NRP cocok dengan nama yang dipilih. Huruf besar/kecil, spasi, dan tanda hubung diabaikan.
- Nama petugas ditampilkan dengan pangkat lebih dulu (mis. "Kopka Mar Fajar Nugroho") di daftar pilih nama, header, penugasan, cap foto, dan laporan. Pencarian tetap memakai huruf awal nama.
- **Mode server**: NRP dicek di server (fungsi `masuk_petugas`). HP petugas tidak pernah menerima NRP, HP, atau KTP siapa pun. Salah 10 kali dalam 15 menit: dikunci 15 menit. Perlu sinyal saat masuk pertama kali.
- **Sesi login terputus** (mode server): sesi Supabase di browser bisa hilang, mis. perpanjangan token gagal saat sinyal putus-putus. Aplikasi lalu membuat sesi anonim baru yang belum lolos NRP, sehingga server menolak kirimannya. Aplikasi mendeteksinya lewat tabel `perangkat` (saat dibuka, saat kembali dari latar belakang, dan tiap 5 menit) atau saat server menolak kiriman. Pengiriman ditahan tanpa mengunggah ulang foto, header menampilkan tombol **Perlu NRP**, Beranda menampilkan banner merah, dan lembar NRP terbuka. Setelah NRP benar, sesi baru terhubung ke petugas dan antrean langsung terkirim; laporan di HP tidak dihapus. Admin juga bisa menyambungkan sesi dari Supabase dengan menambah baris `perangkat (user_id, petugas_id)`; HP lalu tersambung sendiri.
- **Mode prototipe**: dicek di HP; salah 5 kali, dikunci 60 detik. NRP contoh di `data.js`: `PTG-001` sampai `PTG-040`.

## Dashboard supervisor

- Setiap kartu kapal menampilkan semua checkpoint di gambar kapalnya, jumlah dan posisinya sama dengan halaman Checkpoint: hijau = aman, merah = ada temuan, abu-abu = belum diperiksa pada shift yang sedang berjalan.
- Di bawah nama kapal ada status kapal: **Belum onboard**, atau aktivitas kapal sekarang (**Berlayar**, **Labuh Jangkar**, **Loading**, **Discharge**, **Bunkering**) beserta lamanya. Kapal yang sudah onboard tapi belum mencatat aktivitas tertulis "Aktivitas belum dicatat".
- Pojok kanan atas kartu: jumlah titik patroli shift berjalan yang sudah diperiksa (**X/X**, mis. 3/5). Hijau = laporan terkirim, kuning = sedang diisi atau terlambat. Kapal yang belum onboard tidak punya hitungan. Security level tetap terlihat di tabel Kepatuhan hari ini.
- Titik yang sedang diisi: di mode server dikirim HP petugas saat mengisi patroli; di mode prototipe hanya terbaca dari draf di HP yang sama. Statusnya satu per kapal per shift: bila beberapa petugas satu kapal mengisi shift yang sama, yang terakhir mengisi yang tampil. Migrasi `20261217020000_patroli_berjalan_satu_kapal.sql` mengizinkan rekan satu kapal memperbarui status itu (sebelumnya ditolak server).
- **Belum onboard** = kapal tanpa start onboard di Data kapal: belum ada petugas di atas kapal. Kapal ini tidak dihitung tidak lapor: tidak masuk "X dari N kapal sudah lapor" dan "terlewat, tidak lapor", kartunya bergaris putus-putus, dan di tabel Kepatuhan, halaman Laporan, PDF, serta teks WhatsApp shiftnya tertulis "Belum onboard" (bukan Tidak lapor/Terlewat/Belum). Hal yang sama berlaku untuk shift sebelum start onboard (tanggal + jam): shift yang sudah selesai sebelum jam onboard tertulis "Belum onboard", bukan Terlewat.
- **Toleransi onboard** = shift yang sedang berjalan saat kapal onboard (jam onboard setelah shift dimulai). Shift ini tidak wajib dilaporkan dan tidak dihitung tidak lapor, tapi petugas boleh mengisi dan mengirim patrolinya sampai shift selesai; laporan yang dikirim dihitung sudah lapor seperti biasa. Shift sesudahnya wajib. Contoh: onboard 18 Des pukul 10.30 = Shift 1 tanggal 18 Toleransi onboard, Shift 2 wajib; onboard 18 Des pukul 19.30 = Shift 1 Belum onboard, Shift 2 Toleransi onboard, Shift 1 tanggal 19 wajib. Onboard tepat 06.00/18.00 (atau lebih awal) = shift itu wajib. Tampilannya:
  - Beranda petugas: kartu shift bertulisan "Toleransi onboard" (bergaris putus-putus) dan keterangan "boleh diisi dan dikirim sampai <jam selesai shift>"; titik patroli tetap bisa diisi. Setelah shift selesai tanpa laporan, titiknya tertulis "Toleransi onboard" (tidak bisa diketuk).
  - Dashboard: pill "Toleransi onboard", tidak masuk "X dari N kapal sudah lapor" dan "terlewat, tidak lapor"; kartu kapal bergaris putus-putus dan ada keterangan jumlah kapal Toleransi onboard. Checkpoint yang sedang diisi tetap terlihat.
  - Riwayat, halaman Laporan, dan PDF: "Toleransi onboard". Teks WhatsApp: kelompok tambahan **Toleransi onboard** (hanya bila ada kapalnya), mis. "1. MT Baskara (onboard 10.30)". Laporan Harian: "toleransi onboard (kapal onboard 10.30), patroli tidak wajib", tidak ditulis sebagai patroli tidak dilaporkan. Hari yang kapalnya hanya Toleransi onboard tetap punya Laporan Harian dan ikut FORMAT DOMKER.
  - Data lama yang hanya bertanggal (tanpa jam) tidak punya Toleransi onboard.
- **Detail kapal (hanya lihat)**: klik kartu kapal (atau nama kapal di tabel Kepatuhan hari ini) untuk membuka tampilan yang sama dengan HP petugas kapal itu: Beranda (status Shift 1/Shift 2, titik patroli, aktivitas berjalan, ringkasan hari ini), Aktivitas, Dokumen, Riwayat, dan detail tiap laporan beserta fotonya. Tidak ada formulir atau tombol isi/kirim/selesaikan. Patroli yang belum dikirim hanya terlihat status tiap checkpoint-nya (aman, ada temuan, belum diperiksa), bukan isiannya. Lokasi dan cuaca di beranda diambil dari laporan terakhir kapal, ditambah daftar petugas kapal bulan ini. Di mode server, riwayat mencakup laporan 7 hari terakhir.
- **Laporan (semua tanggal)**: menu **Laporan** berisi semua laporan, dikelompokkan per tanggal lalu per kapal. Saringan: rentang cepat (Hari ini, 7 hari, 30 hari, Bulan ini, Semua) atau tanggal dari–sampai, kapal, jenis laporan, status (ada temuan, patroli terlambat, patroli tidak lengkap), dan pencarian petugas/kapal/judul. Bagian **Saringan** dan tabel **Durasi aktivitas kapal** tertutup secara bawaan; ketuk judulnya untuk membuka atau menutup (tetap terbuka selama aplikasi terbuka). Saat tertutup, judul Saringan tetap menampilkan rentang tanggal dan saringan yang aktif. Tiap kapal menampilkan status Shift 1/Shift 2 di tanggal itu. Klik kapal untuk membuka tampilan yang sama dengan klik kapal di dashboard, tetapi untuk tanggal tersebut (dengan tombol pindah ke tanggal sebelum/sesudahnya); klik laporan untuk membuka isinya. Daftar dibagi per halaman berisi 10 tanggal; tiap tanggal bisa dilipat/dibuka (atau sekaligus lewat Tutup semua/Buka semua). Hasil saringan bisa diunduh sebagai **PDF** (A4 mendatar: ringkasan, lalu tabel per tanggal berisi kapal, status Shift 1/2, laporan, petugas, dan keterangan/temuan, plus daftar kapal yang tidak lapor patroli) atau CSV (pemisah titik koma, siap dibuka di Excel). PDF selalu berisi seluruh rentang tanggal yang dipilih, bukan hanya halaman yang sedang tampil. Pustaka PDF (`vendor/jspdf.umd.min.js` dan `vendor/jspdf.plugin.autotable.min.js`, MIT) baru dimuat saat tombol Unduh PDF ditekan. Tanggal patroli = tanggal shift, jadi Shift 2 yang dikirim lewat tengah malam tetap di tanggal mulainya. Di mode server, laporan di luar 7 hari terakhir diambil dari Supabase saat rentangnya dibuka (hanya di memori, tidak disimpan di HP), dan fotonya baru dimuat saat detail laporan dibuka.
- **Kirim ke WhatsApp** (halaman Laporan): pilih tanggal dan shift (bawaan: shift berjalan, atau shift sebelumnya bila shift berjalan baru dimulai kurang dari 2 jam). Aplikasi menyiapkan teks pesan sesuai template (judul **LAPORAN HARIAN PAM KAPAL OPERASIONAL**, daftar penerima "Kepada yth", kalimat pembuka berisi hari, tanggal, dan shift, lalu kapal dikelompokkan dalam **Selesai Patroli Rutin** (beserta "aman" atau jumlah temuannya), **Belum Selesai Patroli**, dan **Belum onboard** (belum onboard pada shift itu), masing-masing bernomor sendiri, lalu total temuan; aktivitas kapal tidak ditulis di teks, rinciannya ada di PDF) serta PDF satu shift (patroli, rincian temuan, aktivitas). Kop PDF WhatsApp dan PDF Laporan memakai logo putih PT Pertamina Patra Niaga (`logo-ppn-putih.png`); bila logo gagal dimuat, PDF tetap dibuat tanpa logo. Ada dua tombol hijau: **Laporan Standar** (PDF satu shift di atas) dan **FORMAT DOMKER** (Laporan Voyage semua kapal onboard dalam satu PDF, untuk voyage yang berjalan pada tanggal itu; tiap kapal mulai di halaman baru dengan nomor halamannya sendiri; kapal yang belum onboard atau belum punya nomor voyage dilewati). Keduanya membuka lembar WhatsApp yang sama dengan teks pesan yang sama; hanya PDF-nya yang berbeda. Teks bisa diubah sebelum dikirim. Di HP, tombol Kirim membuka menu Bagikan berisi PDF + teks: pilih WhatsApp lalu grupnya; teks ikut sebagai keterangan PDF (bila kolom keterangan kosong, tempel teks yang sudah disalin). Di laptop, PDF diunduh, teks disalin, dan grup WhatsApp dibuka; lampirkan PDF dulu, lalu tempel teks di kolom keterangan supaya PDF dan teks menjadi satu pesan. WhatsApp tidak mengizinkan aplikasi mengirim langsung ke grup tanpa dipilih.
- **Laporan Harian (PDF)**: di halaman Laporan, klik kapal pada suatu tanggal lalu tekan **Unduh Laporan Harian (PDF)**. Petugas (dan supervisor di detail kapal) juga bisa mengunduhnya dari halaman **Riwayat**: ikon PDF di kanan judul tiap tanggal, untuk hari saat kapal sudah onboard. Ikon (dan tombol supervisor) baru muncul setelah Shift 2 hari itu selesai (06.00 esok harinya), karena satu dokumen mencakup kedua shift; sebelum itu tombol supervisor diganti keterangan jam tersedianya. PDF baru dibuat saat diklik: laporan kapal untuk tanggal itu diambil dulu dari server (HP petugas tanpa sinyal: tanggal 3 hari terakhir memakai data di HP, tanggal yang lebih lama ditolak dengan pesan "perlu sinyal"). PDF yang sudah dibuat disimpan di HP (maksimal 40, IndexedDB terpisah); diklik lagi, PDF yang tersimpan langsung dipakai tanpa dibuat ulang, kecuali ada laporan baru/berubah untuk tanggal itu, nomor Surat Perintah atau personel berubah, atau status shift berubah (mis. start onboard diubah sehingga shift jadi Belum onboard). Simpanan PDF dihapus saat supervisor keluar. Satu kapal satu dokumen untuk satu hari (Shift 1 dan Shift 2, 06.00–06.00), mengikuti form "Laporan Harian Kegiatan Pengawalan dan Pengawasan Cargo, Bunker Kapal Sub Holding Downstream": Informasi Umum (nama kapal, Surat Perintah, hari & tanggal, waktu, cuaca, situasi umum, hal menonjol, personel; Letter of Protest bukan temuan, jadi tidak masuk Hal Menonjol), Deskripsi Kegiatan (urut jam; patroli rutin ditulis satu titik satu baris, mis. "08.30 Patroli ke Haluan kondisi aman", dengan jam dari foto pertama di titik itu; aktivitas kapal dan sounding ditulis "Pengawasan saat berlayar/labuh jangkar/loading/discharge/bunkering/sounding"), Tindak Lanjut & Dokumentasi (daftar dokumentasi dan maksimal 4 foto yang diperkecil di kotak Dokumentasi: foto temuan, atau foto patroli yang tersebar di kedua shift bila tidak ada temuan), dan tabel personel dengan kolom tanda tangan kosong untuk tanda tangan basah. Semua isian disusun otomatis dari laporan petugas; kaki halaman: "Laporan ini dihasilkan dari aplikasi SMARTPATROL langsung tanpa proses editing manual". Nomor **Surat Perintah** diisi supervisor lewat tombol Ubah di sebelahnya; mode server: tersimpan di tabel `pengaturan` (kunci `privat.sprin`, hanya terbaca supervisor), tidak di kode. HP petugas membaca nomornya lewat fungsi `sprin_laporan` (migrasi `20261218010000_sprin_laporan.sql`, hanya untuk supervisor dan petugas yang sudah masuk dengan NRP); sebelum migrasi dipasang, PDF dari HP petugas menulis "...".
- **Laporan Voyage (PDF, Format DOMKER)**: mengikuti form "Laporan Voyage Kegiatan Pengawalan dan Pengawasan Cargo, Bunker Kapal Sub Holding Downstream": 1. Informasi Umum (nama kapal, Surat Perintah, nomor voyage, port asal/tujuan, tanggal keberangkatan/tiba, muatan, cuaca, situasi umum, hal menonjol, personel, crew on board, disusun oleh, tanggal laporan), 2. Deskripsi Kegiatan (paragraf ringkas per hari), 3. Ringkasan Voyage (rute, durasi, kondisi keamanan per kegiatan), 4. Tindak Lanjut & Dokumentasi, tabel personel, dan "Mengetahui, (Kapten Kapal)".
  - Satu voyage = laporan patroli dengan **nomor voyage** yang sama. Nomor voyage, jumlah crew on board, nama kapten, dan port tujuan (boleh kosong) diisi petugas di langkah **Kondisi** patroli dan terisi otomatis dari patroli sebelumnya, jadi cukup diubah bila berganti. Patroli pertama setelah Loading baru dimulai menampilkan pengingat "Apakah ini voyage baru?". Nomor voyage di form Loading/Discharge terisi dari data itu (tetap bisa diubah).
  - Rentang voyage: dari awal shift patroli pertamanya (atau Loading/Discharge yang mencatat nomor itu) sampai voyage berikutnya dimulai. Port asal = lokasi Loading; tanggal keberangkatan/tiba = mulai/selesai Berlayar; port tujuan = isian manual, atau lokasi tiba/Discharge.
  - Bisa diunduh kapan saja, juga saat voyage masih berjalan (port tujuan/tanggal tiba "belum tiba"). Petugas: daftar **Laporan Voyage** di atas halaman Riwayat (ikon PDF tiap voyage). Supervisor: tombol di tampilan kapal per tanggal (voyage yang berjalan pada tanggal itu). Laporan seluruh voyage diambil dari server saat dibuat; PDF disimpan di HP dan dipakai ulang bila isinya tidak berubah (voyage berjalan: dibuat ulang tiap shift).
  - Laporan sebelum nomor voyage mulai diisi tidak masuk Laporan Voyage. Laporan Harian tetap ada.
- **Link grup WhatsApp** diisi supervisor di lembar WhatsApp. Mode server: tersimpan di tabel `pengaturan` (kunci `privat.wa_grup`); migrasi `20261217000000_pengaturan_privat.sql` membuat kunci berawalan `privat.` hanya terbaca supervisor. Jangan menulis link grup di kode, karena repo ini publik.
- **Mode server**: supervisor masuk dengan email + password (akun Supabase yang terdaftar di tabel `supervisor`, lihat DEPLOY-SUPABASE.md). Data dimuat ulang tiap menit. Saat keluar, data pribadi petugas dihapus dari perangkat.
- **Mode prototipe**: dikunci password; di kode hanya tersimpan hash SHA-256-nya (`SUP_HASH` di `app.js`). Sesi berakhir saat tab ditutup.

## Data kapal (supervisor)

- Tabel berisi kolom: Kapal (nama dan jenis), **Start onboard** (tanggal dan jam kapal mulai dijaga, mis. "18 Des 2026, 19.30", plus hari ke-berapa sejak tanggal itu), **Start location** (tempat kapal mulai dijaga), Petugas bulan ini, dan tombol Ubah/Hapus.
- Nomor IMO, call sign, dan rute tetap bisa diisi di formulir Ubah, tapi tidak ditampilkan di tabel. Pencarian mencakup nama, jenis, start location, IMO, call sign, dan rute.
- Mode server: tersimpan di kolom `mulai_jaga` dan `lokasi_jaga` tabel `kapal` (migrasi `20261217010000_kapal_mulai_jaga.sql`). Aplikasi versi lama yang menyimpan data kapal tidak menghapus kedua nilai itu.
- Start onboard kosong = kapal **Belum onboard** (lihat Dashboard supervisor). Start onboard diisi dari dua arah:
  - **Supervisor**: tanggal dan jam di formulir Ubah (jam wajib bila tanggal diisi, tidak boleh setelah sekarang). Shift yang dimulai setelah jam onboard wajib dilaporkan, shift yang sedang berjalan pada jam onboard Toleransi onboard, shift sebelumnya Belum onboard. Data lama yang hanya bertanggal tetap terbaca (shift bertanggal itu dan sesudahnya wajib dilaporkan) dan ditandai "jam belum diisi" di tabel; jamnya bisa dilengkapi lewat Ubah. Begitu jam diisi, aturan jam langsung berlaku juga untuk tanggal-tanggal yang sudah lewat (mis. start 16 Des diberi jam 19.30: Shift 1 tanggal 16 berubah dari Terlewat menjadi Belum onboard), di dashboard, Riwayat, Laporan, PDF, dan WhatsApp.
  - **Petugas di lapangan**: Beranda kapal yang belum onboard menampilkan kartu **Kapal belum onboard** dengan tombol **Mulai onboard** (tanggal, jam, dan lokasi dari GPS; bisa diubah, paling lama 31 hari lalu). Shift yang dimulai setelah jam onboard wajib dilaporkan; shift yang sedang berjalan Toleransi onboard (boleh diisi).
  - **Sebelum onboard, petugas tidak bisa mengisi laporan apa pun**: titik patroli (daftar dan gambar kapal), Catat/Ganti aktivitas, Selesaikan, serta sounding, Letter of Protest, dan dokumen lain tampil terkunci dengan tulisan "Tekan Mulai onboard dulu". Membuka formulir lewat tautan langsung atau tombol Kembali dialihkan ke Beranda. Satu-satunya jalan adalah tombol Mulai onboard. Kunci berlaku per kapal: begitu satu petugas atau supervisor mengisi start onboard, semua petugas kapal itu bisa mengisi (HP rekan menerimanya saat data dimuat ulang, paling lama 5 menit; menekan Mulai onboard sendiri juga langsung membuka kunci tanpa menimpa tanggal yang sudah ada).
  - Tabel Data kapal menampilkan pencatatnya: "Dicatat <petugas>" atau "Diisi supervisor". Bila supervisor mengubah tanggal atau jamnya, jam diganti isian supervisor dan nama pencatat dihapus.
  - Di Beranda petugas dan tampilan kapal supervisor, shift sebelum onboard menampilkan titik patroli bertulisan "Belum onboard" (tidak bisa diketuk), bukan "Tidak diperiksa"/"Shift sudah terlewat".
- Mode server, start onboard dari petugas: fungsi `mulai_onboard` (migrasi `20261218000000_mulai_onboard_petugas.sql`, kolom baru `mulai_jaga_at` dan `mulai_jaga_oleh`). Hanya petugas yang bertugas di kapal itu bulan ini, dan hanya bila kapal belum punya start onboard (tidak menimpa isian supervisor atau rekan). Tanpa sinyal, catatan disimpan di HP (`onbAntri`), langsung berlaku di HP itu, dan dikirim saat ada sinyal.
- HP supervisor hanya mengirim start onboard/start location untuk kapal yang isiannya diubah di HP itu, jadi start onboard yang baru dicatat petugas tidak tertimpa salinan lama di HP supervisor.
- Mode server: jam dari supervisor disimpan di kolom `mulai_jaga_at` lewat `simpan_kapal` yang sudah ada (tidak perlu migrasi baru).
- Mode prototipe: kapal contoh punya start onboard (tanggal + jam, sebagian di jam Shift 2) beberapa hari lalu, kecuali MT Embun Pagi, MT Lembayung, MT Samudra Biru, dan MT Wiratama (belum onboard, tanpa data contoh).

## Data petugas (supervisor)

- Halaman **Data petugas** berisi kolom: No, Nama, Pangkat, NRP, No HP, Tempat/tgl lahir, No KTP, Ukuran wearpack, Ukuran sepatu, Satuan, dan Kapal (penugasan bulan berjalan). Bisa tambah, ubah, hapus, dan cari.
- **Impor Excel** (.xlsx): membaca lembar pertama yang punya judul kolom NAMA dan NRP. Kolom lain seperti RUTE dilewati, dan sel kapal yang digabung (merge) ikut terbaca. Kapal yang belum ada di Data kapal ditambahkan otomatis. Pilihannya: ganti semua data petugas, atau tambahkan dan perbarui berdasarkan NRP.
- No KTP yang di Excel tersimpan sebagai angka (bukan teks) ditandai ⚠, karena Excel hanya menyimpan 15 digit dan digit terakhirnya bisa berubah jadi 0. Tanda hilang setelah datanya disimpan lewat Ubah.
- No KTP di tabel hanya tampil 4 angka terakhir; nomor lengkap ada di formulir Ubah.
- **Jangan masukkan data personel asli ke repo ini** (repo publik). Data asli diimpor dari Excel lewat aplikasi; di mode server tersimpan di Supabase dan hanya bisa dibaca supervisor.

## Shift dan penugasan

- Shift 1: 06.00–18.00. Shift 2: 18.00–06.00 (tanggal shift = tanggal mulai). Shift yang sudah lewat terkunci: isian yang sempat disimpan hanya bisa dilihat.
- Halaman **Penugasan petugas** (supervisor) mengatur petugas di tiap kapal per bulan. Bulan tanpa data meneruskan susunan bulan sebelumnya. Bulan lalu hanya bisa dilihat; "Kosongkan semua" hanya untuk bulan perencanaan.
- Petugas yang off duty bulan berjalan tidak bisa masuk. Petugas baru dari form supervisor masuk ke daftar off duty.
- Mode server: penugasan tersimpan di Supabase dan HP petugas ikut berubah (dimuat ulang tiap 5 menit dan saat ada sinyal).

## Aktivitas kapal dan History aktivitas

- Aktivitas kapal: **Berlayar**, **Labuh Jangkar**, **Loading**, **Discharge**, **Bunkering**. Operasi kapal berputar terus, jadi kapal selalu berada di salah satu aktivitas ini dan durasinya menyambung tanpa celah.
- **Kartu Aktivitas kapal di Beranda** menampilkan aktivitas sekarang, lamanya, dan petugas yang mencatat pergantiannya, dengan tombol **Ganti aktivitas**. Catat pergantian saat terjadi. Formulirnya: **Selesai** untuk aktivitas lama (mis. penghentian sementara, kejadian 5W 1H; nomor segel dan foto selesai Loading/Discharge opsional; foto Berlayar mulai/selesai opsional) dan **Mulai** untuk aktivitas baru (mis. posisi Sandar di dermaga / STS, jenis muatan, voyage, segel sebelum, foto), pada jam yang sama. Setelah Loading/Discharge/Bunkering, pilihan bawaannya Berlayar.
- **Dokumen sounding setelah Loading/Discharge/Bunkering**: saat aktivitas ini diselesaikan (berganti ke aktivitas apa pun), bagian Selesai berisi isian wajib **Sudah ada dokumen sounding? (Sudah/Belum)**.
  - **Sudah**: setelah disimpan, halaman Laporan sounding langsung terbuka dengan Aktivitas terkait dan tahap Sesudah sudah terisi.
  - **Belum**: badge kuning muncul di Beranda, tepat di bawah kartu Aktivitas kapal: "Tercatat selesai Loading 17 Des 14.30, sudah ada dokumen sounding?" dengan tombol **Sudah**. Tombol itu menghilangkan badge (juga di HP rekan satu kapal dan di tampilan supervisor) lalu membuka halaman Laporan sounding, walaupun formulirnya tidak jadi diisi. Badge juga hilang bila laporan sounding untuk aktivitas itu disimpan lewat menu Dokumen.
  - Supervisor melihat badge yang sama (tanpa tombol) di detail kapal, dan tanda **Sounding Loading belum** di kolom Aktivitas kapal dashboard. Jawaban dan waktu ditandai Sudah tercatat di detail aktivitas, keterangan Laporan, dan PDF.
  - Pilihan Aktivitas terkait di Laporan sounding kini juga berisi Bunkering.
- **Patroli** tidak lagi berisi isian aktivitas/kondisi kapal: langkah Kondisi hanya menampilkan aktivitas kapal dari Beranda (dan menyimpannya di laporan patroli), lalu security level, lokasi, dan cuaca.
- Sandar dan STS termasuk Loading/Discharge/Bunkering (isian Posisi kapal). Lepas sandar termasuk Berlayar. Kunjungan Tamu, Sandar, Lepas Sandar, STS, dan Lainnya tidak dicatat lagi; catatan lamanya tetap terbaca, dan yang masih berjalan bisa diselesaikan dari History.
- Butir patroli khusus sandar (gangway, tali tambat & rat guard) muncul saat aktivitas Loading, Discharge, atau Bunkering.
- **Cek aktivitas kapal** (saat aplikasi dibuka), **hanya untuk Loading, Discharge, dan Bunkering**: muncul bila aktivitas belum dipastikan lebih dari 2 jam, bila HP bergerak ≥5 knot, dan setelah sounding tahap Sesudah diunggah saat Loading/Discharge. Pilihannya: Ya masih, Sudah berganti (catat sekarang), atau Nanti (15 menit).
- **Dicatat terlambat**: jam pergantian yang diisi lebih dari 30 menit sebelum waktu mencatat wajib beralasan dan ditandai di History.
- Batas durasi wajar: Berlayar 72 j, Labuh Jangkar 48 j, Loading 24 j, Discharge 24 j, Bunkering 8 j (`BATAS_JAM` di `app.js`). Cek tiap 2 jam (`KONF_JAM`, aktivitas di `CEK_AKT`), tanda "belum dicek" di dashboard setelah 4 jam (`KONF_SUP`).
- **Beranda**: ringkasan laporan lain hari ini berisi sounding, LoP, dokumen lain, dan temuan (tanpa daftar aktivitas).
- **Supervisor**: kolom Aktivitas kapal di dashboard (lama, tanda melebihi batas atau belum dicek) dan jumlah "aktivitas perlu dicek"; tabel **Durasi aktivitas kapal** di halaman Laporan dan PDF (total & jumlah kali per kapal, rata-rata per kali); teks WhatsApp menyertakan jam dan durasi tiap aktivitas.
- Menu **History** berisi aktivitas sekarang, total durasi tiap aktivitas 30 hari terakhir, dan timeline dengan durasinya, terbaru di atas. Supervisor melihat timeline yang sama di detail kapal.

## Laporan dan offline

- Laporan selalu disimpan dulu di HP (IndexedDB), lalu dikirim saat ada sinyal. Foto dan PDF diunggah ke bucket Storage `laporan`; di database hanya tersimpan path-nya.
- HP petugas juga mengambil laporan kapalnya dari 3 hari terakhir, jadi rekan satu kapal melihat patroli yang sudah dikirim.
- Mode prototipe: "Terkirim" hanya simulasi, dan dashboard memakai data contoh untuk kapal yang belum punya laporan.

## Langkah berikutnya

1. Bot Telegram untuk temuan Darurat, LOP, dan kapal yang belum lapor.
2. Scan QR di titik patroli.
3. CAPTCHA (Cloudflare Turnstile) untuk login anonim, bila aplikasi dibuka untuk umum.
