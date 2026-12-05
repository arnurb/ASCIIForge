/**
 * Unspell rules: a rule-writing puzzle where the world is made of letters.
 *
 * - Every letter is a tile. A run of letters that spells a known word *is*
 *   that thing: W A L L is a wall. Words read left to right and top to
 *   bottom, so a letter can sit in two words, crossword style.
 * - Sentences are made of the same letters: WALL IS STOP. Words inside a
 *   sentence are still things, so that WALL is a wall too.
 * - Letters push one at a time, in chains. Push a word along its line and it
 *   slides whole; push it from the side and one letter comes out.
 * - Mirror pads flip the whole board. Letters keep their shapes, so words
 *   reverse: on the | pad WALL becomes LLAW, on the - pad vertical words
 *   read upside down.
 *
 * Everything here is pure and headless; the sketch only draws it.
 */

export type Prop = 'STOP' | 'WIN' | 'SINK';
export const NOUNS = ['WALL', 'ROCK', 'DOOR', 'GEM', 'STAR', 'POOL', 'KEY'] as const;
export const PROPS: readonly Prop[] = ['STOP', 'WIN', 'SINK'];
export const OPS = ['IS'] as const;
export type WordType = 'noun' | 'op' | 'prop';

const DICT = new Map<string, WordType>([
  ...NOUNS.map((w) => [w, 'noun'] as const),
  ...OPS.map((w) => [w, 'op'] as const),
  ...PROPS.map((w) => [w, 'prop'] as const),
]);
const LONGEST = Math.max(...[...DICT.keys()].map((w) => w.length));

/** Floor under the letters. */
export const FLOOR = { empty: '.', rock: '#', mirror: '|', flip: '-' } as const;

export interface Word {
  text: string;
  type: WordType;
  /** Cell indices, in reading order. */
  cells: number[];
  dir: 'h' | 'v';
}

export interface Rule {
  noun: string;
  prop: Prop;
  dir: 'h' | 'v';
  /** All cells of the sentence. */
  cells: number[];
}

export interface Reading {
  words: Word[];
  rules: Rule[];
  /** Properties of each cell's letter, from the nouns it belongs to. */
  props: Map<number, Set<Prop>>;
  /** Word type per cell, the strongest the letter has (noun > prop > op). */
  kind: Map<number, WordType>;
  /** Noun per cell, for colouring. */
  noun: Map<number, string>;
  /** Cells in a sentence. */
  inRule: Set<number>;
}

export interface UState {
  w: number;
  h: number;
  /** Floor char per cell: . # | - */
  floor: string[];
  /** Letter per cell, '' for none. */
  letters: string[];
  px: number;
  py: number;
  /** Board orientation, for the HUD: flipped left-right, flipped top-bottom. */
  mirrored: boolean;
  flipped: boolean;
  won: boolean;
  moves: number;
  reading: Reading;
}

export type Dir = 'left' | 'right' | 'up' | 'down';
export const DIRS: Record<Dir, [number, number]> = { left: [-1, 0], right: [1, 0], up: [0, -1], down: [0, 1] };

export type UEvent = 'move' | 'push' | 'bump' | 'sink' | 'mirror' | 'flip' | 'win' | 'rule' | 'unrule';

/**
 * Parse a level. Letters A-Z, '@' the player, '#' rock, '|' mirror pad,
 * '-' flip pad, anything else floor.
 */
export function parseLevel(rows: readonly string[]): UState {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const floor: string[] = [];
  const letters: string[] = [];
  let px = 0;
  let py = 0;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = rows[y]![x] ?? '.';
      if (c >= 'A' && c <= 'Z') {
        letters.push(c);
        floor.push('.');
      } else {
        letters.push('');
        floor.push(c === '#' || c === '|' || c === '-' ? c : '.');
        if (c === '@') {
          px = x;
          py = y;
        }
      }
    }
  const s: UState = { w, h, floor, letters, px, py, mirrored: false, flipped: false, won: false, moves: 0, reading: emptyReading() };
  s.reading = read(s);
  return s;
}

/** The state back as rows, for the editor and tests. */
export function toRows(s: UState): string[] {
  const out: string[] = [];
  for (let y = 0; y < s.h; y++) {
    let r = '';
    for (let x = 0; x < s.w; x++) {
      const i = y * s.w + x;
      r += x === s.px && y === s.py ? '@' : s.letters[i] || s.floor[i];
    }
    out.push(r);
  }
  return out;
}

function emptyReading(): Reading {
  return { words: [], rules: [], props: new Map(), kind: new Map(), noun: new Map(), inRule: new Set() };
}

/** Find words in one line of cells: greedy longest match, unknown letters left loose. */
function scanLine(s: UState, cells: number[], dir: 'h' | 'v', out: Word[]): void {
  let i = 0;
  while (i < cells.length) {
    if (!s.letters[cells[i]!]) {
      i++;
      continue;
    }
    let found: Word | undefined;
    for (let len = Math.min(LONGEST, cells.length - i); len >= 2; len--) {
      let text = '';
      for (let k = 0; k < len; k++) {
        const c = s.letters[cells[i + k]!];
        if (!c) break;
        text += c;
      }
      if (text.length !== len) continue;
      const type = DICT.get(text);
      if (type) {
        found = { text, type, cells: cells.slice(i, i + len), dir };
        break;
      }
    }
    if (found) {
      out.push(found);
      i += found.cells.length;
    } else i++;
  }
}

/** Read the board: words, sentences, and what each letter is. */
export function read(s: UState): Reading {
  const r = emptyReading();
  const lines: { cells: number[]; dir: 'h' | 'v' }[] = [];
  for (let y = 0; y < s.h; y++) lines.push({ cells: Array.from({ length: s.w }, (_, x) => y * s.w + x), dir: 'h' });
  for (let x = 0; x < s.w; x++) lines.push({ cells: Array.from({ length: s.h }, (_, y) => y * s.w + x), dir: 'v' });
  for (const line of lines) {
    const words: Word[] = [];
    scanLine(s, line.cells, line.dir, words);
    r.words.push(...words);
    // Sentences: NOUN IS PROP, each word at most one empty cell after the last.
    const gapOk = (a: Word, b: Word) => {
      const end = line.cells.indexOf(a.cells[a.cells.length - 1]!);
      const start = line.cells.indexOf(b.cells[0]!);
      if (start - end - 1 > 1) return false;
      for (let k = end + 1; k < start; k++) if (s.letters[line.cells[k]!]) return false;
      return true;
    };
    for (let k = 0; k + 2 < words.length; k++) {
      const [a, b, c] = [words[k]!, words[k + 1]!, words[k + 2]!];
      if (a.type === 'noun' && b.type === 'op' && c.type === 'prop' && gapOk(a, b) && gapOk(b, c))
        r.rules.push({ noun: a.text, prop: c.text as Prop, dir: line.dir, cells: [...a.cells, ...b.cells, ...c.cells] });
    }
  }
  const rank = { op: 0, prop: 1, noun: 2 };
  for (const wd of r.words)
    for (const c of wd.cells) {
      const k = r.kind.get(c);
      if (k === undefined || rank[wd.type] > rank[k]) r.kind.set(c, wd.type);
      if (wd.type === 'noun') {
        r.noun.set(c, wd.text);
        for (const rule of r.rules)
          if (rule.noun === wd.text) {
            let set = r.props.get(c);
            if (!set) r.props.set(c, (set = new Set()));
            set.add(rule.prop);
          }
      }
    }
  for (const rule of r.rules) for (const c of rule.cells) r.inRule.add(c);
  return r;
}

export const has = (s: UState, i: number, p: Prop) => s.reading.props.get(i)?.has(p) ?? false;

const ruleKey = (r: Rule) => `${r.noun} ${r.prop}`;

/** Copy for undo. */
export function clone(s: UState): UState {
  return { ...s, floor: s.floor.slice(), letters: s.letters.slice() };
}

/** Flip the whole board (and the player) left-right or top-bottom. */
export function flipBoard(s: UState, axis: 'h' | 'v'): void {
  const { w, h } = s;
  const f = s.floor.slice();
  const l = s.letters.slice();
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const from = axis === 'h' ? y * w + (w - 1 - x) : (h - 1 - y) * w + x;
      s.floor[y * w + x] = f[from]!;
      s.letters[y * w + x] = l[from]!;
    }
  if (axis === 'h') {
    s.px = w - 1 - s.px;
    s.mirrored = !s.mirrored;
  } else {
    s.py = h - 1 - s.py;
    s.flipped = !s.flipped;
  }
}

/**
 * One move. The player steps; letters in the way are pushed as a chain.
 * Stepping into a WIN letter wins; STOP letters and rock block; a letter
 * pushed into a SINK letter vanishes along with it. Stepping onto a pad flips
 * the board. Returns what happened; the state is changed in place.
 */
export function step(s: UState, dir: Dir): UEvent[] {
  if (s.won) return [];
  const ev: UEvent[] = [];
  const [dx, dy] = DIRS[dir];
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= s.w || y >= s.h ? -1 : y * s.w + x);
  const nx = s.px + dx;
  const ny = s.py + dy;
  const first = at(nx, ny);
  if (first < 0 || s.floor[first] === '#') return ['bump'];
  if (s.letters[first]) {
    if (has(s, first, 'WIN')) {
      s.px = nx;
      s.py = ny;
      s.won = true;
      s.moves++;
      return ['win'];
    }
    if (has(s, first, 'STOP') || has(s, first, 'SINK')) return ['bump'];
    // Walk the chain of letters.
    const chain: number[] = [];
    let x = nx;
    let y = ny;
    let sinkInto = -1;
    for (;;) {
      const i = at(x, y);
      if (i < 0 || s.floor[i] === '#') return ['bump'];
      if (!s.letters[i]) break;
      if (chain.length && has(s, i, 'SINK') && !has(s, i, 'STOP')) {
        sinkInto = i;
        break;
      }
      if (has(s, i, 'STOP')) return ['bump'];
      chain.push(i);
      x += dx;
      y += dy;
    }
    const d = dy * s.w + dx;
    if (sinkInto >= 0) {
      // The last letter of the chain drops into the pool, and takes a pool letter with it.
      s.letters[chain[chain.length - 1]!] = '';
      s.letters[sinkInto] = '';
      chain.pop();
      ev.push('sink');
    }
    for (let k = chain.length - 1; k >= 0; k--) {
      const i = chain[k]!;
      s.letters[i + d] = s.letters[i]!;
      s.letters[i] = '';
    }
    ev.push('push');
  }
  s.px = nx;
  s.py = ny;
  s.moves++;
  ev.push('move');
  const pad = s.floor[first];
  if (pad === '|') {
    flipBoard(s, 'h');
    ev.push('mirror');
  } else if (pad === '-') {
    flipBoard(s, 'v');
    ev.push('flip');
  }
  const before = new Set(s.reading.rules.map(ruleKey));
  s.reading = read(s);
  const after = new Set(s.reading.rules.map(ruleKey));
  if ([...after].some((k) => !before.has(k))) ev.push('rule');
  if ([...before].some((k) => !after.has(k))) ev.push('unrule');
  return ev;
}

/** Moves as a string of L R U D, for solutions. */
export const MOVE_KEYS: Record<string, Dir> = { L: 'left', R: 'right', U: 'up', D: 'down' };

export function play(s: UState, moves: string): UEvent[] {
  const ev: UEvent[] = [];
  for (const m of moves) ev.push(...step(s, MOVE_KEYS[m]!));
  return ev;
}

/** A compact key for a state, for searches. */
export function stateKey(s: UState): string {
  return `${s.px},${s.py}${s.mirrored ? 'm' : ''}${s.flipped ? 'f' : ''}:${s.letters.join(',')}`;
}

/**
 * Find a solution, Sokoban style: a state is the letters, the board's
 * orientation and the area the player can walk to without pushing anything
 * or touching a pad; the moves between states are pushes and pad steps.
 * Breadth-first over those, so it finds the fewest pushes and pad steps (not
 * always the fewest moves). Used by tests to prove levels can be solved.
 * Returns the moves as L R U D, or undefined if none within the budget.
 */
export function solve(start: UState, maxStates = 200000): string | undefined {
  const { w, h } = start;
  const KEYS = 'LRUD';
  const D = [-1, 1, -w, w];
  const DX = [-1, 1, 0, 0];
  /** Walkable without pushing: in bounds, floor, no letter, no pad. */
  const free = (s: UState, i: number) => s.floor[i] === '.' && !s.letters[i];
  const inBounds = (i: number, k: number) => {
    const x = i % w;
    const nx = x + DX[k]!;
    const ni = i + D[k]!;
    return nx >= 0 && nx < w && ni >= 0 && ni < w * h;
  };
  /** Flood fill from the player: parent links for walking paths. */
  const region = (s: UState) => {
    const from = new Map<number, number>();
    const p0 = s.py * w + s.px;
    from.set(p0, -1);
    const queue = [p0];
    for (let q = 0; q < queue.length; q++) {
      const c = queue[q]!;
      for (let k = 0; k < 4; k++) {
        if (!inBounds(c, k)) continue;
        const n = c + D[k]!;
        if (from.has(n) || !free(s, n)) continue;
        from.set(n, c);
        queue.push(n);
      }
    }
    return from;
  };
  const walk = (from: Map<number, number>, to: number) => {
    let path = '';
    for (let c = to; from.get(c)! >= 0; ) {
      const p = from.get(c)!;
      path = KEYS[D.indexOf(c - p)]! + path;
      c = p;
    }
    return path;
  };
  const keyOf = (s: UState, from: Map<number, number>) => {
    let min = Infinity;
    for (const c of from.keys()) if (c < min) min = c;
    return `${min}${s.mirrored ? 'm' : ''}${s.flipped ? 'f' : ''}:${s.letters.join(',')}`;
  };
  const r0 = region(start);
  const seen = new Set<string>([keyOf(start, r0)]);
  let frontier: { s: UState; path: string; from: Map<number, number> }[] = [{ s: start, path: '', from: r0 }];
  while (frontier.length) {
    const next: typeof frontier = [];
    for (const { s, path, from } of frontier)
      for (const c of from.keys())
        for (let k = 0; k < 4; k++) {
          if (!inBounds(c, k)) continue;
          const t = c + D[k]!;
          if (free(s, t) || s.floor[t] === '#') continue;
          const n = clone(s);
          n.px = c % w;
          n.py = Math.floor(c / w);
          const ev = step(n, MOVE_KEYS[KEYS[k]!]!);
          if (ev[0] === 'bump') continue;
          const moves = path + walk(from, c) + KEYS[k];
          if (n.won) return moves;
          const nf = region(n);
          const key = keyOf(n, nf);
          if (seen.has(key)) continue;
          seen.add(key);
          if (seen.size > maxStates) return undefined;
          next.push({ s: n, path: moves, from: nf });
        }
    frontier = next;
  }
  return undefined;
}
