/**
 * Community game submissions waiting for review: open pull requests titled
 * "Community game: ...", read from GitHub's public API (no token; the repo is
 * public). Approving one is merging it on GitHub, after which Pages deploys
 * the game into the community gallery.
 */

export const REPO = 'arnurb/ASCIIForge';
export const SUBMISSION_PREFIX = 'Community game:';

export interface Submission {
  number: number;
  title: string;
  url: string;
  author: string;
  updated: string;
  draft: boolean;
}

export const submissionsQuery = () =>
  `https://api.github.com/search/issues?q=${encodeURIComponent(`repo:${REPO} is:pr is:open in:title "${SUBMISSION_PREFIX}"`)}&sort=updated&per_page=30`;

interface SearchItem {
  number?: unknown;
  title?: unknown;
  html_url?: unknown;
  user?: { login?: unknown } | null;
  updated_at?: unknown;
  draft?: unknown;
}

/** Keep only well-formed items whose title starts with the prefix and whose link is a PR in this repo. */
export function parseSubmissions(json: unknown): Submission[] {
  const items = (json as { items?: unknown } | null)?.items;
  if (!Array.isArray(items)) return [];
  return (items as SearchItem[]).flatMap((i) => {
    const url = typeof i.html_url === 'string' ? i.html_url : '';
    if (typeof i.number !== 'number' || typeof i.title !== 'string' || !i.title.startsWith(SUBMISSION_PREFIX)) return [];
    if (url !== `https://github.com/${REPO}/pull/${i.number}`) return [];
    return [{ number: i.number, title: i.title, url, author: typeof i.user?.login === 'string' ? i.user.login : '?', updated: typeof i.updated_at === 'string' ? i.updated_at : '', draft: i.draft === true }];
  });
}

export async function loadSubmissions(fetcher: typeof fetch = fetch): Promise<Submission[]> {
  const res = await fetcher(submissionsQuery(), { headers: { accept: 'application/vnd.github+json' } });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}`);
  return parseSubmissions(await res.json());
}
