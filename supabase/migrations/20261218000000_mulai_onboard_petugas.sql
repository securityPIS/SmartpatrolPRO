-- Start onboard bisa dicatat petugas dari HP (tombol Mulai onboard, atau otomatis saat laporan pertama).
-- Kapal tanpa start onboard tampil "Belum onboard" di dashboard: belum ada petugas di atas kapal, jadi patrolinya
-- tidak dihitung sebagai tidak lapor.
--   mulai_jaga_at   : jam onboard yang dicatat petugas (kosong bila tanggalnya diisi supervisor).
--   mulai_jaga_oleh : nama petugas yang mencatat (kosong = diisi supervisor).
alter table public.kapal
  add column if not exists mulai_jaga_at timestamptz,
  add column if not exists mulai_jaga_oleh text;

-- Petugas mencatat start onboard kapal tempat ia bertugas bulan ini. Hanya berlaku bila kapal belum punya start onboard,
-- jadi tidak menimpa tanggal dari supervisor atau rekan satu kapal. Hasil: nilai yang tersimpan sekarang.
create or replace function public.mulai_onboard(p_kapal text, p_tanggal date, p_at timestamptz, p_lokasi text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  pid text := private.petugas_saya();
  pencatat text;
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
  select btrim(concat_ws(' ', nullif(btrim(pt.pangkat), ''), pt.nama)) into pencatat from public.petugas pt where pt.id = pid;
  update public.kapal set
    mulai_jaga = p_tanggal, mulai_jaga_at = p_at, mulai_jaga_oleh = pencatat,
    lokasi_jaga = coalesce(nullif(btrim(lokasi_jaga), ''), nullif(btrim(left(p_lokasi, 200)), '')), diubah = now()
  where id = p_kapal and mulai_jaga is null
  returning * into k;
  if not found then select * into k from public.kapal where id = p_kapal; end if;
  return jsonb_build_object('mulai_jaga', k.mulai_jaga, 'mulai_jaga_at', k.mulai_jaga_at, 'mulai_jaga_oleh', k.mulai_jaga_oleh, 'lokasi_jaga', k.lokasi_jaga);
end
$$;
revoke execute on function public.mulai_onboard(text, date, timestamptz, text) from public, anon;
grant execute on function public.mulai_onboard(text, date, timestamptz, text) to authenticated;

-- simpan_kapal (supervisor): kunci mulaiJagaAt / mulaiJagaOleh ikut disimpan bila dikirim. Bila tanggal start onboard
-- diubah tanpa kunci itu (mis. aplikasi versi lama), jam dan pencatat lama dihapus karena tidak lagi cocok.
-- Aplikasi versi baru hanya mengirim kunci start onboard untuk kapal yang diubah supervisor, jadi start onboard yang
-- baru dicatat petugas tidak tertimpa salinan lama di HP supervisor.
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
  update public.kapal k set
    mulai_jaga = v.tgl,
    lokasi_jaga = case when v.x ? 'lokasiJaga' then nullif(btrim(v.x ->> 'lokasiJaga'), '') else k.lokasi_jaga end,
    mulai_jaga_at = case
      when v.x ? 'mulaiJagaAt' then case when (v.x ->> 'mulaiJagaAt') ~ '^\d{4}-\d{2}-\d{2}T' then (v.x ->> 'mulaiJagaAt')::timestamptz end
      when v.tgl is distinct from k.mulai_jaga then null else k.mulai_jaga_at end,
    mulai_jaga_oleh = case
      when v.x ? 'mulaiJagaOleh' then nullif(btrim(v.x ->> 'mulaiJagaOleh'), '')
      when v.tgl is distinct from k.mulai_jaga then null else k.mulai_jaga_oleh end
  from (
    select x, case when x ? 'mulaiJaga' then
      case when (x ->> 'mulaiJaga') ~ '^\d{4}-\d{2}-\d{2}$' then (x ->> 'mulaiJaga')::date end
      else kk.mulai_jaga end as tgl
    from jsonb_array_elements(data) x join public.kapal kk on kk.id = x ->> 'id'
  ) v
  where k.id = v.x ->> 'id' and (v.x ? 'mulaiJaga' or v.x ? 'lokasiJaga' or v.x ? 'mulaiJagaAt' or v.x ? 'mulaiJagaOleh');
end
$$;
