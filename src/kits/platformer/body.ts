import type { Box } from '../../physics/collide';
import { Tile, type TileMap } from './tilemap';

/**
 * Kinematic bodies for platformers: boxes that move through a TileMap one
 * axis at a time and stop at what they hit. No forces, no mass: game code
 * (or PlatformerController) sets velocity, moveBody resolves it.
 *
 * Units are cells: x in columns, y in rows, y down. On a typical monospace
 * font a row is about twice as tall as a column is wide, so speeds and
 * gravity are tuned in those units.
 */

/** Something bodies can stand on and ride: a one-way top at y that moved (dx, dy) this step. */
export interface Platform extends Box {
  dx: number;
  dy: number;
}

export type GroundKind = 'tile' | 'ledge' | 'slope' | 'platform';

export interface Body extends Box {
  vx: number;
  vy: number;
  /** Standing on something after the last move. */
  onGround: boolean;
  /** What it stands on. */
  ground: GroundKind | undefined;
  /** The platform it rides, carried along each step. */
  platform: Platform | undefined;
  /** Seconds left of ignoring ledges and platforms, after dropping through one. */
  dropTimer: number;
  /** -1 or 1 when the last move hit a wall on that side, else 0. */
  hitWall: number;
  /** The last move bumped a ceiling. */
  hitCeiling: boolean;
  /** Ended a move inside solid tiles (pushed there by a platform). */
  crushed: boolean;
}

export function newBody(x: number, y: number, w: number, h: number): Body {
  return { x, y, w, h, vx: 0, vy: 0, onGround: false, ground: undefined, platform: undefined, dropTimer: 0, hitWall: 0, hitCeiling: false, crushed: false };
}

export interface MoveOptions {
  platforms?: readonly Platform[];
  /** Tallest bump a grounded body walks up without jumping, in rows. Default 0.75 (enough for ramp tops). */
  maxStep?: number;
  /** How far a grounded body sticks down to the floor, so it runs down ramps instead of flying off. Default 0.6. */
  snap?: number;
}

const EPS = 1e-6;
/** Largest move per sub-step, so nothing skips a whole tile. */
const MAX_SUBSTEP = 0.45;

export interface Support {
  y: number;
  kind: GroundKind;
  platform?: Platform;
}

/**
 * The highest floor under the body whose top lies in [from, to]: solid tile
 * tops, ledge tops (unless dropping), ramp floors under the body's middle and
 * platform tops. Ramps also count a little above `from`, so walking into a
 * ramp lifts you onto it.
 */
export function supportBelow(map: TileMap, b: Body, from: number, to: number, platforms: readonly Platform[] = []): Support | undefined {
  let best: Support | undefined;
  const take = (y: number, kind: GroundKind, platform?: Platform) => {
    if (!best || y < best.y) best = { y, kind, platform };
  };
  const dropping = b.dropTimer > 0;
  const x0 = Math.floor(b.x);
  const x1 = Math.floor(b.x + b.w - EPS);
  const cx = b.x + b.w / 2;
  const fcx = Math.floor(cx);
  // Ramps under the middle of the body.
  for (let r = Math.floor(from - 0.7); r <= Math.floor(to); r++) {
    const s = map.slopeFloor(fcx, r, cx);
    if (s !== undefined && s >= from - 0.7 && s <= to + EPS) take(s, 'slope');
  }
  // Tile tops.
  for (let r = Math.ceil(from - EPS); r <= Math.floor(to + EPS); r++) {
    for (let c = x0; c <= x1; c++) {
      const t = map.get(c, r);
      if (t === Tile.Solid) {
        // A solid tile under a ramp is the ramp's footing: the ramp decides.
        const above = map.get(c, r - 1);
        if ((above === Tile.SlopeUp || above === Tile.SlopeDown) && c !== fcx) continue;
        take(r, 'tile');
      } else if (t === Tile.OneWay && !dropping) take(r, 'ledge');
    }
  }
  if (!dropping) {
    for (const p of platforms) {
      if (b.x + b.w <= p.x + EPS || b.x >= p.x + p.w - EPS) continue;
      // Platforms that rose this step may have passed the feet: allow for their move.
      const slack = Math.max(0, -p.dy) + EPS;
      if (p.y >= from - slack && p.y <= to + Math.max(0, p.dy) + EPS) take(p.y, 'platform', p);
    }
  }
  return best;
}

function solidAt(map: TileMap, c: number, r: number): boolean {
  return map.get(c, r) === Tile.Solid;
}

function isRamp(t: Tile): boolean {
  return t === Tile.SlopeUp || t === Tile.SlopeDown;
}

/**
 * Does solid tile (c, r) block a box whose bottom is at `bottom`? Tiles
 * under a ramp tile (its footing) give a little: a body standing on a ramp
 * by its middle has a corner over the next footing, so feet may sink into
 * the top half of a footing without counting as a wall.
 */
function blocks(map: TileMap, c: number, r: number, bottom: number): boolean {
  if (map.get(c, r) !== Tile.Solid) return false;
  return !(isRamp(map.get(c, r - 1)) && bottom <= r + 0.5 + EPS);
}

/** True when the box overlaps a solid tile (allowing feet into ramp footings, as moveBody does). */
export function overlapsSolid(map: TileMap, b: Box): boolean {
  const x0 = Math.floor(b.x);
  const x1 = Math.floor(b.x + b.w - EPS);
  const y0 = Math.floor(b.y);
  const y1 = Math.floor(b.y + b.h - EPS);
  const bottom = b.y + b.h;
  for (let r = y0; r <= y1; r++) for (let c = x0; c <= x1; c++) if (blocks(map, c, r, bottom)) return true;
  return false;
}

function moveX(map: TileMap, b: Body, dx: number, grounded: boolean, maxStep: number): void {
  const nx = b.x + dx;
  const col = dx > 0 ? Math.floor(nx + b.w - EPS) : Math.floor(nx);
  const y0 = Math.floor(b.y);
  const y1 = Math.floor(b.y + b.h - EPS);
  let blockedTop = Infinity;
  let blockedRows = 0;
  const feet = b.y + b.h;
  for (let r = y0; r <= y1; r++) {
    if (blocks(map, col, r, feet)) {
      blockedRows++;
      blockedTop = Math.min(blockedTop, r);
    }
  }
  if (blockedRows === 0) {
    b.x = nx;
    return;
  }
  // Walk up a low bump (the lip at the top of a ramp) when only the feet are blocked.
  const bottom = b.y + b.h;
  const lift = bottom - blockedTop;
  if (grounded && blockedRows === 1 && blockedTop === y1 && lift > 0 && lift <= maxStep) {
    const lifted = { x: nx, y: blockedTop - b.h, w: b.w, h: b.h };
    if (!overlapsSolid(map, lifted)) {
      b.x = nx;
      b.y = lifted.y;
      return;
    }
  }
  b.x = dx > 0 ? col - b.w : col + 1;
  b.vx = 0;
  b.hitWall = dx > 0 ? 1 : -1;
}

function moveUp(map: TileMap, b: Body, dy: number): void {
  const ny = b.y + dy;
  const x0 = Math.floor(b.x);
  const x1 = Math.floor(b.x + b.w - EPS);
  for (let r = Math.ceil(b.y - EPS) - 1; r >= Math.floor(ny); r--) {
    for (let c = x0; c <= x1; c++) {
      if (solidAt(map, c, r)) {
        b.y = r + 1;
        b.vy = 0;
        b.hitCeiling = true;
        return;
      }
    }
  }
  b.y = ny;
}

/**
 * Move a body by its velocity for one step: ride its platform, then x, then
 * y, landing on floors, ledges, ramps and platforms, bumping ceilings,
 * walking up small lips and sticking to the floor on the way down ramps.
 */
export function moveBody(map: TileMap, b: Body, dt: number, options: MoveOptions = {}): void {
  const platforms = options.platforms ?? [];
  const maxStep = options.maxStep ?? 0.75;
  const snap = options.snap ?? 0.6;
  const wasGround = b.onGround;
  b.hitWall = 0;
  b.hitCeiling = false;
  b.crushed = false;
  if (b.dropTimer > 0) b.dropTimer = Math.max(0, b.dropTimer - dt);

  // Ride: the platform already moved this step; carry the body with it.
  const riding = wasGround && b.platform ? b.platform : undefined;
  if (riding) {
    b.x += riding.dx;
    b.y = riding.y - b.h;
  }

  // Horizontal, in sub-steps.
  let dx = b.vx * dt;
  while (Math.abs(dx) > EPS && b.hitWall === 0) {
    const part = Math.max(-MAX_SUBSTEP, Math.min(MAX_SUBSTEP, dx));
    moveX(map, b, part, wasGround, maxStep);
    dx -= part;
  }

  // Vertical.
  b.onGround = false;
  b.ground = undefined;
  b.platform = undefined;
  let dy = b.vy * dt;
  if (dy < 0) {
    while (dy < -EPS && !b.hitCeiling) {
      const part = Math.max(-MAX_SUBSTEP, dy);
      moveUp(map, b, part);
      dy -= part;
    }
  } else {
    let landed: Support | undefined;
    while (!landed) {
      const part = Math.min(MAX_SUBSTEP, dy);
      const bottom = b.y + b.h;
      landed = supportBelow(map, b, bottom, bottom + part, platforms);
      if (landed) break;
      b.y += part;
      dy -= part;
      if (dy <= EPS) break;
    }
    // Stick to the floor while walking down ramps and off small steps.
    if (!landed && wasGround && b.vy >= 0) {
      const bottom = b.y + b.h;
      landed = supportBelow(map, b, bottom, bottom + snap, platforms);
    }
    if (landed) {
      b.y = landed.y - b.h;
      b.vy = 0;
      b.onGround = true;
      b.ground = landed.kind;
      b.platform = landed.platform;
    }
  }
  b.crushed = overlapsSolid(map, b);
}

/** Is there floor just past the body's leading foot? For enemies that turn at ledges. */
export function floorAhead(map: TileMap, b: Body, dir: number, platforms: readonly Platform[] = []): boolean {
  const probe: Body = { ...b, x: dir > 0 ? b.x + b.w + 0.05 : b.x - 0.15, w: 0.1 };
  const bottom = b.y + b.h;
  return supportBelow(map, probe, bottom - 0.3, bottom + 0.6, platforms) !== undefined;
}
