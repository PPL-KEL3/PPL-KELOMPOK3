-- TPR-8 / TPR-54: service promotions. ends_at is exclusive (next midnight WIB).
begin;

create table if not exists public.service_promotions (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.services (id) on delete restrict,
  name text not null check (char_length(trim(name)) between 3 and 100),
  description text check (char_length(trim(description)) <= 500),
  discount_type text not null check (discount_type in ('percentage', 'fixed')),
  discount_value integer not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_active boolean not null default true,
  deleted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint service_promotions_discount_value_check check (
    (discount_type = 'percentage' and discount_value between 1 and 90)
    or (discount_type = 'fixed' and discount_value >= 1000)
  ),
  constraint service_promotions_period_check check (ends_at > starts_at)
);

-- Include deleted rows in the FK lookup when a service is deleted.
create index if not exists service_promotions_service_id_idx
  on public.service_promotions (service_id);

create index if not exists service_promotions_service_active_idx
  on public.service_promotions (service_id, is_active, starts_at, ends_at)
  where deleted_at is null;

drop trigger if exists service_promotions_set_updated_at on public.service_promotions;
create trigger service_promotions_set_updated_at
  before update on public.service_promotions
  for each row execute function public.set_updated_at();

alter table public.service_promotions enable row level security;

drop policy if exists service_promotions_select_public on public.service_promotions;
create policy service_promotions_select_public on public.service_promotions
  for select to anon, authenticated
  using (
    is_active
    and deleted_at is null
    and starts_at <= now() and now() < ends_at
    and public.is_service_publicly_visible(service_id)
    and exists (
      select 1 from public.services s
      where s.id = service_id
        and case discount_type
          when 'percentage' then round(s.price::numeric * (100 - discount_value) / 100)
          when 'fixed' then s.price::numeric - discount_value
        end >= 1000
    )
  );

-- Owners can read soft-deleted rows so UPDATE ... RETURNING can return them.
drop policy if exists service_promotions_select_owner on public.service_promotions;
create policy service_promotions_select_owner on public.service_promotions
  for select to authenticated
  using (
    exists (
      select 1 from public.services s
      where s.id = service_id and s.provider_id = auth.uid()
    )
  );

drop policy if exists service_promotions_insert_owner_provider on public.service_promotions;
create policy service_promotions_insert_owner_provider on public.service_promotions
  for insert to authenticated
  with check (
    deleted_at is null
    and exists (
      select 1 from public.services s
      join public.profiles p on p.id = s.provider_id
      where s.id = service_id and p.id = auth.uid() and p.role = 'provider'
    )
  );

drop policy if exists service_promotions_update_owner_provider on public.service_promotions;
create policy service_promotions_update_owner_provider on public.service_promotions
  for update to authenticated
  using (
    deleted_at is null
    and exists (
      select 1 from public.services s
      join public.profiles p on p.id = s.provider_id
      where s.id = service_id and p.id = auth.uid() and p.role = 'provider'
    )
  )
  with check (
    exists (
      select 1 from public.services s
      join public.profiles p on p.id = s.provider_id
      where s.id = service_id and p.id = auth.uid() and p.role = 'provider'
    )
  );

revoke all on public.service_promotions from public, anon, authenticated;
grant select on public.service_promotions to anon, authenticated;
grant insert (service_id, name, description, discount_type, discount_value, starts_at, ends_at, is_active)
  on public.service_promotions to authenticated;
grant update (name, description, discount_type, discount_value, starts_at, ends_at, is_active, deleted_at)
  on public.service_promotions to authenticated;

notify pgrst, 'reload schema';
commit;
