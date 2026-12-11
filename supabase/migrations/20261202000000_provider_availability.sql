-- LOKA provider availability (TPR-12)
-- Menyimpan pengecualian jadwal per tanggal:
--   * day_off : penyedia libur sepanjang hari
--   * closed  : slot/rentang waktu tertentu ditutup
--   * open    : slot/rentang waktu tambahan di luar jam operasional mingguan
--
-- Jam operasional mingguan tetap disimpan pada public.provider_profiles.operating_hours.
-- Slot dasar diturunkan dari jam operasional tersebut, lalu pengecualian pada
-- tabel ini diterapkan di atasnya.

create table if not exists public.provider_schedule_overrides (
  id uuid primary key default gen_random_uuid(),
  provider_id uuid not null references public.profiles (id) on delete cascade,
  work_date date not null,
  kind text not null check (kind in ('day_off', 'closed', 'open')),
  start_time time,
  end_time time,
  reason text check (reason is null or char_length(trim(reason)) <= 200),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint provider_schedule_overrides_range check (
    (kind = 'day_off' and start_time is null and end_time is null)
    or (
      kind in ('closed', 'open')
      and start_time is not null
      and end_time is not null
      and start_time < end_time
    )
  )
);

create index if not exists provider_schedule_overrides_provider_date_idx
  on public.provider_schedule_overrides (provider_id, work_date);

create unique index if not exists provider_schedule_overrides_unique_idx
  on public.provider_schedule_overrides (
    provider_id,
    work_date,
    kind,
    coalesce(start_time, '00:00'::time),
    coalesce(end_time, '00:00'::time)
  );

drop trigger if exists provider_schedule_overrides_set_updated_at
  on public.provider_schedule_overrides;
create trigger provider_schedule_overrides_set_updated_at
  before update on public.provider_schedule_overrides
  for each row execute function public.set_updated_at();

alter table public.provider_schedule_overrides enable row level security;

-- Pemilik dapat melihat pengecualiannya. Publik hanya dapat melihat
-- pengecualian milik penyedia yang profilnya sudah dipublikasikan.
drop policy if exists "provider_schedule_overrides_select_public_or_owner"
  on public.provider_schedule_overrides;
create policy "provider_schedule_overrides_select_public_or_owner"
  on public.provider_schedule_overrides
  for select
  to anon, authenticated
  using (
    auth.uid() = provider_id
    or exists (
      select 1
      from public.provider_profiles
      where provider_profiles.profile_id = provider_schedule_overrides.provider_id
        and provider_profiles.is_public = true
    )
  );

drop policy if exists "provider_schedule_overrides_insert_owner"
  on public.provider_schedule_overrides;
create policy "provider_schedule_overrides_insert_owner"
  on public.provider_schedule_overrides
  for insert
  to authenticated
  with check (
    auth.uid() = provider_id
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'provider'
    )
  );

drop policy if exists "provider_schedule_overrides_update_owner"
  on public.provider_schedule_overrides;
create policy "provider_schedule_overrides_update_owner"
  on public.provider_schedule_overrides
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

drop policy if exists "provider_schedule_overrides_delete_owner"
  on public.provider_schedule_overrides;
create policy "provider_schedule_overrides_delete_owner"
  on public.provider_schedule_overrides
  for delete
  to authenticated
  using (
    auth.uid() = provider_id
    and exists (
      select 1 from public.profiles
      where profiles.id = auth.uid() and profiles.role = 'provider'
    )
  );

grant select on public.provider_schedule_overrides to anon, authenticated;
grant insert, update, delete on public.provider_schedule_overrides to authenticated;

-- ---------------------------------------------------------------------------
-- Helper: membaca label slot booking ("08.00–09.00") menjadi rentang waktu.
-- ---------------------------------------------------------------------------
create or replace function public.parse_booking_time_range(
  p_work_time text,
  out start_time time,
  out end_time time
)
language plpgsql
immutable
set search_path = public
as $$
declare
  v_match text[];
begin
  v_match := regexp_match(
    btrim(p_work_time),
    '^([0-9]{2})[:.]([0-9]{2})\s*[–-]\s*([0-9]{2})[:.]([0-9]{2})$'
  );

  if v_match is null then
    return;
  end if;

  start_time := make_time(v_match[1]::int, v_match[2]::int, 0);
  end_time := make_time(v_match[3]::int, v_match[4]::int, 0);
end;
$$;

revoke all on function public.parse_booking_time_range(text) from public;

-- ---------------------------------------------------------------------------
-- Proteksi booking aktif saat penyedia menutup slot / mengambil waktu libur.
-- ---------------------------------------------------------------------------
create or replace function public.guard_override_against_bookings()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start time;
  v_end time;
begin
  if new.kind = 'day_off' then
    if exists (
      select 1
      from public.bookings b
      where b.provider_id = new.provider_id
        and b.work_date = new.work_date
        and b.status in ('pending_provider_confirmation', 'accepted')
    ) then
      raise exception 'PROVIDER_AVAILABILITY_CONFLICT: tanggal masih memiliki booking aktif'
        using errcode = '23514';
    end if;

    return new;
  end if;

  if new.kind = 'closed' then
    if exists (
      select 1
      from public.bookings b
      cross join lateral public.parse_booking_time_range(b.work_time) r
      where b.provider_id = new.provider_id
        and b.work_date = new.work_date
        and b.status in ('pending_provider_confirmation', 'accepted')
        and r.start_time is not null
        and r.start_time < new.end_time
        and r.end_time > new.start_time
    ) then
      raise exception 'PROVIDER_AVAILABILITY_CONFLICT: slot masih memiliki booking aktif'
        using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists provider_schedule_overrides_guard_bookings
  on public.provider_schedule_overrides;
create trigger provider_schedule_overrides_guard_bookings
  before insert or update on public.provider_schedule_overrides
  for each row execute function public.guard_override_against_bookings();

-- ---------------------------------------------------------------------------
-- Proteksi booking baru agar tidak memakai slot yang sudah ditutup / libur.
-- ---------------------------------------------------------------------------
create or replace function public.guard_booking_against_availability()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_start time;
  v_end time;
begin
  select r.start_time, r.end_time
    into v_start, v_end
  from public.parse_booking_time_range(new.work_time) r;

  if v_start is null or v_end is null then
    return new;
  end if;

  if exists (
    select 1
    from public.provider_schedule_overrides o
    where o.provider_id = new.provider_id
      and o.work_date = new.work_date
      and o.kind = 'day_off'
  ) then
    raise exception 'PROVIDER_AVAILABILITY_CONFLICT: penyedia libur pada tanggal tersebut'
      using errcode = '23514';
  end if;

  if exists (
    select 1
    from public.provider_schedule_overrides o
    where o.provider_id = new.provider_id
      and o.work_date = new.work_date
      and o.kind = 'closed'
      and o.start_time < v_end
      and o.end_time > v_start
  ) then
    raise exception 'PROVIDER_AVAILABILITY_CONFLICT: slot sudah ditutup oleh penyedia'
      using errcode = '23514';
  end if;

  return new;
end;
$$;

drop trigger if exists bookings_guard_provider_availability on public.bookings;
create trigger bookings_guard_provider_availability
  before insert or update of work_date, work_time, status on public.bookings
  for each row
  when (new.status in ('pending_provider_confirmation', 'accepted'))
  execute function public.guard_booking_against_availability();

-- ---------------------------------------------------------------------------
-- Proteksi booking aktif ketika jam operasional mingguan diubah (termasuk
-- melalui form profil penyedia, bukan hanya halaman jadwal).
-- ---------------------------------------------------------------------------
create or replace function public.guard_provider_operating_hours()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking record;
  v_range record;
  v_day_key text;
  v_day jsonb;
begin
  if tg_op = 'UPDATE'
    and new.operating_hours is not distinct from old.operating_hours then
    return new;
  end if;

  for v_booking in
    select id, work_date, work_time
    from public.bookings
    where provider_id = new.profile_id
      and work_date >= current_date
      and status in ('pending_provider_confirmation', 'accepted')
  loop
    v_day_key := case extract(dow from v_booking.work_date)::int
      when 0 then 'sunday'
      when 1 then 'monday'
      when 2 then 'tuesday'
      when 3 then 'wednesday'
      when 4 then 'thursday'
      when 5 then 'friday'
      else 'saturday'
    end;

    v_day := new.operating_hours -> v_day_key;

    if coalesce((v_day ->> 'isOpen')::boolean, false) is not true then
      raise exception 'PROVIDER_SCHEDULE_CONFLICT: hari operasional berubah dan bertentangan dengan booking aktif'
        using errcode = '23514';
    end if;

    select r.start_time, r.end_time
      into v_range
    from public.parse_booking_time_range(v_booking.work_time) r;

    if v_range.start_time is not null
      and v_range.end_time is not null
      and (
        v_range.start_time < (v_day ->> 'open')::time
        or v_range.end_time > (v_day ->> 'close')::time
      ) then
      raise exception 'PROVIDER_SCHEDULE_CONFLICT: jam operasional baru bertentangan dengan booking aktif'
        using errcode = '23514';
    end if;
  end loop;

  return new;
end;
$$;

drop trigger if exists provider_profiles_guard_operating_hours
  on public.provider_profiles;
create trigger provider_profiles_guard_operating_hours
  before update of operating_hours on public.provider_profiles
  for each row execute function public.guard_provider_operating_hours();

-- ---------------------------------------------------------------------------
-- RPC publik: hanya tanggal + label slot yang sudah dipesan. Informasi
-- customer dan detail booking lain tidak pernah keluar dari fungsi ini.
-- Dibutuhkan karena RLS tabel bookings tidak mengizinkan publik membaca
-- booking milik penyedia.
-- ---------------------------------------------------------------------------
create or replace function public.provider_booked_slots(
  p_provider_id uuid,
  p_from date,
  p_to date
)
returns table (work_date date, work_time text)
language sql
stable
security definer
set search_path = public
as $$
  select b.work_date, b.work_time
  from public.bookings b
  where b.provider_id = p_provider_id
    and b.status in ('pending_provider_confirmation', 'accepted')
    and b.work_date between p_from and p_to
    and (
      exists (
        select 1
        from public.provider_profiles p
        where p.profile_id = p_provider_id
          and p.is_public = true
      )
      or auth.uid() = p_provider_id
    );
$$;

revoke all on function public.provider_booked_slots(uuid, date, date) from public;
grant execute on function public.provider_booked_slots(uuid, date, date)
  to anon, authenticated;
