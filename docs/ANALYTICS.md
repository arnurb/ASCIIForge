# Analytics, likes and the admin page

The site is static, so two free hosted services do the counting:

| What | Service | Where you look |
| --- | --- | --- |
| Visits, unique visitors, referrers, countries, browsers | [GoatCounter](https://www.goatcounter.com) | `https://<code>.goatcounter.com` |
| Likes per game/demo, plays, time played | [Supabase](https://supabase.com) (Postgres) | `examples/admin.html` on the site |

Everything is optional. With no settings the site works as before: no
analytics script loads and the like buttons are hidden.

## Privacy

- GoatCounter sets no cookies and stores nothing in the browser; it does not
  keep IP addresses. No consent banner is needed for it.
- Play events are anonymous counts (game id, seconds played). No visitor id.
- Likes: on a visitor's first like, the browser stores a random id and the
  list of liked games in localStorage, only to stop double likes. Nothing is
  stored for visitors who never press like. This is storage the visitor asked
  for by clicking, so it does not need a banner under the usual EU reading,
  but a one-line privacy note on the site is a good idea.
- Rate limiting: each like or play call is counted against a hash of the
  caller's IP for ten minutes (see below). Raw IPs are never stored, and the
  hashes are deleted after a day.
- Online play (Typecast): the two players meet on a Supabase Realtime
  broadcast channel named after the join code. Their chosen names and moves
  pass through it (or go straight between the browsers over WebRTC once a
  direct link opens) and are never written to the database. The browser keeps
  the player's name and the match in progress in localStorage, so a reload
  can resume it. This uses Realtime's public channels, which are on by default
  (Project Settings > Realtime > "Allow public access"); no SQL is needed.
- Nothing is sent from `localhost`, so local development does not skew counts
  (likes still work locally if you set the env vars).

## One-time setup (account steps)

### 1. GoatCounter (visits)

1. Sign up at <https://www.goatcounter.com/signup>. Pick a code, e.g.
   `asciiforge`; your dashboard is then `https://asciiforge.goatcounter.com`.
2. In the GitHub repo: Settings > Secrets and variables > Actions >
   **Variables** tab > New repository variable: `GOATCOUNTER_CODE` = your code.

### 2. Supabase (likes, plays, admin)

1. Sign up at <https://supabase.com> and create a project (free plan is fine).
2. SQL Editor > New query > paste all of `supabase/schema.sql` > Run. The
   file is safe to run again; do that after any change to it.
3. Still in the SQL editor, make yourself admin (your email stays out of the repo):
   ```sql
   insert into admins (email) values ('you@example.com');
   ```
4. Authentication > Users > Add user > create a user with that same email.
   The admin page only sends sign-in links to existing users.
5. Authentication > URL Configuration: set **Site URL** to
   `https://natyalipi.com/examples/admin.html` and add the same
   URL under **Redirect URLs** (add `http://localhost:5173/examples/admin.html`
   too if you want to use it locally). If the site moves to another domain,
   change both here, or the admin sign-in link lands on the old address.
6. Project Settings > API Keys: copy the **Project URL** and the
   **publishable** key (`sb_publishable_...`; a legacy `anon` JWT key also
   works). Add two more repository variables: `SUPABASE_URL` and
   `SUPABASE_ANON_KEY` (the publishable key goes in this one).
   Never use a secret key (`sb_secret_...`) or `service_role` key anywhere in this repo.
   Supabase's quickstart for Next.js (`@supabase/ssr`, `.env.local` with
   `NEXT_PUBLIC_...`) does not apply: this site calls the REST API with fetch.
7. Re-run the Pages deploy (Actions > Deploy playground > Run workflow) or
   push to main.

For local development put the same values in a `.env.local` file (git-ignored
by Vite's `*.local` rule):

```
VITE_GOATCOUNTER=asciiforge
VITE_SUPABASE_URL=https://xxxx.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_...
```

### 3. ShutterByte photo gallery

The gallery tables and functions are in the same `supabase/schema.sql`. After
pulling a version that adds them, run the whole file again in the SQL editor
(it is safe to re-run). Then:

- Players send photos from the album in the game (U). Each one waits as
  `pending`; nothing shows publicly until you approve it.
- Review on the admin page, under "shutterbyte photos waiting for review":
  approve, reject (hidden, kept) or delete.
- Approved photos appear on `examples/gallery.html` and in the taste test,
  whose picks move each photo's Elo rating (one vote per browser per pair).
- Limits: 12 photos per hour per visitor, 400 a day site-wide, 500 pending at
  most; 200 votes per 10 minutes per visitor.

## Why the publishable key is safe to publish

The publishable (anon) key can only call three functions: `like_counts`, `set_like` and
`log_event`. Row-level security is on with no policies, so the tables cannot
be read or written directly. `admin_stats` checks the signed-in email against
the `admins` table inside the database.

Bots are slowed by rate limits inside the functions (`throttle_hit` in
`supabase/schema.sql`), which return HTTP 429 past the limit:

| Call | Per IP | Whole site |
| --- | --- | --- |
| `set_like` | 30 per 10 minutes | 2,000 per hour |
| `log_event` | 120 per 10 minutes | 20,000 per hour |
| `submit_photo` | 12 per hour | 400 per day (and 500 pending) |
| `vote_photos` | 200 per 10 minutes | 20,000 per hour |

The IP comes from Cloudflare's `cf-connecting-ip` header (or the last
`x-forwarded-for` entry, which Supabase's proxy adds), so a client cannot dodge
the limit by sending its own header. Change the numbers in the schema and run
it again to retune. A determined attacker with many IPs could still add fake
likes; if that ever happens, add a captcha.

Also, in the Supabase dashboard: Authentication > Sign In / Providers > turn
off **Allow new users to sign up**. The admin page never creates users, but
without this anyone with the publishable key could create an account.

Free Supabase projects pause after a week with no requests. Normal traffic
keeps it awake; if it pauses, press Restore in the dashboard.

## What gets tracked

| Event | Where | When |
| --- | --- | --- |
| page view `/`, `/play/<id>`, `/editor`, `/docs` | GoatCounter | page load |
| `play-<id>` event | GoatCounter | a game or demo is opened |
| `play` | Supabase `events` | a game or demo is opened |
| `session` + seconds | Supabase `events` | the game tab is hidden or closed |
| `like` / `unlike` | Supabase `likes` + `events` | like button |
| ShutterByte photo | Supabase `photos` | the player sends a photo from the album: the picture as text, title, scores, optional name |
| ShutterByte vote | Supabase `photo_votes` | a taste-test pick between two gallery photos, with a random per-browser id |

Code: `examples/site/` (config, tiny REST client, likes, analytics) and
`examples/admin/` (dashboard).
