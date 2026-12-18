# Deploy SmartPatrol OPR ke Supabase

Proyek Supabase: `vrxbfexmzsduokqmylha` (https://vrxbfexmzsduokqmylha.supabase.co)

## Sudah selesai

- [x] Skema database diterapkan (`supabase/migrations/`): 11 tabel, semua dengan Row Level Security.
- [x] Bucket Storage `laporan` (privat, maks 10 MB per berkas, JPG/PNG/PDF).
- [x] `config.js` berisi URL proyek dan kunci *publishable* (aman dipasang di web; akses data tetap dikunci RLS).
- [x] Aplikasi terhubung: login NRP dicek di server, laporan dan foto terkirim sungguhan, data master dari server.

## Yang perlu dilakukan di dashboard Supabase

### 1. Aktifkan login anonim (wajib, untuk login petugas)

**Authentication → Sign In / Providers → Allow anonymous sign-ins** → nyalakan → Save.

Petugas tidak punya email. HP petugas masuk dengan sesi anonim, lalu NRP-nya dicek oleh fungsi `masuk_petugas`. Tanpa langkah ini, halaman pilih nama menampilkan "Login petugas belum diaktifkan di server".

### 2. Naikkan batas login anonim (disarankan)

**Authentication → Rate Limits → Anonymous sign-ins**: bawaannya 30 per jam per alamat IP. Kalau banyak HP petugas memakai Wi-Fi yang sama saat pertama kali membuka aplikasi, naikkan mis. ke 150. (Sesi tersimpan di HP, jadi ini hanya terpakai saat pertama kali.)

### 3. Buat akun supervisor (wajib)

1. **Authentication → Users → Add user → Create new user**: isi email dan password, centang **Auto Confirm User**.
2. **SQL Editor**, jalankan (ganti emailnya):

```sql
insert into public.supervisor (user_id, nama)
select id, 'Nama Supervisor' from auth.users where email = 'supervisor@contoh.co.id';
```

Ulangi untuk setiap supervisor. Untuk mencabut akses: `delete from public.supervisor where user_id = (select id from auth.users where email = '...');`

### 4. Isi data

Buka aplikasi → **Masuk sebagai supervisor** → **Data petugas** → **Impor Excel** (file daftar personel). Kapal di kolom KAPAL ikut dibuat, dan penugasan bulan ini mengikuti file. Checkpoint memakai daftar bawaan sampai diubah di halaman Checkpoint.

## Hosting halaman web

Supabase menyimpan data, login, dan foto, tapi tidak menyajikan halaman aplikasinya. Pasang folder ini (berkas statis, tanpa build) di salah satu:

- **GitHub Pages**: Settings → Pages → Deploy from a branch → `main` / root.
- **Vercel / Netlify / Cloudflare Pages**: impor repo, tanpa build command, output = root.

Wajib **https**, supaya GPS, kamera, dan mode offline (service worker) jalan.

## Cara kerja keamanan

| Peran | Bisa membaca | Bisa mengubah |
|---|---|---|
| HP belum lolos NRP | Kapal, checkpoint, penugasan, nama + pangkat petugas | – |
| Petugas (lolos NRP) | + laporan & foto kapalnya sendiri | Laporannya sendiri; aktivitas di kapalnya (mis. menyelesaikan aktivitas rekan); start onboard kapalnya lewat `mulai_onboard`, hanya bila masih kosong |
| Supervisor | Semua, termasuk NRP, HP, KTP | Data kapal, petugas, penugasan, checkpoint, tanda temuan selesai |
| Tanpa login (kunci anon) | Tidak ada | Tidak ada |

- NRP salah 10 kali dalam 15 menit (per petugas atau per HP) → dikunci 15 menit.
- Menghapus petugas di halaman Data petugas langsung mengeluarkan HP yang sedang dipakainya.
- Fungsi bantu RLS ada di skema `private` (tidak terbuka lewat API).

## Catatan

- **Perubahan data master** dari dua supervisor pada saat bersamaan: yang terakhir menyimpan yang berlaku. Data dimuat ulang dari server tiap menit dan saat supervisor masuk.
- **Akun anonim** tidak dihapus otomatis oleh Supabase. Membersihkan yang tidak dipakai > 90 hari (HP itu perlu masuk NRP lagi):
  ```sql
  delete from auth.users where is_anonymous and created_at < now() - interval '90 days'
    and id not in (select user_id from public.perangkat);
  ```
- **Mode prototipe**: kosongkan `supabaseUrl` dan `supabaseKey` di `config.js` untuk mencoba tanpa server (data contoh, NRP contoh `PTG-001` dst).
- Migrasi baru: tambahkan file ke `supabase/migrations/` lalu jalankan `supabase db push`, atau tempel di SQL Editor.
