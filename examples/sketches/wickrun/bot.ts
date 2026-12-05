import { type ControllerInput, MovingPlatform, Patroller, PlatformerController, Tile } from '../../../src';
import { type Mite, stepWorld, type World } from './rules';

/**
 * Wickrun's autoplayer, for attract mode and for tests that prove each level
 * can be finished. It knows nothing about any level: it plans by trying a
 * few moves in a copy of the world and keeping the one that ends closest to
 * the exit, measured on a route map that is built once per level.
 */

const FAR = 1 << 28;

/**
 * Steps to the exit from every cell, through cells a runner could plausibly
 * reach: close above some floor (a jump's height), or anywhere when falling.
 */
export function routeField(w: World, rows: readonly string[]): Int32Array {
  const { map } = w;
  const W = map.w;
  const H = map.h;
  const idx = (x: number, y: number) => y * W + x;
  const open = (x: number, y: number) => {
    if (!map.inside(x, y)) return false;
    const t = map.get(x, y);
    return t !== Tile.Solid && t !== Tile.Hazard;
  };
  // Floors, and how high you can get from each.
  const lift = new Int8Array(W * H);
  const mark = (x: number, y: number, reach: number) => {
    if (map.inside(x, y) && open(x, y)) lift[idx(x, y)] = Math.max(lift[idx(x, y)]!, reach);
  };
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!open(x, y)) continue;
      const below = map.get(x, y + 1);
      const here = map.get(x, y);
      if (below === Tile.Solid || below === Tile.OneWay || here === Tile.SlopeUp || here === Tile.SlopeDown || below === Tile.SlopeUp || below === Tile.SlopeDown) mark(x, y, 5);
    }
  }
  for (const l of w.lifts) {
    for (let y = Math.floor(Math.min(l.y0, l.y1)); y <= Math.max(l.y0, l.y1); y++)
      for (let x = Math.floor(Math.min(l.x0, l.x1)); x < Math.max(l.x0, l.x1) + l.w; x++) mark(x, y - 1, 5);
  }
  for (const s of w.springs) mark(Math.floor(s.x), Math.floor(s.y), 12);
  void rows;
  // Near: within reach above a floor, a few columns either side.
  const near = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const r = lift[idx(x, y)]!;
      if (!r) continue;
      for (let dy = 0; dy <= r; dy++) {
        for (let dx = -3; dx <= 3; dx++) {
          const nx = x + dx;
          const ny = y - dy;
          if (open(nx, ny)) near[idx(nx, ny)] = 1;
        }
      }
    }
  }
  // Breadth-first from the exit over reversed moves.
  const dist = new Int32Array(W * H).fill(FAR);
  const queue: number[] = [];
  for (let y = Math.floor(w.exit.y); y < w.exit.y + w.exit.h; y++)
    for (let x = Math.floor(w.exit.x); x < w.exit.x + w.exit.w; x++)
      if (open(x, y)) {
        dist[idx(x, y)] = 0;
        queue.push(idx(x, y));
      }
  for (let q = 0; q < queue.length; q++) {
    const v = queue[q]!;
    const vx = v % W;
    const vy = (v - vx) / W;
    // Predecessors u with a move u -> v.
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const ux = vx + dx;
      const uy = vy + dy;
      if (!open(ux, uy)) continue;
      const u = idx(ux, uy);
      if (dist[u]! <= dist[v]! + 1) continue;
      const falling = vy === uy + 1; // u is above v: always possible
      if (!falling && !(near[u] && near[v])) continue;
      dist[u] = dist[v]! + 1;
      queue.push(u);
    }
  }
  return dist;
}

/** Steps to the exit from where the player stands. */
export function distanceAt(w: World, field: Int32Array): number {
  const p = w.player;
  const x = Math.floor(p.x + p.w / 2);
  const y = Math.floor(p.y + p.h - 0.05);
  if (!w.map.inside(x, y)) return FAR;
  return field[y * w.map.w + x]!;
}

/** A copy of the moving parts, sharing the map. */
export function cloneWorld(w: World): World {
  const lifts = w.lifts.map((l) => Object.assign(Object.create(MovingPlatform.prototype) as MovingPlatform, l));
  const lift = (p: unknown) => (p ? lifts[w.lifts.indexOf(p as MovingPlatform)] : undefined);
  const ctl = Object.assign(Object.create(PlatformerController.prototype) as PlatformerController, w.ctl);
  const mites = w.mites.map((m) => {
    const c = Object.assign(Object.create(Patroller.prototype) as Mite, m);
    (c as { body: typeof m.body }).body = { ...m.body, platform: lift(m.body.platform) };
    return c;
  });
  return {
    map: w.map,
    grace: w.grace,
    exit: w.exit,
    ctl,
    lifts,
    mites,
    springs: w.springs.map((s) => ({ ...s })),
    player: { ...w.player, platform: lift(w.player.platform) },
  };
}

interface Move {
  x: number;
  jump: boolean;
  down?: boolean;
}

const IDLE: Move = { x: 0, jump: false };
const MOVES: Move[] = [
  { x: 1, jump: false },
  { x: 1, jump: true },
  { x: -1, jump: false },
  { x: -1, jump: true },
  { x: 0, jump: false },
  { x: 0, jump: true },
  { x: 0, jump: true, down: true },
];
/** Steps of the first move, and of the follow-up: briefly (then let go) or to the end. */
const PLAN = 6;
const FOLLOW_STEPS = [12, 99];
/** Steps looked ahead, and steps carried out before planning again. */
const HORIZON = 40;
const REPLAN = 12;

type Plan = ControllerInput[];

/** Inputs for a move held for `first` steps, then `then` held for `steps`, then nothing. */
function makePlan(first: Move, then: Move, steps: number): Plan {
  const plan: Plan = [];
  for (let i = 0; i < HORIZON; i++) {
    const m = i < PLAN ? first : i < PLAN + steps ? then : IDLE;
    const press = (i === 0 && first.jump) || (i === PLAN && then.jump);
    plan.push({ x: m.x, jump: press, jumpHeld: true, down: m.down });
  }
  return plan;
}

const CANDIDATES: Plan[] = MOVES.flatMap((m) => MOVES.slice(0, 6).flatMap((f) => FOLLOW_STEPS.map((n) => makePlan(m, f, n))));

export class WickBot {
  private plan: Plan = [];
  private step = 0;
  /** Best distance seen, and seconds since it improved: for spotting a stuck bot. */
  best = FAR;
  stuck = 0;

  constructor(
    readonly field: Int32Array,
    private readonly dt = 1 / 60,
  ) {}

  /** Input for this step. Call once per step with the live world. */
  input(w: World): ControllerInput {
    if (this.step >= REPLAN || this.step >= this.plan.length) {
      this.plan = this.choose(w);
      this.step = 0;
    }
    const d = distanceAt(w, this.field);
    if (d < this.best) {
      this.best = d;
      this.stuck = 0;
    } else this.stuck += this.dt;
    return this.plan[this.step++]!;
  }

  /** Forget progress, after a respawn or a new level. */
  reset(): void {
    this.best = FAR;
    this.stuck = 0;
    this.plan = [];
    this.step = 0;
  }

  /**
   * The best plan from here. The rest of the current plan is always one of
   * the choices, so the bot never drops a plan for one that looks better
   * only because it looks less far ahead.
   */
  private choose(w: World): Plan {
    const rest = this.plan.slice(this.step);
    const idle = { x: 0, jump: false, jumpHeld: true };
    while (rest.length && rest.length < HORIZON) rest.push(idle);
    let best = rest.length ? rest : CANDIDATES[0]!;
    let bestScore = rest.length ? this.rollout(w, rest) + 0.5 : -Infinity;
    for (const plan of CANDIDATES) {
      const score = this.rollout(w, plan);
      if (score > bestScore) {
        bestScore = score;
        best = plan;
      }
    }
    return best;
  }

  private rollout(w: World, plan: Plan): number {
    const sim = cloneWorld(w);
    let minD = distanceAt(sim, this.field);
    // Average distance along the way (mid-air counts as where you left from),
    // so getting there sooner beats getting there later.
    let last = minD;
    let sum = 0;
    for (let i = 0; i < HORIZON; i++) {
      const out = stepWorld(sim, plan[i]!, this.dt);
      if (out === 'die') return -1e9 + i;
      if (out === 'exit') return 1e9 - i;
      const d = distanceAt(sim, this.field);
      if (d < minD) minD = d;
      if (d < FAR) last = d;
      sum += last;
    }
    const end = distanceAt(sim, this.field);
    return -end - 0.5 * minD - (0.5 * sum) / HORIZON + (sim.player.onGround ? 0.25 : 0);
  }
}
