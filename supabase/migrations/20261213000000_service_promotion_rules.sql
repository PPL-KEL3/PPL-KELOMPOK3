-- TPR-8 / TPR-55: enforce promotion write rules without changing historical rows.
begin;

-- Block writes between the existing-data check and trigger installation.
lock table public.service_promotions in share row exclusive mode;

do $$
begin
  if exists (
    select 1
    from public.service_promotions a
    join public.service_promotions b on b.service_id = a.service_id and b.id > a.id
    where a.is_active and b.is_active
      and a.deleted_at is null and b.deleted_at is null
      and a.ends_at > statement_timestamp() and b.ends_at > statement_timestamp()
      and a.starts_at < b.ends_at and b.starts_at < a.ends_at
  ) then
    raise exception 'Existing active or scheduled promotions overlap; review them before installing promotion rules.';
  end if;
end;
$$;

create or replace function public.enforce_service_promotion_rules()
returns trigger
language plpgsql
volatile
set search_path = ''
as $$
declare
  service_price integer;
  checked_at timestamptz;
  today_wib date;
  start_wib timestamp;
  end_wib timestamp;
begin
  if tg_op = 'UPDATE' then
    if new.service_id is distinct from old.service_id then
      raise insufficient_privilege using message = 'promotion_service_immutable';
    end if;

    -- Soft delete relies on the locked current promo row, including concurrent toggles.
    if new.deleted_at is not null then
      checked_at := clock_timestamp();
      if old.is_active and old.starts_at <= checked_at and checked_at < old.ends_at then
        raise exception using errcode = 'P5501', message = 'promotion_active_cannot_delete';
      end if;
      return new;
    end if;

    -- Allow turning off a promo even after the service price or period makes it invalid.
    if not new.is_active and
      row(new.name, new.description, new.discount_type, new.discount_value, new.starts_at, new.ends_at)
      is not distinct from
      row(old.name, old.description, old.discount_type, old.discount_value, old.starts_at, old.ends_at)
    then
      return new;
    end if;
  end if;

  -- Serialize promo checks for one service and coordinate with updates to its price.
  -- The overlap query after the lock needs a fresh snapshot. PostgREST uses READ COMMITTED.
  if current_setting('transaction_isolation') not in ('read committed', 'read uncommitted') then
    raise exception using errcode = '0A000', message = 'promotion_write_requires_read_committed';
  end if;

  select s.price into service_price
  from public.services s
  where s.id = new.service_id
    and (current_user not in ('anon', 'authenticated') or s.provider_id = auth.uid())
  for no key update;
  if not found then
    raise insufficient_privilege using message = 'promotion_service_not_owned';
  end if;

  checked_at := clock_timestamp();
  today_wib := (checked_at at time zone interval '+07:00')::date;
  start_wib := new.starts_at at time zone interval '+07:00';
  end_wib := new.ends_at at time zone interval '+07:00';

  if not isfinite(start_wib) or not isfinite(end_wib)
    or start_wib::time <> time '00:00' or end_wib::time <> time '00:00'
    or end_wib <= start_wib
  then
    raise check_violation using message = 'promotion_period_invalid';
  end if;

  if start_wib::date < today_wib then
    if tg_op = 'INSERT' or new.starts_at is distinct from old.starts_at then
      raise check_violation using message = 'promotion_start_in_past';
    end if;
  end if;

  if end_wib::date <= today_wib then
    if tg_op = 'UPDATE' and not old.is_active and new.is_active
      and new.starts_at = old.starts_at and new.ends_at = old.ends_at
    then
      raise check_violation using message = 'promotion_reactivation_expired';
    end if;
    raise check_violation using message = 'promotion_end_in_past';
  end if;

  if end_wib::date - start_wib::date > 365 then
    raise check_violation using message = 'promotion_period_too_long';
  end if;

  if (
    case new.discount_type
      when 'percentage' then round(service_price::numeric * (100 - new.discount_value::numeric) / 100)
      when 'fixed' then service_price::numeric - new.discount_value
    end
  ) < 1000 then
    raise check_violation using message = 'promotion_discount_exceeds_price';
  end if;

  if new.is_active and exists (
    select 1 from public.service_promotions p
    where p.service_id = new.service_id and p.id <> new.id
      and p.is_active and p.deleted_at is null
      and p.ends_at > checked_at
      and p.starts_at < new.ends_at and new.starts_at < p.ends_at
  ) then
    raise exclusion_violation using message = 'promotion_period_overlap';
  end if;

  return new;
end;
$$;

revoke all on function public.enforce_service_promotion_rules() from public, anon, authenticated;

drop trigger if exists service_promotions_enforce_rules on public.service_promotions;
create trigger service_promotions_enforce_rules
  before insert or update on public.service_promotions
  for each row execute function public.enforce_service_promotion_rules();

commit;
