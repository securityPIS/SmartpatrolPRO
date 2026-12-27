-- Offboard kapal lewat exit clearance. Petugas mengisi waktu offboard dan barang yang dikembalikan (dengan foto), supervisor
-- memeriksa lalu menyetujui atau mengembalikannya untuk diperbaiki. Exit clearance = baris laporan berjenis 'offboard';
-- isi.data.status: menunggu, kembali (perlu diperbaiki), setuju, batal (dibatalkan petugas).
-- Ceklist barang ada di pengaturan, kunci 'ceklist_offboard'.
alter table public.laporan drop constraint if exists laporan_jenis_check;
alter table public.laporan add constraint laporan_jenis_check check (jenis in ('rutin', 'aktivitas', 'sounding', 'dokumen', 'lop', 'offboard'));

-- Sejak selesai_jaga_at kapal tidak wajib lapor lagi, juga selama masih menunggu verifikasi. Hanya diisi trigger di bawah.
alter table public.kapal
  add column if not exists selesai_jaga_at timestamptz,
  add column if not exists offboard_status text check (offboard_status in ('menunggu', 'kembali', 'setuju'));

-- Pengaman sebelum disimpan. Petugas tidak bisa menyetujui sendiri: kiriman petugas selalu menjadi 'menunggu' (atau 'batal'), dan
-- exit clearance yang sudah disetujui tidak bisa ia ubah. Kiriman yang tidak berlaku diabaikan tanpa galat, supaya antrean
-- laporan lain di HP petugas tidak tertahan.
create or replace function private.offboard_periksa() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  st text := new.isi -> 'data' ->> 'status';
  butir jsonb;
begin
  if tg_op = 'UPDATE' and old.jenis = 'offboard' and new.jenis <> 'offboard' then new.jenis := old.jenis; end if;
  if new.jenis <> 'offboard' then return new; end if;
  if private.is_supervisor() then return new; end if;
  if tg_op = 'UPDATE' then
    if old.jenis <> 'offboard' then raise exception 'jenis laporan tidak bisa diubah' using errcode = '42501'; end if;
    if new.isi is not distinct from old.isi or old.isi -> 'data' ->> 'status' in ('setuju', 'batal') then return old; end if;
    new.kapal_id := old.kapal_id;
  elsif exists (select 1 from public.laporan l where l.id = new.id) then
    return new; -- kiriman ulang (upsert): diperiksa lagi sebagai perubahan
  elsif not (new.kapal_id = any (coalesce(private.kapal_saya(), '{}'::text[]))) then
    st := 'batal';
  elsif exists (select 1 from public.laporan l where l.jenis = 'offboard' and l.kapal_id = new.kapal_id and l.id <> new.id
      and l.isi -> 'data' ->> 'status' <> 'batal') then
    -- Rekan satu kapal sudah mengirim lebih dulu.
    st := 'batal';
  end if;
  if st is distinct from 'batal' then st := 'menunggu'; end if;
  -- Hasil pemeriksaan (cek) hanya dari supervisor: 'sesuai' dipertahankan hanya bila barang itu memang sudah dinyatakan sesuai
  -- dan isinya tidak diubah.
  select coalesce(jsonb_agg(
    case when x.b ->> 'cek' = 'sesuai' and tg_op = 'UPDATE' and exists (
      select 1 from jsonb_array_elements(old.isi -> 'data' -> 'items') o
      where o ->> 'key' = x.b ->> 'key' and o -> 'pid' is not distinct from x.b -> 'pid' and o ->> 'cek' = 'sesuai'
        and o - 'foto' = x.b - 'foto')
    then x.b else x.b || '{"cek": "", "cekCat": ""}'::jsonb end order by x.n), '[]'::jsonb) into butir
  from jsonb_array_elements(case when jsonb_typeof(new.isi -> 'data' -> 'items') = 'array' then new.isi -> 'data' -> 'items' else '[]' end)
    with ordinality x (b, n);
  new.isi := jsonb_set(jsonb_set(new.isi, '{data,status}', to_jsonb(st)), '{data,items}', butir);
  return new;
end
$$;

-- Salin jam dan status offboard ke data kapal.
create or replace function private.offboard_ke_kapal() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  st text := new.isi -> 'data' ->> 'status';
begin
  if new.jenis <> 'offboard' then return new; end if;
  if tg_op = 'UPDATE' and new.isi is not distinct from old.isi then return new; end if;
  if st = 'batal' then
    -- Hanya bila tidak ada exit clearance lain yang berlaku untuk kapal ini.
    update public.kapal k set selesai_jaga_at = null, offboard_status = null where k.id = new.kapal_id
      and not exists (select 1 from public.laporan l where l.jenis = 'offboard' and l.kapal_id = k.id and l.id <> new.id and l.isi -> 'data' ->> 'status' <> 'batal');
  else
    update public.kapal set selesai_jaga_at = least((new.isi -> 'data' ->> 'at')::timestamptz, now()), offboard_status = st where id = new.kapal_id;
  end if;
  return new;
end
$$;
revoke all on function private.offboard_periksa() from public, anon, authenticated;
revoke all on function private.offboard_ke_kapal() from public, anon, authenticated;

drop trigger if exists aa_offboard_periksa on public.laporan;
create trigger aa_offboard_periksa before insert or update on public.laporan for each row execute function private.offboard_periksa();
drop trigger if exists laporan_offboard_kapal on public.laporan;
create trigger laporan_offboard_kapal after insert or update of isi on public.laporan for each row execute function private.offboard_ke_kapal();
