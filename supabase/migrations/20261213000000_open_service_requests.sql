-- TPR-86: Customer-owned requests. Provider discovery/conversion is not yet implemented.
begin;

create table public.open_service_requests (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.profiles(id) on delete restrict,
  requirements text not null check (
    char_length(requirements) between 1 and 3000 and requirements ~ '[^[:space:]]'
  ),
  location text not null check (
    char_length(location) between 1 and 255 and location ~ '[^[:space:]]'
  ),
  budget bigint not null check (budget between 0 and 9007199254740991),
  status text not null default 'open' check (status in ('open', 'cancelled', 'booked')),
  -- Authoritative relationship for a future trusted offer-to-booking transaction.
  -- Ordinary Customer CRUD cannot assign or clear this column.
  booking_id uuid unique references public.bookings(id) on delete restrict,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint open_request_booking_status check (
    (booking_id is null and status in ('open', 'cancelled'))
    or (booking_id is not null and status = 'booked')
  )
);

create index open_requests_customer_created_idx
  on public.open_service_requests(customer_id, created_at desc, id desc);

create function public.guard_open_service_request()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  booking_customer uuid;
begin
  if TG_OP = 'INSERT' then
    if new.status <> 'open' or new.booking_id is not null then
      raise exception using errcode = '23514', message = 'OPEN_REQUEST_LOCKED';
    end if;
    new.version := 1;
    new.created_at := now();
  else
    if old.status <> 'open' or old.booking_id is not null then
      raise exception using errcode = '23514', message = 'OPEN_REQUEST_LOCKED';
    end if;
    if row(new.id, new.customer_id, new.created_at) is distinct from
       row(old.id, old.customer_id, old.created_at) then
      raise exception using errcode = '23514', message = 'OPEN_REQUEST_IDENTITY_IMMUTABLE';
    end if;
    if new.booking_id is distinct from old.booking_id then
      -- Only a privileged conversion transaction can reach this branch:
      -- authenticated users receive no INSERT/UPDATE privilege on booking_id.
      if new.booking_id is null or
         row(new.requirements, new.location, new.budget) is distinct from
         row(old.requirements, old.location, old.budget) then
        raise exception using errcode = '23514', message = 'OPEN_REQUEST_IDENTITY_IMMUTABLE';
      end if;
      select customer_id into booking_customer from public.bookings
        where id = new.booking_id for share;
      if not found or booking_customer <> new.customer_id then
        raise exception using errcode = '23514', message = 'OPEN_REQUEST_BOOKING_MISMATCH';
      end if;
      new.status := 'booked';
    elsif new.status not in ('open', 'cancelled') then
      raise exception using errcode = '23514', message = 'OPEN_REQUEST_LOCKED';
    end if;
    -- A cancel must not silently change the request contents in the same write.
    if new.status = 'cancelled' and
       row(new.requirements, new.location, new.budget) is distinct from
       row(old.requirements, old.location, old.budget) then
      raise exception using errcode = '23514', message = 'OPEN_REQUEST_LOCKED';
    end if;
    new.version := old.version + 1;
  end if;
  new.requirements := btrim(new.requirements);
  new.location := btrim(new.location);
  new.updated_at := now();
  return new;
end;
$$;

create trigger open_service_request_guard
  before insert or update on public.open_service_requests
  for each row execute function public.guard_open_service_request();

alter table public.open_service_requests enable row level security;
create policy open_requests_select_own on public.open_service_requests
  for select to authenticated using (
    customer_id = auth.uid()
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'customer')
  );
create policy open_requests_insert_own on public.open_service_requests
  for insert to authenticated with check (
    customer_id = auth.uid() and status = 'open' and booking_id is null
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'customer')
  );
create policy open_requests_update_open_own on public.open_service_requests
  for update to authenticated using (
    customer_id = auth.uid() and status = 'open' and booking_id is null
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'customer')
  ) with check (
    customer_id = auth.uid() and status in ('open', 'cancelled') and booking_id is null
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'customer')
  );

-- No DELETE policy/grant, no provider read policy until relevance is specified.
revoke all on public.open_service_requests from anon, authenticated;
grant select on public.open_service_requests to authenticated;
grant insert (customer_id, requirements, location, budget) on public.open_service_requests to authenticated;
grant update (requirements, location, budget, status) on public.open_service_requests to authenticated;
revoke all on function public.guard_open_service_request() from public;
notify pgrst, 'reload schema';
commit;
