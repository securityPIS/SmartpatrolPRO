-- Offboard kapal lewat exit clearance. Petugas mengisi waktu offboard dan barang yang dikembalikan (dengan foto), supervisor
-- memeriksa lalu menyetujui atau mengembalikannya untuk diperbaiki. Exit clearance = baris laporan berjenis 'offboard';
-- isi.data.status: menunggu, kembali (perlu diperbaiki), setuju, batal (dibatalkan petugas).
-- Ceklist barang ada di pengaturan, kunci 'ceklist_offboard'.
alter table public.laporan drop constraint if exists laporan_jenis_check;
alter table public.laporan add constraint laporan_jenis_check check (jenis in ('rutin', 'aktivitas', 'sounding', 'dokumen', 'lop', 'offboard'));

-- Sejak selesai_jaga_at kapal tidak wajib lapor lagi, juga selama masih menunggu verifikasi. Hanya diisi trigger di bawah.
alter table public.kapal
  add column if not exists selesai_jaga_at timestamptz,
  add column if not exists offboard_status text check (offboard_status in ('menunggu', 'kembali', 'setuju')),
  add column if not exists offboard_id text, -- laporan exit clearance yang berlaku untuk masa jaga terakhir
  -- Masa jaga sebelumnya (terlama dulu): [{ mulaiJaga, mulaiJagaAt, mulaiJagaOleh, lokasiJaga, selesaiJagaAt }].
  add column if not exists masa_jaga jsonb not null default '[]',
  -- Toggle Mulai offboard (supervisor): petugas baru bisa mengisi exit clearance bila true. Dijaga di aplikasi, bukan di sini:
  -- exit clearance yang diisi tanpa sinyal tetap diterima walau toggle-nya baru saja dimatikan.
  add column if not exists offboard_buka boolean not null default false;

-- Pengaman sebelum disimpan. Petugas tidak bisa menyetujui sendiri: kiriman petugas selalu menjadi 'menunggu' (atau 'batal'), dan
-- exit clearance yang sudah disetujui tidak bisa ia ubah. Kiriman yang tidak berlaku diabaikan tanpa galat, supaya antrean
-- laporan lain di HP petugas tidak tertahan.
create or replace function private.offboard_periksa() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  st text := new.isi -> 'data' ->> 'status';
  butir jsonb;
  k public.kapal;
begin
  if tg_op = 'UPDATE' and old.jenis = 'offboard' and new.jenis <> 'offboard' then new.jenis := old.jenis; end if;
  if new.jenis <> 'offboard' then return new; end if;
  -- Baris kapal dikunci, supaya dua exit clearance yang datang bersamaan tidak sama-sama berlaku.
  select * into k from public.kapal where id = new.kapal_id for update;
  if private.is_supervisor() then
    if tg_op = 'UPDATE' and new.isi is distinct from old.isi and k.offboard_id is distinct from new.id then
      raise exception 'exit clearance ini milik masa jaga yang sudah lewat' using errcode = '22023';
    end if;
    return new;
  end if;
  if tg_op = 'UPDATE' then
    if old.jenis <> 'offboard' then raise exception 'jenis laporan tidak bisa diubah' using errcode = '42501'; end if;
    if new.isi is not distinct from old.isi or old.isi -> 'data' ->> 'status' in ('setuju', 'batal') then return old; end if;
    new.kapal_id := old.kapal_id;
  elsif exists (select 1 from public.laporan l where l.id = new.id) then
    return new; -- kiriman ulang (upsert): diperiksa lagi sebagai perubahan
  elsif not (new.kapal_id = any (coalesce(private.kapal_saya(), '{}'::text[]))) then
    st := 'batal';
  elsif k.offboard_id is not null or (new.isi -> 'data' ->> 'at')::timestamptz <= k.mulai_jaga_at then
    -- Rekan satu kapal sudah mengirim lebih dulu, atau kapal sudah dijaga lagi sejak itu.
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
    update public.kapal set selesai_jaga_at = null, offboard_status = null, offboard_id = null where id = new.kapal_id and offboard_id = new.id;
  else
    update public.kapal set selesai_jaga_at = least((new.isi -> 'data' ->> 'at')::timestamptz, now()), offboard_status = st, offboard_id = new.id
    where id = new.kapal_id and (offboard_id = new.id or (tg_op = 'INSERT' and offboard_id is null));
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

-- Kapal yang sudah offboard dan disetujui bisa dijaga lagi: start onboard baru setelah jam offboard memulai masa jaga baru, dan
-- masa jaga lama disimpan di masa_jaga (tetap dihitung di rekap dan penilaian). Berlaku untuk isian petugas (mulai_onboard) dan
-- supervisor (simpan_kapal). Selama belum disetujui, start onboard tidak bisa dikosongkan atau dipindah ke setelah jam offboard.
create or replace function private.kapal_masa_baru() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.selesai_jaga_at is null or old.mulai_jaga is null then return new; end if;
  if new.mulai_jaga is not null and coalesce(new.mulai_jaga_at, new.mulai_jaga::timestamp at time zone 'Asia/Jakarta') <= old.selesai_jaga_at then return new; end if;
  if old.offboard_status = 'setuju' and new.mulai_jaga_at is not null then
    new.masa_jaga := old.masa_jaga || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object('mulaiJaga', old.mulai_jaga, 'mulaiJagaAt', old.mulai_jaga_at,
      'mulaiJagaOleh', old.mulai_jaga_oleh, 'lokasiJaga', old.lokasi_jaga, 'selesaiJagaAt', old.selesai_jaga_at)));
    new.selesai_jaga_at := null; new.offboard_status := null; new.offboard_id := null; new.offboard_buka := false;
  else
    new.mulai_jaga := old.mulai_jaga; new.mulai_jaga_at := old.mulai_jaga_at; new.mulai_jaga_oleh := old.mulai_jaga_oleh; new.lokasi_jaga := old.lokasi_jaga;
  end if;
  return new;
end
$$;
revoke all on function private.kapal_masa_baru() from public, anon, authenticated;
drop trigger if exists kapal_masa_baru on public.kapal;
create trigger kapal_masa_baru before update of mulai_jaga, mulai_jaga_at on public.kapal for each row execute function private.kapal_masa_baru();

-- mulai_onboard: juga berlaku untuk kapal yang offboard-nya sudah disetujui (masa jaga baru).
create or replace function public.mulai_onboard(p_kapal text, p_tanggal date, p_at timestamptz, p_lokasi text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pid text := private.petugas_saya();
  pencatat text;
  lokasi text := nullif(btrim(left(p_lokasi, 200)), '');
  k public.kapal;
begin
  if pid is null or not (p_kapal = any (coalesce(private.kapal_saya(), '{}'::text[]))) then
    raise exception 'bukan petugas kapal ini' using errcode = '42501';
  end if;
  -- Tanggal mengikuti jam HP (WIB/WITA/WIT): paling lambat hari ini di WIT, paling awal 31 hari lalu.
  if p_tanggal is null or p_tanggal > (now() at time zone 'Asia/Jayapura')::date
     or p_tanggal < (now() at time zone 'Asia/Jakarta')::date - 31
     or (p_at is not null and p_at > now() + interval '15 minutes') then
    raise exception 'tanggal start onboard tidak valid' using errcode = '22023';
  end if;
  select * into k from public.kapal where id = p_kapal for update;
  if k.mulai_jaga is null or k.offboard_status = 'setuju' then
    -- Masa jaga baru harus dimulai setelah offboard terakhir.
    if (k.offboard_status = 'setuju' or jsonb_array_length(k.masa_jaga) > 0)
       and (p_at is null or p_at <= coalesce(case when k.mulai_jaga is not null then k.selesai_jaga_at end, (k.masa_jaga -> -1 ->> 'selesaiJagaAt')::timestamptz)) then
      raise exception 'tanggal start onboard tidak valid: harus setelah offboard sebelumnya' using errcode = '22023';
    end if;
    select btrim(concat_ws(' ', nullif(btrim(pt.pangkat), ''), pt.nama)) into pencatat from public.petugas pt where pt.id = pid;
    update public.kapal set
      mulai_jaga = p_tanggal, mulai_jaga_at = p_at, mulai_jaga_oleh = pencatat,
      lokasi_jaga = case when k.mulai_jaga is null then coalesce(nullif(btrim(lokasi_jaga), ''), lokasi) else lokasi end, diubah = now()
    where id = p_kapal returning * into k;
  end if;
  return jsonb_build_object('mulai_jaga', k.mulai_jaga, 'mulai_jaga_at', k.mulai_jaga_at, 'mulai_jaga_oleh', k.mulai_jaga_oleh, 'lokasi_jaga', k.lokasi_jaga,
    'selesai_jaga_at', k.selesai_jaga_at, 'offboard_status', k.offboard_status, 'masa_jaga', k.masa_jaga, 'offboard_buka', k.offboard_buka);
end
$$;
revoke execute on function public.mulai_onboard(text, date, timestamptz, text) from public, anon;
grant execute on function public.mulai_onboard(text, date, timestamptz, text) to authenticated;
