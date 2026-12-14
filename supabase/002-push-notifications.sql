-- =====================================================================
--  LA FRAGRANZA — phone push notifications for the admin (run once, after supabase-setup.sql)
--  Needs the Edge Function "bill-push" (supabase/functions/bill-push/index.ts) deployed
--  with "Verify JWT" turned OFF.
-- =====================================================================

create extension if not exists pg_net with schema extensions;

-- private values (Web Push keys) — no policies, so only the server can read them
create table if not exists public.app_secrets (k text primary key, v text not null);
alter table public.app_secrets enable row level security;

-- one row per bill already pushed, so a bill is never pushed twice
create table if not exists public.push_log (bill_id uuid primary key, sent_at timestamptz not null default now());
alter table public.push_log enable row level security;

-- admin phones / browsers that receive notifications
create table if not exists public.push_subs (
  id           uuid primary key default gen_random_uuid(),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  endpoint     text not null unique,
  subscription jsonb not null,
  device       text,
  created_at   timestamptz not null default now()
);
alter table public.push_subs enable row level security;
drop policy if exists push_subs_own_read on public.push_subs;
create policy push_subs_own_read on public.push_subs for select to authenticated using (user_id = auth.uid());
drop policy if exists push_subs_admin_write on public.push_subs;
create policy push_subs_admin_write on public.push_subs for insert to authenticated with check (user_id = auth.uid() and public.is_admin());
drop policy if exists push_subs_admin_update on public.push_subs;
create policy push_subs_admin_update on public.push_subs for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid() and public.is_admin());
drop policy if exists push_subs_own_delete on public.push_subs;
create policy push_subs_own_delete on public.push_subs for delete to authenticated using (user_id = auth.uid());
grant select, insert, update, delete on public.push_subs to authenticated;

-- the Edge Function uses the server (service_role) login
grant usage on schema public to service_role;
grant select, insert, update, delete on public.app_secrets, public.push_log, public.push_subs to service_role;
grant select on public.bills, public.profiles to service_role;

-- where the database sends "a bill was saved" (your project's function URL)
update public.settings
   set data = data || jsonb_build_object('pushUrl', 'https://duoanialxrkfywpodjoj.supabase.co/functions/v1/bill-push')
 where id = 1;

create or replace function public.bill_push_notify()
returns trigger language plpgsql security definer set search_path = public as $$
declare u text;
begin
  select data->>'pushUrl' into u from public.settings where id = 1;
  if u is not null and u <> '' then
    perform net.http_post(url := u, body := jsonb_build_object('bill_id', new.id),
                          headers := '{"Content-Type":"application/json"}'::jsonb);
  end if;
  return new;
end $$;

drop trigger if exists bills_push_notify on public.bills;
create trigger bills_push_notify after insert on public.bills
  for each row execute function public.bill_push_notify();
