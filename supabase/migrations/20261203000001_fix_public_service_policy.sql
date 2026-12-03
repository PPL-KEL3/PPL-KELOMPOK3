-- Hotfix TPR-11: policy SELECT public.services tidak boleh mengevaluasi
-- subquery langsung ke public.profiles karena role anon hanya memiliki grant
-- kolom id/full_name. Akibatnya request publik (katalog jasa/profil penyedia)
-- gagal dengan 42501 "permission denied for table profiles".
--
-- Fungsi security definer di bawah ini menyimpan pengecekan admin di dalam
-- hak owner, lalu policy hanya memanggil fungsi tersebut.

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

notify pgrst, 'reload schema';
