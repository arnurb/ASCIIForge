import {
  type BodyOptions,
  colliders,
  collideBodies,
  mergeCells,
  type Projection,
  project,
  QuarterView,
  type RigidBody,
  type RigidJoint,
  RigidWorld,
  VoxelGrid,
} from '../../../src';

/**
 * Turnstone rules: a marble in a block world that you only ever see flat,
 * from one of four sides. Seen flat, blocks at different depths that line up
 * on screen join, so turning the world opens paths that do not exist in 3D.
 *
 * Physics runs in 2D in the current view, against the world collapsed along
 * its depth. Machine parts (dominoes, crates, weights, seesaws) are set in one
 * plane: they move only while you look at that plane face on (from the front
 * or the back, mirrored), and stand frozen in time while you look from the
 * side. The marble belongs to every plane: when it rests on something it
 * takes that thing's depth, so it lives where it stands.
 *
 * Units: one voxel is 1. In a view, u runs across the screen and py runs
 * down from the top of the world (py = h - y), which is what RigidWorld uses.
 */

export const enum Kind {
  Empty = 0,
  Stone = 1,
  Sand = 2,
  Moss = 3,
  Brick = 4,
  /** Appears when its group's plate is pressed. */
  Bridge = 5,
  /** Vanishes when its group's plate is pressed. */
  Gate = 6,
  Wood = 7,
}

export type Axis = 'x' | 'z';

/** A sloped plank set in one plane: from (a0, y0) to (a1, y1) along the axis, in the layer `at` of the other axis. */
export interface Ramp {
  axis: Axis;
  at: number;
  a0: number;
  y0: number;
  a1: number;
  y1: number;
}

export type PropKind = 'domino' | 'crate' | 'weight' | 'seesaw';

/** A machine part: centre at `a` along the axis, height `y` (up), in layer `at` of the other axis. */
export interface PropDef {
  kind: PropKind;
  axis: Axis;
  at: number;
  a: number;
  y: number;
  /** Seesaw plank length. */
  len?: number;
  /** Starting tilt in radians, as seen from the axis's own front (view 0 for x, view 1 for z). */
  angle?: number;
}

/** A pressure plate on top of the voxel below (x, y - 1, z); pressing it opens its group. */
export interface PlateDef {
  x: number;
  y: number;
  z: number;
  group: string;
}

/** A set of voxels a plate changes: bridges appear, gates vanish. */
export interface GroupDef {
  id: string;
  boxes: [number, number, number, number, number, number][];
  kind: Kind.Bridge | Kind.Gate;
}

export interface LevelDef {
  name: string;
  /** One vague line shown while playing: a nudge, never the answer. */
  motto: string;
  /** Progressive hints, revealed one at a time on request; the last nearly gives the answer. */
  hints: string[];
  size: [number, number, number];
  build: (g: VoxelGrid) => void;
  ramps?: Ramp[];
  props?: PropDef[];
  plates?: PlateDef[];
  groups?: GroupDef[];
  /** Marble start: centre of this voxel cell. */
  start: [number, number, number];
  /** Where the marble must reach. */
  beacon: [number, number, number];
  view?: number;
  /** A proven solution: R<steps>, L<steps>, W<steps>, > (turn right), < (turn left). */
  solution: string;
}

export const MARBLE_R = 0.34;
export const TURN_TIME = 0.5;
const GRAVITY = 22;
const ROLL_ACCEL = 16;
const AIR_ACCEL = 5;
const MAX_ROLL = 5.2;

/** Canonical pose of a plane-locked prop: along its axis (world coordinate), py down, angle as seen from its front. */
export interface PropState {
  def: PropDef;
  a: number;
  py: number;
  angle: number;
  va: number;
  vy: number;
  w: number;
  body?: RigidBody;
  /** Seesaw fulcrum. */
  pivot?: RigidBody;
  joint?: RigidJoint;
  /** True while the view is side-on to this prop's plane: time stands still for it. */
  frozen: boolean;
}

export interface Plate extends PlateDef {
  pressed: boolean;
}

export interface Turning {
  from: number;
  dir: 1 | -1;
  t: number;
  /** The turn would push the marble into stone: swing a little and come back. */
  blocked: boolean;
}

export type TEvent = 'turn' | 'blocked' | 'press' | 'land' | 'knock' | 'win' | 'fell';

export interface TState {
  level: LevelDef;
  grid: VoxelGrid;
  view: QuarterView;
  proj: Projection;
  world: RigidWorld;
  statics: RigidBody[];
  /** What each static body is, for the marble to take its depth. */
  staticDepth: Map<number, number | 'proj'>;
  marble: RigidBody;
  /** Marble depth in the current view (continuous). */
  depth: number;
  grounded: boolean;
  props: PropState[];
  plates: Plate[];
  opened: Set<string>;
  turning: Turning | undefined;
  won: boolean;
  fell: boolean;
  time: number;
  /** Seconds since each group opened, for the build-up animation. */
  openedAt: Map<string, number>;
}

export const propSize = (p: PropDef): { hw: number; hh: number; r?: number } => {
  switch (p.kind) {
    case 'domino':
      return { hw: 0.13, hh: 0.72 };
    case 'crate':
      return { hw: 0.42, hh: 0.42 };
    case 'weight':
      return { hw: 0.4, hh: 0.4, r: 0.4 };
    default:
      return { hw: (p.len ?? 4) / 2, hh: 0.12 };
  }
};

/** Half thickness of a prop across its plane, for drawing and for its frozen silhouette. */
export const PROP_DEPTH = 0.36;

export function newGame(level: LevelDef): TState {
  const [w, h, d] = level.size;
  const grid = new VoxelGrid(w, h, d);
  level.build(grid);
  const view = new QuarterView(w, d, level.view ?? 0);
  const [sx, sy, sz] = level.start;
  const sv = view.toView(sx + 0.5, sz + 0.5);
  const s: TState = {
    level,
    grid,
    view,
    proj: project(grid, view),
    world: new RigidWorld({ gravity: GRAVITY, iterations: 12 }),
    statics: [],
    staticDepth: new Map(),
    marble: undefined as unknown as RigidBody,
    depth: sv.depth,
    grounded: false,
    props: (level.props ?? []).map((def) => ({ def, a: def.a, py: h - def.y, angle: def.angle ?? 0, va: 0, vy: 0, w: 0, frozen: false })),
    plates: (level.plates ?? []).map((p) => ({ ...p, pressed: false })),
    opened: new Set(),
    turning: undefined,
    won: false,
    fell: false,
    time: 0,
    openedAt: new Map(),
  };
  applyGroups(s);
  const m = { u: sv.u, py: h - sy - 0.5, vu: 0, vy: 0, spin: 0 };
  buildWorld(s, view, m);
  return s;
}

/** Bridges of opened groups appear; gates of opened groups vanish. */
function applyGroups(s: TState): void {
  for (const g of s.level.groups ?? []) {
    const open = s.opened.has(g.id);
    const kind = g.kind === Kind.Bridge ? (open ? Kind.Bridge : Kind.Empty) : open ? Kind.Empty : Kind.Gate;
    for (const b of g.boxes) s.grid.fill(b[0], b[1], b[2], b[3], b[4], b[5], kind);
  }
}

const isPropActive = (p: PropDef, view: QuarterView) => p.axis === view.axis;
/** Does this view see the prop's plane from behind (mirrored)? */
const mirrored = (view: QuarterView) => view.turn >= 2;
const axisSize = (s: TState, axis: Axis) => (axis === 'x' ? s.grid.w : s.grid.d);

/** Where a prop's layer sits across the screen in a side view. */
function propU(s: TState, view: QuarterView, p: PropState): number {
  const pos = p.def.axis === 'x' ? view.toView(p.a, p.def.at + 0.5) : view.toView(p.def.at + 0.5, p.a);
  return pos.u;
}

/** Depth of a prop's layer in a view. */
function propDepth(view: QuarterView, p: PropState): number {
  const pos = p.def.axis === 'x' ? view.toView(p.a, p.def.at + 0.5) : view.toView(p.def.at + 0.5, p.a);
  return pos.depth;
}

/** Static boxes for a ramp in a view: a tilted plank face on, an upright slab from the side. */
function rampBody(s: TState, view: QuarterView, r: Ramp): BodyOptions {
  const h = s.grid.h;
  const t = 0.3;
  if (r.axis === view.axis) {
    const flip = mirrored(view);
    const size = axisSize(s, r.axis);
    const u0 = flip ? size - r.a0 : r.a0;
    const u1 = flip ? size - r.a1 : r.a1;
    const p0 = { x: u0, y: h - r.y0 };
    const p1 = { x: u1, y: h - r.y1 };
    const len = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const angle = Math.atan2(p1.y - p0.y, p1.x - p0.x);
    // The top surface passes through the end points; the plank hangs below it.
    const nx = -Math.sin(angle);
    const ny = Math.cos(angle);
    const sign = ny > 0 ? 1 : -1;
    return {
      x: (p0.x + p1.x) / 2 + nx * sign * (t / 2),
      y: (p0.y + p1.y) / 2 + ny * sign * (t / 2),
      angle,
      shape: { kind: 'box', hw: len / 2 + 0.02, hh: t / 2 },
      density: 0,
      friction: 0.7,
      restitution: 0.05,
      tag: 'ramp',
    };
  }
  const pos = r.axis === 'x' ? view.toView((r.a0 + r.a1) / 2, r.at + 0.5) : view.toView(r.at + 0.5, (r.a0 + r.a1) / 2);
  const top = Math.max(r.y0, r.y1);
  const bottom = Math.min(r.y0, r.y1) - t;
  return { x: pos.u, y: h - (top + bottom) / 2, shape: { kind: 'box', hw: 0.5, hh: (top - bottom) / 2 }, density: 0, friction: 0.7, tag: 'ramp' };
}

function rampDepth(view: QuarterView, r: Ramp): number {
  const pos = r.axis === 'x' ? view.toView((r.a0 + r.a1) / 2, r.at + 0.5) : view.toView(r.at + 0.5, (r.a0 + r.a1) / 2);
  return pos.depth;
}

interface MarblePose {
  u: number;
  py: number;
  vu: number;
  vy: number;
  spin: number;
}

/** Build the static world for the current grid and view. */
function addStatics(s: TState, world: RigidWorld, view: QuarterView): { statics: RigidBody[]; depth: Map<number, number | 'proj'> } {
  const proj = project(s.grid, view);
  s.proj = proj;
  const statics: RigidBody[] = [];
  const depth = new Map<number, number | 'proj'>();
  for (const o of colliders(mergeCells(proj), proj.rows)) {
    const b = world.add({ ...o, tag: 'stone' });
    statics.push(b);
    depth.set(b.id, 'proj');
  }
  for (const r of s.level.ramps ?? []) {
    const b = world.add(rampBody(s, view, r));
    statics.push(b);
    depth.set(b.id, rampDepth(view, r));
  }
  return { statics, depth };
}

/** Make the RigidWorld for a view: statics, the marble, and every prop (moving or frozen). */
function buildWorld(s: TState, view: QuarterView, m: MarblePose): void {
  const world = new RigidWorld({ gravity: GRAVITY, iterations: 12 });
  world.bounceSpeed = 4;
  const { statics, depth } = addStatics(s, world, view);
  s.view = view;
  s.world = world;
  s.statics = statics;
  s.staticDepth = depth;
  s.marble = world.add({ x: m.u, y: m.py, vx: m.vu, vy: m.vy, spin: m.spin, shape: { kind: 'circle', r: MARBLE_R }, density: 1.4, friction: 0.9, restitution: 0.12, tag: 'marble' });
  const h = s.grid.h;
  for (const p of s.props) {
    p.body = undefined;
    p.pivot = undefined;
    p.joint = undefined;
    const size = propSize(p.def);
    const active = isPropActive(p.def, view);
    p.frozen = !active;
    if (active) {
      const flip = mirrored(view);
      const u = flip ? axisSize(s, p.def.axis) - p.a : p.a;
      const k = flip ? -1 : 1;
      const shape = size.r !== undefined ? { kind: 'circle' as const, r: size.r } : { kind: 'box' as const, hw: size.hw, hh: size.hh };
      const density = p.def.kind === 'weight' ? 3 : p.def.kind === 'seesaw' ? 0.7 : p.def.kind === 'crate' ? 0.8 : 1;
      p.body = world.add({ x: u, y: p.py, angle: p.angle * k, vx: p.va * k, vy: p.vy, spin: p.w * k, shape, density, friction: 0.6, restitution: 0.05, tag: p.def.kind });
      depth.set(p.body.id, propDepth(view, p));
      if (p.def.kind === 'seesaw') {
        const pivotU = flip ? axisSize(s, p.def.axis) - p.def.a : p.def.a;
        const py = h - p.def.y;
        p.pivot = world.add({ x: pivotU, y: py + 0.35, shape: { kind: 'box', hw: 0.12, hh: 0.22 }, density: 0, tag: 'fulcrum' });
        depth.set(p.pivot.id, propDepth(view, p));
        p.joint = world.join(p.body, p.pivot, pivotU, py);
      }
    } else {
      // Side on: the prop stands still, a slab as thick as its plane and as tall as it is now.
      const c = Math.cos(p.angle);
      const sn = Math.sin(p.angle);
      const hh = size.r !== undefined ? size.r : Math.abs(size.hw * sn) + Math.abs(size.hh * c);
      p.body = world.add({ x: propU(s, view, p), y: p.py, shape: { kind: 'box', hw: PROP_DEPTH, hh }, density: 0, friction: 0.6, tag: `frozen-${p.def.kind}` });
      depth.set(p.body.id, propDepth(view, p));
    }
  }
}

/** Read the moving props back into their canonical poses. */
function readProps(s: TState): void {
  const flip = mirrored(s.view);
  const k = flip ? -1 : 1;
  for (const p of s.props) {
    if (p.frozen || !p.body) continue;
    const b = p.body;
    p.a = flip ? axisSize(s, p.def.axis) - b.x : b.x;
    p.py = b.y;
    p.angle = b.angle * k;
    p.va = b.vx * k;
    p.vy = b.vy;
    p.w = b.w * k;
  }
}

/** The marble's pose in another view: it keeps its place in 3D; speed across the old screen turns into depth and is lost. */
function marbleIn(s: TState, view: QuarterView): MarblePose {
  const m = s.marble;
  const world = s.view.toWorld(m.x, s.depth);
  const pos = view.toView(world.x, world.z);
  const half = (view.turn - s.view.turn + 4) % 4 === 2;
  return { u: pos.u, py: m.y, vu: half ? -m.vx : 0, vy: m.vy, spin: half ? -m.w : 0 };
}

/** Would the marble be inside stone in this world? */
function marbleStuck(s: TState): boolean {
  for (const b of s.world.bodies) {
    if (b === s.marble || !b.isStatic) continue;
    const c = collideBodies(s.marble, b);
    if (c && c.points.some((p) => p.pen > 0.08)) return true;
  }
  return false;
}

export function startTurn(s: TState, dir: 1 | -1): TEvent[] {
  if (s.turning || s.won || s.fell) return [];
  readProps(s);
  const from = s.view;
  const to = from.turned(dir);
  const pose = marbleIn(s, to);
  const keep = { world: s.world, statics: s.statics, depth: s.staticDepth, marble: s.marble, proj: s.proj, props: s.props.map((p) => ({ body: p.body, pivot: p.pivot, joint: p.joint, frozen: p.frozen })) };
  const oldDepth = s.depth;
  s.depth = view2depth(s, to, pose);
  buildWorld(s, to, pose);
  const blocked = marbleStuck(s);
  // Put the old view back; the turn commits when the swing ends.
  s.view = from;
  s.world = keep.world;
  s.statics = keep.statics;
  s.staticDepth = keep.depth;
  s.marble = keep.marble;
  s.proj = keep.proj;
  s.depth = oldDepth;
  s.props.forEach((p, i) => Object.assign(p, keep.props[i]));
  s.turning = { from: from.turn, dir, t: 0, blocked };
  return [blocked ? 'blocked' : 'turn'];
}

function view2depth(s: TState, to: QuarterView, _pose: MarblePose): number {
  const world = s.view.toWorld(s.marble.x, s.depth);
  return to.toView(world.x, world.z).depth;
}

function finishTurn(s: TState): void {
  const t = s.turning!;
  s.turning = undefined;
  if (t.blocked) return;
  const to = s.view.turned(t.dir);
  const pose = marbleIn(s, to);
  s.depth = view2depth(s, to, pose);
  buildWorld(s, to, pose);
}

/** Rebuild the statics after a group opened, keeping every moving body. */
function rebuildStatics(s: TState): void {
  for (const b of s.statics) s.world.remove(b);
  for (const id of [...s.staticDepth.keys()]) if (s.statics.some((b) => b.id === id)) s.staticDepth.delete(id);
  const { statics, depth } = addStatics(s, s.world, s.view);
  s.statics = statics;
  for (const [k, v] of depth) s.staticDepth.set(k, v);
  s.world.wakeAll();
}

export interface TInput {
  /** -1 roll left, 1 roll right. */
  roll: number;
  /** -1 or 1 to start a turn this step. */
  turn: number;
}

/** Projection cell (column, row from the bottom) for a point in view units. */
const cellOf = (s: TState, u: number, py: number) => ({ i: Math.floor(u), j: Math.floor(s.grid.h - py) });

/** Where a plate or the beacon shows in the current view: its cell's column. */
export function cellU(s: TState, x: number, z: number): number {
  return Math.floor(s.view.toView(x + 0.5, z + 0.5).u);
}

export function stepGame(s: TState, input: TInput, dt: number): TEvent[] {
  const ev: TEvent[] = [];
  s.time += dt;
  if (s.won || s.fell) return ev;
  if (s.turning) {
    s.turning.t += dt / (s.turning.blocked ? TURN_TIME * 0.6 : TURN_TIME);
    if (s.turning.t >= 1) finishTurn(s);
    return ev;
  }
  if (input.turn) return startTurn(s, input.turn > 0 ? 1 : -1);

  const m = s.marble;
  // Rolling: push the marble along the ground, a little in the air.
  if (input.roll) {
    const acc = (s.grounded ? ROLL_ACCEL : AIR_ACCEL) * input.roll;
    if (Math.sign(m.vx) !== Math.sign(acc) || Math.abs(m.vx) < MAX_ROLL) m.vx += acc * dt;
    if (s.grounded) m.w += (acc / MARBLE_R) * dt * 0.5;
    m.wake();
  }
  const fastBefore = s.props.map((p) => (p.body ? Math.hypot(p.body.vx, p.body.vy) : 0));
  const wasGrounded = s.grounded;
  const vyBefore = m.vy;
  s.world.step(dt);
  readProps(s);

  // Grounding: the marble stands on something below it, and takes its depth.
  s.grounded = false;
  for (const c of s.world.contacts) {
    const other = c.a === m ? c.b : c.b === m ? c.a : undefined;
    if (!other) continue;
    const ny = c.a === m ? c.ny : -c.ny;
    if (ny < 0.5 || !c.points.some((p) => p.pen > -0.06)) continue;
    s.grounded = true;
    const tag = s.staticDepth.get(other.id);
    if (tag === 'proj') {
      const pt = c.points[0]!;
      const { i, j } = cellOf(s, pt.x, pt.y + 0.05);
      const k = s.proj.depth[j * s.proj.cols + i];
      if (k !== undefined && k >= 0) s.depth = k + 0.5;
    } else if (tag !== undefined) s.depth = tag;
  }
  if (s.grounded && !wasGrounded && vyBefore > 4) ev.push('land');
  s.props.forEach((p, i) => {
    if (p.body && !p.frozen && Math.hypot(p.body.vx, p.body.vy) > 1.5 && fastBefore[i]! <= 1.5) ev.push('knock');
  });

  // Plates: anything moving (or resting) on top presses them, for good.
  for (const pl of s.plates) {
    if (pl.pressed) continue;
    const u = cellU(s, pl.x, pl.z);
    const top = s.grid.h - pl.y; // py of the plate surface
    const on = (b: RigidBody) => b.x > u - 0.15 && b.x < u + 1.15 && b.y > top - 1.05 && b.y < top + 0.1;
    const bodies = [m, ...s.props.filter((p) => !p.frozen && p.body).map((p) => p.body!)];
    if (bodies.some(on)) {
      pl.pressed = true;
      ev.push('press');
      if (!s.opened.has(pl.group)) {
        s.opened.add(pl.group);
        s.openedAt.set(pl.group, s.time);
        applyGroups(s);
        rebuildStatics(s);
      }
    }
  }

  // The beacon: reach its cell in whatever view lines it up.
  const [bx, by, bz] = s.level.beacon;
  const bu = cellU(s, bx, bz) + 0.5;
  const bpy = s.grid.h - by - 0.5;
  if (Math.abs(m.x - bu) < 0.75 && Math.abs(m.y - bpy) < 0.75) {
    s.won = true;
    ev.push('win');
  }
  if (m.y > s.grid.h + 4 || m.x < -6 || m.x > s.view.width + 6) {
    s.fell = true;
    ev.push('fell');
  }
  return ev;
}

/** Parse a solution script into per-step inputs. Turns are followed by waiting out the swing. */
export function* solutionInputs(script: string, dt = 1 / 60): Generator<TInput> {
  for (const tok of script.trim().split(/\s+/)) {
    if (!tok) continue;
    if (tok === '>' || tok === '<') {
      yield { roll: 0, turn: tok === '>' ? 1 : -1 };
      const n = Math.ceil(TURN_TIME / dt) + 1;
      for (let i = 0; i < n; i++) yield { roll: 0, turn: 0 };
      continue;
    }
    const n = Number(tok.slice(1));
    const roll = tok[0] === 'R' ? 1 : tok[0] === 'L' ? -1 : 0;
    for (let i = 0; i < n; i++) yield { roll, turn: 0 };
  }
}

/** Play a level's solution headless. Returns the state when it is won or the script (plus a grace period) runs out. */
export function playSolution(level: LevelDef, script = level.solution, grace = 240): TState {
  const s = newGame(level);
  const dt = 1 / 60;
  for (const inp of solutionInputs(script, dt)) {
    stepGame(s, inp, dt);
    if (s.won || s.fell) return s;
  }
  for (let i = 0; i < grace && !s.won && !s.fell; i++) stepGame(s, { roll: 0, turn: 0 }, dt);
  return s;
}
