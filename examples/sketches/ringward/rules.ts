import type { Random } from '../../../src';

/**
 * Ringward rules: a radial tower defense. A core sits in the middle of the
 * screen and foes walk in from every edge. The player flies a curved paddle
 * that orbits the core and slides in and out along the radius. Foes that hit
 * the paddle are flung back out, and a flung foe smashes into whatever it
 * meets, so one good deflection can bowl over a whole crowd. Shards from
 * kills buy towers on eight slots around the core.
 *
 * Units: x in columns, y in half-rows, so one unit is square on screen and
 * angles are true angles. Everything here is plain data and pure functions,
 * so tests and the autoplayer can run it headless.
 */

export const CORE_R = 5.5;
export const CORE_HP = 20;
/** Radius of the ring of tower slots. */
export const TOWER_R = 10;
export const SLOTS = 8;
export const PADDLE_MIN = 15;
export const PADDLE_MAX = 34;
export const PADDLE_START = 18;
/** Half-width of the paddle arc in radians, per widen level. */
export const ARC = [0.3, 0.4, 0.52] as const;
/** Orbit speed in radians a second, and radial speed in units a second. */
export const TURN_SPEED = 3.4;
export const RADIAL_SPEED = 34;
/** Paddle thickness for hits, in units. */
const PADDLE_T = 1.1;
export const STRIKE_TIME = 0.25;
export const STRIKE_COOLDOWN = 1.2;
const FLING_TIME = 2.2;
const DRAG = 0.6;
export const BUILD_TIME = 8;
export const START_SHARDS = 40;
export const WAVES = 10;

export type Mode = 'attract' | 'play';
export type Phase = 'build' | 'wave' | 'over' | 'won';
export type FoeKind = 'mite' | 'dart' | 'brute' | 'splitter' | 'spitter' | 'spit';
export type TowerKind = 'bolt' | 'pulse' | 'frost';
export type BuildOrder = TowerKind | 'widen' | 'repair';

export interface FoeSpec {
  r: number;
  hp: number;
  mass: number;
  speed: number;
  /** Core damage on contact. */
  bite: number;
  shards: number;
}

export const FOES: Record<FoeKind, FoeSpec> = {
  mite: { r: 0.9, hp: 1, mass: 1, speed: 7, bite: 1, shards: 1 },
  dart: { r: 0.8, hp: 1, mass: 0.8, speed: 15, bite: 1, shards: 2 },
  brute: { r: 1.8, hp: 5, mass: 4, speed: 4.5, bite: 4, shards: 6 },
  splitter: { r: 1.3, hp: 2, mass: 1.6, speed: 6, bite: 2, shards: 3 },
  spitter: { r: 1.2, hp: 2, mass: 1.2, speed: 6, bite: 2, shards: 4 },
  spit: { r: 0.6, hp: 1, mass: 0.5, speed: 20, bite: 1, shards: 0 },
};

export const TOWER_COST: Record<TowerKind, number> = { bolt: 35, pulse: 40, frost: 30 };
export const WIDEN_COST = [40, 70] as const;
export const REPAIR_COST = 15;
export const REPAIR_HP = 4;
export const MAX_LEVEL = 3;

export interface Foe {
  id: number;
  kind: FoeKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  mass: number;
  /** Seconds left of being flung; flung foes smash into others and ignore the core's pull. */
  flung: number;
  /** Hit flash, seconds. */
  flash: number;
  /** Speed factor this step, from frost towers. */
  slow: number;
  /** Spitters: seconds to the next spit. */
  reload: number;
  dead: boolean;
}

export interface Tower {
  kind: TowerKind;
  level: number;
  cooldown: number;
  flash: number;
}

export interface Bolt {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

export interface Pulse {
  x: number;
  y: number;
  r: number;
  max: number;
}

export interface Paddle {
  /** Angle around the core, radians, y down. */
  a: number;
  /** Distance from the core. */
  r: number;
  level: number;
  /** Radial speed this step, so pushing outward adds to a deflection. */
  vr: number;
  /** Seconds left of an active strike, and until the next one. */
  strike: number;
  strikeCd: number;
  flash: number;
}

export interface Spawn {
  t: number;
  kind: FoeKind;
  a: number;
}

export interface RingState {
  w: number;
  h: number;
  cx: number;
  cy: number;
  mode: Mode;
  phase: Phase;
  /** Wave number, from 1. In the build phase, the wave about to come. */
  wave: number;
  /** Seconds left in the build phase; seconds into the wave during it. */
  timer: number;
  core: { hp: number; flash: number };
  paddle: Paddle;
  foes: Foe[];
  towers: (Tower | null)[];
  bolts: Bolt[];
  pulses: Pulse[];
  queue: Spawn[];
  shards: number;
  score: number;
  nextId: number;
  /** Foes taken out by one flung foe's chain, for the combo readout. */
  combo: number;
  comboTimer: number;
}

/** One step of player input. turn undefined lets the CPU fly the paddle. */
export interface RingControls {
  turn: number | undefined;
  push: number;
  strike: boolean;
  build: BuildOrder | null;
  /** Start the wave now instead of waiting out the build timer. */
  call: boolean;
  /** Mouse steering: fly toward this angle and radius. */
  target?: { a: number; r: number };
}

export type RingEvent =
  | 'deflect'
  | 'strike'
  | 'smash'
  | 'kill'
  | 'out'
  | 'core'
  | 'build'
  | 'upgrade'
  | 'deny'
  | 'bolt'
  | 'pulse'
  | 'spit'
  | 'wave'
  | 'cleared'
  | 'over'
  | 'won';

export const TAU = Math.PI * 2;

/** Wrap an angle difference into -PI..PI. */
export function angDiff(a: number, b: number): number {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export function slotAngle(i: number): number {
  return -Math.PI / 2 + (i * TAU) / SLOTS;
}

export function slotPos(s: RingState, i: number): { x: number; y: number } {
  const a = slotAngle(i);
  return { x: s.cx + Math.cos(a) * TOWER_R, y: s.cy + Math.sin(a) * TOWER_R };
}

/** The tower slot nearest the paddle's angle: where builds go. */
export function slotUnderPaddle(s: RingState): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < SLOTS; i++) {
    const d = Math.abs(angDiff(s.paddle.a, slotAngle(i)));
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return best;
}

export function towerRange(t: Tower): number {
  return t.kind === 'bolt' ? 12 + 3 * t.level : t.kind === 'pulse' ? 9 + 3 * t.level : 11 + 4 * t.level;
}

function towerReload(t: Tower): number {
  return t.kind === 'bolt' ? 2 - 0.4 * t.level : 4.4 - 0.8 * t.level;
}

/** Cost to build or upgrade at the slot under the paddle, or undefined if not possible. */
export function costOf(s: RingState, order: BuildOrder): number | undefined {
  if (order === 'widen') return WIDEN_COST[s.paddle.level];
  if (order === 'repair') return s.core.hp < CORE_HP ? REPAIR_COST : undefined;
  const t = s.towers[slotUnderPaddle(s)];
  if (!t) return TOWER_COST[order];
  if (t.kind !== order || t.level >= MAX_LEVEL) return undefined;
  return Math.round(TOWER_COST[order] * t.level * 1.5);
}

/**
 * Foes for a wave, with spawn times and angles. Waves grow in count and mix
 * in new kinds; some arrive as a cluster from one side, some all around.
 */
export function waveSpawns(n: number, random: Random): Spawn[] {
  const out: Spawn[] = [];
  const add = (kind: FoeKind, count: number, start: number, gap: number, side?: number) => {
    for (let i = 0; i < count; i++) {
      const a = side === undefined ? random.range(0, TAU) : side + random.range(-0.35, 0.35);
      out.push({ t: start + i * gap, kind, a });
    }
  };
  const gap = Math.max(0.45, 1.3 - n * 0.08);
  add('mite', 6 + n * 3, 0, gap);
  if (n >= 2) add('mite', 4 + n, 3, 0.25, random.range(0, TAU));
  if (n >= 3) add('dart', n - 1, 4, gap * 1.5);
  if (n >= 4) add('brute', Math.floor((n - 2) / 2), 6, 5);
  if (n >= 5) add('splitter', n - 3, 2, gap * 2);
  if (n >= 6) add('spitter', Math.floor((n - 4) / 2) + 1, 5, 4);
  if (n >= 8) add('brute', n - 7, 14, 2, random.range(0, TAU));
  return out.sort((p, q) => p.t - q.t);
}

export function newRingward(w: number, h: number, mode: Mode): RingState {
  const s: RingState = {
    w,
    h,
    cx: w / 2,
    cy: h / 2,
    mode,
    phase: 'build',
    wave: 1,
    timer: mode === 'attract' ? 1 : BUILD_TIME,
    core: { hp: CORE_HP, flash: 0 },
    paddle: { a: -Math.PI / 2, r: PADDLE_START, level: 0, vr: 0, strike: 0, strikeCd: 0, flash: 0 },
    foes: [],
    towers: Array.from({ length: SLOTS }, () => null),
    bolts: [],
    pulses: [],
    queue: [],
    shards: START_SHARDS,
    score: 0,
    nextId: 1,
    combo: 0,
    comboTimer: 0,
  };
  return s;
}

/** Where a foe coming in at angle a enters: just outside the screen edge on that bearing. */
export function edgePoint(s: RingState, a: number): { x: number; y: number } {
  const dx = Math.cos(a);
  const dy = Math.sin(a);
  const tx = dx === 0 ? Infinity : (s.w / 2 + 2) / Math.abs(dx);
  const ty = dy === 0 ? Infinity : (s.h / 2 + 2) / Math.abs(dy);
  const t = Math.min(tx, ty);
  return { x: s.cx + dx * t, y: s.cy + dy * t };
}

export function spawnFoe(s: RingState, kind: FoeKind, x: number, y: number): Foe {
  const spec = FOES[kind];
  const f: Foe = {
    id: s.nextId++,
    kind,
    x,
    y,
    vx: 0,
    vy: 0,
    r: spec.r,
    hp: spec.hp + (kind === 'brute' && s.wave >= 8 ? 2 : 0),
    mass: spec.mass,
    flung: 0,
    flash: 0,
    slow: 1,
    reload: 2,
    dead: false,
  };
  // Start already moving inward.
  const d = Math.hypot(s.cx - x, s.cy - y) || 1;
  f.vx = ((s.cx - x) / d) * spec.speed;
  f.vy = ((s.cy - y) / d) * spec.speed;
  s.foes.push(f);
  return f;
}

/** How far a spitter stops from the core to lob spit. */
const SPIT_RANGE = 30;

/**
 * The CPU pilot, used for attract mode, the landing tile and tests: it turns
 * toward the foe that will reach the paddle ring soonest, hovers near the
 * inner orbit, strikes when something is about to land, and buys towers.
 */
export function cpuControls(s: RingState): RingControls {
  const p = s.paddle;
  let best: Foe | undefined;
  let bestT = Infinity;
  for (const f of s.foes) {
    if (f.dead || f.flung > 0) continue;
    const dx = f.x - s.cx;
    const dy = f.y - s.cy;
    const r = Math.hypot(dx, dy);
    if (r < p.r - 1) continue; // already past
    const inward = -(f.vx * dx + f.vy * dy) / (r || 1);
    const t = (r - p.r) / Math.max(1, inward);
    // Account for the turn needed to get there.
    const turn = Math.abs(angDiff(Math.atan2(dy, dx), p.a)) / TURN_SPEED;
    const score = t + turn * 0.6;
    if (score < bestT) {
      bestT = score;
      best = f;
    }
  }
  let turn = 0;
  let strike = false;
  let push = p.r > PADDLE_START + 0.5 ? -1 : p.r < PADDLE_START - 0.5 ? 1 : 0;
  if (best) {
    const a = Math.atan2(best.y - s.cy, best.x - s.cx);
    const d = angDiff(a, p.a);
    if (Math.abs(d) > 0.04) turn = Math.sign(d);
    const r = Math.hypot(best.x - s.cx, best.y - s.cy);
    strike = r - p.r < 3 && Math.abs(d) < ARC[p.level]!;
    if (best.kind === 'spitter' && r > SPIT_RANGE - 4) push = 1;
  }
  let build: BuildOrder | null = null;
  const slot = slotUnderPaddle(s);
  const t = s.towers[slot];
  const want: TowerKind = slot % 4 === 0 ? 'frost' : slot % 2 === 0 ? 'pulse' : 'bolt';
  if (s.core.hp < CORE_HP - 6 && s.shards >= REPAIR_COST) build = 'repair';
  else if (!t && s.shards >= TOWER_COST[want] + 5) build = want;
  else if (t && t.level < MAX_LEVEL && s.shards >= TOWER_COST[t.kind] * t.level * 1.5 + 20) build = t.kind;
  else if (s.paddle.level < 2 && s.shards >= (WIDEN_COST[s.paddle.level] ?? Infinity) + 20 && s.wave >= 3) build = 'widen';
  return { turn, push, strike, build, call: s.mode === 'attract' };
}

function kill(s: RingState, f: Foe, events: RingEvent[], how: 'kill' | 'out', random: Random): void {
  if (f.dead) return;
  f.dead = true;
  const spec = FOES[f.kind];
  s.shards += spec.shards;
  s.score += spec.shards * 10 * (1 + Math.min(s.combo, 8));
  events.push(how);
  if (f.kind === 'splitter') {
    for (const side of [-1, 1]) {
      const m = spawnFoe(s, 'mite', f.x, f.y);
      const sp = Math.hypot(f.vx, f.vy) || 6;
      const a = Math.atan2(f.vy, f.vx) + side * 0.7;
      m.vx = Math.cos(a) * sp;
      m.vy = Math.sin(a) * sp;
      m.flung = f.flung > 0 ? 0.6 : 0;
      m.x += Math.cos(a) * 1.4;
      m.y += Math.sin(a) * 1.4;
    }
  }
  void random;
}

function hurt(s: RingState, f: Foe, dmg: number, events: RingEvent[], random: Random): void {
  f.hp -= dmg;
  f.flash = 0.15;
  if (f.hp <= 0) kill(s, f, events, 'kill', random);
}

/** Bounce a foe off the paddle. Returns true if it hit. */
function deflect(s: RingState, f: Foe, prevR: number, events: RingEvent[], random: Random): boolean {
  const p = s.paddle;
  const dx = f.x - s.cx;
  const dy = f.y - s.cy;
  const r = Math.hypot(dx, dy) || 1;
  // Only foes coming in from outside the arc.
  if (prevR < p.r - PADDLE_T || r > p.r + f.r + PADDLE_T) return false;
  if (r < p.r - f.r - PADDLE_T - 2) return false;
  const a = Math.atan2(dy, dx);
  const off = angDiff(a, p.a);
  const hw = ARC[p.level]! + f.r / p.r;
  if (Math.abs(off) > hw) return false;
  const nx = dx / r;
  const ny = dy / r;
  const vn = f.vx * nx + f.vy * ny;
  if (vn >= 0 && f.flung > 0) return false; // already leaving
  const striking = p.strike > 0;
  const speed = Math.max(Math.hypot(f.vx, f.vy) * 1.2, 30) * (striking ? 1.7 : 1) + Math.max(0, p.vr) * 0.8;
  const out = speed / Math.sqrt(f.mass);
  // Outward, bent sideways by where it hit the arc, like a pong paddle.
  const tx = -ny;
  const ty = nx;
  const bend = (off / ARC[p.level]!) * 0.65;
  f.vx = (nx + tx * bend) * out;
  f.vy = (ny + ty * bend) * out;
  const nr = p.r + f.r + PADDLE_T;
  f.x = s.cx + nx * nr;
  f.y = s.cy + ny * nr;
  f.flung = FLING_TIME;
  f.flash = 0.15;
  p.flash = 0.12;
  events.push(striking ? 'strike' : 'deflect');
  if (striking && f.kind !== 'spit') hurt(s, f, 1, events, random);
  return true;
}

export function stepRingward(s: RingState, c: RingControls, dt: number, random: Random): RingEvent[] {
  const events: RingEvent[] = [];
  if (s.phase === 'over' || s.phase === 'won') {
    s.core.flash = Math.max(0, s.core.flash - dt);
    return events;
  }
  const controls = c.turn === undefined ? { ...cpuControls(s), call: c.call } : c;
  const p = s.paddle;

  // Paddle: orbit and slide, or chase the mouse.
  let turn = controls.turn ?? 0;
  let push = controls.push;
  if (controls.target) {
    const d = angDiff(controls.target.a, p.a);
    turn = Math.abs(d) < TURN_SPEED * dt ? d / (TURN_SPEED * dt) : Math.sign(d);
    const dr = controls.target.r - p.r;
    push = Math.abs(dr) < RADIAL_SPEED * dt ? dr / (RADIAL_SPEED * dt) : Math.sign(dr);
  }
  p.a = (p.a + turn * TURN_SPEED * dt) % TAU;
  const r0 = p.r;
  p.r = Math.min(PADDLE_MAX, Math.max(PADDLE_MIN, p.r + push * RADIAL_SPEED * dt));
  p.vr = (p.r - r0) / dt;
  p.strike = Math.max(0, p.strike - dt);
  p.strikeCd = Math.max(0, p.strikeCd - dt);
  p.flash = Math.max(0, p.flash - dt);
  if (controls.strike && p.strikeCd <= 0) {
    p.strike = STRIKE_TIME;
    p.strikeCd = STRIKE_COOLDOWN;
  }

  // Building.
  if (controls.build) build(s, controls.build, events);

  // Waves.
  if (s.phase === 'build') {
    s.timer -= dt;
    if (s.timer <= 0 || controls.call) {
      s.phase = 'wave';
      s.timer = 0;
      s.queue = waveSpawns(s.wave, random);
      events.push('wave');
    }
  } else {
    s.timer += dt;
    while (s.queue.length && s.queue[0]!.t <= s.timer) {
      const sp = s.queue.shift()!;
      const e = edgePoint(s, sp.a);
      spawnFoe(s, sp.kind, e.x, e.y);
    }
  }

  // Frost.
  for (const f of s.foes) f.slow = 1;
  for (let i = 0; i < SLOTS; i++) {
    const t = s.towers[i];
    if (!t || t.kind !== 'frost') continue;
    const at = slotPos(s, i);
    const range = towerRange(t);
    for (const f of s.foes) if (Math.hypot(f.x - at.x, f.y - at.y) < range) f.slow = Math.min(f.slow, 0.55 - 0.08 * t.level);
  }

  // Foes move.
  for (const f of s.foes) {
    if (f.dead) continue;
    const spec = FOES[f.kind];
    f.flash = Math.max(0, f.flash - dt);
    const dx = s.cx - f.x;
    const dy = s.cy - f.y;
    const d = Math.hypot(dx, dy) || 1;
    if (f.flung > 0) {
      f.flung -= dt;
      const k = Math.exp(-DRAG * dt);
      f.vx *= k;
      f.vy *= k;
      if (Math.hypot(f.vx, f.vy) < spec.speed * 1.3) f.flung = 0;
    } else {
      // Steer toward the core; spitters hold at range and lob spit.
      let want = spec.speed * f.slow;
      if (f.kind === 'spitter' && d <= SPIT_RANGE) {
        want = 0;
        f.reload -= dt;
        if (f.reload <= 0) {
          f.reload = 3.2;
          const spit = spawnFoe(s, 'spit', f.x + (dx / d) * 1.5, f.y + (dy / d) * 1.5);
          spit.vx *= f.slow;
          spit.vy *= f.slow;
          events.push('spit');
        }
      }
      const tx = (dx / d) * want;
      const ty = (dy / d) * want;
      const k = Math.min(1, dt * 3);
      f.vx += (tx - f.vx) * k;
      f.vy += (ty - f.vy) * k;
    }
    const prevR = Math.hypot(f.x - s.cx, f.y - s.cy);
    f.x += f.vx * dt;
    f.y += f.vy * dt;
    deflect(s, f, prevR, events, random);
    // Off the edge while flung: gone for good.
    if (f.flung > 0 && (f.x < -4 || f.x > s.w + 4 || f.y < -4 || f.y > s.h + 4)) kill(s, f, events, 'out', random);
  }

  // Foe against foe. Flung foes smash; walkers just shoulder each other apart.
  const live = s.foes.filter((f) => !f.dead);
  for (let i = 0; i < live.length; i++) {
    const a = live[i]!;
    for (let j = i + 1; j < live.length; j++) {
      const b = live[j]!;
      if (a.dead || b.dead) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const min = a.r + b.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 0.01;
      const nx = dx / d;
      const ny = dy / d;
      const overlap = min - d;
      const total = a.mass + b.mass;
      a.x -= nx * overlap * (b.mass / total);
      a.y -= ny * overlap * (b.mass / total);
      b.x += nx * overlap * (a.mass / total);
      b.y += ny * overlap * (a.mass / total);
      const rel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (a.flung <= 0 && b.flung <= 0) continue;
      if (rel >= 0) continue;
      // Elastic exchange along the normal, so a flung mite knocks a crowd like billiards.
      const jImp = (-1.8 * rel) / (1 / a.mass + 1 / b.mass);
      a.vx -= (jImp / a.mass) * nx;
      a.vy -= (jImp / a.mass) * ny;
      b.vx += (jImp / b.mass) * nx;
      b.vy += (jImp / b.mass) * ny;
      if (-rel > 8) {
        events.push('smash');
        const chain = (a.flung > 0 ? 1 : 0) + (b.flung > 0 ? 1 : 0);
        s.combo += 1;
        s.comboTimer = 1.5;
        const struck = a.flung > 0 ? b : a;
        const striker = struck === a ? b : a;
        if (struck.flung <= 0) struck.flung = 1.2;
        hurt(s, struck, 1, events, random);
        // Heavy strikers survive; light ones break on impact unless it was a glancing touch.
        if (striker.mass <= struck.mass || chain === 2) hurt(s, striker, 1, events, random);
      }
    }
  }

  // Core.
  for (const f of s.foes) {
    if (f.dead) continue;
    if (Math.hypot(f.x - s.cx, f.y - s.cy) < CORE_R + f.r) {
      f.dead = true;
      s.core.hp -= FOES[f.kind].bite;
      s.core.flash = 0.4;
      events.push('core');
    }
  }
  s.core.flash = Math.max(0, s.core.flash - dt);

  // Towers.
  for (let i = 0; i < SLOTS; i++) {
    const t = s.towers[i];
    if (!t) continue;
    t.flash = Math.max(0, t.flash - dt);
    t.cooldown -= dt;
    if (t.kind === 'frost' || t.cooldown > 0) continue;
    const at = slotPos(s, i);
    const range = towerRange(t);
    if (t.kind === 'bolt') {
      let target: Foe | undefined;
      let best = range;
      for (const f of s.foes) {
        if (f.dead || f.flung > 0) continue;
        const d = Math.hypot(f.x - at.x, f.y - at.y);
        if (d < best) {
          best = d;
          target = f;
        }
      }
      if (target) {
        const lead = best / 60;
        const ax = target.x + target.vx * lead - at.x;
        const ay = target.y + target.vy * lead - at.y;
        const d = Math.hypot(ax, ay) || 1;
        s.bolts.push({ x: at.x, y: at.y, vx: (ax / d) * 60, vy: (ay / d) * 60, life: range / 60 + 0.1 });
        t.cooldown = towerReload(t);
        t.flash = 0.1;
        events.push('bolt');
      }
    } else {
      const near = s.foes.some((f) => !f.dead && f.flung <= 0 && Math.hypot(f.x - at.x, f.y - at.y) < range);
      if (near) {
        s.pulses.push({ x: at.x, y: at.y, r: 1, max: range });
        t.cooldown = towerReload(t);
        t.flash = 0.2;
        events.push('pulse');
      }
    }
  }

  // Bolts.
  for (const b of s.bolts) {
    b.life -= dt;
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    for (const f of s.foes) {
      if (f.dead || b.life <= 0) continue;
      if (Math.hypot(f.x - b.x, f.y - b.y) < f.r + 0.6) {
        b.life = 0;
        hurt(s, f, 1, events, random);
      }
    }
  }
  s.bolts = s.bolts.filter((b) => b.life > 0);

  // Pulses push foes out as the ring passes them.
  for (const pu of s.pulses) {
    const r0p = pu.r;
    pu.r += 30 * dt;
    for (const f of s.foes) {
      if (f.dead) continue;
      const dx = f.x - pu.x;
      const dy = f.y - pu.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < r0p || d >= pu.r) continue;
      // Push away from the core, not the tower, so nothing is shoved inward.
      const ox = f.x - s.cx;
      const oy = f.y - s.cy;
      const od = Math.hypot(ox, oy) || 1;
      const kick = 22 / Math.sqrt(f.mass);
      f.vx = (ox / od) * kick;
      f.vy = (oy / od) * kick;
      f.flung = Math.max(f.flung, 0.7);
    }
  }
  s.pulses = s.pulses.filter((pu) => pu.r < pu.max);

  s.foes = s.foes.filter((f) => !f.dead);
  s.comboTimer -= dt;
  if (s.comboTimer <= 0) s.combo = 0;

  if (s.core.hp <= 0) {
    s.core.hp = 0;
    s.phase = 'over';
    events.push('over');
  } else if (s.phase === 'wave' && s.queue.length === 0 && s.foes.length === 0) {
    events.push('cleared');
    if (s.wave >= WAVES && s.mode === 'play') {
      s.phase = 'won';
      events.push('won');
    } else {
      s.wave += 1;
      s.phase = 'build';
      s.timer = s.mode === 'attract' ? 2 : BUILD_TIME;
      s.shards += 5 + s.wave;
    }
  }
  return events;
}

/** Build, upgrade, widen or repair. Towers go on the slot under the paddle. */
export function build(s: RingState, order: BuildOrder, events: RingEvent[] = []): boolean {
  const cost = costOf(s, order);
  if (cost === undefined || cost > s.shards) {
    events.push('deny');
    return false;
  }
  s.shards -= cost;
  if (order === 'widen') {
    s.paddle.level += 1;
    events.push('upgrade');
  } else if (order === 'repair') {
    s.core.hp = Math.min(CORE_HP, s.core.hp + REPAIR_HP);
    events.push('upgrade');
  } else {
    const slot = slotUnderPaddle(s);
    const t = s.towers[slot];
    if (t) {
      t.level += 1;
      t.flash = 0.3;
      events.push('upgrade');
    } else {
      s.towers[slot] = { kind: order, level: 1, cooldown: 0.5, flash: 0.3 };
      events.push('build');
    }
  }
  return true;
}
