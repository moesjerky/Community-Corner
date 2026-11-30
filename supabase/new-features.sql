-- Analytics for the new pages (Shabbos Times, Search, Columns) and what people type into Search.
-- Run once in the Supabase SQL Editor. Safe to run again.

-- Recording: same rules as before, but a search keeps the words people typed (lowercase letters, numbers, spaces, up to 40)
create or replace function page_note(e text, p text, r text, v text, m boolean) returns void
language sql security definer set search_path = public as $$
  insert into visits (event, path, ref, vid, mobile)
  values (e,
    case
      when e = 'search' then left(btrim(regexp_replace(lower(coalesce(p,'')), '[^a-z0-9 ]', '', 'g')), 40)
      when coalesce(p,'') ~ '^[a-z0-9-]{0,24}$' then coalesce(p,'')
      else 'other'
    end,
    left(regexp_replace(coalesce(r,''), '[^A-Za-z0-9.-]', '', 'g'), 60),
    left(regexp_replace(coalesce(v,''), '[^a-z0-9]', '', 'g'), 40),
    coalesce(m,false));
$$;
grant execute on function page_note(text, text, text, text, boolean) to anon, authenticated;

-- Reading (admins only): page names as short codes, and search words scrambled (base64) so web filters leave the reply alone
create or replace function site_numbers(since timestamptz)
returns table (at timestamptz, event text, path text, ref text, vid text, mobile boolean)
language sql stable security definer set search_path = public as $$
  select v.at, v.event,
    case
      when v.event = 'search'   then 'q' || encode(convert_to(v.path, 'UTF8'), 'base64')
      when v.path ~ '^[0-9]{1,5}$' then v.path          -- issue numbers stay as they are
      when v.path = 'home'      then 'a'
      when v.path = 'past'      then 'b'
      when v.path = 'fun'       then 'c'
      when v.path = 'sponsors'  then 'd'
      when v.path = 'contact'   then 'e'
      when v.path = 'subscribe' then 'f'
      when v.path = 'about'     then 'g'
      when v.path = 'advertise' then 'h'
      when v.path = 'submit'    then 'i'
      when v.path = 'zmanim'    then 'j'
      when v.path = 'search'    then 'k'
      when v.path = 'columns'   then 'l'
      when v.path = ''          then ''
      else 'z'
    end,
    case
      when v.ref = '' then ''
      when lower(v.ref) = 'qr' then 'qr'
      when lower(v.ref) = 'email' then 'email'
      when v.ref ~* '(whatsapp|wa\.me)' then 'w'
      when v.ref ~* 'google\.' then 'g'
      when v.ref ~* '(bing|duckduckgo|yahoo)\.' then 's'
      when v.ref ~* '(mail|outlook)' then 'm'
      else 'o'
    end,
    md5(v.vid),
    v.mobile
  from visits v
  where public.is_admin() and v.at >= since
  order by v.at desc
  limit 50000;
$$;
grant execute on function site_numbers(timestamptz) to authenticated;
