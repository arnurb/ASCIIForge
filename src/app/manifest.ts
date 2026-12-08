import type { Credits } from '../ui';
import type { SketchOptions, SketchSetup } from './sketch';

/**
 * Game packaging: how a game describes itself so a host page can list it,
 * credit its makers and run it without knowing anything else about it.
 *
 * A packaged game is two parts that are kept apart on purpose:
 * - a manifest (plain JSON data: id, title, author, credits, screen size), which
 *   galleries read and show without running any of the game's code, and
 * - a game module whose default export is `defineGame(setup, options)`, which
 *   only the player loads.
 *
 * Community games in community/<id>/ use exactly this shape (manifest.json +
 * game.ts); see community/README.md.
 */

export interface GameManifest {
  /** Lowercase letters, digits and dashes, 2 to 32 long. Also the folder name for community games. */
  id: string;
  title: string;
  /** One or two sentences for the gallery tile. */
  blurb: string;
  /** Who made it, as it should be shown. */
  author: string;
  /** Optional https link for the author (a GitHub profile, a homepage). */
  authorUrl?: string;
  /** Who did what. Role labels are shown as written: 'Design', 'Code', 'Art', 'Music', 'Testing', 'Review'... */
  credits: Credits;
  /** Short controls hint shown under the player, such as "arrows move, space jumps". */
  controls?: string;
  /** Grid size in cells. Default 80 x 45. */
  cols?: number;
  rows?: number;
  /** License of the game's code and assets. The repository only takes MIT. */
  license: 'MIT';
}

/** Limits a manifest must stay within (kept small so tiles and credits fit). */
export const MANIFEST_LIMITS = {
  id: /^[a-z0-9][a-z0-9-]{1,31}$/,
  title: 40,
  blurb: 280,
  author: 60,
  controls: 120,
  creditLines: 12,
  role: 24,
  namesPerLine: 8,
  name: 40,
  cols: [20, 160] as const,
  rows: [10, 90] as const,
};

const KEYS = new Set(['id', 'title', 'blurb', 'author', 'authorUrl', 'credits', 'controls', 'cols', 'rows', 'license']);
// Control characters and bidi overrides: they can hide or reorder text in a tile.
// eslint-disable-next-line no-control-regex
const UNSAFE_TEXT = /[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩]/;

export type ManifestCheck = { ok: true; manifest: GameManifest } | { ok: false; errors: string[] };

/** Check untrusted JSON against the manifest rules. Returns every problem, not just the first. */
export function validateManifest(data: unknown): ManifestCheck {
  const errors: string[] = [];
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return { ok: false, errors: ['manifest must be a JSON object'] };
  const m = data as Record<string, unknown>;
  for (const k of Object.keys(m)) if (!KEYS.has(k)) errors.push(`unknown field "${k}"`);

  const text = (key: string, max: number, required = true) => {
    const v = m[key];
    if (v === undefined && !required) return;
    if (typeof v !== 'string' || !v.trim()) errors.push(`"${key}" must be a non-empty string`);
    else if (v.length > max) errors.push(`"${key}" is longer than ${max} characters`);
    else if (UNSAFE_TEXT.test(v)) errors.push(`"${key}" has control or bidi characters`);
  };
  if (typeof m.id !== 'string' || !MANIFEST_LIMITS.id.test(m.id)) errors.push('"id" must be 2-32 lowercase letters, digits or dashes, starting with a letter or digit');
  text('title', MANIFEST_LIMITS.title);
  text('blurb', MANIFEST_LIMITS.blurb);
  text('author', MANIFEST_LIMITS.author);
  text('controls', MANIFEST_LIMITS.controls, false);
  if (m.authorUrl !== undefined) {
    let ok = false;
    try {
      ok = typeof m.authorUrl === 'string' && new URL(m.authorUrl).protocol === 'https:' && m.authorUrl.length <= 200;
    } catch {
      ok = false;
    }
    if (!ok) errors.push('"authorUrl" must be an https:// link of at most 200 characters');
  }
  if (m.license !== 'MIT') errors.push('"license" must be "MIT"');
  for (const [key, [lo, hi]] of [['cols', MANIFEST_LIMITS.cols], ['rows', MANIFEST_LIMITS.rows]] as const) {
    const v = m[key];
    if (v !== undefined && !(Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi)) errors.push(`"${key}" must be a whole number from ${lo} to ${hi}`);
  }

  const credits = m.credits;
  if (!Array.isArray(credits) || credits.length === 0) errors.push('"credits" must list at least one line, such as { "role": "Design", "names": ["you"] }');
  else if (credits.length > MANIFEST_LIMITS.creditLines) errors.push(`"credits" has more than ${MANIFEST_LIMITS.creditLines} lines`);
  else
    credits.forEach((line: unknown, i) => {
      const l = line as { role?: unknown; names?: unknown } | null;
      const where = `credits[${i}]`;
      if (typeof l !== 'object' || l === null || Array.isArray(l)) return errors.push(`${where} must be { "role": ..., "names": [...] }`);
      if (Object.keys(l).some((k) => k !== 'role' && k !== 'names')) errors.push(`${where} may only have "role" and "names"`);
      if (typeof l.role !== 'string' || !l.role.trim() || l.role.length > MANIFEST_LIMITS.role || UNSAFE_TEXT.test(l.role))
        errors.push(`${where}.role must be a short label (at most ${MANIFEST_LIMITS.role} characters)`);
      if (!Array.isArray(l.names) || l.names.length === 0 || l.names.length > MANIFEST_LIMITS.namesPerLine)
        errors.push(`${where}.names must list 1 to ${MANIFEST_LIMITS.namesPerLine} names`);
      else if (l.names.some((n) => typeof n !== 'string' || !n.trim() || n.length > MANIFEST_LIMITS.name || UNSAFE_TEXT.test(n)))
        errors.push(`${where}.names must be short names (at most ${MANIFEST_LIMITS.name} characters each)`);
    });

  return errors.length ? { ok: false, errors } : { ok: true, manifest: m as unknown as GameManifest };
}

/** What a game module exports by default: the setup plus the sketch options it wants. */
export interface GamePackage {
  readonly kind: 'asciiforge-game';
  readonly setup: SketchSetup;
  /** Options the game asks for. The host decides cols/rows (from the manifest) and whether it is interactive. */
  readonly options: Pick<SketchOptions, 'stepRate' | 'seed' | 'bindings' | 'clearColor'>;
}

/**
 * Package a game: `export default defineGame((g) => { g.update = ...; g.draw = ... })`.
 * The setup is the same function `sketch()` takes, so any sketch can be packaged.
 */
export function defineGame(setup: SketchSetup, options: GamePackage['options'] = {}): GamePackage {
  return { kind: 'asciiforge-game', setup, options };
}

/** True if a module's default export is a packaged game. */
export function isGamePackage(value: unknown): value is GamePackage {
  return typeof value === 'object' && value !== null && (value as GamePackage).kind === 'asciiforge-game' && typeof (value as GamePackage).setup === 'function';
}

/** Sketch options for a packaged game under its manifest: the manifest's grid size, the game's own options. */
export function gameOptions(manifest: Pick<GameManifest, 'cols' | 'rows'>, game: GamePackage): SketchOptions {
  return { ...game.options, cols: manifest.cols ?? 80, rows: manifest.rows ?? 45 };
}
