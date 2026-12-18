-- Writers Corner: each writer logs in at /writers/ with a 6-digit PIN, sends in their column, and sees all their past ones.
-- Run once in the Supabase SQL Editor. Safe to run again.

-- the writers (admins add them in the admin's Writers tab; the PIN is stored only as a scrambled hash)
create table if not exists writers (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,                 -- must match the "By ..." name used on the Columns page
  col        text not null default '',      -- their column, e.g. Mega Vort
  email      text not null default '',      -- for the Sunday reminder (optional)
  pin_hash   text not null,                 -- sha256 of id + ':' + PIN
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
alter table writers enable row level security;
drop policy if exists "admins manage writers" on writers;
create policy "admins manage writers" on writers for all using (is_admin()) with check (is_admin());

-- what they send in (written only by the writers robot; admins read it)
create table if not exists writer_posts (
  id         bigint generated always as identity primary key,
  writer_id  uuid not null references writers(id) on delete cascade,
  issue      int not null,                  -- the issue it's for
  body       text not null default '',
  file       text not null default '',      -- path in the private 'writers' storage bucket
  photo      text not null default '',
  done       boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists writer_posts_issue on writer_posts (issue desc);
alter table writer_posts enable row level security;
drop policy if exists "admins manage writer posts" on writer_posts;
create policy "admins manage writer posts" on writer_posts for all using (is_admin()) with check (is_admin());

-- private folder for their Word/PDF files and photos (admins can open them)
insert into storage.buckets (id, name, public) values ('writers', 'writers', false) on conflict (id) do nothing;
drop policy if exists "admins read writer files" on storage.objects;
create policy "admins read writer files" on storage.objects for select using (bucket_id = 'writers' and is_admin());

-- Sunday 7 PM New York (midnight Monday UTC in winter): remind writers who haven't sent in yet
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('cc-writers-remind') where exists (select 1 from cron.job where jobname = 'cc-writers-remind');
select cron.schedule('cc-writers-remind', '0 0 * * 1', $$
  select net.http_post(
    url := 'https://yamagpbcprjeltjbukad.supabase.co/functions/v1/writers',
    headers := '{"Content-Type":"application/json","apikey":"sb_publishable_gQ3GGYaJV8Q3nxx2uI7O_g_v2TAr1G3","Authorization":"Bearer sb_publishable_gQ3GGYaJV8Q3nxx2uI7O_g_v2TAr1G3"}'::jsonb,
    body := '{"action":"remind"}'::jsonb)
$$);
