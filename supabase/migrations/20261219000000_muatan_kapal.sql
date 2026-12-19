-- Spesifikasi muatan kapal di Data kapal (diisi supervisor): jenis muatan dan kapasitas muatan (KL).
-- Dipakai Laporan Voyage (baris Muatan) dan sebagai pembanding volume sounding. Bukan laporan muatan per voyage.
alter table public.kapal
  add column if not exists muatan text,
  add column if not exists kapasitas_kl numeric check (kapasitas_kl is null or kapasitas_kl > 0);

-- Disimpan terpisah dari simpan_kapal (fungsi itu tidak diubah). Hanya kapal yang membawa kunci muatan/kapasitasKl yang diubah,
-- jadi HP dengan salinan lama tanpa kunci ini tidak menghapus isian supervisor lain. Teks kosong = dihapus.
create or replace function public.simpan_muatan_kapal(data jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  if not private.is_supervisor() then raise exception 'khusus supervisor' using errcode = '42501'; end if;
  update public.kapal k set
    muatan = case when x ? 'muatan' then nullif(btrim(x ->> 'muatan'), '') else k.muatan end,
    kapasitas_kl = case when x ? 'kapasitasKl' then
      case when btrim(x ->> 'kapasitasKl') ~ '^\d+(\.\d+)?$' and (x ->> 'kapasitasKl')::numeric > 0 then (x ->> 'kapasitasKl')::numeric end
      else k.kapasitas_kl end,
    diubah = now()
  from jsonb_array_elements(data) x
  where k.id = x ->> 'id' and (x ? 'muatan' or x ? 'kapasitasKl');
end
$$;
revoke execute on function public.simpan_muatan_kapal(jsonb) from public, anon;
grant execute on function public.simpan_muatan_kapal(jsonb) to authenticated;
