import { type CellBuffer, type Color, rgb, shade } from '../../../src';
import { BUILDINGS, type Team, UNITS } from './data';
import { type Building, Ground, type RtsState, type Unit, units, buildings } from './rules';

/** Colors and glyphs for Runestead's world. The editor uses the same look. */
export const PAL = {
  team: { player: rgb(120, 200, 255), enemy: rgb(240, 96, 72) } satisfies Record<Team, Color>,
  grassBg: rgb(12, 22, 14),
  grass: [rgb(40, 78, 44), rgb(52, 96, 50), rgb(70, 110, 58)],
  tree: rgb(70, 170, 80),
  treeDark: rgb(44, 120, 56),
  treeBg: rgb(8, 26, 12),
  ore: rgb(240, 200, 90),
  oreBg: rgb(34, 28, 10),
  rock: rgb(140, 140, 150),
  rockBg: rgb(24, 24, 28),
  water: rgb(70, 140, 230),
  waterHi: rgb(140, 200, 255),
  waterBg: rgb(8, 22, 48),
  bridge: rgb(170, 120, 70),
  stump: rgb(110, 84, 50),
  wood: rgb(190, 130, 70),
  selectBg: rgb(26, 64, 84),
  white: rgb(255, 255, 255),
  shot: rgb(255, 236, 150),
  hpGood: rgb(110, 220, 120),
  hpBad: rgb(240, 90, 70),
  dim: rgb(125, 135, 148),
  fg: rgb(215, 221, 228),
};

const DEBRIS_FADE = [rgb(255, 220, 150), rgb(220, 140, 80), rgb(140, 80, 50), rgb(70, 40, 30)];

/** A stable pseudo-random number per cell, for grass speckle. */
export function cellHash(x: number, y: number): number {
  let h = Math.imul(x * 374761393 + y * 668265263, 1274126177);
  h ^= h >>> 13;
  return (Math.imul(h, 1103515245) >>> 0) / 4294967296;
}

/** Draw one ground tile at a cell. Shared with the map editor. */
export function drawGround(buf: CellBuffer, cx: number, cy: number, g: Ground, x: number, y: number, time: number, amount = 1, full = 1): void {
  switch (g) {
    case Ground.Tree: {
      const h = cellHash(x, y);
      buf.set(cx, cy, h < 0.6 ? '♣' : '♠', h < 0.3 ? PAL.treeDark : PAL.tree, PAL.treeBg);
      return;
    }
    case Ground.Ore: {
      const k = amount / full;
      buf.set(cx, cy, k > 0.6 ? '*' : k > 0.25 ? '+' : '·', shade(PAL.ore, 0.6 + 0.4 * k), PAL.oreBg);
      return;
    }
    case Ground.Rock:
      buf.set(cx, cy, cellHash(x, y) < 0.5 ? '^' : '▲', PAL.rock, PAL.rockBg);
      return;
    case Ground.Water: {
      const w = Math.sin(x * 0.9 + y * 0.4 + time * 2.2);
      buf.set(cx, cy, w > 0.55 ? '≈' : '~', w > 0.55 ? PAL.waterHi : PAL.water, PAL.waterBg);
      return;
    }
    case Ground.Bridge:
      buf.set(cx, cy, '=', PAL.bridge, rgb(30, 20, 12));
      return;
    case Ground.Stump:
      buf.set(cx, cy, ',', PAL.stump, PAL.grassBg);
      return;
    default: {
      const h = cellHash(x, y);
      const ch = h < 0.7 ? ' ' : h < 0.8 ? '.' : h < 0.88 ? ',' : h < 0.94 ? "'" : '"';
      buf.set(cx, cy, ch, PAL.grass[Math.floor(h * 31) % 3]!, PAL.grassBg);
    }
  }
}

export interface WorldDrawOptions {
  ox: number;
  oy: number;
  selected?: ReadonlySet<number>;
  keepArt?: boolean;
}

export function drawWorld(buf: CellBuffer, s: RtsState, o: WorldDrawOptions): void {
  const { ox, oy } = o;
  for (let y = 0; y < s.h; y++) {
    for (let x = 0; x < s.w; x++) {
      const k = y * s.w + x;
      const g = s.ground[k] as Ground;
      drawGround(buf, ox + x, oy + y, g, x, y, s.time, s.amount[k]!, g === Ground.Ore ? 250 : 60);
    }
  }
  for (const b of buildings(s)) drawBuilding(buf, s, b, ox, oy, o.selected?.has(b.id) ?? false);
  for (const u of units(s)) drawUnit(buf, u, ox, oy, o.selected?.has(u.id) ?? false);
  for (const sh of s.shots) {
    const x = sh.x + (sh.tx - sh.x) * sh.t;
    const y = sh.y + (sh.ty - sh.y) * sh.t;
    buf.set(ox + x, oy + y, '•', PAL.shot);
  }
  for (const b of s.debris.bits) {
    const age = 1 - b.life / b.max;
    buf.set(ox + b.x, oy + b.y, b.ch, DEBRIS_FADE[Math.min(3, Math.floor(age * 4))]!);
  }
}

export function buildingArt(s: RtsState, b: Building): string[] {
  if (b.type === 'hall' && s.techs.has('keep')) return s.art.hall ? s.art.hall : ['#^#^#', '|[K]|', '|_n_|'];
  return s.art[b.type] ?? BUILDINGS[b.type].art;
}

function drawBuilding(buf: CellBuffer, s: RtsState, b: Building, ox: number, oy: number, selected: boolean): void {
  const art = buildingArt(s, b);
  const col = b.flash > 0 ? PAL.white : PAL.team[b.team];
  const bg = selected ? PAL.selectBg : rgb(16, 20, 26);
  const cells = b.w * b.h;
  const shown = Math.floor(b.progress * cells);
  for (let j = 0; j < b.h; j++) {
    for (let i = 0; i < b.w; i++) {
      // Construction reveals the art from the bottom row up.
      const order = (b.h - 1 - j) * b.w + i;
      const ch = art[j]?.[i] ?? ' ';
      if (b.progress >= 1 || order < shown) buf.set(ox + b.x + i, oy + b.y + j, ch, b.progress >= 1 ? col : shade(col, 0.6), bg);
      else buf.set(ox + b.x + i, oy + b.y + j, (i + j) % 2 ? ':' : '.', shade(col, 0.35), bg);
    }
  }
  if (selected || b.hp < b.maxHp - 0.5) drawHp(buf, ox + b.x, oy + b.y - 1, b.w, b.hp / b.maxHp);
}

function drawUnit(buf: CellBuffer, u: Unit, ox: number, oy: number, selected: boolean): void {
  let fg = PAL.team[u.team];
  if (u.type === 'worker' && u.carry > 0) fg = u.carryRes === 'ore' ? PAL.ore : PAL.wood;
  if (u.flash > 0) fg = PAL.white;
  const x = ox + u.x;
  const y = oy + u.y;
  const i = buf.index(x, y);
  if (i < 0) return;
  buf.set(x, y, UNITS[u.type].glyph, fg, selected ? PAL.selectBg : undefined);
}

export function drawHp(buf: CellBuffer, x: number, y: number, w: number, frac: number): void {
  const n = Math.max(1, Math.round(w * frac));
  for (let i = 0; i < w; i++) buf.set(x + i, y, i < n ? '-' : ' ', frac > 0.4 ? PAL.hpGood : PAL.hpBad);
}
