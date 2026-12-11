-- TPR-82: konfigurasi rencana, bukan generator booking.
-- Tidak ada perubahan/FK cascade ke bookings atau payment.
begin;

create table public.recurring_service_plans (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete restrict,
  provider_id uuid not null references public.profiles(id) on delete restrict,
  service_id uuid not null references public.services(id) on delete restrict,
  package_id uuid references public.service_packages(id) on delete restrict,
  -- Snapshot dari katalog pada insert agar riwayat tetap terbaca saat katalog disembunyikan.
  service_name text not null,
  provider_name text not null,
  package_name text,
  frequency text not null check (frequency in ('weekly', 'fortnightly', 'monthly')),
  start_date date not null,
  end_date date,
  work_time text not null check (work_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  status text not null default 'active' check (status in ('active', 'cancelled', 'completed')),
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint recurring_plan_date_order check (end_date is null or end_date >= start_date)
);

create index recurring_plans_customer_created_idx
  on public.recurring_service_plans(customer_id, created_at desc, id desc);

create function public.guard_recurring_service_plan()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  service_label text;
  provider_label text;
  package_label text;
begin
  if TG_OP = 'INSERT' then
    if new.status <> 'active' then
      raise exception using errcode = '23514', message = 'PLAN_LOCKED';
    end if;
    -- Invoker rights: katalog harus terlihat oleh Customer di bawah RLS existing.
    select s.name, p.business_name into service_label, provider_label
      from public.services s
      join public.provider_profiles p on p.profile_id = s.provider_id
     where s.id = new.service_id and s.provider_id = new.provider_id
       and s.is_active and p.is_public;
    if not found then
      raise exception using errcode = '23514', message = 'PLAN_REFERENCE_UNAVAILABLE';
    end if;
    if new.package_id is not null then
      select name into package_label from public.service_packages
       where id = new.package_id and service_id = new.service_id
         and is_active and deleted_at is null;
      if not found then
        raise exception using errcode = '23514', message = 'PLAN_REFERENCE_UNAVAILABLE';
      end if;
    end if;
    new.service_name := service_label;
    new.provider_name := provider_label;
    new.package_name := package_label;
    new.version := 1;
    new.created_at := now();
  else
    if old.status <> 'active' then
      raise exception using errcode = '23514', message = 'PLAN_LOCKED';
    end if;
    if row(new.id, new.customer_id, new.provider_id, new.service_id, new.package_id,
           new.service_name, new.provider_name, new.package_name, new.created_at)
       is distinct from
       row(old.id, old.customer_id, old.provider_id, old.service_id, old.package_id,
           old.service_name, old.provider_name, old.package_name, old.created_at) then
      raise exception using errcode = '23514', message = 'PLAN_IDENTITY_IMMUTABLE';
    end if;
    if new.status not in ('active', 'cancelled') then
      raise exception using errcode = '23514', message = 'PLAN_LOCKED';
    end if;
    -- Pembatalan tidak boleh mengubah jadwal sekaligus.
    if new.status = 'cancelled' and
       row(new.frequency, new.start_date, new.end_date, new.work_time) is distinct from
       row(old.frequency, old.start_date, old.end_date, old.work_time) then
      raise exception using errcode = '23514', message = 'PLAN_LOCKED';
    end if;
    new.version := old.version + 1;
  end if;
  if TG_OP = 'INSERT' or new.start_date is distinct from old.start_date then
    if new.start_date < (now() at time zone 'UTC')::date then
      raise exception using errcode = '23514', message = 'PLAN_DATE_IN_PAST';
    end if;
  end if;
  if TG_OP = 'INSERT' or new.end_date is distinct from old.end_date then
    if new.end_date < (now() at time zone 'UTC')::date then
      raise exception using errcode = '23514', message = 'PLAN_DATE_IN_PAST';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger recurring_service_plan_guard
  before insert or update on public.recurring_service_plans
  for each row execute function public.guard_recurring_service_plan();

alter table public.recurring_service_plans enable row level security;

create policy recurring_plans_select_own on public.recurring_service_plans
  for select to authenticated using (
    customer_id = auth.uid()
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'customer')
  );
create policy recurring_plans_insert_own on public.recurring_service_plans
  for insert to authenticated with check (
    customer_id = auth.uid()
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'customer')
  );
create policy recurring_plans_update_active_own on public.recurring_service_plans
  for update to authenticated using (
    customer_id = auth.uid() and status = 'active'
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'customer')
  ) with check (
    customer_id = auth.uid() and status in ('active', 'cancelled')
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'customer')
  );

-- Pembatalan adalah perubahan status, bukan DELETE. Tidak ada policy DELETE.
revoke all on public.recurring_service_plans from anon, authenticated;
grant select, insert, update on public.recurring_service_plans to authenticated;
revoke all on function public.guard_recurring_service_plan() from public;

commit;
