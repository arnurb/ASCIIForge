import { type CellBuffer, type Color, type GlyphGrid, rgb } from '../../src';
import { KEEP } from '../sketches/orbkeep';
import { routeField } from '../sketches/wickrun/bot';
import { LEVELS as WICK_LEVELS } from '../sketches/wickrun/levels';
import { buildWorld } from '../sketches/wickrun/rules';
import { LEVELS as UNSPELL_LEVELS } from '../sketches/unspell/levels';
import { parseLevel as parseUnspell } from '../sketches/unspell/rules';
import { BUILDINGS, DEFAULT_MAP } from '../sketches/runestead/data';
import { drawGround, PAL } from '../sketches/runestead/draw';
import { Ground, parseMap } from '../sketches/runestead/rules';

/**
 * Map kinds the editor knows: each has a legend (the tiles you can paint),
 * a size, a look, and checks that tell you what the game needs before the
 * map is playable.
 */
export interface Tile {
  ch: string;
  name: string;
  /** Only one allowed; painting it moves it. */
  unique?: boolean;
}

export interface MapKind {
  id: 'runestead-map' | 'orbkeep-map' | 'wickrun-map' | 'unspell-map';
  title: string;
  /** Library kind, and the demo id that plays it. */
  demo: string;
  w: number;
  h: number;
  /** Screen cells per tile horizontally (2 makes square tiles). */
  scaleX: number;
  tiles: Tile[];
  /** What the eraser (right button) paints. */
  blank: string;
  builtin: string[];
  /** Built-in maps to offer in Open, when there is more than one. */
  builtins?: { name: string; rows: string[] }[];
  /** A fresh map. */
  empty(): string[];
  /** Problems that stop the map from playing well. Empty when fine. */
  check(rows: string[]): string[];
  /** Draw one tile. */
  drawTile(buf: CellBuffer, x: number, y: number, ch: string, tx: number, ty: number, time: number): void;
  /** Extra drawing over the map: building footprints and so on. */
  overlay?(buf: CellBuffer, grid: GlyphGrid, ox: number, oy: number): void;
}

const RS_GROUND: Record<string, Ground> = { '.': Ground.Grass, T: Ground.Tree, '*': Ground.Ore, '^': Ground.Rock, '~': Ground.Water, '=': Ground.Bridge, ',': Ground.Stump };

export const runesteadKind: MapKind = {
  id: 'runestead-map',
  title: 'Runestead map',
  demo: 'runestead',
  w: 60,
  h: 43,
  scaleX: 1,
  blank: '.',
  tiles: [
    { ch: '.', name: 'grass' },
    { ch: 'T', name: 'trees (wood)' },
    { ch: '*', name: 'ore vein' },
    { ch: '^', name: 'rock' },
    { ch: '~', name: 'river' },
    { ch: '=', name: 'bridge' },
    { ch: 'H', name: 'your Hall', unique: true },
    { ch: 'C', name: 'raider Warcamp', unique: true },
  ],
  builtin: DEFAULT_MAP,
  empty() {
    const rows = Array.from({ length: this.h }, () => '.'.repeat(this.w).split(''));
    rows[this.h - 10]![6] = 'H';
    rows[4]![this.w - 10] = 'C';
    return rows.map((r) => r.join(''));
  },
  check(rows) {
    const out: string[] = [];
    const m = parseMap(rows);
    const anchors = [
      ['H', 'hall', 'your Hall'],
      ['C', 'warcamp', 'the Warcamp'],
    ] as const;
    for (const [ch, type, label] of anchors) {
      const n = rows.join('').split(ch).length - 1;
      if (n === 0) out.push(`place ${label} (${ch})`);
      const at = ch === 'H' ? m.hall : m.camp;
      if (!at) continue;
      const spec = BUILDINGS[type];
      if (at.x + spec.w > m.w || at.y + spec.h > m.h) out.push(`${label} runs off the map`);
    }
    if (!rows.join('').includes('T')) out.push('no trees: nothing to cut');
    if (!rows.join('').includes('*')) out.push('no ore: nothing to mine');
    return out;
  },
  drawTile(buf, x, y, ch, tx, ty, time) {
    if (ch === 'H' || ch === 'C') {
      buf.set(x, y, ch, PAL.team[ch === 'H' ? 'player' : 'enemy'], rgb(16, 20, 26));
      return;
    }
    drawGround(buf, x, y, RS_GROUND[ch] ?? Ground.Grass, tx, ty, time);
  },
  overlay(buf, grid, ox, oy) {
    for (const [ch, type] of [
      ['H', 'hall'],
      ['C', 'warcamp'],
    ] as const) {
      const spec = BUILDINGS[type];
      for (const p of grid.find(ch)) {
        spec.art.forEach((row, j) => [...row].forEach((c, i) => buf.set(ox + p.x + i, oy + p.y + j, c, PAL.team[ch === 'H' ? 'player' : 'enemy'], rgb(16, 20, 26))));
      }
    }
  },
};

const OK_COLORS: Record<string, Color> = {
  '#': rgb(190, 180, 160),
  '=': rgb(200, 120, 90),
  '%': rgb(110, 170, 90),
  '+': rgb(140, 150, 220),
  '.': rgb(60, 60, 70),
  P: rgb(250, 220, 60),
  O: rgb(120, 220, 255),
  E: rgb(240, 90, 80),
};
const OK_BG: Record<string, Color> = { '#': rgb(40, 36, 30), '=': rgb(44, 24, 20), '%': rgb(18, 34, 16), '+': rgb(24, 26, 48) };

export const orbkeepKind: MapKind = {
  id: 'orbkeep-map',
  title: 'Orbkeep map',
  demo: 'orbkeep',
  w: 28,
  h: 20,
  scaleX: 2,
  blank: '.',
  tiles: [
    { ch: '.', name: 'floor' },
    { ch: '#', name: 'hall stone' },
    { ch: '=', name: 'crypt brick' },
    { ch: '%', name: 'moss wall' },
    { ch: '+', name: 'vault panel' },
    { ch: 'P', name: 'player start', unique: true },
    { ch: 'O', name: 'orb' },
    { ch: 'E', name: 'husk' },
  ],
  builtin: KEEP,
  empty() {
    return Array.from({ length: this.h }, (_, y) =>
      Array.from({ length: this.w }, (_, x) => (x === 0 || y === 0 || x === this.w - 1 || y === this.h - 1 ? '#' : x === 2 && y === 2 ? 'P' : '.')).join(''),
    );
  },
  check(rows) {
    const out: string[] = [];
    const all = rows.join('');
    if (!all.includes('P')) out.push('place the player start (P)');
    if (!all.includes('O')) out.push('place at least one orb (O)');
    return out;
  },
  drawTile(buf, x, y, ch, tx, ty) {
    const fg = OK_COLORS[ch] ?? rgb(200, 200, 200);
    const bg = OK_BG[ch] ?? rgb(10, 10, 14);
    const wall = '#=%+'.includes(ch);
    const left = wall ? ch : ch === '.' ? ((tx + ty) % 2 ? '.' : ' ') : ch;
    buf.set(x, y, left, fg, bg);
    buf.set(x + 1, y, wall ? ch : ' ', fg, bg);
  },
};

const WR: Record<string, [Color, Color?]> = {
  '#': [rgb(170, 150, 128), rgb(34, 29, 24)],
  '=': [rgb(200, 104, 76), rgb(44, 18, 12)],
  '-': [rgb(214, 168, 96)],
  '^': [rgb(210, 214, 226)],
  '~': [rgb(255, 150, 40), rgb(70, 16, 4)],
  '/': [rgb(196, 176, 120), rgb(34, 29, 24)],
  '\\': [rgb(196, 176, 120), rgb(34, 29, 24)],
  P: [rgb(110, 170, 255)],
  '*': [rgb(255, 196, 70)],
  C: [rgb(255, 130, 40)],
  m: [rgb(236, 84, 70)],
  S: [rgb(120, 230, 120)],
  X: [rgb(240, 200, 110), rgb(50, 36, 10)],
  M: [rgb(150, 176, 214), rgb(24, 30, 44)],
  V: [rgb(150, 176, 214), rgb(24, 30, 44)],
  ':': [rgb(150, 176, 214)],
  '.': [rgb(46, 44, 58)],
};

/** Cache for the reachability check, which is too slow to run every frame. */
let wickChecked: { key: string; out: string[] } | undefined;

export const wickrunKind: MapKind = {
  id: 'wickrun-map',
  title: 'Wickrun level',
  demo: 'wickrun',
  w: 160,
  h: 48,
  scaleX: 1,
  blank: '.',
  tiles: [
    { ch: '.', name: 'air' },
    { ch: '#', name: 'rock' },
    { ch: '=', name: 'brick' },
    { ch: '-', name: 'plank (one-way)' },
    { ch: '/', name: 'ramp up' },
    { ch: '\\', name: 'ramp down' },
    { ch: '^', name: 'spikes' },
    { ch: '~', name: 'lava' },
    { ch: '*', name: 'ember' },
    { ch: 'm', name: 'mite' },
    { ch: 'C', name: 'brazier (save)' },
    { ch: 'S', name: 'spring' },
    { ch: 'M', name: 'lift, sideways' },
    { ch: 'V', name: 'lift, up and down' },
    { ch: ':', name: 'lift stop' },
    { ch: 'P', name: 'start', unique: true },
    { ch: 'X', name: 'exit', unique: true },
  ],
  builtin: WICK_LEVELS[0]!.rows,
  builtins: WICK_LEVELS.map((l) => ({ name: l.name, rows: l.rows })),
  empty() {
    return Array.from({ length: this.h }, (_, y) =>
      Array.from({ length: this.w }, (_, x) => {
        if (x === 0 || x === this.w - 1 || y === 0 || y >= this.h - 4) return '#';
        if (y === this.h - 5 && x === 3) return 'P';
        if (y === this.h - 5 && x === this.w - 5) return 'X';
        return '.';
      }).join(''),
    );
  },
  check(rows) {
    const key = rows.join('\n');
    if (wickChecked?.key === key) return wickChecked.out;
    const out: string[] = [];
    const all = rows.join('');
    if (!all.includes('P')) out.push('place the start (P)');
    if (!all.includes('X')) out.push('place the exit (X)');
    if (!out.length) {
      const w = buildWorld(rows);
      const field = routeField(w, rows);
      const x = Math.floor(w.player.x + w.player.w / 2);
      const y = Math.floor(w.player.y + w.player.h - 0.05);
      if (field[y * w.map.w + x]! >= 1 << 28) out.push('the exit looks out of reach');
    }
    wickChecked = { key, out };
    return out;
  },
  drawTile(buf, x, y, ch) {
    const [fg, bg] = WR[ch] ?? [rgb(200, 200, 200)];
    buf.set(x, y, ch === '.' ? ((x + y) % 4 ? ' ' : '.') : ch, fg, bg ?? rgb(8, 9, 12));
  },
};

/** Letters that appear in Unspell's words; any A-Z works in the game. */
const US_LETTERS = 'ACDEGIKLMNOPRSTWY';

export const unspellKind: MapKind = {
  id: 'unspell-map',
  title: 'Unspell level',
  demo: 'unspell',
  w: 26,
  h: 20,
  scaleX: 2,
  blank: '.',
  tiles: [
    { ch: '.', name: 'floor' },
    { ch: '#', name: 'rock' },
    { ch: '@', name: 'you', unique: true },
    { ch: '|', name: 'mirror pad' },
    { ch: '-', name: 'flip pad' },
    ...[...US_LETTERS].map((ch) => ({ ch, name: `letter ${ch}` })),
  ],
  builtin: UNSPELL_LEVELS[0]!.rows,
  builtins: UNSPELL_LEVELS.map((l) => ({ name: l.name, rows: l.rows })),
  empty() {
    const rows: string[][] = Array.from({ length: this.h }, (_, y) =>
      Array.from({ length: this.w }, (_, x) => (x === 0 || y <= 1 || x === this.w - 1 || y === this.h - 1 ? '#' : '.')),
    );
    'GEM.IS.WIN'.split('').forEach((c, i) => (rows[0]![i] = c));
    rows[4]![3] = '@';
    'GEM'.split('').forEach((c, i) => (rows[4]![12 + i] = c));
    return rows.map((r) => r.join(''));
  },
  check(rows) {
    const out: string[] = [];
    const all = rows.join('');
    if (!all.includes('@')) out.push('place yourself (@)');
    const s = parseUnspell(rows);
    const wins = s.reading.rules.some((r) => r.prop === 'WIN');
    if (!wins && !(all.includes('W') && all.includes('I') && all.includes('N'))) out.push('no X IS WIN sentence, and no letters to spell one');
    return out;
  },
  drawTile(buf, x, y, ch) {
    if (ch >= 'A' && ch <= 'Z') {
      buf.set(x, y, ch, rgb(230, 224, 206), rgb(52, 50, 48));
      buf.set(x + 1, y, ' ', rgb(230, 224, 206), rgb(52, 50, 48));
      return;
    }
    const look: Record<string, [string, Color, Color]> = {
      '#': ['::', rgb(110, 94, 80), rgb(30, 25, 22)],
      '@': ['@ ', rgb(255, 236, 120), rgb(12, 12, 18)],
      '|': ['<>', rgb(220, 120, 255), rgb(46, 22, 60)],
      '-': ['^v', rgb(220, 120, 255), rgb(46, 22, 60)],
    };
    const [t, fg, bg] = look[ch] ?? ['. ', rgb(46, 46, 60), rgb(12, 12, 18)];
    buf.set(x, y, t[0]!, fg, bg);
    buf.set(x + 1, y, t[1]!, fg, bg);
  },
};

export const MAP_KINDS: MapKind[] = [runesteadKind, orbkeepKind, wickrunKind, unspellKind];
