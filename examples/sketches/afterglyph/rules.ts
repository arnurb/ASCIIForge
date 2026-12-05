/**
 * Afterglyph rules: a rule-pushing puzzle where rules name *characters*, and
 * every rule arrives late.
 *
 * - Glyph rules. The world is drawn with symbols: # walls, ~ water, + crates,
 *   * stars, % vines, @ you. A rule names a symbol, not a thing: [#] IS PUSH
 *   makes every cell drawn with # pushable, whatever it was meant to be.
 *   A rule can also rewrite one symbol into another: [~] IS [+] turns all the
 *   water into crates.
 * - Echo rules. Every IS tile carries a delay. The world obeys what was
 *   written that many moves ago: a sentence you form starts working N moves
 *   later, and a sentence you break keeps working for N more moves. Space
 *   waits a move.
 *
 * Rule tiles are always pushable. Everything here is pure and headless; the
 * sketch only draws it.
 *
 * Level text, one character per cell:
 *   . floor   @ # ~ + * %  things drawn with that symbol
 *   a h w c s v  name tiles for @ # ~ + * %
 *   0-9  IS with that delay
 *   Y YOU  P PUSH  S STOP  W WIN  K SINK
 */

export type Prop = 'YOU' | 'PUSH' | 'STOP' | 'WIN' | 'SINK';

/** Symbols the world is drawn with. */
export const GLYPHS = ['@', '#', '~', '+', '*', '%'] as const;
export type Glyph = (typeof GLYPHS)[number];

/** Level letter for each symbol's name tile, and back. */
export const NAME_TILE: Record<Glyph, string> = { '@': 'a', '#': 'h', '~': 'w', '+': 'c', '*': 's', '%': 'v' };
export const TILE_NAME: Record<string, Glyph> = Object.fromEntries(Object.entries(NAME_TILE).map(([g, t]) => [t, g])) as Record<string, Glyph>;
export const PROP_TILE: Record<string, Prop> = { Y: 'YOU', P: 'PUSH', S: 'STOP', W: 'WIN', K: 'SINK' };

export type TileKind = 'glyph' | 'name' | 'is' | 'prop';

export function kindOf(ch: string): TileKind | undefined {
  if ((GLYPHS as readonly string[]).includes(ch)) return 'glyph';
  if (TILE_NAME[ch]) return 'name';
  if (ch >= '0' && ch <= '9') return 'is';
  if (PROP_TILE[ch]) return 'prop';
  return undefined;
}

export interface Thing {
  /** Level character: a symbol, or a rule tile's letter or digit. */
  ch: string;
  x: number;
  y: number;
}

/** A sentence: [glyph] IS(delay) PROP, or [glyph] IS(delay) [glyph]. */
export interface Rule {
  glyph: Glyph;
  delay: number;
  /** A property, or a symbol to rewrite into. */
  then: Prop | Glyph;
  /** Indices into `things` of the three tiles, when it is on the board. */
  tiles?: number[];
}

export const ruleKey = (r: Rule) => `${r.glyph}${r.delay}${r.then}`;
export function parseKey(k: string): Rule {
  return { glyph: k[0] as Glyph, delay: Number(k[1]), then: k.slice(2) as Prop | Glyph };
}
export const ruleText = (r: Rule) => `[${r.glyph}] IS${r.delay ? ' ' + r.delay : ''} ${r.then.length === 1 ? `[${r.then}]` : r.then}`;

export interface AState {
  w: number;
  h: number;
  things: Thing[];
  /** Moves made (waits count). */
  t: number;
  /** Rule keys written on the board after each move, oldest first; the last is now. */
  hist: string[][];
  /** Move number of hist[0]. */
  t0: number;
  /** Rules in force now, keys. */
  active: Set<string>;
  /** Sentences on the board now, with their tiles. */
  written: Rule[];
  won: boolean;
  moves: number;
}

export type Dir = 'left' | 'right' | 'up' | 'down';
export const DIRS: Record<Dir, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };
export type AEvent = 'move' | 'push' | 'bump' | 'wait' | 'sink' | 'rewrite' | 'win' | 'rule' | 'unrule' | 'arrive' | 'fade' | 'lost';

/** The longest delay kept in the history. */
const MAX_DELAY = 9;

export function parseLevel(rows: readonly string[]): AState {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const things: Thing[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const ch = rows[y]![x] ?? '.';
      if (kindOf(ch)) things.push({ ch, x, y });
    }
  const s: AState = { w, h, things, t: 0, hist: [], t0: 0, active: new Set(), written: [], won: false, moves: 0 };
  s.written = readRules(s);
  s.hist = [s.written.map(ruleKey)];
  s.active = activeAt(s, 0);
  resolve(s);
  return s;
}

/** The board back as rows (the top thing in each cell), for the editor and tests. */
export function toRows(s: AState): string[] {
  const out = Array.from({ length: s.h }, () => Array.from({ length: s.w }, () => '.'));
  // Rule tiles float over symbols.
  for (const t of s.things) if (kindOf(t.ch) === 'glyph') out[t.y]![t.x] = t.ch;
  for (const t of s.things) if (kindOf(t.ch) !== 'glyph') out[t.y]![t.x] = t.ch;
  return out.map((r) => r.join(''));
}

export function clone(s: AState): AState {
  return { ...s, things: s.things.map((t) => ({ ...t })), hist: s.hist.slice(), active: new Set(s.active), written: s.written.map((r) => ({ ...r, tiles: r.tiles?.slice() })) };
}

/** Read every sentence on the board, left to right and top to bottom. */
export function readRules(s: AState): Rule[] {
  const grid = new Map<number, number>();
  s.things.forEach((t, i) => {
    if (kindOf(t.ch) !== 'glyph') grid.set(t.y * s.w + t.x, i);
  });
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= s.w || y >= s.h ? undefined : grid.get(y * s.w + x));
  const out: Rule[] = [];
  const seen = new Set<string>();
  for (const [cell, i] of grid) {
    const a = s.things[i]!;
    if (kindOf(a.ch) !== 'name') continue;
    const x = cell % s.w;
    const y = Math.floor(cell / s.w);
    for (const [dx, dy] of [[1, 0], [0, 1]] as const) {
      const bi = at(x + dx, y + dy);
      const ci = at(x + 2 * dx, y + 2 * dy);
      if (bi === undefined || ci === undefined) continue;
      const b = s.things[bi]!;
      const c = s.things[ci]!;
      if (kindOf(b.ch) !== 'is') continue;
      const ck = kindOf(c.ch);
      if (ck !== 'prop' && ck !== 'name') continue;
      const rule: Rule = { glyph: TILE_NAME[a.ch]!, delay: Number(b.ch), then: ck === 'prop' ? PROP_TILE[c.ch]! : TILE_NAME[c.ch]!, tiles: [i, bi, ci] };
      const key = ruleKey(rule) + rule.tiles!.join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(rule);
    }
  }
  return out;
}

/** Rule keys written after move `t`; before the start counts as the start. */
function writtenAt(s: AState, t: number): string[] {
  return s.hist[Math.max(0, t - s.t0)] ?? s.hist[s.hist.length - 1]!;
}

/** Rules in force at move `t`: those written `delay` moves before. Needs t - delay <= now. */
export function activeAt(s: AState, t: number): Set<string> {
  const out = new Set<string>();
  const cand = new Set<string>();
  for (const keys of s.hist) for (const k of keys) cand.add(k);
  for (const k of cand) {
    const d = Number(k[1]);
    if (t - d > s.t) continue;
    if (writtenAt(s, t - d).includes(k)) out.add(k);
  }
  return out;
}

/** What the next moves hold for one rule key: whether it is on at now+1 .. now+delay, if the board stays as it is. */
export function forecast(s: AState, key: string): boolean[] {
  const d = Number(key[1]);
  const out: boolean[] = [];
  const nowWritten = s.hist[s.hist.length - 1]!.includes(key);
  for (let k = 1; k <= Math.max(d, 1); k++) {
    const t = s.t + k - d;
    out.push(t <= s.t ? writtenAt(s, t).includes(key) : nowWritten);
  }
  return out;
}

/** Every rule worth showing: on now, or coming or going within its delay. */
export function ruleStatus(s: AState): { key: string; on: boolean; change?: number }[] {
  const keys = new Set<string>([...s.active, ...s.hist[s.hist.length - 1]!]);
  for (const keysAt of s.hist.slice(-MAX_DELAY - 1)) for (const k of keysAt) keys.add(k);
  const out: { key: string; on: boolean; change?: number }[] = [];
  for (const key of keys) {
    const on = s.active.has(key);
    const f = forecast(s, key);
    const k = f.findIndex((v) => v !== on);
    if (!on && k < 0) continue;
    out.push({ key, on, change: k < 0 ? undefined : k + 1 });
  }
  return out.sort((a, b) => a.key.localeCompare(b.key));
}

/** Properties of a thing under the rules in force. Rule tiles are always PUSH. */
export function propsOf(s: AState, t: Thing): Set<Prop> {
  const out = new Set<Prop>();
  if (kindOf(t.ch) !== 'glyph') {
    out.add('PUSH');
    return out;
  }
  for (const k of s.active) if (k[0] === t.ch && k.length > 3) out.add(k.slice(2) as Prop);
  return out;
}

export const isProp = (s: AState, t: Thing, p: Prop) => {
  if (kindOf(t.ch) !== 'glyph') return p === 'PUSH';
  for (const k of s.active) if (k[0] === t.ch && k.slice(2) === p) return true;
  return false;
};

/** Things that are YOU now. */
export const yous = (s: AState) => s.things.filter((t) => isProp(s, t, 'YOU'));

/**
 * One move: everything that is YOU steps (or nothing, for a wait), pushing
 * what is PUSH and stopped by what is STOP and the edge. Then time ticks:
 * the board is read, the rules due now come into force, rewrites happen,
 * SINK swallows whatever shares its cell, and YOU on WIN wins.
 */
export function step(s: AState, dir: Dir | 'wait'): AEvent[] {
  if (s.won) return [];
  const ev: AEvent[] = [];
  const movers = dir === 'wait' ? [] : yous(s);
  // With nothing to move, any key waits: time still passes.
  if (!movers.length) ev.push('wait');
  else {
    const [dx, dy] = DIRS[dir as Dir];
    // Front-most first, so a line of YOUs walks together.
    movers.sort((a, b) => (b.x - a.x) * dx + (b.y - a.y) * dy);
    const moved = new Set<Thing>();
    let any = false;
    let pushed = false;
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < s.w && y < s.h;
    const canEnter = (x: number, y: number, depth: number): boolean => {
      if (!inside(x, y) || depth > s.w + s.h) return false;
      for (const o of s.things) {
        if (o.x !== x || o.y !== y || moved.has(o)) continue;
        if (isProp(s, o, 'PUSH')) {
          if (!canEnter(x + dx, y + dy, depth + 1)) return false;
        } else if (isProp(s, o, 'STOP')) return false;
      }
      return true;
    };
    const shove = (x: number, y: number) => {
      const here = s.things.filter((o) => o.x === x && o.y === y && !moved.has(o) && isProp(s, o, 'PUSH'));
      if (!here.length) return;
      shove(x + dx, y + dy);
      for (const o of here) {
        o.x += dx;
        o.y += dy;
        moved.add(o);
        pushed = true;
      }
    };
    for (const m of movers) {
      if (moved.has(m)) continue;
      if (!canEnter(m.x + dx, m.y + dy, 0)) continue;
      shove(m.x + dx, m.y + dy);
      m.x += dx;
      m.y += dy;
      moved.add(m);
      any = true;
    }
    if (!any) return ['bump'];
    if (pushed) ev.push('push');
    ev.push('move');
  }
  s.moves++;
  tick(s, ev);
  return ev;
}

/** Advance time: read the board, bring rules in and out, apply them. */
function tick(s: AState, ev: AEvent[]): void {
  const beforeWritten = new Set(s.hist[s.hist.length - 1]);
  const beforeActive = s.active;
  s.t++;
  s.written = readRules(s);
  s.hist.push([...new Set(s.written.map(ruleKey))].sort());
  while (s.hist.length > MAX_DELAY + 1) {
    s.hist.shift();
    s.t0++;
  }
  const nowWritten = new Set(s.hist[s.hist.length - 1]);
  if ([...nowWritten].some((k) => !beforeWritten.has(k))) ev.push('rule');
  if ([...beforeWritten].some((k) => !nowWritten.has(k))) ev.push('unrule');
  s.active = activeAt(s, s.t);
  if ([...s.active].some((k) => !beforeActive.has(k))) ev.push('arrive');
  if ([...beforeActive].some((k) => !s.active.has(k))) ev.push('fade');
  ev.push(...resolve(s));
}

/** Rewrites, sinking and winning, under the rules in force. */
function resolve(s: AState): AEvent[] {
  const ev: AEvent[] = [];
  // Rewrites: [a] IS [b]. All at once, so [#] IS [~] and [~] IS [#] swap.
  const into = new Map<string, string>();
  for (const k of s.active) if (k.length === 3 && k[2] !== k[0] && !into.has(k[0]!)) into.set(k[0]!, k[2]!);
  if (into.size) {
    for (const t of s.things) {
      const to = into.get(t.ch);
      if (to) {
        t.ch = to;
        ev.push('rewrite');
      }
    }
  }
  // Sink: a SINK thing takes everything else in its cell with it.
  const gone = new Set<Thing>();
  for (const t of s.things) {
    if (!isProp(s, t, 'SINK')) continue;
    // Rule tiles float: they are never swallowed.
    const others = s.things.filter((o) => o !== t && o.x === t.x && o.y === t.y && kindOf(o.ch) === 'glyph');
    if (!others.length) continue;
    gone.add(t);
    for (const o of others) gone.add(o);
  }
  if (gone.size) {
    s.things = s.things.filter((t) => !gone.has(t));
    ev.push('sink');
    // Sinking a rule tile can break a sentence on the spot.
    s.written = readRules(s);
    s.hist[s.hist.length - 1] = [...new Set(s.written.map(ruleKey))].sort();
  }
  const you = yous(s);
  for (const y of you)
    if (s.things.some((o) => o.x === y.x && o.y === y.y && isProp(s, o, 'WIN'))) {
      s.won = true;
      ev.push('win');
      break;
    }
  if (!you.length && !s.won) ev.push('lost');
  return ev;
}

/** Moves as a string: L R U D, and W to wait. */
export const MOVE_KEYS: Record<string, Dir | 'wait'> = { L: 'left', R: 'right', U: 'up', D: 'down', W: 'wait' };

export function play(s: AState, moves: string): AEvent[] {
  const ev: AEvent[] = [];
  for (const m of moves) if (m !== ' ') ev.push(...step(s, MOVE_KEYS[m]!));
  return ev;
}

/** A key for a state, for searches: the things, and the history that can still matter. */
export function stateKey(s: AState, depth = MAX_DELAY): string {
  const things = s.things.map((t) => `${t.ch}${t.x},${t.y}`).sort().join(' ');
  return `${things}|${s.hist.slice(-depth - 1).map((h) => h.join(',')).join('/')}`;
}

/** The longest delay on any IS tile in a state. */
export function maxDelay(s: AState): number {
  let d = 0;
  for (const t of s.things) if (kindOf(t.ch) === 'is') d = Math.max(d, Number(t.ch));
  return d;
}

/**
 * Breadth-first search for the fewest moves (waits included). Used by tests
 * to prove small levels can be solved. Returns the moves, or undefined if
 * there is none within the budget.
 */
export function solve(start: AState, maxStates = 300000): string | undefined {
  return search(start, maxStates).solution;
}

/**
 * The search behind solve. `exhausted` is true when every reachable state
 * was tried, which proves there is no solution at all.
 */
export function search(start: AState, maxStates = 300000): { solution?: string; exhausted: boolean; states: number } {
  const depth = maxDelay(start);
  const seen = new Set<string>([stateKey(start, depth)]);
  let frontier: { s: AState; path: string }[] = [{ s: start, path: '' }];
  while (frontier.length) {
    const next: typeof frontier = [];
    for (const { s, path } of frontier)
      for (const k of 'LRUDW') {
        const n = clone(s);
        const ev = step(n, MOVE_KEYS[k]!);
        if (ev[0] === 'bump') continue;
        if (n.won) return { solution: path + k, exhausted: false, states: seen.size };
        const key = stateKey(n, depth);
        if (seen.has(key)) continue;
        seen.add(key);
        if (seen.size > maxStates) return { exhausted: false, states: seen.size };
        next.push({ s: n, path: path + k });
      }
    frontier = next;
  }
  return { exhausted: true, states: seen.size };
}
