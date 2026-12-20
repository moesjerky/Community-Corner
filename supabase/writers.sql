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
  due        timestamptz,                   -- the deadline when it was sent (for the on-time streak)
  seen_at    timestamptz,                   -- when an editor first saw it (writer sees "Got it")
  created_at timestamptz not null default now()
);
alter table writer_posts add column if not exists due timestamptz;
alter table writer_posts add column if not exists seen_at timestamptz;
alter table writer_posts add column if not exists title text not null default '';    -- article name they typed in the header
alter table writer_posts add column if not exists byline text not null default '';   -- their name as they typed it
alter table writer_posts add column if not exists final text not null default '';   -- how it'll run (editor pastes the edited text)
create index if not exists writer_posts_issue on writer_posts (issue desc);
alter table writer_posts enable row level security;
drop policy if exists "admins manage writer posts" on writer_posts;
create policy "admins manage writer posts" on writer_posts for all using (is_admin()) with check (is_admin());

-- private folder for their Word/PDF files and photos (admins can open them)
insert into storage.buckets (id, name, public) values ('writers', 'writers', false) on conflict (id) do nothing;
drop policy if exists "admins read writer files" on storage.objects;
create policy "admins read writer files" on storage.objects for select using (bucket_id = 'writers' and is_admin());

-- editors: their own PIN, separate from the full admin (they can only use the Editors page)
create table if not exists editors (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  pin_hash   text not null,                 -- sha256 of id + ':' + PIN
  active     boolean not null default true,
  created_at timestamptz not null default now()
);
alter table editors enable row level security;
drop policy if exists "admins manage editors" on editors;
create policy "admins manage editors" on editors for all using (is_admin()) with check (is_admin());

-- chat: room 'group' is everyone; any other room is one writer's private chat with the editors (room = the writer's id)
create table if not exists writer_msgs (
  id         bigint generated always as identity primary key,
  room       text not null,
  who        text not null check (who in ('writer','editor')),
  author_id  uuid,
  author     text not null default '',
  body       text not null default '' check (length(body) <= 4000),
  photo      text not null default '',      -- picture in the chat (path in the 'writers' bucket)
  created_at timestamptz not null default now()
);
alter table writer_msgs add column if not exists photo text not null default '';
create index if not exists writer_msgs_room on writer_msgs (room, id desc);
alter table writer_msgs enable row level security;
drop policy if exists "admins read writer chat" on writer_msgs;
create policy "admins read writer chat" on writer_msgs for select using (is_admin());

-- phones/browsers that turned on pop-up reminders
create table if not exists writer_push (
  endpoint   text primary key,
  owner_id   uuid not null,
  kind       text not null check (kind in ('writer','editor')),
  sub        jsonb not null,
  created_at timestamptz not null default now()
);
alter table writer_push enable row level security;   -- only the robot touches this

-- Writers who said "Skip this week" (no reminder, streak not broken)
create table if not exists writer_skips (
  writer_id  uuid not null references writers(id) on delete cascade,
  issue      int  not null,
  created_at timestamptz not null default now(),
  primary key (writer_id, issue)
);
alter table writer_skips enable row level security;
drop policy if exists "admins read writer skips" on writer_skips;
create policy "admins read writer skips" on writer_skips for select using (is_admin());

-- The photo editors picked for how a column runs ('none' = no photo, empty = the writer's own photo)
alter table writer_posts add column if not exists final_photo text;

-- Readable PIN copy so the admin can always look a PIN up (admins only, like the rest of these tables)
alter table writers add column if not exists pin text;
alter table editors add column if not exists pin text;

-- Editors' private notes on an article (writers never see these)
create table if not exists writer_notes (
  id         bigint generated always as identity primary key,
  post_id    bigint not null references writer_posts(id) on delete cascade,
  editor_id  uuid,
  author     text not null default '',
  body       text not null check (length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists writer_notes_post on writer_notes (post_id);
alter table writer_notes enable row level security;
drop policy if exists "admins read writer notes" on writer_notes;
create policy "admins read writer notes" on writer_notes for select using (is_admin());

-- Every hour: the robot reminds any writer whose deadline is less than 24 hours away and who hasn't sent in yet (once per issue)
create extension if not exists pg_cron;
create extension if not exists pg_net;
select cron.unschedule('cc-writers-remind') where exists (select 1 from cron.job where jobname = 'cc-writers-remind');
select cron.schedule('cc-writers-remind', '7 * * * *', $$
  select net.http_post(
    url := 'https://yamagpbcprjeltjbukad.supabase.co/functions/v1/writers',
    headers := '{"Content-Type":"application/json","apikey":"sb_publishable_gQ3GGYaJV8Q3nxx2uI7O_g_v2TAr1G3","Authorization":"Bearer sb_publishable_gQ3GGYaJV8Q3nxx2uI7O_g_v2TAr1G3"}'::jsonb,
    body := '{"action":"remind"}'::jsonb)
$$);

-- family logins: a column linked to another writer opens with THAT writer's PIN (e.g. a parent + kids' columns)
alter table writers add column if not exists family uuid references writers(id) on delete set null;
