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
2. SQL Editor > New query > paste all of `supabase/schema.sql` > Run.
3. Still in the SQL editor, make yourself admin (your email stays out of the repo):
   ```sql
   insert into admins (email) values ('you@example.com');
   ```
4. Authentication > Users > Add user > create a user with that same email.
   The admin page only sends sign-in links to existing users.
5. Authentication > URL Configuration: set **Site URL** to
   `https://arnurb.github.io/ASCIIForge/examples/admin.html` and add the same
   URL under **Redirect URLs** (add `http://localhost:5173/examples/admin.html`
   too if you want to use it locally).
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

## Why the publishable key is safe to publish

The publishable (anon) key can only call three functions: `like_counts`, `set_like` and
`log_event`. Row-level security is on with no policies, so the tables cannot
be read or written directly. `admin_stats` checks the signed-in email against
the `admins` table inside the database. The worst a script kiddie can do is
add fake likes or plays; if that happens, add rate limiting or a captcha.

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

Code: `examples/site/` (config, tiny REST client, likes, analytics) and
`examples/admin/` (dashboard).
