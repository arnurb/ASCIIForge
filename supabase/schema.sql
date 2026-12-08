-- ASCIIForge likes, play events and the admin view.
--
-- Run this once in the Supabase dashboard: SQL Editor > New query > paste > Run.
-- It is safe to run again after changes. Then add your own email as admin
-- (see docs/ANALYTICS.md), in the SQL editor, never in this file.
--
-- Visitors only ever call the three public functions below with the public anon key.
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

-- Rate limits. Each public function counts calls per caller per time window
-- and refuses past a limit, so a bot cannot inflate likes or fill the free
-- tier. The caller is a hash of their IP (from Cloudflare's cf-connecting-ip,
-- or the last x-forwarded-for entry, which the proxy adds and a client cannot
-- forge); raw IPs are never stored, and rows are deleted after a day.
create table if not exists public.throttle (
  key    text        not null,
  bucket timestamptz not null,
  hits   integer     not null default 1,
  primary key (key, bucket)
);
alter table public.throttle enable row level security;
revoke all on public.throttle from anon, authenticated;

create or replace function public.caller_key()
returns text
language plpgsql stable set search_path = public as $$
declare
  h   json := coalesce(nullif(current_setting('request.headers', true), ''), '{}')::json;
  xff text[] := string_to_array(coalesce(h ->> 'x-forwarded-for', ''), ',');
  ip  text := coalesce(nullif(trim(h ->> 'cf-connecting-ip'), ''), nullif(trim(xff[array_length(xff, 1)]), ''), 'unknown');
begin
  return md5('asciiforge:' || ip);
end;
$$;

-- Count one call for `p_scope` and raise once more than `p_limit` calls land in
-- the current `p_window`. With p_global, every caller shares one counter (a cap
-- on total writes). Not callable by visitors directly.
create or replace function public.throttle_hit(p_scope text, p_limit integer, p_window interval, p_global boolean default false)
returns void
language plpgsql security definer set search_path = public as $$
declare
  k text := p_scope || ':' || case when p_global then 'all' else caller_key() end;
  b timestamptz := date_bin(p_window, now(), timestamptz '2000-01-01');
  n integer;
begin
  insert into throttle (key, bucket) values (k, b)
    on conflict (key, bucket) do update set hits = throttle.hits + 1
    returning hits into n;
  if n > p_limit then
    raise exception 'rate limited, try again later' using errcode = 'PT429';
  end if;
  if random() < 0.01 then
    delete from throttle where bucket < now() - interval '1 day';
  end if;
end;
$$;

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
  perform throttle_hit('like', 30, interval '10 minutes');
  perform throttle_hit('like-all', 2000, interval '1 hour', true);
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
  perform throttle_hit('event', 120, interval '10 minutes');
  perform throttle_hit('event-all', 20000, interval '1 hour', true);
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
revoke all on function public.throttle_hit(text, integer, interval, boolean) from public, anon, authenticated;
revoke all on function public.caller_key() from public, anon, authenticated;
grant execute on function public.like_counts() to anon, authenticated;
grant execute on function public.set_like(text, uuid, boolean) to anon, authenticated;
grant execute on function public.log_event(text, text, integer) to anon, authenticated;
grant execute on function public.admin_stats(integer) to authenticated;

-- ---------------------------------------------------------------------------
-- ShutterByte photo gallery.
--
-- Players send photos (text snapshots: glyphs + run-length coded colors, no
-- image files). A photo waits as 'pending' until an admin approves it on the
-- admin page; only approved photos are listed or voted on. Votes come from
-- the "which photo do you prefer" minigame and move an Elo rating per photo.

create table if not exists public.photos (
  id         uuid        primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  status     text        not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  author     text        not null default '' check (author ~ '^[A-Za-z0-9 _.-]{0,24}$'),
  scene      text        not null check (scene ~ '^[a-z0-9-]{1,24}$'),
  title      text        not null check (title ~ '^[A-Za-z0-9 ,.''!?&-]{1,48}$'),
  score      integer     not null check (score between 0 and 100),
  parts      jsonb       not null,
  cols       integer     not null check (cols between 8 and 200),
  rows       integer     not null check (rows between 4 and 80),
  glyphs     text        not null,
  colors     text        not null check (char_length(colors) <= 60000 and colors ~ '^[0-9a-v*]+\|[0-9a-v*]+$'),
  rating     real        not null default 1500,
  votes      integer     not null default 0,
  check (char_length(glyphs) = cols * rows and glyphs ~ '^[ -~]+$')
);
create index if not exists photos_status_rating on public.photos (status, rating desc);
create index if not exists photos_status_created on public.photos (status, created_at desc);

create table if not exists public.photo_votes (
  voter      uuid        not null,
  a          uuid        not null references public.photos (id) on delete cascade,
  b          uuid        not null references public.photos (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (voter, a, b),
  check (a < b)
);

alter table public.photos      enable row level security;
alter table public.photo_votes enable row level security;
revoke all on public.photos, public.photo_votes from anon, authenticated;

create or replace function public.is_admin()
returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from admins where lower(email) = lower(auth.jwt() ->> 'email'));
$$;

-- Send a photo to the gallery. It waits for review. Returns its id.
create or replace function public.submit_photo(
  p_author text, p_scene text, p_title text, p_score integer, p_parts jsonb,
  p_cols integer, p_rows integer, p_glyphs text, p_colors text)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  new_id uuid;
begin
  perform throttle_hit('photo', 12, interval '1 hour');
  perform throttle_hit('photo-all', 400, interval '1 day', true);
  if (select count(*) from photos where status = 'pending') >= 500 then
    raise exception 'the review queue is full, try again later' using errcode = 'PT429';
  end if;
  if jsonb_typeof(p_parts) <> 'object' or char_length(p_parts::text) > 400 then
    raise exception 'bad photo scores';
  end if;
  insert into photos (author, scene, title, score, parts, cols, rows, glyphs, colors)
    values (coalesce(trim(p_author), ''), p_scene, p_title, p_score, p_parts, p_cols, p_rows, p_glyphs, p_colors)
    returning id into new_id;
  return new_id;
end;
$$;

-- Approved photos, by 'rating', 'new' or 'score'. Public.
create or replace function public.gallery_photos(p_sort text default 'rating', p_limit integer default 24, p_offset integer default 0)
returns table (id uuid, created_at timestamptz, author text, scene text, title text, score integer, parts jsonb,
               cols integer, rows integer, glyphs text, colors text, rating real, votes integer)
language sql stable security definer set search_path = public as $$
  select id, created_at, author, scene, title, score, parts, cols, rows, glyphs, colors, rating, votes
  from photos where status = 'approved'
  order by case when p_sort = 'new' then extract(epoch from created_at)
                when p_sort = 'score' then score
                else rating end desc, created_at desc
  limit greatest(1, least(p_limit, 48)) offset greatest(0, least(p_offset, 10000));
$$;

-- Review state of photos this browser sent (it keeps their ids). Public.
create or replace function public.photo_status(p_ids uuid[])
returns table (id uuid, status text, rating real, votes integer)
language sql stable security definer set search_path = public as $$
  select id, status, rating, votes from photos where id = any (p_ids[1:60]);
$$;

-- One "I prefer this one" choice between two approved photos. Moves their
-- Elo ratings; each browser counts once per pair. Returns the new ratings.
create or replace function public.vote_photos(p_winner uuid, p_loser uuid, p_voter uuid)
returns table (winner real, loser real)
language plpgsql security definer set search_path = public as $$
declare
  rw real;
  rl real;
  e  real;
  k  real := 24;
begin
  perform throttle_hit('vote', 200, interval '10 minutes');
  perform throttle_hit('vote-all', 20000, interval '1 hour', true);
  if p_winner = p_loser then raise exception 'pick two different photos'; end if;
  select rating into rw from photos where id = p_winner and status = 'approved' for update;
  select rating into rl from photos where id = p_loser and status = 'approved' for update;
  if rw is null or rl is null then raise exception 'photo not found'; end if;
  insert into photo_votes (voter, a, b) values (p_voter, least(p_winner, p_loser), greatest(p_winner, p_loser))
    on conflict do nothing;
  if found then
    e := 1 / (1 + power(10, (rl - rw) / 400));
    rw := rw + k * (1 - e);
    rl := rl - k * (1 - e);
    update photos set rating = rw, votes = votes + 1 where id = p_winner;
    update photos set rating = rl, votes = votes + 1 where id = p_loser;
  end if;
  return query select rw, rl;
end;
$$;

-- Admin review queue and decisions.
create or replace function public.admin_photos(p_status text default 'pending')
returns table (id uuid, created_at timestamptz, status text, author text, scene text, title text, score integer,
               cols integer, rows integer, glyphs text, colors text, rating real, votes integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'not an admin' using errcode = '42501'; end if;
  return query select p.id, p.created_at, p.status, p.author, p.scene, p.title, p.score, p.cols, p.rows, p.glyphs, p.colors, p.rating, p.votes
    from photos p where p.status = p_status order by p.created_at desc limit 60;
end;
$$;

-- Approve, reject, or ('delete') remove a photo for good.
create or replace function public.admin_review_photo(p_id uuid, p_status text)
returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'not an admin' using errcode = '42501'; end if;
  if p_status = 'delete' then
    delete from photos where id = p_id;
  elsif p_status in ('pending', 'approved', 'rejected') then
    update photos set status = p_status where id = p_id;
  else
    raise exception 'unknown status %', p_status;
  end if;
end;
$$;

revoke all on function public.is_admin() from public, anon;
revoke all on function public.admin_photos(text) from public, anon;
revoke all on function public.admin_review_photo(uuid, text) from public, anon;
grant execute on function public.submit_photo(text, text, text, integer, jsonb, integer, integer, text, text) to anon, authenticated;
grant execute on function public.gallery_photos(text, integer, integer) to anon, authenticated;
grant execute on function public.photo_status(uuid[]) to anon, authenticated;
grant execute on function public.vote_photos(uuid, uuid, uuid) to anon, authenticated;
grant execute on function public.admin_photos(text) to authenticated;
grant execute on function public.admin_review_photo(uuid, text) to authenticated;
