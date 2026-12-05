import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Architecture rules for src/, checked on every test run so the layering in
 * docs/ARCHITECTURE.md stays true:
 * - a module only imports from its own or a lower layer, never upward;
 * - modules in the same layer do not import each other;
 * - only the platform layer touches browser globals;
 * - games and demos use the public API (src/index.ts), not module internals.
 */

export const LAYERS: Record<string, number> = {
  platform: 0,
  core: 1,
  assets: 2,
  render: 3,
  input: 3,
  audio: 3,
  physics: 3,
  scene: 4,
  particles: 4,
  ui: 4,
  nav: 4,
  gameplay: 4,
  kits: 5,
  app: 6,
  tools: 6,
};

const root = resolve(__dirname, '..');
const src = join(root, 'src');

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
}

function imports(file: string): string[] {
  const text = readFileSync(file, 'utf8');
  return [...text.matchAll(/(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]/g)].map((m) => m[1]!);
}

const moduleOf = (file: string) => relative(src, file).split('/')[0]!;
const srcFiles = files(src).filter((f) => moduleOf(f) !== 'index.ts');

/** Module-level import edges: from -> to, with the file that makes each. */
function edges(): { from: string; to: string; file: string }[] {
  const out: { from: string; to: string; file: string }[] = [];
  for (const f of srcFiles) {
    for (const spec of imports(f)) {
      if (!spec.startsWith('.')) continue;
      const target = resolve(dirname(f), spec);
      const to = relative(src, target).split('/')[0]!;
      const from = moduleOf(f);
      if (to !== from) out.push({ from, to, file: relative(root, f) });
    }
  }
  return out;
}

describe('engine architecture', () => {
  it('every module in src/ has a layer', () => {
    const modules = new Set(srcFiles.map(moduleOf));
    for (const m of modules) expect(LAYERS, `add ${m} to LAYERS and docs/ARCHITECTURE.md`).toHaveProperty(m);
  });

  it('modules only import from lower layers', () => {
    const bad = edges()
      .filter((e) => LAYERS[e.to]! >= LAYERS[e.from]!)
      .map((e) => `${e.file}: ${e.from} (layer ${LAYERS[e.from]}) imports ${e.to} (layer ${LAYERS[e.to]})`);
    expect(bad).toEqual([]);
  });

  it('only the platform layer touches browser globals', () => {
    const globals = /\b(window|document|localStorage|sessionStorage|navigator|requestAnimationFrame|cancelAnimationFrame|devicePixelRatio|AudioContext)\b/;
    const bad: string[] = [];
    for (const f of srcFiles) {
      if (moduleOf(f) === 'platform') continue;
      readFileSync(f, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          const code = line.replace(/\/\*.*?\*\//g, '').replace(/\/\/.*$/, '').replace(/^\s*(\/\*\*|\*).*$/, '');
          // Types are fine (AudioContext as a type); calls and globals are not.
          if (globals.test(code.replace(/:\s*AudioContext\b|<AudioContext>|AudioContext \|/g, ''))) bad.push(`${relative(root, f)}:${i + 1}: ${line.trim()}`);
        });
    }
    expect(bad).toEqual([]);
  });

  it('games, demos and tools use the public API', () => {
    const bad: string[] = [];
    for (const f of files(join(root, 'examples'))) {
      for (const spec of imports(f)) {
        if (!spec.startsWith('.')) continue;
        const target = relative(root, resolve(dirname(f), spec));
        if (target.startsWith('src/') || (target.startsWith('src') && target !== 'src')) bad.push(`${relative(root, f)} imports ${spec}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
