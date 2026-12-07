import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { defineGame, formatCredits, gameOptions, isGamePackage, validateManifest } from '../src';
import { isSandboxed, readFrameMessage } from '../examples/community/protocol';
import { community, statsId } from '../examples/community/registry';
import { previewText } from '../scripts/community-preview';

/**
 * Checks for community games (community/<id>/). The real protection is the
 * sandboxed, network-less frame they run in; these checks keep submissions
 * tidy and flag anything the maintainer should look at closely in review.
 */

const root = resolve(__dirname, '..');
const communityDir = join(root, 'community');
const games = readdirSync(communityDir).filter((f) => statSync(join(communityDir, f)).isDirectory());

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

const MAX_BYTES = 256 * 1024;
const ALLOWED = /^(manifest\.json|preview\.txt|README\.md|[a-z0-9-]+(\/[a-z0-9-]+)*\.ts)$/;

/** APIs a game has no use for in the sandbox. Each is either blocked there or a sign of trying to get out. */
const FORBIDDEN: [RegExp, string][] = [
  [/\b(fetch|XMLHttpRequest|WebSocket|EventSource|RTCPeerConnection|sendBeacon)\b/, 'network access'],
  [/\b(localStorage|sessionStorage|indexedDB|caches|cookie)\b/, 'browser storage (games cannot save in the sandbox yet)'],
  [/\b(eval|Function)\s*\(|new\s+Function\b|\bimport\s*\(/, 'running code from strings or dynamic import'],
  [/\b(parent|top|opener|frameElement)\b\s*[.[]|\bpostMessage\b/, 'reaching outside the game frame'],
  [/\b(location|history|open)\s*[.=(]|\bwindow\.open\b/, 'navigation or popups'],
  [/\b(innerHTML|outerHTML|insertAdjacentHTML|document\.write)\b/, 'writing HTML'],
  [/\b(Worker|SharedWorker|serviceWorker|importScripts)\b/, 'workers'],
  [/\b(document|window|navigator|globalThis|self)\b/, 'browser globals (use the engine instead)'],
  [/\b(require|process|__dirname)\b/, 'Node APIs'],
];

/** Code without comments or string contents, so words in text do not trip the checks. */
const stripped = (code: string) =>
  code
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\/\/.*$/gm, '')
    .replace(/(['"`])(?:\\.|(?!\1)[^\\\n])*\1/g, "''");

describe('community game packaging', () => {
  const good = { id: 'my-game', title: 'My game', blurb: 'Fun.', author: 'A. Person', credits: [{ role: 'Design', names: ['A. Person'] }], license: 'MIT' };

  it('accepts a valid manifest', () => {
    expect(validateManifest(good)).toEqual({ ok: true, manifest: good });
    expect(validateManifest({ ...good, cols: 100, rows: 50, controls: 'arrows', authorUrl: 'https://github.com/someone' }).ok).toBe(true);
  });

  it('reports every problem with a bad manifest', () => {
    const r = validateManifest({ ...good, id: 'Bad Id', license: 'GPL', cols: 4000, authorUrl: 'javascript:alert(1)', credits: [{ role: '', names: [] }], extra: 1 });
    expect(r.ok).toBe(false);
    const errors = r.ok ? [] : r.errors.join('\n');
    for (const word of ['"id"', '"license"', '"cols"', '"authorUrl"', 'credits[0].role', 'credits[0].names', 'unknown field "extra"']) expect(errors).toContain(word);
  });

  it('refuses control and bidi characters that could disguise text', () => {
    expect(validateManifest({ ...good, title: 'evil‮gnp.exe' }).ok).toBe(false);
    expect(validateManifest({ ...good, credits: [{ role: 'Code', names: ['a\nb'] }] }).ok).toBe(false);
    expect(validateManifest([]).ok).toBe(false);
  });

  it('packages a game with defineGame', () => {
    const pkg = defineGame(() => {}, { stepRate: 30 });
    expect(isGamePackage(pkg)).toBe(true);
    expect(isGamePackage({ setup: () => {} })).toBe(false);
    expect(gameOptions({ cols: 100 }, pkg)).toEqual({ stepRate: 30, cols: 100, rows: 45 });
    expect(formatCredits(good.credits)[0]).toContain('A. Person');
  });
});

describe('community sandbox', () => {
  const frameHtml = readFileSync(join(root, 'examples/community-frame.html'), 'utf8');
  const csp = /Content-Security-Policy"\s+content="([^"]+)"/.exec(frameHtml)?.[1] ?? '';

  it('the frame page blocks network and outside code', () => {
    expect(csp).toContain("default-src 'none'");
    expect(csp).toContain("script-src 'self'");
    expect(csp).toContain("connect-src 'none'");
    expect(csp).not.toMatch(/unsafe-eval|script-src[^;]*unsafe-inline/);
  });

  it('the player sandboxes the frame without same-origin in the build', () => {
    const play = readFileSync(join(root, 'examples/community/play.ts'), 'utf8');
    expect(play).toMatch(/import\.meta\.env\.DEV \? 'allow-scripts allow-same-origin' : 'allow-scripts'\)/);
    expect(play).toContain('e.source !== frame.contentWindow');
  });

  it('game code only runs in an opaque-origin frame', () => {
    expect(isSandboxed('null', true)).toBe(true);
    expect(isSandboxed('https://arnurb.github.io', true)).toBe(false);
    expect(isSandboxed('null', false)).toBe(false);
    expect(isSandboxed('http://localhost:5173', true, true)).toBe(true);
  });

  it('accepts only known frame messages', () => {
    expect(readFrameMessage({ type: 'asciiforge:exit', extra: 1 })).toEqual({ type: 'asciiforge:exit' });
    expect(readFrameMessage({ type: 'asciiforge:size', width: 640, height: 480 })).toEqual({ type: 'asciiforge:size', width: 640, height: 480 });
    expect(readFrameMessage({ type: 'asciiforge:size', width: 'calc(1px)', height: 480 })).toBeNull();
    expect(readFrameMessage({ type: 'asciiforge:navigate', url: 'https://evil.example' })).toBeNull();
    expect(readFrameMessage('asciiforge:exit')).toBeNull();
  });

  it('only the sandboxed frame imports community game code', () => {
    const bad: string[] = [];
    for (const f of [...files(join(root, 'src')), ...files(join(root, 'examples'))].filter((p) => p.endsWith('.ts'))) {
      const text = readFileSync(f, 'utf8');
      const rel = relative(root, f);
      if (/community\/[^'"\n]*game\.ts['"]/.test(text) && rel !== 'examples/community/frame.ts') bad.push(rel);
      if (rel.startsWith('src/') && /community\//.test(text.replace(/^\s*(\/\/|\*).*$/gm, ''))) bad.push(rel);
    }
    expect(bad).toEqual([]);
  });
});

describe.each(games)('community/%s', (id) => {
  const dir = join(communityDir, id);
  const all = files(dir).map((f) => relative(dir, f));
  const code = all.filter((f) => f.endsWith('.ts'));

  it('has a valid manifest whose id is the folder name', () => {
    const check = validateManifest(JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')));
    expect(check.ok ? [] : check.errors).toEqual([]);
    expect(check.ok && check.manifest.id).toBe(id);
    expect(statsId(id)).toMatch(/^[a-z0-9-]{1,40}$/);
    expect(community.some((e) => e.manifest.id === id)).toBe(true);
  });

  it('has only game files, and is small', () => {
    expect(all.filter((f) => !ALLOWED.test(f))).toEqual([]);
    expect(all).toContain('game.ts');
    const bytes = all.reduce((n, f) => n + statSync(join(dir, f)).size, 0);
    expect(bytes).toBeLessThanOrEqual(MAX_BYTES);
  });

  it('imports only the engine and its own files', () => {
    const bad: string[] = [];
    for (const f of code) {
      const text = readFileSync(join(dir, f), 'utf8');
      for (const m of text.matchAll(/(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]|import\s+['"]([^'"]+)['"]/g)) {
        const spec = m[1] ?? m[2]!;
        const inside = spec.startsWith('.') && !relative(dir, resolve(dirname(join(dir, f)), spec)).startsWith('..');
        if (spec !== 'asciiforge' && !inside) bad.push(`${f}: ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it('uses no APIs that reach outside the sandbox', () => {
    const bad: string[] = [];
    for (const f of code) {
      stripped(readFileSync(join(dir, f), 'utf8'))
        .split('\n')
        .forEach((line, i) => {
          for (const [re, why] of FORBIDDEN) if (re.test(line)) bad.push(`${f}:${i + 1}: ${why}: ${line.trim()}`);
        });
    }
    expect(bad).toEqual([]);
  });

  it('runs headless for ten seconds without throwing', async () => {
    const text = await previewText(id, 10);
    expect(text.length).toBeGreaterThan(0);
  });

  it('has a preview that fits a tile', () => {
    if (!all.includes('preview.txt')) return;
    const lines = readFileSync(join(dir, 'preview.txt'), 'utf8').trimEnd().split('\n');
    expect(lines.length).toBeLessThanOrEqual(90);
    expect(Math.max(...lines.map((l) => [...l].length))).toBeLessThanOrEqual(160);
  });
});

describe('admin: submissions waiting for review', () => {
  it('lists only open community game PRs in this repository', async () => {
    const { parseSubmissions, submissionsQuery } = await import('../examples/admin/submissions');
    expect(decodeURIComponent(submissionsQuery())).toContain('repo:arnurb/ASCIIForge is:pr is:open in:title "Community game:"');
    const items = [
      { number: 31, title: 'Community game: Moth Lantern', html_url: 'https://github.com/arnurb/ASCIIForge/pull/31', user: { login: 'mothfan' }, updated_at: '2026-12-07T10:00:00Z' },
      { number: 32, title: 'Fix typo', html_url: 'https://github.com/arnurb/ASCIIForge/pull/32', user: { login: 'x' } },
      { number: 33, title: 'Community game: Phish', html_url: 'https://evil.example/pull/33', user: { login: 'x' } },
    ];
    expect(parseSubmissions({ items })).toEqual([
      { number: 31, title: 'Community game: Moth Lantern', url: 'https://github.com/arnurb/ASCIIForge/pull/31', author: 'mothfan', updated: '2026-12-07T10:00:00Z', draft: false },
    ]);
    expect(parseSubmissions(null)).toEqual([]);
  });
});
