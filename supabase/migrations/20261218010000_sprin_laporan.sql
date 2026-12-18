-- Nomor Surat Perintah untuk Laporan Harian (PDF) yang juga bisa diunduh petugas dari HP (halaman Riwayat).
-- Nomor disimpan supervisor di pengaturan 'privat.sprin'; kunci berawalan 'privat.' hanya terbaca supervisor.
-- Fungsi ini memberikannya kepada supervisor dan petugas yang sudah masuk dengan NRP (punya baris di tabel perangkat),
-- bukan kepada sesi anonim sembarang. Hasil null bila belum diisi atau pemanggil bukan keduanya.
create or replace function public.sprin_laporan() returns text
language sql stable security definer set search_path = '' as $$
  select case when (select private.is_supervisor()) or (select private.petugas_saya()) is not null
    then (select p.nilai #>> '{}' from public.pengaturan p where p.kunci = 'privat.sprin') end
$$;
revoke execute on function public.sprin_laporan() from public, anon;
grant execute on function public.sprin_laporan() to authenticated;
