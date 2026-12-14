-- Fungsi bantu aturan akses dipindah ke skema private (tidak terbuka lewat /rest/v1/rpc).
-- Policy RLS mengacu ke fungsi lewat OID, jadi tetap berlaku setelah dipindah.
-- Aplikasi memeriksa peran supervisor dengan membaca baris miliknya sendiri di tabel supervisor.

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

alter function public.is_supervisor() set schema private;
alter function public.petugas_saya() set schema private;
alter function public.kapal_saya() set schema private;

-- Isi fungsi yang memanggil fungsi lain diperbarui ke nama skema yang baru.
create or replace function private.kapal_saya() returns text[]
language sql stable security definer set search_path = '' as $$
  with p as (select private.petugas_saya() as id),
  bln as (
    select distinct (select max(b.bulan) from public.penugasan_bulan b where b.bulan <= to_char(now() at time zone z, 'YYYY-MM')) as bulan
    from unnest(array['Asia/Jakarta', 'Asia/Jayapura']) as z
  )
  select coalesce(array_agg(distinct x.kapal_id) filter (where x.kapal_id is not null), '{}')
  from (
    select pg.kapal_id from public.penugasan pg join bln on pg.bulan = bln.bulan join p on pg.petugas_id = p.id
    union all
    select pt.kapal_awal from public.petugas pt join p on pt.id = p.id
    where not exists (select 1 from public.penugasan_bulan)
  ) x
$$;

create or replace function public.simpan_kapal(data jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  if not private.is_supervisor() then raise exception 'khusus supervisor' using errcode = '42501'; end if;
  delete from public.kapal where id not in (select x ->> 'id' from jsonb_array_elements(data) x);
  insert into public.kapal (id, nama, jenis, imo, callsign, rute, urutan, diubah)
  select x ->> 'id', x ->> 'nama', coalesce(x ->> 'jenis', ''), nullif(x ->> 'imo', ''), nullif(x ->> 'callsign', ''),
         coalesce(array(select jsonb_array_elements_text(case when jsonb_typeof(x -> 'rute') = 'array' then x -> 'rute' else '[]' end)), '{}'),
         (t.o - 1)::int, now()
  from jsonb_array_elements(data) with ordinality as t (x, o)
  on conflict (id) do update set nama = excluded.nama, jenis = excluded.jenis, imo = excluded.imo, callsign = excluded.callsign,
    rute = excluded.rute, urutan = excluded.urutan, diubah = now();
end
$$;

create or replace function public.simpan_petugas(data jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  if not private.is_supervisor() then raise exception 'khusus supervisor' using errcode = '42501'; end if;
  delete from public.petugas where id not in (select x ->> 'id' from jsonb_array_elements(data) x);
  insert into public.petugas (id, nama, nrp, pangkat, hp, ttl, ktp, wearpack, sepatu, satuan, kapal_awal, ktp_cek, urutan, diubah)
  select x ->> 'id', x ->> 'nama', x ->> 'nip', nullif(x ->> 'pangkat', ''), nullif(x ->> 'hp', ''), nullif(x ->> 'ttl', ''),
         nullif(x ->> 'ktp', ''), nullif(x ->> 'wearpack', ''), nullif(x ->> 'sepatu', ''), nullif(x ->> 'satuan', ''),
         nullif(x ->> 'kapal', ''), coalesce((x ->> 'ktpCek')::boolean, false), (t.o - 1)::int, now()
  from jsonb_array_elements(data) with ordinality as t (x, o)
  on conflict (id) do update set nama = excluded.nama, nrp = excluded.nrp, pangkat = excluded.pangkat, hp = excluded.hp,
    ttl = excluded.ttl, ktp = excluded.ktp, wearpack = excluded.wearpack, sepatu = excluded.sepatu, satuan = excluded.satuan,
    kapal_awal = excluded.kapal_awal, ktp_cek = excluded.ktp_cek, urutan = excluded.urutan, diubah = now();
end
$$;

create or replace function public.simpan_penugasan(data jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  if not private.is_supervisor() then raise exception 'khusus supervisor' using errcode = '42501'; end if;
  delete from public.penugasan_bulan where true;
  insert into public.penugasan_bulan (bulan) select b.key from jsonb_each(data) b where b.key ~ '^[0-9]{4}-[0-9]{2}$';
  insert into public.penugasan (bulan, petugas_id, kapal_id)
  select distinct on (b.key, p.value) b.key, p.value, k.key
  from jsonb_each(data) b
  cross join lateral jsonb_each(case when jsonb_typeof(b.value) = 'object' then b.value else '{}' end) k
  cross join lateral jsonb_array_elements_text(case when jsonb_typeof(k.value) = 'array' then k.value else '[]' end) p
  where b.key ~ '^[0-9]{4}-[0-9]{2}$'
    and exists (select 1 from public.petugas where id = p.value)
    and exists (select 1 from public.kapal where id = k.key)
  order by b.key, p.value, k.key;
end
$$;

revoke execute on all functions in schema private from public, anon;
grant execute on function private.is_supervisor() to authenticated;
grant execute on function private.petugas_saya() to authenticated;
grant execute on function private.kapal_saya() to authenticated;
