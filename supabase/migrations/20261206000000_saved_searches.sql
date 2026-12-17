-- LOKA saved searches (TPR-4 / KF-04)
-- Menyimpan kriteria pencarian jasa milik pelanggan agar dapat digunakan kembali.

create table if not exists public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null
    references public.profiles (id) on delete cascade,
  name text not null
    check (char_length(trim(name)) between 2 and 80),
  keyword text not null default ''
    check (char_length(keyword) <= 100),
  category_id uuid
    references public.categories (id) on delete set null,
  location text not null default ''
    check (char_length(location) <= 100),
  radius_km integer
    check (radius_km is null or (radius_km between 1 and 200)),
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint saved_searches_require_criteria check (
    char_length(trim(keyword)) > 0
    or category_id is not null
    or char_length(trim(location)) > 0
    or radius_km is not null
  )
);

create index if not exists saved_searches_customer_id_idx
  on public.saved_searches (customer_id, created_at desc);

drop trigger if exists saved_searches_set_updated_at on public.saved_searches;
create trigger saved_searches_set_updated_at
  before update on public.saved_searches
  for each row
  execute function public.set_updated_at();

alter table public.saved_searches enable row level security;

drop policy if exists "saved_searches_select_own" on public.saved_searches;
create policy "saved_searches_select_own"
  on public.saved_searches
  for select
  to authenticated
  using (
    auth.uid() = customer_id
    and exists (
      select 1
      from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'customer'
    )
  );

drop policy if exists "saved_searches_insert_own" on public.saved_searches;
create policy "saved_searches_insert_own"
  on public.saved_searches
  for insert
  to authenticated
  with check (
    auth.uid() = customer_id
    and exists (
      select 1
      from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'customer'
    )
  );

drop policy if exists "saved_searches_update_own" on public.saved_searches;
create policy "saved_searches_update_own"
  on public.saved_searches
  for update
  to authenticated
  using (
    auth.uid() = customer_id
    and exists (
      select 1
      from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'customer'
    )
  )
  with check (
    auth.uid() = customer_id
    and exists (
      select 1
      from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'customer'
    )
  );

drop policy if exists "saved_searches_delete_own" on public.saved_searches;
create policy "saved_searches_delete_own"
  on public.saved_searches
  for delete
  to authenticated
  using (
    auth.uid() = customer_id
    and exists (
      select 1
      from public.profiles
      where profiles.id = auth.uid()
        and profiles.role = 'customer'
    )
  );

grant select, insert, update, delete on public.saved_searches to authenticated;
