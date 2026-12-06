-- ASCIIForge likes, play events and the admin view.
--
-- Run this once in the Supabase dashboard: SQL Editor > New query > paste > Run.
-- It is safe to run again after changes. Then add your own email as admin
-- (see docs/ANALYTICS.md), in the SQL editor, never in this file.
--
-- Visitors only ever call the three functions below with the public anon key.
-- They cannot read or write the tables directly: row-level security is on and
-- there are no policies, so all access goes through checked functions.

create table if not exists public.likes (
  item       text        not null check (item ~ '^[a-z0-9-]{1,40}$'),
  visitor    uuid        not null,
  created_at timestamptz not null default now(),
  primary key (item, visitor)
);

create table if not exists public.events (
  id         bigint generated always as identity primary key,
  kind       text        not null check (kind in ('play', 'session', 'like', 'unlike')),
  item       text        not null check (item ~ '^[a-z0-9-]{1,40}$'),
  seconds    integer     check (seconds between 0 and 86400),
  created_at timestamptz not null default now()
);
create index if not exists events_created_at on public.events (created_at desc);

create table if not exists public.admins (
  email text primary key
);

alter table public.likes  enable row level security;
alter table public.events enable row level security;
alter table public.admins enable row level security;
revoke all on public.likes, public.events, public.admins from anon, authenticated;

-- Like counts for every game and demo. Public.
create or replace function public.like_counts()
returns table (item text, likes bigint)
language sql stable security definer set search_path = public as $$
  select item, count(*) from likes group by item;
$$;

-- Like or unlike one item for one browser. Returns the new count for the item.
-- The visitor id is a random uuid the browser makes on its first like.
create or replace function public.set_like(p_item text, p_visitor uuid, p_liked boolean)
returns bigint
language plpgsql security definer set search_path = public as $$
begin
  if p_liked then
    insert into likes (item, visitor) values (p_item, p_visitor) on conflict do nothing;
    if found then insert into events (kind, item) values ('like', p_item); end if;
  else
    delete from likes where item = p_item and visitor = p_visitor;
    if found then insert into events (kind, item) values ('unlike', p_item); end if;
  end if;
  return (select count(*) from likes where item = p_item);
end;
$$;

-- A game was opened ('play'), or a play ended after `seconds` ('session').
-- No visitor id: these are anonymous counts.
create or replace function public.log_event(p_kind text, p_item text, p_seconds integer default null)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_kind not in ('play', 'session') then
    raise exception 'unknown event kind %', p_kind;
  end if;
  insert into events (kind, item, seconds) values (p_kind, p_item, case when p_seconds is null then null else least(greatest(p_seconds, 0), 86400) end);
end;
$$;

-- Everything the admin page shows, for the last p_days days. Admins only.
create or replace function public.admin_stats(p_days integer default 30)
returns json
language plpgsql stable security definer set search_path = public as $$
declare
  since timestamptz := now() - make_interval(days => greatest(1, least(p_days, 365)));
begin
  if not exists (select 1 from admins where lower(email) = lower(auth.jwt() ->> 'email')) then
    raise exception 'not an admin' using errcode = '42501';
  end if;
  return json_build_object(
    'items', coalesce((
      select json_agg(r order by r.plays desc, r.likes desc) from (
        select i.item,
               (select count(*) from likes l where l.item = i.item) as likes,
               count(*) filter (where e.kind = 'play' and e.created_at >= since) as plays,
               count(*) filter (where e.kind = 'like' and e.created_at >= since) as new_likes,
               round(avg(e.seconds) filter (where e.kind = 'session' and e.created_at >= since)) as avg_seconds
        from (select item from events union select item from likes) i
        left join events e on e.item = i.item
        group by i.item
      ) r), '[]'::json),
    'daily', coalesce((
      select json_agg(d order by d.day) from (
        select date_trunc('day', created_at)::date as day,
               count(*) filter (where kind = 'play') as plays,
               count(*) filter (where kind = 'like') as likes
        from events where created_at >= since group by 1
      ) d), '[]'::json),
    'recent', coalesce((
      select json_agg(x) from (
        select kind, item, seconds, created_at from events order by created_at desc limit 40
      ) x), '[]'::json)
  );
end;
$$;

revoke all on function public.admin_stats(integer) from public, anon;
grant execute on function public.like_counts() to anon, authenticated;
grant execute on function public.set_like(text, uuid, boolean) to anon, authenticated;
grant execute on function public.log_event(text, text, integer) to anon, authenticated;
grant execute on function public.admin_stats(integer) to authenticated;
