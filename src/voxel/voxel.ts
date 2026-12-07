import type { Color } from '../core/color';
import { rgb } from '../core/color';
import type { BodyOptions } from '../physics/rigid';
import type { CellBuffer } from '../render/cell-buffer';

/**
 * Voxel worlds seen from four sides. A VoxelGrid holds a block world; a
 * QuarterView looks at it straight on from one of four sides (a quarter turn
 * apart around the vertical axis), which is how perspective puzzles work:
 * seen flat, blocks at different depths line up and join. `project` collapses
 * the grid along the view's depth into a 2D silhouette, and `colliders` turns
 * that silhouette into static boxes for a RigidWorld. Camera3D and
 * drawVoxels render the grid in 3D with textured, shaded faces, so a game can
 * swing the camera between two views and land exactly on the flat picture.
 *
 * Coordinates: x right, y up, z away from the front. A voxel (x, y, z) fills
 * the unit cube [x, x+1] x [y, y+1] x [z, z+1].
 */

export type V3 = [number, number, number];

/** A block world: one byte per voxel, 0 is empty. */
export class VoxelGrid {
  readonly w: number;
  readonly h: number;
  readonly d: number;
  readonly data: Uint8Array;

  constructor(w: number, h: number, d: number) {
    this.w = w;
    this.h = h;
    this.d = d;
    this.data = new Uint8Array(w * h * d);
  }

  inBounds(x: number, y: number, z: number): boolean {
    return x >= 0 && y >= 0 && z >= 0 && x < this.w && y < this.h && z < this.d;
  }

  get(x: number, y: number, z: number): number {
    return this.inBounds(x, y, z) ? this.data[(y * this.d + z) * this.w + x]! : 0;
  }

  set(x: number, y: number, z: number, kind: number): void {
    if (this.inBounds(x, y, z)) this.data[(y * this.d + z) * this.w + x] = kind;
  }

  /** Fill a box of voxels, corners inclusive, in any order. */
  fill(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, kind: number): void {
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
      for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++)
        for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) this.set(x, y, z, kind);
  }

  clone(): VoxelGrid {
    const g = new VoxelGrid(this.w, this.h, this.d);
    g.data.set(this.data);
    return g;
  }
}

/** One of the four sides: 0 front (looking along +z), then a quarter turn each. */
export type Quarter = 0 | 1 | 2 | 3;

/**
 * Looking at a w x d footprint straight on from one side. `u` runs left to
 * right across the screen and `depth` away from the viewer; both are
 * continuous, from 0 to `width` and `depthSize`. Turning the view by +1
 * swings the camera a quarter turn so what was on the right comes to the front.
 */
export class QuarterView {
  readonly w: number;
  readonly d: number;
  readonly turn: Quarter;

  constructor(w: number, d: number, turn: number) {
    this.w = w;
    this.d = d;
    this.turn = (((turn % 4) + 4) % 4) as Quarter;
  }

  /** Width across the screen. */
  get width(): number {
    return this.turn % 2 === 0 ? this.w : this.d;
  }

  get depthSize(): number {
    return this.turn % 2 === 0 ? this.d : this.w;
  }

  /** The axis that runs across the screen. */
  get axis(): 'x' | 'z' {
    return this.turn % 2 === 0 ? 'x' : 'z';
  }

  /** Yaw of the camera in radians. */
  get yaw(): number {
    return (this.turn * Math.PI) / 2;
  }

  /** World (x, z) to (u, depth). */
  toView(x: number, z: number): { u: number; depth: number } {
    switch (this.turn) {
      case 0:
        return { u: x, depth: z };
      case 1:
        return { u: z, depth: this.w - x };
      case 2:
        return { u: this.w - x, depth: this.d - z };
      default:
        return { u: this.d - z, depth: x };
    }
  }

  /** (u, depth) back to world (x, z). */
  toWorld(u: number, depth: number): { x: number; z: number } {
    switch (this.turn) {
      case 0:
        return { x: u, z: depth };
      case 1:
        return { x: this.w - depth, z: u };
      case 2:
        return { x: this.w - u, z: this.d - depth };
      default:
        return { x: depth, z: this.d - u };
    }
  }

  /** The voxel column (x, z) seen at screen column `i` and depth layer `k`. */
  voxelAt(i: number, k: number): { x: number; z: number } {
    const p = this.toWorld(i + 0.5, k + 0.5);
    return { x: Math.floor(p.x), z: Math.floor(p.z) };
  }

  turned(by: number): QuarterView {
    return new QuarterView(this.w, this.d, this.turn + by);
  }
}

/** A grid collapsed flat along one view: per screen cell, the nearest voxel's kind and depth layer. */
export interface Projection {
  cols: number;
  rows: number;
  /** Kind of the nearest voxel, 0 where the whole line of sight is empty. Row 0 is the bottom (y = 0). */
  kind: Uint8Array;
  /** Depth layer of the nearest voxel (0 is nearest), -1 where empty. */
  depth: Int16Array;
}

/**
 * Collapse a grid along a view's depth: what the view shows, and what a flat
 * game in that view stands on. `solid` picks which kinds count (default: any).
 */
export function project(grid: VoxelGrid, view: QuarterView, solid: (kind: number) => boolean = (k) => k !== 0): Projection {
  const cols = view.width;
  const rows = grid.h;
  const kind = new Uint8Array(cols * rows);
  const depth = new Int16Array(cols * rows).fill(-1);
  const layers = view.depthSize;
  for (let y = 0; y < rows; y++) {
    for (let i = 0; i < cols; i++) {
      for (let k = 0; k < layers; k++) {
        const { x, z } = view.voxelAt(i, k);
        const v = grid.get(x, y, z);
        if (v && solid(v)) {
          kind[y * cols + i] = v;
          depth[y * cols + i] = k;
          break;
        }
      }
    }
  }
  return { cols, rows, kind, depth };
}

/** A rectangle of projection cells: column i, row j (from the bottom), w by h. */
export interface CellRect {
  i: number;
  j: number;
  w: number;
  h: number;
}

/**
 * Cover the filled cells of a projection with few rectangles: greedy runs
 * along each row, grown upward while the row above matches. Fewer, larger
 * boxes mean fewer seams for rolling things to catch on.
 */
export function mergeCells(p: Projection, filled: (index: number) => boolean = (i) => p.kind[i] !== 0): CellRect[] {
  const used = new Uint8Array(p.cols * p.rows);
  const out: CellRect[] = [];
  const free = (i: number, j: number) => {
    const n = j * p.cols + i;
    return !used[n] && filled(n);
  };
  for (let j = 0; j < p.rows; j++) {
    for (let i = 0; i < p.cols; i++) {
      if (!free(i, j)) continue;
      let w = 1;
      while (i + w < p.cols && free(i + w, j)) w++;
      let h = 1;
      grow: while (j + h < p.rows) {
        for (let k = 0; k < w; k++) if (!free(i + k, j + h)) break grow;
        h++;
      }
      for (let jj = j; jj < j + h; jj++) for (let ii = i; ii < i + w; ii++) used[jj * p.cols + ii] = 1;
      out.push({ i, j, w, h });
    }
  }
  return out;
}

/**
 * Static boxes for a RigidWorld from merged projection cells, in physics
 * units where one voxel is 1 and y grows downward from the top of the grid
 * (so a voxel row j spans y from rows - j - 1 to rows - j).
 */
export function colliders(rects: readonly CellRect[], rows: number, options: Partial<BodyOptions> = {}): BodyOptions[] {
  return rects.map((r) => ({
    friction: 0.8,
    restitution: 0.05,
    ...options,
    x: r.i + r.w / 2,
    y: rows - r.j - r.h / 2,
    shape: { kind: 'box', hw: r.w / 2, hh: r.h / 2 },
    density: 0,
  }));
}

// ---------------------------------------------------------------------------
// 3D drawing

/**
 * An orthographic camera that orbits a pivot: yaw turns it around the
 * vertical axis (matching QuarterView.yaw), pitch tilts it to look down on
 * the tops. With pitch 0 and a quarter-turn yaw, voxel fronts land on exact
 * cell blocks `scale` columns wide and `scale / 2` rows tall.
 */
export class Camera3D {
  yaw = 0;
  pitch = 0;
  /** Columns per world unit; rows per unit is half of it. */
  scale = 4;
  /** World point at the screen anchor. */
  pivot: V3 = [0, 0, 0];
  /** Screen cell the pivot lands on. */
  screenX = 0;
  screenY = 0;

  /** World point to screen (x, y in cells, z depth: smaller is nearer). */
  project(p: V3): V3 {
    const dx = p[0] - this.pivot[0];
    const dy = p[1] - this.pivot[1];
    const dz = p[2] - this.pivot[2];
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const a = dx * c + dz * s; // right
    const b = -dx * s + dz * c; // forward
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    const up = dy * cp + b * sp;
    const depth = b * cp - dy * sp;
    return [this.screenX + a * this.scale, this.screenY - (up * this.scale) / 2, depth];
  }

  /** Unit vector from the scene toward the camera. */
  toward(): V3 {
    const c = Math.cos(this.yaw);
    const s = Math.sin(this.yaw);
    const cp = Math.cos(this.pitch);
    const sp = Math.sin(this.pitch);
    // Forward in world space is (-s, 0, c) tilted down by the pitch.
    return [s * cp, sp, -c * cp];
  }
}

/** How one face of a voxel looks: rows of art tiled across the face, a color and an optional background. */
export interface FaceStyle {
  art: readonly string[];
  fg: Color;
  bg?: Color;
}

/** Which face of a voxel: its outward normal. */
export type FaceNormal = V3;

export const FACES: readonly { n: FaceNormal; corners: readonly V3[] }[] = [
  // Corners go top-left, top-right, bottom-right, bottom-left as seen from outside the face.
  { n: [0, 0, -1], corners: [[0, 1, 0], [1, 1, 0], [1, 0, 0], [0, 0, 0]] },
  { n: [1, 0, 0], corners: [[1, 1, 0], [1, 1, 1], [1, 0, 1], [1, 0, 0]] },
  { n: [0, 0, 1], corners: [[1, 1, 1], [0, 1, 1], [0, 0, 1], [1, 0, 1]] },
  { n: [-1, 0, 0], corners: [[0, 1, 1], [0, 1, 0], [0, 0, 0], [0, 0, 1]] },
  { n: [0, 1, 0], corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
];

const scaleColor = (c: Color, k: number): Color => {
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v * k)));
  return rgb(f((c >>> 24) & 255), f((c >>> 16) & 255), f((c >>> 8) & 255), c & 255);
};

/**
 * Fill a flat quad (corners in order around it) in 3D, depth tested. Each
 * covered cell takes a glyph from the face art at its place on the face, so
 * art stretches and turns with the face. `light` scales the color (0..1+).
 */
export function fillQuad(buf: CellBuffer, cam: Camera3D, corners: readonly V3[], face: FaceStyle, light = 1): number {
  const p = corners.map((c) => cam.project(c)) as V3[];
  const fg = scaleColor(face.fg, light);
  const bg = face.bg === undefined ? undefined : scaleColor(face.bg, light);
  const rows = face.art.length;
  let drawn = 0;
  // Two triangles, each with the face (s, t) at its corners.
  const tris: [number, number, number][] = [
    [0, 1, 2],
    [0, 2, 3],
  ];
  const st: [number, number][] = [
    [0, 0],
    [1, 0],
    [1, 1],
    [0, 1],
  ];
  for (const [ia, ib, ic] of tris) {
    const a = p[ia]!;
    const b = p[ib]!;
    const c = p[ic]!;
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-6) continue;
    const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
    const maxX = Math.min(buf.cols - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
    const maxY = Math.min(buf.rows - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    const eps = 1e-7;
    for (let y = minY; y <= maxY; y++) {
      const py = y + 0.5;
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
        const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < -eps || w1 < -eps || w2 < -eps) continue;
        const z = w0 * a[2] + w1 * b[2] + w2 * c[2];
        const s = w0 * st[ia]![0] + w1 * st[ib]![0] + w2 * st[ic]![0];
        const t = w0 * st[ia]![1] + w1 * st[ib]![1] + w2 * st[ic]![1];
        const line = face.art[Math.min(rows - 1, Math.max(0, Math.floor(t * rows)))]!;
        const ch = line[Math.min(line.length - 1, Math.max(0, Math.floor(s * line.length)))]!;
        if (buf.setDepth(x, y, z, ch, fg, bg)) drawn++;
      }
    }
  }
  return drawn;
}

export interface DrawVoxelsOptions {
  /** Style of one face of a voxel, or undefined to leave it out. */
  style: (kind: number, normal: FaceNormal, x: number, y: number, z: number) => FaceStyle | undefined;
  /** Kinds that hide the faces of their neighbours (default: any non-zero). */
  opaque?: (kind: number) => boolean;
  /**
   * Brightness of a face from its normal: default a light over the camera's
   * shoulder, so faces turning away darken as the world swings round.
   */
  light?: (normal: FaceNormal, cam: Camera3D) => number;
  /** Extra brightness from depth, e.g. fog: called with the camera depth of the face's centre. */
  fog?: (depth: number) => number;
}

/** Brightness from a light just above and left of the camera. */
export function shoulderLight(n: FaceNormal, cam: Camera3D): number {
  const t = cam.toward();
  const c = Math.cos(cam.yaw);
  const s = Math.sin(cam.yaw);
  // Camera right is (c, 0, s); the light sits up and a little to the left.
  const l: V3 = [t[0] * 0.85 - c * 0.35, t[1] * 0.85 + 0.4, t[2] * 0.85 - s * 0.35];
  const len = Math.hypot(l[0], l[1], l[2]);
  const k = (n[0] * l[0] + n[1] * l[1] + n[2] * l[2]) / len;
  return 0.35 + 0.65 * Math.max(0, k);
}

/** Draw every visible face of a grid. Returns the number of cells written. */
export function drawVoxels(buf: CellBuffer, grid: VoxelGrid, cam: Camera3D, o: DrawVoxelsOptions): number {
  const opaque = o.opaque ?? ((k: number) => k !== 0);
  const light = o.light ?? shoulderLight;
  const toward = cam.toward();
  let n = 0;
  for (let y = 0; y < grid.h; y++) {
    for (let z = 0; z < grid.d; z++) {
      for (let x = 0; x < grid.w; x++) {
        const kind = grid.get(x, y, z);
        if (!kind) continue;
        for (const f of FACES) {
          const facing = f.n[0] * toward[0] + f.n[1] * toward[1] + f.n[2] * toward[2];
          if (facing <= 1e-4) continue;
          const nb = grid.get(x + f.n[0], y + f.n[1], z + f.n[2]);
          if (nb && opaque(nb)) continue;
          const style = o.style(kind, f.n, x, y, z);
          if (!style) continue;
          const corners = f.corners.map((c) => [x + c[0], y + c[1], z + c[2]] as V3);
          let k = light(f.n, cam);
          if (o.fog) k *= o.fog(cam.project([x + 0.5 + f.n[0] * 0.5, y + 0.5 + f.n[1] * 0.5, z + 0.5 + f.n[2] * 0.5])[2]);
          n += fillQuad(buf, cam, corners, style, k);
        }
      }
    }
  }
  return n;
}

/**
 * Draw a box in 3D: a centre, three half-extents along its own axes (as
 * vectors), and a style per face. Used for planks, crates and anything that
 * tilts off the voxel grid.
 */
export function drawBox(buf: CellBuffer, cam: Camera3D, center: V3, axes: readonly [V3, V3, V3], face: FaceStyle, light: (n: V3, cam: Camera3D) => number = shoulderLight): number {
  const toward = cam.toward();
  const [ax, ay, az] = axes;
  const corner = (sx: number, sy: number, sz: number): V3 => [
    center[0] + ax[0] * sx + ay[0] * sy + az[0] * sz,
    center[1] + ax[1] * sx + ay[1] * sy + az[1] * sz,
    center[2] + ax[2] * sx + ay[2] * sy + az[2] * sz,
  ];
  let n = 0;
  for (const f of FACES) {
    const nw: V3 = [
      ax[0] * f.n[0] + ay[0] * f.n[1] + az[0] * f.n[2],
      ax[1] * f.n[0] + ay[1] * f.n[1] + az[1] * f.n[2],
      ax[2] * f.n[0] + ay[2] * f.n[1] + az[2] * f.n[2],
    ];
    const len = Math.hypot(nw[0], nw[1], nw[2]) || 1;
    const nn: V3 = [nw[0] / len, nw[1] / len, nw[2] / len];
    if (nn[0] * toward[0] + nn[1] * toward[1] + nn[2] * toward[2] <= 1e-4) continue;
    const cs = f.corners.map((c) => corner(c[0] * 2 - 1, c[1] * 2 - 1, c[2] * 2 - 1));
    n += fillQuad(buf, cam, cs, face, light(nn, cam));
  }
  return n;
}
