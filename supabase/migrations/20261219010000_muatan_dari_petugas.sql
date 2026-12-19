-- Jenis muatan dan kapasitas muatan (KL) diisi petugas di langkah Kondisi patroli (data voyage); supervisor tetap bisa mengisinya
-- di Data kapal. Bila keduanya mengisi, isian petugas yang dipakai: setiap laporan patroli yang membawa isian ini menyimpannya ke
-- Data kapal (tabel kapal). Laporan lama yang baru terkirim (antrean HP tanpa sinyal) tidak menimpa isian petugas yang lebih baru.
alter table public.kapal
  add column if not exists muatan_oleh text,
  add column if not exists muatan_petugas_at timestamptz;

-- Trigger berjalan sebagai pemilik fungsi (security definer), karena petugas tidak boleh mengubah tabel kapal secara langsung.
-- Hanya dua kolom muatan kapal milik laporan itu sendiri yang diubah.
create or replace function private.muatan_dari_patroli() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  h jsonb := new.isi -> 'data' -> 'header';
  m text := nullif(btrim(coalesce(h ->> 'muatan', '')), '');
  kl text := btrim(coalesce(h ->> 'kapasitasKl', ''));
  klv numeric := case when kl ~ '^\d+(\.\d+)?$' and kl::numeric > 0 then kl::numeric end;
begin
  if new.jenis <> 'rutin' or (m is null and klv is null) then return new; end if;
  update public.kapal k set
    muatan = coalesce(m, k.muatan),
    kapasitas_kl = coalesce(klv, k.kapasitas_kl),
    muatan_oleh = coalesce(nullif(btrim(new.petugas_nama), ''), k.muatan_oleh),
    muatan_petugas_at = new.dibuat
  where k.id = new.kapal_id and (k.muatan_petugas_at is null or new.dibuat >= k.muatan_petugas_at);
  return new;
end
$$;
revoke all on function private.muatan_dari_patroli() from public, anon, authenticated;

drop trigger if exists laporan_muatan_kapal on public.laporan;
create trigger laporan_muatan_kapal after insert or update of isi on public.laporan
  for each row execute function private.muatan_dari_patroli();

-- Supervisor mengubah muatan di Data kapal: keterangan "dari petugas" dihapus (isian petugas berikutnya tetap menggantikannya).
create or replace function public.simpan_muatan_kapal(data jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  if not private.is_supervisor() then raise exception 'khusus supervisor' using errcode = '42501'; end if;
  update public.kapal k set
    muatan = v.m,
    kapasitas_kl = v.kl,
    muatan_oleh = case when v.m is distinct from k.muatan or v.kl is distinct from k.kapasitas_kl then null else k.muatan_oleh end,
    diubah = now()
  from (
    select x ->> 'id' as id,
      case when x ? 'muatan' then nullif(btrim(x ->> 'muatan'), '') else kk.muatan end as m,
      case when x ? 'kapasitasKl' then
        case when btrim(x ->> 'kapasitasKl') ~ '^\d+(\.\d+)?$' and (x ->> 'kapasitasKl')::numeric > 0 then (x ->> 'kapasitasKl')::numeric end
        else kk.kapasitas_kl end as kl
    from jsonb_array_elements(data) x join public.kapal kk on kk.id = x ->> 'id'
    where x ? 'muatan' or x ? 'kapasitasKl'
  ) v
  where k.id = v.id;
end
$$;
revoke execute on function public.simpan_muatan_kapal(jsonb) from public, anon;
grant execute on function public.simpan_muatan_kapal(jsonb) to authenticated;
