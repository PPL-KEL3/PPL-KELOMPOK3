-- LOKA service add-ons (TPR-7 / TPR-50)
-- Layanan tambahan (add-on) beserta biaya ekstra (+Rp) per jasa.
-- Berelasi dengan `public.services` (`ON DELETE RESTRICT`):
-- jasa yang masih punya add-on tidak bisa dihapus fisik (backend memetakan ke SERVICE_HAS_ADDONS).
-- Jalankan setelah migrasi `20261115000000_service_packages.sql` (memakai ulang `public.is_service_publicly_visible`).

create table if not exists public.service_add_ons (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null
    references public.services (id) on delete restrict,
  name text not null
    check (char_length(trim(name)) between 3 and 100),
  description text
    check (description is null or char_length(trim(description)) <= 500),
  price integer not null
    check (price between 1000 and 100000000),
  is_active boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Nama add-on unik per jasa (case-insensitive), hanya untuk add-on yang belum dihapus.
-- Nama lama bisa dipakai lagi setelah soft delete.
create unique index if not exists service_add_ons_service_name_uidx
  on public.service_add_ons (service_id, lower(trim(name)))
  where deleted_at is null;

create index if not exists service_add_ons_service_id_idx
  on public.service_add_ons (service_id);

drop trigger if exists service_add_ons_set_updated_at on public.service_add_ons;
create trigger service_add_ons_set_updated_at
  before update on public.service_add_ons
  for each row
  execute function public.set_updated_at();

alter table public.service_add_ons enable row level security;

-- Pelanggan & pengunjung publik: add-on aktif, belum dihapus, dari jasa yang aktif.
-- Memakai ulang `public.is_service_publicly_visible(service_id)` agar anon tetap tidak membuka `profiles`.
drop policy if exists "service_add_ons_select_public" on public.service_add_ons;
create policy "service_add_ons_select_public"
  on public.service_add_ons
  for select
  to anon, authenticated
  using (
    is_active = true
    and deleted_at is null
    and public.is_service_publicly_visible(service_id)
  );

-- Pemilik jasa: semua add-on di jasanya, termasuk nonaktif & soft-deleted
-- (agar UPDATE ... RETURNING saat soft delete tidak ditolak). Backend tetap memfilter `deleted_at`.
drop policy if exists "service_add_ons_select_owner" on public.service_add_ons;
create policy "service_add_ons_select_owner"
  on public.service_add_ons
  for select
  to authenticated
  using (
    exists (
      select 1
      from public.services s
      where s.id = service_id
        and s.provider_id = auth.uid()
    )
  );

-- Hanya penyedia jasa (`role = 'provider'`) yang boleh menambah add-on untuk jasanya sendiri.
drop policy if exists "service_add_ons_insert_owner_provider" on public.service_add_ons;
create policy "service_add_ons_insert_owner_provider"
  on public.service_add_ons
  for insert
  to authenticated
  with check (
    deleted_at is null
    and exists (
      select 1
      from public.services s
      where s.id = service_id
        and s.provider_id = auth.uid()
    )
    and exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and role = 'provider'
    )
  );

-- Ubah dan soft delete (update `deleted_at`) hanya untuk add-on di jasa sendiri.
-- WITH CHECK mencegah add-on dipindahkan ke jasa milik penyedia lain.
drop policy if exists "service_add_ons_update_owner_provider" on public.service_add_ons;
create policy "service_add_ons_update_owner_provider"
  on public.service_add_ons
  for update
  to authenticated
  using (
    exists (
      select 1
      from public.services s
      where s.id = service_id
        and s.provider_id = auth.uid()
    )
    and exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and role = 'provider'
    )
  )
  with check (
    exists (
      select 1
      from public.services s
      where s.id = service_id
        and s.provider_id = auth.uid()
    )
    and exists (
      select 1
      from public.profiles
      where id = auth.uid()
        and role = 'provider'
    )
  );

-- Tidak ada policy delete: add-on tidak pernah dihapus fisik.
-- Cabut privilege default Supabase agar DELETE fisik, TRUNCATE (yang melewati RLS),
-- dan operasi tulis oleh `anon` langsung ditolak di level privilege (least privilege).
revoke insert, update, delete, truncate on public.service_add_ons from anon;
revoke delete, truncate on public.service_add_ons from authenticated;

grant select on public.service_add_ons to anon, authenticated;
grant insert, update on public.service_add_ons to authenticated;
