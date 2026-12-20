-- Welcome emails + delivery tracking + sign back up (2026-12-20)
-- welcomed_at: when the welcome email went out (the alert robot sends it within 5 minutes of signing up)
-- last_*: the newest email we sent them and what Resend says happened to it (delivered, bounced, complained = marked as spam...)
alter table subscribers add column if not exists welcomed_at timestamptz;
alter table subscribers add column if not exists last_id    text;
alter table subscribers add column if not exists last_what  text;
alter table subscribers add column if not exists last_event text;
alter table subscribers add column if not exists last_at    timestamptz;
-- people who signed up before today already got issues: no welcome for them
update subscribers set welcomed_at = now() where welcomed_at is null;

-- Someone who unsubscribed and signs up again from the website gets switched back on (and a fresh welcome email)
create or replace function resubscribe(p_email text) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update subscribers set unsubscribed = false, welcomed_at = null
   where lower(email) = lower(trim(p_email)) and unsubscribed;
  get diagnostics n = row_count;
  return n > 0;
end $$;
grant execute on function resubscribe(text) to anon, authenticated;
select 'emails2 ready' as done;
