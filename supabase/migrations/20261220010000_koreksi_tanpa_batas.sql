-- Koreksi laporan patroli tidak lagi dibatasi waktu (sebelumnya: aplikasi 24 jam, server 7 hari). Server tetap menyimpan
-- salinan isi lama setiap kali isi laporan berubah di laporan_riwayat (hanya terbaca supervisor).
create or replace function private.laporan_catat_ubah() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.isi is not distinct from old.isi then return new; end if; -- kiriman ulang yang sama: tidak dicatat
  insert into public.laporan_riwayat (laporan_id, jenis, kapal_id, isi_lama) values (old.id, old.jenis, old.kapal_id, old.isi);
  return new;
end
$$;
revoke all on function private.laporan_catat_ubah() from public, anon, authenticated;
