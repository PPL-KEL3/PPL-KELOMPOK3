-- LOKA Open Request Offers (TPR-17 / PBI-17)
-- Mengelola penawaran penyedia jasa atas permintaan jasa terbuka pelanggan (TPR-16)
begin;

-- Izinkan penyedia jasa membaca permintaan terbuka yang berstatus 'open'
create policy open_requests_select_provider_open on public.open_service_requests
  for select to authenticated using (
    status = 'open'
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'provider')
  );

create table if not exists public.open_request_offers (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.open_service_requests(id) on delete cascade,
  provider_id uuid not null references public.profiles(id) on delete cascade,
  service_id uuid references public.services(id) on delete set null,
  price bigint not null check (price > 0 and price <= 1000000000),
  message text not null check (char_length(trim(message)) between 10 and 1500),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected', 'withdrawn')),
  booking_id uuid unique references public.bookings(id) on delete set null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- Maksimal 1 penawaran aktif (pending/accepted) per penyedia untuk tiap permintaan terbuka
create unique index if not exists open_request_offers_active_uidx
  on public.open_request_offers (request_id, provider_id)
  where status in ('pending', 'accepted');

create index if not exists open_request_offers_provider_idx
  on public.open_request_offers (provider_id, created_at desc);

create index if not exists open_request_offers_request_idx
  on public.open_request_offers (request_id, created_at desc);

drop trigger if exists open_request_offers_set_updated_at on public.open_request_offers;
create trigger open_request_offers_set_updated_at
  before update on public.open_request_offers
  for each row
  execute function public.set_updated_at();

alter table public.open_request_offers enable row level security;

-- Penyedia dapat melihat penawarannya sendiri
create policy "offers_select_provider_own"
  on public.open_request_offers for select to authenticated
  using (provider_id = auth.uid());

-- Pelanggan dapat melihat penawaran yang masuk pada permintaan miliknya
create policy "offers_select_customer_own_request"
  on public.open_request_offers for select to authenticated
  using (
    exists (
      select 1 from public.open_service_requests r
      where r.id = request_id and r.customer_id = auth.uid()
    )
  );

-- Penyedia dapat mengajukan penawaran pada permintaan terbuka yang masih 'open'
create policy "offers_insert_provider_open"
  on public.open_request_offers for insert to authenticated
  with check (
    provider_id = auth.uid()
    and status = 'pending'
    and booking_id is null
    and exists (select 1 from public.profiles where id = auth.uid() and role = 'provider')
    and exists (
      select 1 from public.open_service_requests r
      where r.id = request_id and r.status = 'open' and r.booking_id is null
    )
  );

-- Penyedia hanya dapat mengubah/menarik penawarannya sendiri yang masih 'pending'
create policy "offers_update_provider_pending"
  on public.open_request_offers for update to authenticated
  using (provider_id = auth.uid() and status = 'pending' and booking_id is null)
  with check (provider_id = auth.uid() and status in ('pending', 'withdrawn') and booking_id is null);

-- Pelanggan pemilik permintaan dapat memilih (accept) atau menolak penawaran pada permintaannya
create policy "offers_update_customer_select"
  on public.open_request_offers for update to authenticated
  using (
    exists (
      select 1 from public.open_service_requests r
      where r.id = request_id and r.customer_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1 from public.open_service_requests r
      where r.id = request_id and r.customer_id = auth.uid()
    )
  );

notify pgrst, 'reload schema';
commit;
