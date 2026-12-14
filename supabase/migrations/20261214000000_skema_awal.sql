-- SmartPatrol OPR: skema awal Supabase.
--
-- Peran:
--   * Petugas   : HP petugas masuk dengan sesi anonim Supabase, lalu memanggil masuk_petugas(id, NRP).
--                 Bila NRP cocok, sesi itu dicatat di tabel perangkat dan dianggap petugas tersebut.
--   * Supervisor: akun email + password yang terdaftar di tabel supervisor.
-- Data pribadi petugas (NRP, HP, KTP, tanggal lahir) hanya bisa dibaca supervisor.
-- HP petugas hanya menerima id, nama, dan pangkat lewat daftar_petugas() untuk halaman pilih nama.

/* ---------- Fungsi bantu ---------- */
create or replace function public.norm_nrp(x text) returns text
language sql immutable set search_path = '' as $$
  select upper(regexp_replace(coalesce(x, ''), '[^0-9A-Za-z]', '', 'g'))
$$;

/* ---------- Tabel ---------- */
create table public.kapal (
  id text primary key,
  nama text not null,
  jenis text not null default '',
  imo text,
  callsign text,
  rute text[] not null default '{}',
  urutan int not null default 0,
  diubah timestamptz not null default now()
);

create table public.petugas (
  id text primary key,
  nama text not null,
  nrp text not null,
  pangkat text,
  hp text,
  ttl text,
  ktp text,
  wearpack text,
  sepatu text,
  satuan text,
  kapal_awal text,
  ktp_cek boolean not null default false,
  urutan int not null default 0,
  diubah timestamptz not null default now()
);
create unique index petugas_nrp_unik on public.petugas (public.norm_nrp(nrp));

-- Bulan yang susunan penugasannya sudah diatur. Bulan tanpa baris di sini meneruskan bulan sebelumnya.
create table public.penugasan_bulan (
  bulan text primary key check (bulan ~ '^[0-9]{4}-[0-9]{2}$')
);
create table public.penugasan (
  bulan text not null references public.penugasan_bulan (bulan) on delete cascade,
  petugas_id text not null references public.petugas (id) on delete cascade,
  kapal_id text not null references public.kapal (id) on delete cascade,
  primary key (bulan, petugas_id)
);
create index penugasan_petugas_idx on public.penugasan (petugas_id);
create index penugasan_kapal_idx on public.penugasan (kapal_id);

-- Pengaturan bersama, mis. kunci 'titik' = daftar checkpoint patroli.
create table public.pengaturan (
  kunci text primary key,
  nilai jsonb not null,
  diubah timestamptz not null default now()
);

create table public.supervisor (
  user_id uuid primary key references auth.users (id) on delete cascade,
  nama text,
  dibuat timestamptz not null default now()
);

-- Sesi (HP) yang sudah lolos cek NRP.
create table public.perangkat (
  user_id uuid primary key references auth.users (id) on delete cascade,
  petugas_id text not null references public.petugas (id) on delete cascade,
  masuk timestamptz not null default now()
);
create index perangkat_petugas_idx on public.perangkat (petugas_id);

create table public.login_gagal (
  id bigint generated always as identity primary key,
  petugas_id text,
  user_id uuid,
  at timestamptz not null default now()
);
create index login_gagal_petugas_idx on public.login_gagal (petugas_id, at);
create index login_gagal_user_idx on public.login_gagal (user_id, at);

-- Laporan: isi = rekaman lengkap dari aplikasi (foto diganti path di Storage). Kolom lain untuk penyaringan.
-- Tidak ada foreign key ke kapal/petugas: laporan lama tetap ada walau kapal atau petugasnya dihapus.
create table public.laporan (
  id text primary key,
  jenis text not null check (jenis in ('rutin', 'aktivitas', 'sounding', 'dokumen', 'lop')),
  kapal_id text not null,
  petugas_id text not null,
  petugas_nama text,
  dibuat timestamptz not null,
  diubah timestamptz,
  isi jsonb not null,
  user_id uuid default auth.uid() references auth.users (id) on delete set null,
  diterima timestamptz not null default now()
);
create index laporan_kapal_idx on public.laporan (kapal_id, dibuat desc);
create index laporan_dibuat_idx on public.laporan (dibuat desc);
create index laporan_petugas_idx on public.laporan (petugas_id);
create index laporan_user_idx on public.laporan (user_id);

-- Temuan yang sudah ditandai selesai ditindaklanjuti oleh supervisor.
create table public.temuan_selesai (
  id text primary key,
  oleh uuid default auth.uid() references auth.users (id) on delete set null,
  at timestamptz not null default now()
);
create index temuan_selesai_oleh_idx on public.temuan_selesai (oleh);

-- Patroli yang sedang diisi (belum dikirim): status tiap checkpoint, untuk status "Berjalan" di dashboard.
create table public.patroli_berjalan (
  kapal_id text not null,
  shift text not null check (shift in ('pagi', 'malam')),
  tanggal date not null,
  petugas_id text not null references public.petugas (id) on delete cascade,
  status jsonb not null,
  diubah timestamptz not null default now(),
  primary key (kapal_id, shift, tanggal)
);
create index patroli_berjalan_petugas_idx on public.patroli_berjalan (petugas_id);

/* ---------- Fungsi peran (security definer: membaca tabel yang dikunci RLS) ---------- */
create or replace function public.is_supervisor() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.supervisor where user_id = (select auth.uid()))
$$;

create or replace function public.petugas_saya() returns text
language sql stable security definer set search_path = '' as $$
  select petugas_id from public.perangkat where user_id = (select auth.uid())
$$;

-- Kapal tempat petugas ini bertugas bulan ini (susunan bulan terakhir yang diatur).
-- Bulan dihitung di WIB dan WIT supaya pergantian bulan di semua zona Indonesia tetap tercakup.
create or replace function public.kapal_saya() returns text[]
language sql stable security definer set search_path = '' as $$
  with p as (select public.petugas_saya() as id),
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

-- Untuk halaman pilih nama di HP petugas: tanpa NRP dan data pribadi.
create or replace function public.daftar_petugas()
returns table (id text, nama text, pangkat text, kapal_awal text)
language sql stable security definer set search_path = '' as $$
  select id, nama, pangkat, kapal_awal from public.petugas order by urutan, nama
$$;

-- Cek NRP di server. 10 kali salah dalam 15 menit (per petugas atau per HP) → dikunci sampai jendela 15 menit lewat.
create or replace function public.masuk_petugas(p_petugas text, p_nrp text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_nrp text;
  v_gagal int;
  v_awal timestamptz;
begin
  if v_uid is null then
    return jsonb_build_object('ok', false, 'alasan', 'sesi');
  end if;
  select nrp into v_nrp from public.petugas where id = p_petugas;
  if not found then
    return jsonb_build_object('ok', false, 'alasan', 'tidak_ada');
  end if;
  select count(*), min(at) into v_gagal, v_awal from public.login_gagal
  where at > now() - interval '15 minutes' and (petugas_id = p_petugas or user_id = v_uid);
  if v_gagal >= 10 then
    return jsonb_build_object('ok', false, 'alasan', 'terkunci',
      'detik', greatest(1, ceil(extract(epoch from (v_awal + interval '15 minutes' - now())))::int));
  end if;
  if public.norm_nrp(p_nrp) = '' or public.norm_nrp(p_nrp) <> public.norm_nrp(v_nrp) then
    insert into public.login_gagal (petugas_id, user_id) values (p_petugas, v_uid);
    return jsonb_build_object('ok', false, 'alasan', 'nrp_salah', 'sisa', greatest(0, 9 - v_gagal));
  end if;
  insert into public.perangkat (user_id, petugas_id) values (v_uid, p_petugas)
  on conflict (user_id) do update set petugas_id = excluded.petugas_id, masuk = now();
  return jsonb_build_object('ok', true);
end
$$;

create or replace function public.keluar_petugas() returns void
language sql security definer set search_path = '' as $$
  delete from public.perangkat where user_id = (select auth.uid())
$$;

/* ---------- Simpan data master dari halaman supervisor (ganti seluruh isi, dalam satu transaksi) ---------- */
create or replace function public.simpan_kapal(data jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  if not public.is_supervisor() then raise exception 'khusus supervisor' using errcode = '42501'; end if;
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
  if not public.is_supervisor() then raise exception 'khusus supervisor' using errcode = '42501'; end if;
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

-- data = { "2026-12": { "<kapal_id>": ["<petugas_id>", ...] }, ... }
create or replace function public.simpan_penugasan(data jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  if not public.is_supervisor() then raise exception 'khusus supervisor' using errcode = '42501'; end if;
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

/* ---------- Hak akses ---------- */
revoke all on all tables in schema public from anon;
revoke execute on all functions in schema public from public, anon;
grant execute on function public.norm_nrp(text) to authenticated;
grant execute on function public.is_supervisor() to authenticated;
grant execute on function public.petugas_saya() to authenticated;
grant execute on function public.kapal_saya() to authenticated;
grant execute on function public.daftar_petugas() to authenticated;
grant execute on function public.masuk_petugas(text, text) to authenticated;
grant execute on function public.keluar_petugas() to authenticated;
grant execute on function public.simpan_kapal(jsonb) to authenticated;
grant execute on function public.simpan_petugas(jsonb) to authenticated;
grant execute on function public.simpan_penugasan(jsonb) to authenticated;

alter table public.kapal enable row level security;
alter table public.petugas enable row level security;
alter table public.penugasan_bulan enable row level security;
alter table public.penugasan enable row level security;
alter table public.pengaturan enable row level security;
alter table public.supervisor enable row level security;
alter table public.perangkat enable row level security;
alter table public.login_gagal enable row level security;
alter table public.laporan enable row level security;
alter table public.temuan_selesai enable row level security;
alter table public.patroli_berjalan enable row level security;

-- Data bersama: dibaca semua sesi yang login, diubah supervisor.
create policy kapal_baca on public.kapal for select to authenticated using (true);
create policy kapal_tambah on public.kapal for insert to authenticated with check ((select public.is_supervisor()));
create policy kapal_ubah on public.kapal for update to authenticated using ((select public.is_supervisor())) with check ((select public.is_supervisor()));
create policy kapal_hapus on public.kapal for delete to authenticated using ((select public.is_supervisor()));

create policy pbulan_baca on public.penugasan_bulan for select to authenticated using (true);
create policy pbulan_tambah on public.penugasan_bulan for insert to authenticated with check ((select public.is_supervisor()));
create policy pbulan_ubah on public.penugasan_bulan for update to authenticated using ((select public.is_supervisor())) with check ((select public.is_supervisor()));
create policy pbulan_hapus on public.penugasan_bulan for delete to authenticated using ((select public.is_supervisor()));

create policy penugasan_baca on public.penugasan for select to authenticated using (true);
create policy penugasan_tambah on public.penugasan for insert to authenticated with check ((select public.is_supervisor()));
create policy penugasan_ubah on public.penugasan for update to authenticated using ((select public.is_supervisor())) with check ((select public.is_supervisor()));
create policy penugasan_hapus on public.penugasan for delete to authenticated using ((select public.is_supervisor()));

create policy pengaturan_baca on public.pengaturan for select to authenticated using (true);
create policy pengaturan_tambah on public.pengaturan for insert to authenticated with check ((select public.is_supervisor()));
create policy pengaturan_ubah on public.pengaturan for update to authenticated using ((select public.is_supervisor())) with check ((select public.is_supervisor()));
create policy pengaturan_hapus on public.pengaturan for delete to authenticated using ((select public.is_supervisor()));

-- Data pribadi petugas: hanya supervisor.
create policy petugas_baca on public.petugas for select to authenticated using ((select public.is_supervisor()));
create policy petugas_tambah on public.petugas for insert to authenticated with check ((select public.is_supervisor()));
create policy petugas_ubah on public.petugas for update to authenticated using ((select public.is_supervisor())) with check ((select public.is_supervisor()));
create policy petugas_hapus on public.petugas for delete to authenticated using ((select public.is_supervisor()));

-- Akun & sesi: hanya baris milik sendiri yang terbaca; isinya diatur fungsi di atas atau lewat SQL oleh admin.
create policy supervisor_baca on public.supervisor for select to authenticated using (user_id = (select auth.uid()));
create policy perangkat_baca on public.perangkat for select to authenticated using (user_id = (select auth.uid()));
create policy login_gagal_baca on public.login_gagal for select to authenticated using ((select public.is_supervisor()));

-- Laporan: petugas mengirim atas namanya sendiri; dibaca supervisor dan petugas di kapal yang sama.
create policy laporan_baca on public.laporan for select to authenticated using (
  (select public.is_supervisor()) or petugas_id = (select public.petugas_saya()) or kapal_id = any (coalesce((select public.kapal_saya()), '{}'::text[]))
);
create policy laporan_tambah on public.laporan for insert to authenticated with check (
  (select public.is_supervisor()) or (petugas_id = (select public.petugas_saya()) and user_id = (select auth.uid()))
);
-- Aktivitas yang dimulai satu petugas boleh diselesaikan rekannya di kapal yang sama.
create policy laporan_ubah on public.laporan for update to authenticated
  using ((select public.is_supervisor()) or petugas_id = (select public.petugas_saya()) or kapal_id = any (coalesce((select public.kapal_saya()), '{}'::text[])))
  with check ((select public.is_supervisor()) or petugas_id = (select public.petugas_saya()) or kapal_id = any (coalesce((select public.kapal_saya()), '{}'::text[])));
create policy laporan_hapus on public.laporan for delete to authenticated using ((select public.is_supervisor()));

create policy temuan_baca on public.temuan_selesai for select to authenticated using ((select public.is_supervisor()));
create policy temuan_tambah on public.temuan_selesai for insert to authenticated with check ((select public.is_supervisor()));
create policy temuan_hapus on public.temuan_selesai for delete to authenticated using ((select public.is_supervisor()));

create policy berjalan_baca on public.patroli_berjalan for select to authenticated using (
  (select public.is_supervisor()) or petugas_id = (select public.petugas_saya())
);
create policy berjalan_tambah on public.patroli_berjalan for insert to authenticated with check (petugas_id = (select public.petugas_saya()));
create policy berjalan_ubah on public.patroli_berjalan for update to authenticated
  using (petugas_id = (select public.petugas_saya()) or kapal_id = any (coalesce((select public.kapal_saya()), '{}'::text[])))
  with check (petugas_id = (select public.petugas_saya()));

/* ---------- Storage: foto & dokumen laporan (privat) ---------- */
-- Path: <kapal_id>/<laporan_id>/<foto_id>.<ext>
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('laporan', 'laporan', false, 10485760, array['image/jpeg', 'image/png', 'application/pdf'])
on conflict (id) do nothing;

create policy laporan_berkas_unggah on storage.objects for insert to authenticated with check (
  bucket_id = 'laporan' and ((select public.is_supervisor()) or (select public.petugas_saya()) is not null)
);
create policy laporan_berkas_baca on storage.objects for select to authenticated using (
  bucket_id = 'laporan' and (
    (select public.is_supervisor())
    or owner_id = (select auth.uid())::text
    or (storage.foldername(name))[1] = any (coalesce((select public.kapal_saya()), '{}'::text[]))
  )
);
create policy laporan_berkas_timpa on storage.objects for update to authenticated
  using (bucket_id = 'laporan' and owner_id = (select auth.uid())::text)
  with check (bucket_id = 'laporan' and owner_id = (select auth.uid())::text);
