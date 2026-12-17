-- Pengaturan privat: kunci berawalan 'privat.' (mis. 'privat.wa_grup' = link undangan grup WhatsApp laporan)
-- hanya terbaca supervisor. Pengaturan lain (mis. 'titik') tetap terbaca semua sesi yang login, termasuk HP petugas.
drop policy if exists pengaturan_baca on public.pengaturan;
create policy pengaturan_baca on public.pengaturan for select to authenticated
  using (kunci not like 'privat.%' or (select private.is_supervisor()));
