import { type Box, overlaps } from '../../physics/collide';
import { type Body, floorAhead, type MoveOptions, moveBody, newBody, type Platform } from './body';
import { Tile, type TileMap } from './tilemap';

/**
 * Ready-made platformer pieces: moving platforms, patrolling enemies, the
 * stomp test, pickups and checkpoints. Each is small and plain so a game can
 * copy one and change it rather than configure it.
 */

export interface MovingPlatformOptions {
  /** Speed along the path, cells per second. Default 5. */
  speed?: number;
  /** Seconds to wait at each end. Default 0.6. */
  wait?: number;
  /** Start part-way along the path, 0..1. Default 0. */
  phase?: number;
}

/**
 * A one-way platform that shuttles between two points. Bodies standing on it
 * ride along (moveBody reads dx and dy). Step platforms before bodies.
 */
export class MovingPlatform implements Platform {
  x: number;
  y: number;
  dx = 0;
  dy = 0;
  readonly h = 1;
  private t: number;
  private dir = 1;
  private hold = 0;
  private readonly length: number;
  readonly speed: number;
  readonly wait: number;

  constructor(
    readonly w: number,
    readonly x0: number,
    readonly y0: number,
    readonly x1: number,
    readonly y1: number,
    options: MovingPlatformOptions = {},
  ) {
    this.speed = options.speed ?? 5;
    this.wait = options.wait ?? 0.6;
    this.length = Math.hypot(x1 - x0, y1 - y0) || 1;
    this.t = options.phase ?? 0;
    this.x = x0 + (x1 - x0) * this.t;
    this.y = y0 + (y1 - y0) * this.t;
  }

  step(dt: number): void {
    const px = this.x;
    const py = this.y;
    if (this.hold > 0) this.hold -= dt;
    else {
      this.t += (this.dir * this.speed * dt) / this.length;
      if (this.t >= 1 || this.t <= 0) {
        this.t = Math.max(0, Math.min(1, this.t));
        this.dir = -this.dir;
        this.hold = this.wait;
      }
    }
    this.x = this.x0 + (this.x1 - this.x0) * this.t;
    this.y = this.y0 + (this.y1 - this.y0) * this.t;
    this.dx = this.x - px;
    this.dy = this.y - py;
  }

  /**
   * A platform along a run of `len` cells starting at (x, y), travelling
   * along +x or +y until it meets a solid tile or a stop character, then back.
   */
  static alongRail(map: TileMap, x: number, y: number, len: number, axis: 'x' | 'y', options: MovingPlatformOptions & { stops?: (tx: number, ty: number) => boolean } = {}): MovingPlatform {
    const stop = (tx: number, ty: number) => map.get(tx, ty) === Tile.Solid || (options.stops?.(tx, ty) ?? false) || !map.inside(tx, ty);
    if (axis === 'x') {
      let x0 = x;
      while (!stop(x0 - 1, y)) x0--;
      let x1 = x;
      while (!stop(x1 + len, y)) x1++;
      return new MovingPlatform(len, x0, y, x1, y, { ...options, phase: options.phase ?? (x1 > x0 ? (x - x0) / (x1 - x0) : 0) });
    }
    let y0 = y;
    const free = (ty: number) => {
      for (let i = 0; i < len; i++) if (stop(x + i, ty)) return false;
      return true;
    };
    while (free(y0 - 1)) y0--;
    let y1 = y;
    while (free(y1 + 1)) y1++;
    return new MovingPlatform(len, x, y0, x, y1, { ...options, phase: options.phase ?? (y1 > y0 ? (y - y0) / (y1 - y0) : 0) });
  }
}

export interface PatrollerOptions {
  speed?: number;
  /** Turn around at the edge of a floor instead of walking off. Default true. */
  turnAtLedges?: boolean;
  gravity?: number;
  /** Start direction. Default -1 (left). */
  dir?: number;
}

/** A walker that goes back and forth: turns at walls, and at ledges unless told not to. */
export class Patroller {
  readonly body: Body;
  dir: number;
  speed: number;
  turnAtLedges: boolean;
  gravity: number;
  alive = true;
  /** Seconds walked, for animation. */
  walk = 0;

  constructor(x: number, y: number, w: number, h: number, options: PatrollerOptions = {}) {
    this.body = newBody(x, y, w, h);
    this.dir = options.dir ?? -1;
    this.speed = options.speed ?? 3;
    this.turnAtLedges = options.turnAtLedges ?? true;
    this.gravity = options.gravity ?? 70;
  }

  step(map: TileMap, dt: number, options: MoveOptions = {}): void {
    const b = this.body;
    if (this.turnAtLedges && b.onGround && !floorAhead(map, b, this.dir, options.platforms)) this.dir = -this.dir;
    b.vx = this.dir * this.speed;
    b.vy = Math.min(40, b.vy + this.gravity * dt);
    moveBody(map, b, dt, options);
    if (b.hitWall) this.dir = -b.hitWall;
    this.walk += dt;
  }
}

/**
 * How a falling player meets an enemy: 'stomp' when coming down on its top
 * half, 'hit' for any other touch, undefined when apart. `prevBottom` is
 * the player's bottom edge before this step.
 */
export function stomp(player: Body, prevBottom: number, enemy: Box): 'stomp' | 'hit' | undefined {
  if (!overlaps(player, enemy)) return undefined;
  return player.vy >= 0 && prevBottom <= enemy.y + enemy.h * 0.5 + 0.05 ? 'stomp' : 'hit';
}

/** Things to collect: returns the ones the box touches this step and marks them taken. */
export function collect<T extends Box & { taken: boolean }>(box: Box, items: readonly T[]): T[] {
  const got: T[] = [];
  for (const it of items) {
    if (!it.taken && overlaps(box, it)) {
      it.taken = true;
      got.push(it);
    }
  }
  return got;
}

export interface Checkpoint extends Box {
  /** Where to respawn: usually the checkpoint's own spot. */
  spawnX: number;
  spawnY: number;
  reached: boolean;
}

/** Checkpoints along a level: touch one to make it the respawn point. */
export class Checkpoints {
  readonly list: Checkpoint[] = [];
  /** Index of the latest reached checkpoint, or -1 for the level start. */
  current = -1;

  constructor(
    public startX: number,
    public startY: number,
  ) {}

  add(x: number, y: number, w = 1, h = 1, spawnX = x, spawnY = y): Checkpoint {
    const c = { x, y, w, h, spawnX, spawnY, reached: false };
    this.list.push(c);
    return c;
  }

  /** Mark any touched checkpoints reached; returns the newly reached one, if any. */
  touch(box: Box): Checkpoint | undefined {
    let fresh: Checkpoint | undefined;
    this.list.forEach((c, i) => {
      if (!c.reached && overlaps(box, c)) {
        c.reached = true;
        this.current = i;
        fresh = c;
      }
    });
    return fresh;
  }

  get spawn(): { x: number; y: number } {
    const c = this.list[this.current];
    return c ? { x: c.spawnX, y: c.spawnY } : { x: this.startX, y: this.startY };
  }
}
