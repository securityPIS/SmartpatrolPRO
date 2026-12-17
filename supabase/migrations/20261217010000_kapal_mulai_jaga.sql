-- Data kapal: kapan mulai dijaga (start onboard) dan di mana (start location).
alter table public.kapal
  add column if not exists mulai_jaga date,
  add column if not exists lokasi_jaga text;

-- simpan_kapal ikut menyimpan mulaiJaga / lokasiJaga. Aplikasi versi lama yang belum mengirim kedua kunci itu
-- tidak menghapus nilainya: kolom hanya diubah bila kuncinya ada di data.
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
    mulai_jaga = case when x ? 'mulaiJaga' then
      case when (x ->> 'mulaiJaga') ~ '^\d{4}-\d{2}-\d{2}$' then (x ->> 'mulaiJaga')::date else null end
      else k.mulai_jaga end,
    lokasi_jaga = case when x ? 'lokasiJaga' then nullif(btrim(x ->> 'lokasiJaga'), '') else k.lokasi_jaga end
  from jsonb_array_elements(data) x
  where k.id = x ->> 'id' and (x ? 'mulaiJaga' or x ? 'lokasiJaga');
end
$$;
