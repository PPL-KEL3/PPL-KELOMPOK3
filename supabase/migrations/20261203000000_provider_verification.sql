-- LOKA provider verification (TPR-11)
-- Alur:
--   provider -> unsubmitted (profiles.provider_verification_status = null)
--   provider submits documents -> pending
--   admin approves -> verified
--   admin rejects  -> rejected + alasan
--   provider menarik pengajuan pending -> withdrawn, riwayat tetap tersimpan
--
-- Hanya penyedia dengan status `verified` yang dapat tampil di katalog publik.

-- ---------------------------------------------------------------------------
-- 1. Tabel pengajuan verifikasi
-- ---------------------------------------------------------------------------

create table if not exists public.provider_verification_requests (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null
    references public.profiles (id) on delete cascade,
  status text not null default 'pending'
    check (status in ('pending', 'approved', 'rejected', 'withdrawn')),
  provider_email text not null,
  provider_full_name text not null,
  business_name text not null
    check (char_length(trim(business_name)) between 2 and 80),
  legal_name text not null
    check (char_length(trim(legal_name)) between 3 and 100),
  id_number text not null
    check (id_number ~ '^[0-9]{16}$'),
  whatsapp_number text not null
    check (whatsapp_number ~ '^628[0-9]{7,12}$'),
  address text not null
    check (char_length(trim(address)) between 5 and 255),
  identity_document_path text not null,
  identity_document_name text not null
    check (char_length(trim(identity_document_name)) between 1 and 255),
  business_document_path text,
  business_document_name text
    check (business_document_name is null or char_length(trim(business_document_name)) between 1 and 255),
  notes text
    check (notes is null or char_length(trim(notes)) <= 500),
  rejection_reason text
    check (rejection_reason is null or char_length(trim(rejection_reason)) between 10 and 500),
  reviewed_by uuid references public.profiles (id) on delete set null,
  reviewed_at timestamptz,
  withdrawn_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint provider_verification_identity_path_format check (
    identity_document_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|pdf)$'
    and split_part(identity_document_path, '/', 1) = provider_id::text
  ),
  constraint provider_verification_business_path_format check (
    business_document_path is null
    or (
      business_document_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|pdf)$'
      and split_part(business_document_path, '/', 1) = provider_id::text
    )
  ),
  constraint provider_verification_review_fields check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null and rejection_reason is null)
    or (status = 'withdrawn' and reviewed_by is null and reviewed_at is null)
    or (status in ('approved', 'rejected') and reviewed_by is not null and reviewed_at is not null)
  ),
  constraint provider_verification_rejection_reason check (
    status <> 'rejected' or rejection_reason is not null
  )
);

-- Satu provider hanya boleh memiliki satu pengajuan aktif.
create unique index if not exists provider_verification_requests_pending_uidx
  on public.provider_verification_requests (provider_id)
  where status = 'pending';

create index if not exists provider_verification_requests_provider_created_idx
  on public.provider_verification_requests (provider_id, created_at desc);

create index if not exists provider_verification_requests_status_created_idx
  on public.provider_verification_requests (status, created_at desc);

drop trigger if exists provider_verification_requests_set_updated_at
  on public.provider_verification_requests;
create trigger provider_verification_requests_set_updated_at
  before update on public.provider_verification_requests
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- 2. Guard transisi status
-- ---------------------------------------------------------------------------

create or replace function public.guard_provider_verification_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status <> 'pending' then
    raise exception 'VERIFICATION_ALREADY_REVIEWED: pengajuan sudah final'
      using errcode = '23514';
  end if;

  if new.status = 'rejected'
    and char_length(trim(coalesce(new.rejection_reason, ''))) < 10 then
    raise exception 'VERIFICATION_REASON_REQUIRED: alasan penolakan minimal 10 karakter'
      using errcode = '23514';
  end if;

  if new.status = 'approved' and new.rejection_reason is not null then
    raise exception 'VERIFICATION_INVALID_APPROVAL: pengajuan disetujui tidak memiliki alasan penolakan'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists provider_verification_requests_guard_update
  on public.provider_verification_requests;
create trigger provider_verification_requests_guard_update
  before update on public.provider_verification_requests
  for each row execute function public.guard_provider_verification_update();

-- ---------------------------------------------------------------------------
-- 3. Sinkronisasi status profil
-- ---------------------------------------------------------------------------

create or replace function public.sync_provider_verification_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status = 'pending' then
    update public.profiles
       set provider_verification_status = 'pending',
           provider_rejection_reason = null
     where id = new.provider_id;
  elsif new.status = 'approved' then
    update public.profiles
       set provider_verification_status = 'verified',
           provider_rejection_reason = null
     where id = new.provider_id;
  elsif new.status = 'rejected' then
    update public.profiles
       set provider_verification_status = 'rejected',
           provider_rejection_reason = new.rejection_reason
     where id = new.provider_id;
  else
    update public.profiles
       set provider_verification_status = null,
           provider_rejection_reason = null
     where id = new.provider_id;
  end if;

  return new;
end;
$$;

drop trigger if exists provider_verification_requests_sync_profile
  on public.provider_verification_requests;
create trigger provider_verification_requests_sync_profile
  after insert or update of status, rejection_reason
  on public.provider_verification_requests
  for each row execute function public.sync_provider_verification_status();

-- ---------------------------------------------------------------------------
-- 4. RLS tabel
-- ---------------------------------------------------------------------------

alter table public.provider_verification_requests enable row level security;

drop policy if exists "provider_verification_select_owner_or_admin"
  on public.provider_verification_requests;
create policy "provider_verification_select_owner_or_admin"
  on public.provider_verification_requests
  for select
  to authenticated
  using (
    provider_id = auth.uid()
    or exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'admin'
    )
  );

drop policy if exists "provider_verification_insert_owner"
  on public.provider_verification_requests;
create policy "provider_verification_insert_owner"
  on public.provider_verification_requests
  for insert
  to authenticated
  with check (
    provider_id = auth.uid()
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and withdrawn_at is null
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'provider'
        and coalesce(profiles.provider_verification_status, '') <> 'verified'
    )
  );

-- Provider hanya boleh menarik pengajuan yang masih pending.
drop policy if exists "provider_verification_update_owner_withdraw"
  on public.provider_verification_requests;
create policy "provider_verification_update_owner_withdraw"
  on public.provider_verification_requests
  for update
  to authenticated
  using (
    provider_id = auth.uid()
    and status = 'pending'
  )
  with check (
    provider_id = auth.uid()
    and status = 'withdrawn'
    and reviewed_by is null
    and reviewed_at is null
  );

drop policy if exists "provider_verification_update_admin"
  on public.provider_verification_requests;
create policy "provider_verification_update_admin"
  on public.provider_verification_requests
  for update
  to authenticated
  using (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'admin'
    )
  )
  with check (
    exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'admin'
    )
  );

revoke all on public.provider_verification_requests from anon;
grant select, insert, update on public.provider_verification_requests to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Bucket dan storage policy dokumen privat
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'provider-verification',
  'provider-verification',
  false,
  8388608,
  array['image/jpeg', 'image/png', 'application/pdf']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "provider_verification_objects_select_owner_or_admin"
  on storage.objects;
create policy "provider_verification_objects_select_owner_or_admin"
  on storage.objects
  for select
  to authenticated
  using (
    bucket_id = 'provider-verification'
    and (
      (storage.foldername(name))[1] = auth.uid()::text
      or exists (
        select 1 from public.profiles
        where profiles.id = auth.uid() and profiles.role = 'admin'
      )
    )
  );

drop policy if exists "provider_verification_objects_insert_owner"
  on storage.objects;
create policy "provider_verification_objects_insert_owner"
  on storage.objects
  for insert
  to authenticated
  with check (
    bucket_id = 'provider-verification'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'provider'
    )
  );

drop policy if exists "provider_verification_objects_update_owner"
  on storage.objects;
create policy "provider_verification_objects_update_owner"
  on storage.objects
  for update
  to authenticated
  using (
    bucket_id = 'provider-verification'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'provider-verification'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'provider'
    )
  );

drop policy if exists "provider_verification_objects_delete_owner"
  on storage.objects;
create policy "provider_verification_objects_delete_owner"
  on storage.objects
  for delete
  to authenticated
  using (
    bucket_id = 'provider-verification'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- 6. Provider baru harus mengajukan verifikasi lebih dulu
-- ---------------------------------------------------------------------------

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  requested_role text;
  safe_role text;
  display_name text;
begin
  requested_role := lower(coalesce(new.raw_user_meta_data ->> 'role', 'customer'));
  safe_role := case when requested_role in ('customer', 'provider') then requested_role else 'customer' end;
  display_name := nullif(trim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), '');

  insert into public.profiles (id, email, full_name, role, provider_verification_status)
  values (
    new.id,
    new.email,
    coalesce(display_name, split_part(coalesce(new.email, ''), '@', 1)),
    safe_role,
    null
  )
  on conflict (id) do update set email = excluded.email;

  return new;
end;
$$;

-- Fungsi lama dapat membuat status pending tanpa pengajuan/dokumen. Hapus agar
-- tidak bisa dipakai melewati alur baru.
drop function if exists public.request_provider_verification();

-- ---------------------------------------------------------------------------
-- 7. Visibilitas publik hanya untuk penyedia terverifikasi
-- ---------------------------------------------------------------------------

-- Anonim tidak memiliki privilege kolom `role` pada profiles. Semua policy yang
-- dapat dievaluasi oleh anon harus memakai fungsi security definer ini,
-- bukan subquery langsung ke public.profiles.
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

create or replace function public.is_verified_provider(p_profile_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = p_profile_id
      and p.role = 'provider'
      and p.provider_verification_status = 'verified'
  );
$$;

revoke all on function public.is_verified_provider(uuid) from public;
grant execute on function public.is_verified_provider(uuid) to anon, authenticated;

drop policy if exists "provider_profiles_select_public_or_owner" on public.provider_profiles;
create policy "provider_profiles_select_public_or_owner"
  on public.provider_profiles
  for select
  to anon, authenticated
  using (
    (is_public = true and public.is_verified_provider(profile_id))
    or auth.uid() = profile_id
  );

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

drop policy if exists "services_insert_verified_provider" on public.services;
create policy "services_insert_verified_provider"
  on public.services
  for insert
  to authenticated
  with check (
    auth.uid() = provider_id
    and public.is_verified_provider(auth.uid())
  );

drop policy if exists "services_update_own_verified_provider" on public.services;
create policy "services_update_own_verified_provider"
  on public.services
  for update
  to authenticated
  using (
    auth.uid() = provider_id
    and public.is_verified_provider(auth.uid())
  )
  with check (
    auth.uid() = provider_id
    and public.is_verified_provider(auth.uid())
  );

drop policy if exists "services_delete_own_verified_provider" on public.services;
create policy "services_delete_own_verified_provider"
  on public.services
  for delete
  to authenticated
  using (
    auth.uid() = provider_id
    and public.is_verified_provider(auth.uid())
  );

create or replace function public.is_public_provider(p_provider_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = p_provider_id
      and p.role = 'provider'
      and p.provider_verification_status = 'verified'
  );
$$;

revoke all on function public.is_public_provider(uuid) from public;
grant execute on function public.is_public_provider(uuid) to anon, authenticated;

create or replace function public.is_service_publicly_visible(p_service_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.services s
    join public.profiles p on p.id = s.provider_id
    where s.id = p_service_id
      and s.is_active = true
      and p.role = 'provider'
      and p.provider_verification_status = 'verified'
  );
$$;

revoke all on function public.is_service_publicly_visible(uuid) from public;
grant execute on function public.is_service_publicly_visible(uuid) to anon, authenticated;

-- Paket hanya bisa dikelola oleh penyedia terverifikasi.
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
    and public.is_verified_provider(auth.uid())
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
    and public.is_verified_provider(auth.uid())
  )
  with check (
    exists (
      select 1 from public.services s
      where s.id = service_id and s.provider_id = auth.uid()
    )
    and public.is_verified_provider(auth.uid())
  );

-- Portofolio hanya bisa dikelola penyedia terverifikasi.
drop policy if exists "provider_portfolios_insert_owner_provider" on public.provider_portfolios;
create policy "provider_portfolios_insert_owner_provider"
  on public.provider_portfolios
  for insert
  to authenticated
  with check (provider_id = auth.uid() and public.is_verified_provider(auth.uid()));

drop policy if exists "provider_portfolios_update_owner_provider" on public.provider_portfolios;
create policy "provider_portfolios_update_owner_provider"
  on public.provider_portfolios
  for update
  to authenticated
  using (provider_id = auth.uid() and public.is_verified_provider(auth.uid()))
  with check (provider_id = auth.uid() and public.is_verified_provider(auth.uid()));

drop policy if exists "provider_portfolios_delete_owner_provider" on public.provider_portfolios;
create policy "provider_portfolios_delete_owner_provider"
  on public.provider_portfolios
  for delete
  to authenticated
  using (provider_id = auth.uid() and public.is_verified_provider(auth.uid()));
