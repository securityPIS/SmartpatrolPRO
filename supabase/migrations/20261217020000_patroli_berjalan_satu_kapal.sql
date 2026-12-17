-- Status patroli yang sedang diisi (patroli_berjalan) disimpan satu baris per kapal, shift, dan tanggal.
-- Rekan satu kapal boleh memperbaruinya (policy berjalan_ubah), tetapi HP mengirimnya lewat upsert
-- (INSERT ... ON CONFLICT DO UPDATE), dan Postgres juga mewajibkan baris lama lolos policy SELECT.
-- Policy baca lama hanya mengizinkan baris milik sendiri, jadi petugas kedua di kapal yang sama selalu
-- ditolak (42501, "violates row-level security policy (USING expression)") dan status Berjalan di dashboard
-- supervisor tidak ikut berubah. Petugas kini boleh membaca status patroli kapal tempat ia bertugas,
-- sama seperti laporan kapalnya (laporan_baca). Isinya hanya status tiap checkpoint, tanpa data pribadi.
drop policy if exists berjalan_baca on public.patroli_berjalan;
create policy berjalan_baca on public.patroli_berjalan for select to authenticated using (
  (select private.is_supervisor())
  or petugas_id = (select private.petugas_saya())
  or kapal_id = any (coalesce((select private.kapal_saya()), '{}'::text[]))
);
