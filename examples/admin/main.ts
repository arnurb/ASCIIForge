import { CellBuffer, drawSnapshot, renderImage } from '../../src';
import { config, hasBackend } from '../site/config';
import { PhotoGallery, snapOf } from '../site/photos';
import { BackendError, authHeaders, rpc } from '../site/supabase';
import { REPO, loadSubmissions } from './submissions';
import { type Session, type Stats, dailyChart, duration, itemName, itemTable, parseAuthHash } from './view';

/**
 * Admin dashboard: likes and plays per game from Supabase, behind a magic-link
 * sign in. Only emails listed in the admins table get data back (checked in
 * the database by admin_stats), so this page being public is fine.
 */

const root = document.getElementById('admin')!;
const KEY = 'asciiforge.admin.session';
let days = 30;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props) as HTMLElementTagNameMap[K];
  e.append(...kids);
  return e;
}
const button = (label: string, onclick: () => void) => el('button', { type: 'button', className: 'tool-button', onclick }, `[ ${label} ]`);
const note = (text: string) => el('p', { className: 'admin-note' }, text);
const pre = (lines: string[]) => el('pre', { className: 'admin-pre' }, lines.join('\n'));
const heading = (text: string) => el('h2', { className: 'section' }, `-- ${text} --`);

function goatcounterLink(): HTMLElement | string {
  return config.goatcounter
    ? el('a', { className: 'tool-button', href: `https://${config.goatcounter}.goatcounter.com`, target: '_blank', rel: 'noopener' }, '[ visits on goatcounter ]')
    : '';
}

function session(): Session | null {
  try {
    const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Session | null;
    return s && s.expiresAt > Date.now() + 30_000 ? s : null;
  } catch {
    return null;
  }
}

function signOut() {
  sessionStorage.removeItem(KEY);
  void render();
}

function showNotConfigured() {
  root.replaceChildren(
    heading('not set up yet'),
    note('No backend is configured for this build, so there are no likes or play events to show.'),
    note('Follow docs/ANALYTICS.md in the repository: create the Supabase project, run supabase/schema.sql, and set the repository variables.'),
    el('p', { className: 'admin-actions' }, goatcounterLink()),
  );
}

function showSignIn(message = '') {
  const email = el('input', { type: 'email', required: true, placeholder: 'you@example.com', className: 'admin-input', autocomplete: 'email' });
  const status = note(message);
  const form = el('form', { className: 'admin-form' }, email, el('button', { type: 'submit', className: 'tool-button' }, '[ send sign-in link ]'));
  form.onsubmit = async (e) => {
    e.preventDefault();
    status.textContent = 'sending...';
    try {
      const redirect = location.href.split('#')[0]!;
      const res = await fetch(`${config.supabaseUrl}/auth/v1/otp?redirect_to=${encodeURIComponent(redirect)}`, {
        method: 'POST',
        headers: authHeaders(config.supabaseKey!),
        body: JSON.stringify({ email: email.value.trim(), create_user: false }),
      });
      status.textContent = res.ok
        ? 'Check your inbox for the sign-in link. It opens this page signed in.'
        : `Could not send the link (${res.status}). The email must be a user in Supabase Authentication.`;
    } catch {
      status.textContent = 'Could not reach Supabase.';
    }
  };
  root.replaceChildren(heading('sign in'), note('Admins only. A one-time link goes to your email.'), form, status, el('p', { className: 'admin-actions' }, goatcounterLink()));
}

async function showStats(s: Session) {
  const ranges = el(
    'p',
    { className: 'admin-actions' },
    ...[7, 30, 90].map((d) => {
      const b = button(`${d}d`, () => {
        days = d;
        void render();
      });
      if (d === days) b.classList.add('active');
      return b;
    }),
    goatcounterLink(),
    button('sign out', signOut),
  );
  root.replaceChildren(ranges, note('loading...'));
  let stats: Stats;
  try {
    stats = await rpc<Stats>(config, 'admin_stats', { p_days: days }, { token: s.token });
  } catch (e) {
    if (e instanceof BackendError && (e.status === 401 || e.status === 403 || /not an admin|JWT/i.test(e.message))) {
      if (/not an admin/i.test(e.message)) {
        root.replaceChildren(ranges, note('Signed in, but this email is not in the admins table. Add it in the Supabase SQL editor (see docs/ANALYTICS.md).'));
        return;
      }
      sessionStorage.removeItem(KEY);
      showSignIn('Your session ended. Sign in again.');
      return;
    }
    root.replaceChildren(ranges, note(`Could not load stats: ${(e as Error).message}`));
    return;
  }
  const plays = stats.items.reduce((n, i) => n + Number(i.plays), 0);
  const likes = stats.items.reduce((n, i) => n + Number(i.likes), 0);
  const newLikes = stats.items.reduce((n, i) => n + Number(i.new_likes), 0);
  const recent = stats.recent.map(
    (r) =>
      `${new Date(r.created_at).toLocaleString(undefined, { month: 'short', day: '2-digit', hour: '2-digit', minute: '2-digit' }).padEnd(16)} ${r.kind.padEnd(8)} ${itemName(r.item).padEnd(20)} ${r.kind === 'session' ? duration(r.seconds) : ''}`,
  );
  root.replaceChildren(
    ranges,
    pre([`plays ${plays}   likes ${likes} (+${newLikes} in ${days}d)   games and demos ${stats.items.length}`]),
    heading(`plays per day, last ${days} days`),
    pre(dailyChart(stats.daily, days, new Date())),
    heading('games and demos'),
    pre(stats.items.length ? itemTable(stats.items) : ['no plays or likes yet']),
    heading('latest events'),
    pre(recent.length ? recent : ['nothing yet']),
    heading('community games waiting for review'),
    submissionsBox(),
    heading('shutterbyte photos waiting for review'),
    photosBox(s.token),
  );
}

/** Photos players sent to the ShutterByte gallery: approve to publish, reject to hide, delete to remove. */
function photosBox(token: string): HTMLElement {
  const box = el('div', { className: 'admin-submissions' }, note('loading...'));
  const gallery = new PhotoGallery(config);
  const load = () =>
    gallery
      .review(token, 'pending')
      .then((rows) => {
        if (!rows.length) return box.replaceChildren(note('None right now.'));
        box.replaceChildren(
          el(
            'div',
            { className: 'admin-photos' },
            ...rows.map((p) => {
              const buf = new CellBuffer(p.cols, p.rows);
              let src = '';
              try {
                drawSnapshot(buf, snapOf(p));
                src = renderImage(buf, { fontSize: 4 }).toDataURL('image/png');
              } catch {
                /* damaged */
              }
              const act = (label: string, status: 'approved' | 'rejected' | 'delete') =>
                button(label, () => {
                  void gallery.decide(token, p.id, status).then(load, (e: Error) => box.prepend(note(`Could not ${label}: ${e.message}`)));
                });
              return el(
                'div',
                { className: 'admin-photo' },
                el('img', { src, alt: p.title }),
                el('p', {}, `${p.title} · ${p.scene} · score ${p.score} · by ${p.author || 'anonymous'} · ${new Date(p.created_at).toLocaleString()}`),
                el('p', { className: 'admin-actions' }, act('approve', 'approved'), act('reject', 'rejected'), act('delete', 'delete')),
              );
            }),
          ),
          note('Approved photos show in the gallery and the taste test. Check names and the picture itself.'),
        );
      })
      .catch((e: unknown) => box.replaceChildren(note(`Could not load photos: ${(e as Error).message}. Re-run supabase/schema.sql if the photo functions are missing.`)));
  void load();
  return box;
}

/** Open "Community game: ..." pull requests. Approve one by merging it on GitHub. */
function submissionsBox(): HTMLElement {
  const box = el('div', { className: 'admin-submissions' }, note('loading from GitHub...'));
  loadSubmissions()
    .then((subs) => {
      const all = el('a', { href: `https://github.com/${REPO}/pulls?q=${encodeURIComponent('is:pr is:open in:title "Community game:"')}`, target: '_blank', rel: 'noopener' }, 'all on GitHub');
      if (!subs.length) return box.replaceChildren(note('None right now.'), el('p', { className: 'admin-note' }, all));
      const list = el(
        'ul',
        { className: 'admin-list' },
        ...subs.map((s) =>
          el(
            'li',
            {},
            el('a', { href: s.url, target: '_blank', rel: 'noopener' }, `#${s.number} ${s.title.slice('Community game:'.length).trim()}`),
            ` by ${s.author}${s.draft ? ' (draft)' : ''} · updated ${new Date(s.updated).toLocaleDateString()}`,
          ),
        ),
      );
      box.replaceChildren(list, note('Review the code and play it from the PR branch, then merge to publish or close to decline.'), el('p', { className: 'admin-note' }, all));
    })
    .catch((e: unknown) => box.replaceChildren(note(`Could not load pull requests: ${(e as Error).message}`)));
  return box;
}

async function render() {
  if (!hasBackend(config)) return showNotConfigured();
  const s = session();
  if (!s) return showSignIn();
  return showStats(s);
}

// Coming back from the magic link: keep the session, clean the URL.
const back = parseAuthHash(location.hash);
if (back) history.replaceState(null, '', location.pathname + location.search);
if (back && 'token' in back) sessionStorage.setItem(KEY, JSON.stringify(back));
if (back && 'error' in back && hasBackend(config)) showSignIn(`Sign-in failed: ${back.error}`);
else void render();
