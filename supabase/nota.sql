-- Nota (the admin AI): chat history, memory, feedback, spending, and the activity log (who changed what, with undo).
-- Safe to run again.

-- who owns the site (sees everyone's Nota chats) and who may use Nota Max
alter table admins add column if not exists owner boolean not null default false;
alter table admins add column if not exists max boolean not null default false;

create or replace function is_owner() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where lower(email) = lower(auth.jwt() ->> 'email') and owner);
$$;
create or replace function my_email() returns text language sql stable as $$ select lower(auth.jwt() ->> 'email') $$;

-- chats: each admin sees their own; the owner sees everyone's
create table if not exists nota_chats (
  id         uuid primary key default gen_random_uuid(),
  owner      text not null default lower(auth.jwt() ->> 'email'),
  title      text not null default 'New chat',
  messages   jsonb not null default '[]',   -- what Claude sees (pictures taken out)
  view       jsonb not null default '[]',   -- the bubbles on screen
  updated_at timestamptz not null default now()
);
alter table nota_chats enable row level security;
drop policy if exists "nota chats read" on nota_chats;
create policy "nota chats read" on nota_chats for select using (is_admin() and (owner = my_email() or is_owner()));
drop policy if exists "nota chats write" on nota_chats;
create policy "nota chats write" on nota_chats for all using (is_admin() and owner = my_email()) with check (is_admin() and owner = my_email());

-- memory: owner = null means the whole paper (writer habits, paper style, lessons); otherwise one admin's own
create table if not exists nota_memory (
  id         bigint generated always as identity primary key,
  owner      text,
  kind       text not null default 'fact',   -- profile | fact | habit | style | lesson
  text       text not null,
  created_at timestamptz not null default now()
);
alter table nota_memory enable row level security;
drop policy if exists "nota memory read" on nota_memory;
create policy "nota memory read" on nota_memory for select using (is_admin() and (owner is null or owner = my_email() or is_owner()));
drop policy if exists "nota memory add" on nota_memory;
create policy "nota memory add" on nota_memory for insert with check (is_admin() and (owner is null or owner = my_email()));
drop policy if exists "nota memory forget" on nota_memory;
create policy "nota memory forget" on nota_memory for delete using (is_admin() and (owner is null or owner = my_email()));

-- thumbs down + why
create table if not exists nota_feedback (
  id         bigint generated always as identity primary key,
  at         timestamptz not null default now(),
  who        text not null default lower(auth.jwt() ->> 'email'),
  question   text, answer text, why text
);
alter table nota_feedback enable row level security;
drop policy if exists "nota feedback" on nota_feedback;
create policy "nota feedback" on nota_feedback for all using (is_admin()) with check (is_admin());

-- spending per day (written by the ai robot only), for the daily cap
create table if not exists nota_usage (
  day   date not null,
  who   text not null,
  cents numeric not null default 0,
  primary key (day, who)
);
alter table nota_usage enable row level security;
drop policy if exists "nota usage read" on nota_usage;
create policy "nota usage read" on nota_usage for select using (is_admin());

-- activity log: every change to issues, writers, columns, settings and inbox, by anyone (admin, Nota, robots)
create table if not exists activity_log (
  id        bigint generated always as identity primary key,
  at        timestamptz not null default now(),
  who       text,
  via       text,          -- admin | nota | robot | undo
  op        text,          -- INSERT | UPDATE | DELETE
  tbl       text, pk text, row_id text,
  before    jsonb, after jsonb,
  undone_at timestamptz, undone_by text
);
create index if not exists activity_log_at on activity_log (at desc);
alter table activity_log enable row level security;
drop policy if exists "activity read" on activity_log;
create policy "activity read" on activity_log for select using (is_admin());

create or replace function log_activity() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  k text := tg_argv[0];
  o jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  n jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
  noise text[] := array['seen_at','updated_at','notified_at','welcomed_at','last_event','last_at','emailed_at'];
  h text := coalesce(current_setting('request.headers', true), '');
  em text := lower(auth.jwt() ->> 'email');
  v text;
begin
  if tg_table_name = 'settings' and coalesce(n, o) ->> 'key' ~ '^(writers_state|writers_guard|writers_pin)$' then return null; end if;
  if tg_op = 'UPDATE' and (o - noise) = (n - noise) then return null; end if;
  v := coalesce(nullif(current_setting('cc.via', true), ''),
                case when h <> '' and (h::json ->> 'x-nota') = '1' then 'nota' end,
                case when em is null then 'robot' else 'admin' end);
  insert into activity_log (who, via, op, tbl, pk, row_id, before, after)
  values (coalesce(em, 'robot'), v, tg_op, tg_table_name, k, coalesce(n, o) ->> k, o, n);
  return null;
end $$;

drop trigger if exists log_issues on issues;
create trigger log_issues after insert or update or delete on issues for each row execute function log_activity('num');
drop trigger if exists log_writers on writers;
create trigger log_writers after insert or update or delete on writers for each row execute function log_activity('id');
drop trigger if exists log_writer_posts on writer_posts;
create trigger log_writer_posts after update or delete on writer_posts for each row execute function log_activity('id');
drop trigger if exists log_settings on settings;
create trigger log_settings after insert or update or delete on settings for each row execute function log_activity('key');
drop trigger if exists log_submissions on submissions;
create trigger log_submissions after update or delete on submissions for each row execute function log_activity('id');

-- one-click undo from the activity drawer
create or replace function undo_activity(aid bigint) returns text
language plpgsql security definer set search_path = public as $$
declare a activity_log; c text; sets text := '';
begin
  if not is_admin() then raise exception 'Admins only'; end if;
  select * into a from activity_log where id = aid;
  if not found then return 'Not found'; end if;
  if a.undone_at is not null then return 'Already undone'; end if;
  perform set_config('cc.via', 'undo', true);
  if a.op = 'UPDATE' then
    for c in select key from jsonb_each(a.after) where (a.after -> key) is distinct from (a.before -> key) loop
      sets := sets || format('%I = (jsonb_populate_record(null::%I, %L::jsonb)).%I,', c, a.tbl, a.before, c);
    end loop;
    if sets = '' then return 'Nothing to undo'; end if;
    execute format('update %I set %s where %I::text = %L', a.tbl, rtrim(sets, ','), a.pk, a.row_id);
  elsif a.op = 'INSERT' then
    execute format('delete from %I where %I::text = %L', a.tbl, a.pk, a.row_id);
  elsif a.op = 'DELETE' then
    execute format('insert into %I overriding system value select * from jsonb_populate_record(null::%I, %L::jsonb)', a.tbl, a.tbl, a.before);
  end if;
  update activity_log set undone_at = now(), undone_by = my_email() where id = aid;
  return 'Undone';
end $$;
