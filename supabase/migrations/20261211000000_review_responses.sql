-- LOKA Review Responses (TPR-20 / PBI-20)
-- Mengelola tanggapan penyedia jasa terhadap ulasan pelanggan
-- Relasi:
-- - review_id -> public.reviews(id) ON DELETE CASCADE (1 review = maksimal 1 tanggapan resmi penyedia)
-- - provider_id -> public.profiles(id) ON DELETE CASCADE

create table if not exists public.review_responses (
  id uuid primary key default gen_random_uuid(),
  review_id uuid not null unique
    references public.reviews (id) on delete cascade,
  provider_id uuid not null
    references public.profiles (id) on delete cascade,
  comment text not null
    check (char_length(trim(comment)) between 5 and 1000),
  is_edited boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists review_responses_provider_created_idx
  on public.review_responses (provider_id, created_at desc);

drop trigger if exists review_responses_set_updated_at on public.review_responses;
create trigger review_responses_set_updated_at
  before update on public.review_responses
  for each row
  execute function public.set_updated_at();

-- Row Level Security (RLS)
alter table public.review_responses enable row level security;

-- Publik dan seluruh pengguna dapat melihat tanggapan penyedia bersama ulasan
create policy "review_responses_select_public"
  on public.review_responses for select
  using (true);

-- Hanya penyedia pemilik layanan yang diulas yang dapat membuat tanggapan
create policy "review_responses_insert_own_review"
  on public.review_responses for insert
  with check (
    auth.uid() = provider_id
    and exists (
      select 1
      from public.reviews r
      where r.id = review_id
        and r.provider_id = auth.uid()
    )
  );

-- Hanya penyedia pembuat tanggapan yang dapat mengubah tanggapannya
create policy "review_responses_update_own"
  on public.review_responses for update
  using (auth.uid() = provider_id)
  with check (auth.uid() = provider_id);

-- Hanya penyedia pembuat tanggapan yang dapat menghapus tanggapannya
create policy "review_responses_delete_own"
  on public.review_responses for delete
  using (auth.uid() = provider_id);
