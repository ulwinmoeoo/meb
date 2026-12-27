-- Who the admin is, by name. Before this, any signed-in account with an authenticator app counted.
create table public.admins (user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.admins enable row level security;
insert into public.admins (user_id)
  select distinct user_id from auth.mfa_factors where factor_type = 'totp' and status = 'verified';

-- An admin session: password plus 6-digit code (aal2), or the phone's own fingerprint or face (a passkey).
create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()))
     and (coalesce(auth.jwt() ->> 'aal', '') = 'aal2'
          or coalesce(auth.jwt() -> 'amr' @> '[{"method":"passkey"}]', false));
$$;

alter policy "orders admin all" on public.orders using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy "rates admin update" on public.rates using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy "push admin insert" on public.push_subs with check (role = 'admin' and (select public.is_admin()));
alter policy "push admin delete" on public.push_subs using (role = 'admin' and (select public.is_admin()));
alter policy "payouts admin upload" on storage.objects with check (bucket_id = 'payouts' and (select public.is_admin()));
alter policy "qr admin upload" on storage.objects with check (bucket_id = 'qr' and (select public.is_admin()));
alter policy "qr admin delete" on storage.objects using (bucket_id = 'qr' and (select public.is_admin()));
alter policy "slips admin read" on storage.objects using (bucket_id = 'slips' and (select public.is_admin()));
