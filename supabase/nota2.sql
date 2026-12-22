-- NOTA v2: the standalone Nota page (/nota/) for Moe + Doni.
-- One table for everything you keep in Nota: notes (Jot), tasks (Do), contacts (People), saved links (Later),
-- money (Money) and calendar events (Days). Personal rows are private; shared=true rows are paper stuff both admins see.

create table if not exists nota_items (
  id         bigint generated always as identity primary key,
  owner      text not null default my_email(),
  kind       text not null check (kind in ('note','task','contact','link','money','event')),
  shared     boolean not null default false,
  title      text not null default '',
  body       text not null default '',
  data       jsonb not null default '{}'::jsonb,
  due        timestamptz,          -- task due date, or event start
  ends       timestamptz,          -- event end
  done       boolean not null default false,
  assignee   text,                 -- shared tasks: who it's for (email)
  pinned     boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists nota_items_owner_kind on nota_items (owner, kind);
create index if not exists nota_items_due on nota_items (due);
alter table nota_items enable row level security;
drop policy if exists "nota items read" on nota_items;
create policy "nota items read" on nota_items for select using (is_admin() and (owner = my_email() or shared));
drop policy if exists "nota items add" on nota_items;
create policy "nota items add" on nota_items for insert with check (is_admin() and owner = my_email());
drop policy if exists "nota items edit" on nota_items;
create policy "nota items edit" on nota_items for update using (is_admin() and (owner = my_email() or shared)) with check (is_admin() and (owner = my_email() or shared));
drop policy if exists "nota items delete" on nota_items;
create policy "nota items delete" on nota_items for delete using (is_admin() and (owner = my_email() or shared));

create or replace function nota_touch() returns trigger language plpgsql as $$ begin new.updated_at = now(); return new; end $$;
drop trigger if exists nota_items_touch on nota_items;
create trigger nota_items_touch before update on nota_items for each row execute function nota_touch();

-- per-person settings (plugins on/off, theme, etc.)
create table if not exists nota_prefs (
  who  text primary key default my_email(),
  data jsonb not null default '{}'::jsonb
);
alter table nota_prefs enable row level security;
drop policy if exists "nota prefs own" on nota_prefs;
create policy "nota prefs own" on nota_prefs for all using (is_admin() and who = my_email()) with check (is_admin() and who = my_email());

-- Google connections. Tokens are only readable by the server (no policies = the browser can't see them).
create table if not exists nota_google (
  who           text not null,            -- the Nota user (admin email)
  email         text not null,            -- the Google account they connected
  refresh_token text,
  access_token  text,
  expires_at    timestamptz,
  scopes        text,
  connected_at  timestamptz not null default now(),
  primary key (who, email)
);
alter table nota_google enable row level security;

-- what the page may know: which Google accounts I connected and whether they still work
create or replace function nota_google_status() returns table (email text, connected_at timestamptz, ok boolean)
language sql stable security definer set search_path = public as $$
  select g.email, g.connected_at, g.refresh_token is not null from nota_google g where g.who = my_email() order by g.connected_at
$$;

-- one-time "state" codes for the Google sign-in round trip
create table if not exists nota_oauth_state (
  state      text primary key,
  who        text not null,
  created_at timestamptz not null default now()
);
alter table nota_oauth_state enable row level security;
alter table nota_oauth_state add column if not exists back text;
