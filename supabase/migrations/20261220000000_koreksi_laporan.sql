-- Koreksi laporan patroli: petugas boleh mengoreksi laporan patroli sampai 24 jam setelah dikirim (dibatasi aplikasi), dengan
-- alasan yang dicatat di isi laporan (isi.data.koreksi). Server menambah dua pengaman:
-- 1. Setiap kali isi laporan berubah, salinan isi lama disimpan di laporan_riwayat (hanya terbaca supervisor, tidak bisa
--    diubah atau dihapus lewat aplikasi). Ini juga mencatat perubahan lewat jalur selain aplikasi.
-- 2. Petugas tidak bisa mengubah laporan patroli yang dikirim lebih dari 7 hari lalu. Batas di server lebih longgar dari
--    24 jam supaya koreksi yang dibuat tepat waktu di HP tanpa sinyal tetap diterima saat terkirim belakangan.

create table if not exists public.laporan_riwayat (
  id bigint generated always as identity primary key,
  laporan_id text not null,
  jenis text not null,
  kapal_id text not null,
  isi_lama jsonb not null,
  diubah_oleh uuid default auth.uid(),
  diubah_pada timestamptz not null default now()
);
create index if not exists laporan_riwayat_laporan_idx on public.laporan_riwayat (laporan_id, diubah_pada desc);
alter table public.laporan_riwayat enable row level security;
-- Hanya baca untuk supervisor; tidak ada policy tambah/ubah/hapus, jadi barisnya hanya ditulis trigger di bawah.
drop policy if exists laporan_riwayat_baca on public.laporan_riwayat;
create policy laporan_riwayat_baca on public.laporan_riwayat for select to authenticated using ((select private.is_supervisor()));

create or replace function private.laporan_catat_ubah() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.isi is not distinct from old.isi then return new; end if; -- kiriman ulang yang sama: tidak dicatat
  if old.jenis = 'rutin' and now() > old.dibuat + interval '7 days' and not private.is_supervisor() then
    raise exception 'Batas koreksi laporan patroli sudah lewat' using errcode = '42501';
  end if;
  insert into public.laporan_riwayat (laporan_id, jenis, kapal_id, isi_lama) values (old.id, old.jenis, old.kapal_id, old.isi);
  return new;
end
$$;
revoke all on function private.laporan_catat_ubah() from public, anon, authenticated;

drop trigger if exists laporan_catat_ubah on public.laporan;
create trigger laporan_catat_ubah before update on public.laporan
  for each row execute function private.laporan_catat_ubah();
