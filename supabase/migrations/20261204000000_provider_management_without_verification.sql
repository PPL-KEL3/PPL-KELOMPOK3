-- TPR-11 adjustment:
-- Penyedia yang belum terverifikasi tetap boleh mengelola katalog/fitur
-- penyedia (layanan, paket, portofolio), tetapi data tersebut TIDAK boleh
-- tampil ke publik sampai statusnya `verified`.
--
-- Visibilitas publik tetap dijaga oleh:
--   * provider_profiles policy  -> is_public AND is_verified_provider
--   * services policy           -> active AND is_verified_provider
--   * service_packages policy   -> is_service_publicly_visible (verified)
--   * is_public_provider()      -> verified
--   * provider_portfolios policy-> verified or owner

-- ---------------------------------------------------------------------------
-- Helper policy anonim. Dibuat ulang di sini agar migration ini juga aman
-- dijalankan pada database yang belum menjalankan hotfix 20261203000001.
-- ---------------------------------------------------------------------------

create or replace function public.is_admin_user()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role = 'admin'
  );
$$;

revoke all on function public.is_admin_user() from public;
grant execute on function public.is_admin_user() to anon, authenticated;

drop policy if exists "services_select_public_or_owner" on public.services;
create policy "services_select_public_or_owner"
  on public.services
  for select
  to anon, authenticated
  using (
    (is_active = true and public.is_verified_provider(provider_id))
    or auth.uid() = provider_id
    or public.is_admin_user()
  );

-- ---------------------------------------------------------------------------
-- Layanan jasa: pengelolaan oleh semua provider, publik tetap verified.
-- ---------------------------------------------------------------------------

drop policy if exists "services_insert_verified_provider" on public.services;
create policy "services_insert_verified_provider"
  on public.services
  for insert
  to authenticated
  with check (
    auth.uid() = provider_id
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'provider'
    )
  );

drop policy if exists "services_update_own_verified_provider" on public.services;
create policy "services_update_own_verified_provider"
  on public.services
  for update
  to authenticated
  using (
    auth.uid() = provider_id
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'provider'
    )
  )
  with check (
    auth.uid() = provider_id
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'provider'
    )
  );

drop policy if exists "services_delete_own_verified_provider" on public.services;
create policy "services_delete_own_verified_provider"
  on public.services
  for delete
  to authenticated
  using (
    auth.uid() = provider_id
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'provider'
    )
  );

-- ---------------------------------------------------------------------------
-- Paket & harga: boleh dikelola sebelum verified, publik tetap verified.
-- ---------------------------------------------------------------------------

drop policy if exists "service_packages_insert_owner_provider" on public.service_packages;
create policy "service_packages_insert_owner_provider"
  on public.service_packages
  for insert
  to authenticated
  with check (
    deleted_at is null
    and exists (
      select 1 from public.services s
      where s.id = service_id and s.provider_id = auth.uid()
    )
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'provider'
    )
  );

drop policy if exists "service_packages_update_owner_provider" on public.service_packages;
create policy "service_packages_update_owner_provider"
  on public.service_packages
  for update
  to authenticated
  using (
    exists (
      select 1 from public.services s
      where s.id = service_id and s.provider_id = auth.uid()
    )
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'provider'
    )
  )
  with check (
    exists (
      select 1 from public.services s
      where s.id = service_id and s.provider_id = auth.uid()
    )
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'provider'
    )
  );

-- ---------------------------------------------------------------------------
-- Portofolio: boleh dikelola sebelum verified, publik hanya untuk verified.
-- ---------------------------------------------------------------------------

drop policy if exists "provider_portfolios_select_public" on public.provider_portfolios;
create policy "provider_portfolios_select_public"
  on public.provider_portfolios
  for select
  to anon, authenticated
  using (
    public.is_verified_provider(provider_id)
    or auth.uid() = provider_id
  );

drop policy if exists "provider_portfolios_insert_owner_provider" on public.provider_portfolios;
create policy "provider_portfolios_insert_owner_provider"
  on public.provider_portfolios
  for insert
  to authenticated
  with check (
    provider_id = auth.uid()
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'provider'
    )
  );

drop policy if exists "provider_portfolios_update_owner_provider" on public.provider_portfolios;
create policy "provider_portfolios_update_owner_provider"
  on public.provider_portfolios
  for update
  to authenticated
  using (
    provider_id = auth.uid()
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'provider'
    )
  )
  with check (
    provider_id = auth.uid()
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'provider'
    )
  );

drop policy if exists "provider_portfolios_delete_owner_provider" on public.provider_portfolios;
create policy "provider_portfolios_delete_owner_provider"
  on public.provider_portfolios
  for delete
  to authenticated
  using (
    provider_id = auth.uid()
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'provider'
    )
  );

notify pgrst, 'reload schema';
