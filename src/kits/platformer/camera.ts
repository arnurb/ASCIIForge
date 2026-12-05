import type { CellBuffer } from '../../render/cell-buffer';
import type { Tile, TileMap } from './tilemap';

export interface FollowCameraOptions {
  /** Width of the box in the middle of the view the target can move in without the camera moving, columns. Default 6. */
  deadzoneW?: number;
  /** Height of that box, rows. Default 6. */
  deadzoneH?: number;
  /** How far ahead of the target's facing the camera looks, columns. Default 8. */
  lookahead?: number;
  /** Where the target sits vertically, 0 top to 1 bottom. Default 0.58, a little below the middle. */
  anchorY?: number;
  /** Catch-up rate: higher is snappier. Default 7 (per second). */
  lerp?: number;
}

/**
 * A side-scrolling camera: a dead zone so small moves don't shake the view,
 * a look-ahead in the direction of travel, vertical tracking that waits for
 * landings (so jumps don't bob the screen), smoothing, and clamping to the
 * level. Positions are world cells; the view's top-left is (x, y).
 */
export class FollowCamera {
  x = 0;
  y = 0;
  private look = 0;
  private targetY = 0;
  private readonly o: Required<FollowCameraOptions>;

  constructor(
    public viewW: number,
    public viewH: number,
    public worldW: number,
    public worldH: number,
    options: FollowCameraOptions = {},
  ) {
    this.o = { deadzoneW: 6, deadzoneH: 6, lookahead: 8, anchorY: 0.58, lerp: 7, ...options };
  }

  /** Integer view offset for drawing. */
  get ix(): number {
    return Math.round(this.x);
  }

  get iy(): number {
    return Math.round(this.y);
  }

  /** Jump straight to the target, for spawns and respawns. */
  snapTo(tx: number, ty: number, facing = 1): void {
    this.look = facing * this.o.lookahead;
    this.x = tx + this.look - this.viewW / 2;
    this.targetY = ty - this.viewH * this.o.anchorY;
    this.y = this.targetY;
    this.clamp();
  }

  /**
   * Follow a point (usually the player's middle). `grounded` says whether it
   * stands on something: vertical framing only re-centres on landings, or
   * when the target leaves the dead zone (long falls, tall climbs).
   */
  follow(tx: number, ty: number, dt: number, facing = 0, grounded = true): void {
    const o = this.o;
    const k = 1 - Math.exp(-o.lerp * dt);
    this.look += (facing * o.lookahead - this.look) * (1 - Math.exp(-2.5 * dt));
    const fx = tx + this.look;
    const cx = this.x + this.viewW / 2;
    let wantX = this.x;
    if (fx > cx + o.deadzoneW / 2) wantX = fx - o.deadzoneW / 2 - this.viewW / 2;
    else if (fx < cx - o.deadzoneW / 2) wantX = fx + o.deadzoneW / 2 - this.viewW / 2;
    this.x += (wantX - this.x) * k;

    const anchored = ty - this.viewH * o.anchorY;
    if (grounded) this.targetY = anchored;
    else if (anchored > this.targetY + o.deadzoneH) this.targetY = anchored - o.deadzoneH;
    else if (anchored < this.targetY - o.deadzoneH * 1.5) this.targetY = anchored + o.deadzoneH * 1.5;
    this.y += (this.targetY - this.y) * k;
    this.clamp();
  }

  /** Screen cell for a world position, given the view's origin on screen. */
  toScreenX(wx: number, viewX = 0): number {
    return viewX + Math.floor(wx + 0.5) - this.ix;
  }

  toScreenY(wy: number, viewY = 0): number {
    return viewY + Math.floor(wy + 0.5) - this.iy;
  }

  /** Is a world box at least partly in view? */
  sees(x: number, y: number, w = 1, h = 1): boolean {
    return x + w > this.x - 1 && x < this.x + this.viewW + 1 && y + h > this.y - 1 && y < this.y + this.viewH + 1;
  }

  private clamp(): void {
    this.x = this.worldW <= this.viewW ? (this.worldW - this.viewW) / 2 : Math.max(0, Math.min(this.worldW - this.viewW, this.x));
    this.y = this.worldH <= this.viewH ? (this.worldH - this.viewH) / 2 : Math.max(0, Math.min(this.worldH - this.viewH, this.y));
  }
}

/** Draws one visible tile at screen (sx, sy). */
export type TileDrawer = (buf: CellBuffer, sx: number, sy: number, tile: Tile, ch: string, tx: number, ty: number) => void;

/**
 * Draw the part of a tile map the camera sees into a screen rectangle,
 * calling `draw` for every cell in view (empty ones too, so backgrounds can
 * be painted in the same pass).
 */
export function drawTileMap(
  buf: CellBuffer,
  map: TileMap,
  cam: FollowCamera,
  view: { x: number; y: number; w: number; h: number },
  draw: TileDrawer,
): void {
  const ox = cam.ix;
  const oy = cam.iy;
  for (let sy = 0; sy < view.h; sy++) {
    const ty = oy + sy;
    for (let sx = 0; sx < view.w; sx++) {
      const tx = ox + sx;
      draw(buf, view.x + sx, view.y + sy, map.get(tx, ty), map.glyph(tx, ty), tx, ty);
    }
  }
}
