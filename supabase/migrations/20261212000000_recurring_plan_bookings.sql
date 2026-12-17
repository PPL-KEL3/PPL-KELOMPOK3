-- Explicit Customer-created bookings, not an automatic recurrence generator.
begin;

alter table public.bookings add column recurring_plan_id uuid
  references public.recurring_service_plans(id) on delete restrict;
create index bookings_recurring_plan_idx on public.bookings(recurring_plan_id)
  where recurring_plan_id is not null;

create function public.guard_booking_recurring_plan()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  plan public.recurring_service_plans%rowtype;
begin
  if TG_OP = 'UPDATE' then
    if new.recurring_plan_id is distinct from old.recurring_plan_id then
      raise exception using errcode = '23514', message = 'BOOKING_PLAN_IMMUTABLE';
    end if;
    return new;
  end if;
  if new.recurring_plan_id is null then return new; end if;
  -- Invoker rights retain Customer RLS; serialize with plan cancellation/edit.
  select * into plan from public.recurring_service_plans
    where id = new.recurring_plan_id and customer_id = new.customer_id for share;
  if not found then
    raise exception using errcode = '23514', message = 'BOOKING_PLAN_UNAVAILABLE';
  end if;
  if plan.status <> 'active'
     or plan.service_id <> new.service_id or plan.provider_id <> new.provider_id
     or plan.package_id is distinct from new.package_id
     or new.work_date < plan.start_date
     or (plan.end_date is not null and new.work_date > plan.end_date) then
    raise exception using errcode = '23514', message = 'BOOKING_PLAN_UNAVAILABLE';
  end if;
  return new;
end;
$$;

create trigger bookings_recurring_plan_guard
  before insert or update on public.bookings
  for each row execute function public.guard_booking_recurring_plan();
revoke all on function public.guard_booking_recurring_plan() from public;
notify pgrst, 'reload schema';
commit;
