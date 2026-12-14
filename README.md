# SmartPatrol OPR (prototipe)

Aplikasi web (PWA) pelaporan pengamanan kapal: patroli rutin 2× sehari, aktivitas kapal, laporan sounding, dan Letter of Protest, plus dashboard supervisor.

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
| `app.js` | Semua layar, validasi, penyimpanan offline, simulasi kirim |
| `data.js` | Data dasar: kapal, petugas, pelabuhan, kategori (isinya contoh) |
| `sw.js`, `manifest.webmanifest`, `icon.svg` | Supaya bisa dipasang dan dibuka tanpa sinyal |

## Lokasi dan cuaca otomatis (gratis, tanpa API key)

- Nama tempat: BigDataCloud `reverse-geocode-client`. Kalau GPS HP mati, posisi diperkirakan dari jaringan dan ditandai "perkiraan jaringan".
- Cuaca, suhu, dan angin: Open-Meteo. Tinggi gelombang: Open-Meteo Marine (kosong kalau posisi di darat).
- Tanpa internet: dipakai data terakhir yang tersimpan, atau petugas mengisi sendiri.
- Koordinat kapal dikirim ke kedua layanan ini saat mengambil data. Pastikan hal ini disetujui IT/HSSE sebelum dipakai resmi.

## Masuk petugas

- Petugas memilih namanya, lalu mengetik **NRP**. Aplikasi baru masuk kalau NRP cocok dengan nama yang dipilih. Huruf besar/kecil, spasi, dan tanda hubung diabaikan.
- Salah 5 kali berturut-turut: login dikunci 60 detik di HP itu.
- NRP contoh di `data.js`: `PTG-001` sampai `PTG-040` (kolom `nip`). Ganti dengan NRP asli. Petugas baru dari halaman Penugasan wajib diisi NRP-nya.
- Sama seperti password supervisor, ini penghalang di sisi HP saja; daftar NRP ikut terunduh ke HP. Untuk pemakaian resmi, cocokkan NRP di server.

## Dashboard supervisor

- Setiap kartu kapal menampilkan semua checkpoint di gambar kapalnya, jumlah dan posisinya sama dengan halaman Checkpoint: hijau = aman, merah = ada temuan, abu-abu = belum diperiksa pada shift yang sedang berjalan.
- Di bawah nama kapal ada status patroli shift berjalan: **Belum mulai**, **Berjalan** (draf patroli sudah mulai diisi, dengan jumlah titik yang sudah diperiksa), atau **Selesai** (laporan terkirim, dengan jamnya). Security level tetap terlihat di tabel Kepatuhan hari ini.
- Prototipe: status Berjalan hanya terbaca dari draf di HP yang sama, karena draf belum dikirim ke server.

- Dikunci dengan password. Di kode hanya tersimpan hash SHA-256-nya (`SUP_HASH` di `app.js`). Untuk mengganti password, hitung hash baru lalu ganti nilainya.
- Sesi supervisor berakhir saat tab browser ditutup, atau lewat tombol keluar di pojok kanan atas.
- Ini penghalang di sisi HP saja: data tetap tersimpan di perangkat. Untuk pemakaian resmi, kunci datanya di server (mis. Supabase Auth + Row Level Security).

## Data petugas (supervisor)

- Halaman **Data petugas** berisi kolom: No, Nama, Pangkat, NRP, No HP, Tempat/tgl lahir, No KTP, Ukuran wearpack, Ukuran sepatu, Satuan, dan Kapal (penugasan bulan berjalan). Bisa tambah, ubah, hapus, dan cari.
- **Impor Excel** (.xlsx): membaca lembar pertama yang punya judul kolom NAMA dan NRP. Kolom lain seperti RUTE dilewati, dan sel kapal yang digabung (merge) ikut terbaca. Kapal yang belum ada di Data kapal ditambahkan otomatis. Pilihannya: ganti semua data petugas, atau tambahkan dan perbarui berdasarkan NRP.
- No KTP yang di Excel tersimpan sebagai angka (bukan teks) ditandai ⚠, karena Excel hanya menyimpan 15 digit dan digit terakhirnya bisa berubah jadi 0. Tanda hilang setelah datanya disimpan lewat Ubah.
- No KTP di tabel hanya tampil 4 angka terakhir; nomor lengkap ada di formulir Ubah.
- **Jangan masukkan data personel asli ke repo ini** (repo publik). Data asli cukup diimpor dari Excel di perangkat supervisor; tersimpan di localStorage perangkat itu saja.

## Shift dan penugasan

- Shift 1: 06.00–18.00. Shift 2: 18.00–06.00 (tanggal shift = tanggal mulai). Shift yang sudah lewat terkunci: isian yang sempat disimpan hanya bisa dilihat.
- Halaman **Penugasan petugas** (supervisor) mengatur petugas di tiap kapal per bulan. Bulan tanpa data meneruskan susunan bulan sebelumnya. Bulan lalu hanya bisa dilihat; "Kosongkan semua" hanya untuk bulan perencanaan.
- Petugas yang off duty bulan berjalan tidak bisa masuk. Petugas baru dari form supervisor masuk ke daftar off duty.
- Prototipe: penugasan dan petugas baru tersimpan di perangkat supervisor saja. Untuk 20 kapal, simpan di server supaya HP petugas ikut berubah.

## Batasan prototipe

- Laporan disimpan di HP (IndexedDB). "Terkirim" masih simulasi; belum ada server.
- Dashboard memakai data contoh untuk kapal yang belum punya laporan di perangkat ini.
- Notifikasi Telegram, scan QR di titik patroli, dan arsip foto ke cloud belum dibuat.

## Langkah berikutnya

1. Supabase: tabel `laporan`, `aktivitas`, `dokumen`; foto ke Cloudflare R2.
2. Ganti fungsi `sync()` di `app.js` dengan unggah sungguhan.
3. Bot Telegram untuk temuan Darurat, LOP, dan kapal yang belum lapor.
