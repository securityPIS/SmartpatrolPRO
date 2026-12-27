-- Data onboarding yang diisi supervisor (halaman Boarding, tab Onboarding): waktu penjemputan, barang yang diserahkan ke petugas,
-- dan foto bukti. Satu baris per kapal per masa jaga (masa 1 = penjagaan pertama). Waktu naik kapal tetap di kapal.mulai_jaga_at.
-- Foto ada di Storage bucket laporan: <kapal>/<id baris>/<foto>. Petugas hanya membaca data kapalnya, karena barang yang
-- diserahkan menjadi daftar yang harus dikembalikan di exit clearance.
create table if not exists public.onboarding (
  id text primary key,
  kapal_id text not null,
  masa int not null check (masa > 0),
  isi jsonb not null,
  diubah timestamptz not null default now(),
  unique (kapal_id, masa)
);
alter table public.onboarding enable row level security;
revoke all on public.onboarding from anon, authenticated;
grant select, insert, update on public.onboarding to authenticated;
drop policy if exists onboarding_baca on public.onboarding;
create policy onboarding_baca on public.onboarding for select to authenticated
  using ((select private.is_supervisor()) or kapal_id = any (coalesce((select private.kapal_saya()), '{}'::text[])));
drop policy if exists onboarding_tambah on public.onboarding;
create policy onboarding_tambah on public.onboarding for insert to authenticated with check ((select private.is_supervisor()));
drop policy if exists onboarding_ubah on public.onboarding;
create policy onboarding_ubah on public.onboarding for update to authenticated using ((select private.is_supervisor())) with check ((select private.is_supervisor()));
