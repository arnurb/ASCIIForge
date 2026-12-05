import { type CellBuffer, type Color, type GlyphGrid, rgb } from '../../src';
import { KEEP } from '../sketches/orbkeep';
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
  id: 'runestead-map' | 'orbkeep-map';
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

export const MAP_KINDS: MapKind[] = [runesteadKind, orbkeepKind];
