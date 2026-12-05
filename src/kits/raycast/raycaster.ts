import type { CellBuffer } from '../../render/cell-buffer';
import { type Color, rgb, shade } from '../../core/color';
import { Ramp } from '../../assets/ramp';
import { castRay, type GridMap, newRayHit } from '../../physics/grid';

/**
 * A first-person raycast renderer that draws in characters: walls are shaded
 * with a glyph density ramp (denser and brighter when close and lit), floors
 * and ceilings fade out with distance, and sprites are ASCII art billboards
 * scaled and depth-tested against the walls.
 */

/**
 * How a wall tile looks. `texture` rows are brightness masks tiled across one
 * wall face: '#' 1.0, '=' 0.85, '+' 0.7, ':' 0.55, '.' 0.4, ' ' 0.25. Darker
 * texels pick sparser glyphs, so mortar lines and panels show up as patterns
 * of characters.
 */
export interface WallMaterial {
  color: Color;
  texture?: readonly string[];
}

export interface SurfaceStyle {
  color: Color;
  /** Second color for a tile checkerboard (floors). */
  checker?: Color;
  /** Darkest first. */
  ramp: Ramp;
}

export interface Camera {
  x: number;
  y: number;
  /** Radians; 0 faces east (+x), PI/2 faces south (+y). */
  angle: number;
}

export interface Viewport {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface RaycasterOptions {
  /** Wall looks keyed by the map character ('#', '='). Unknown tiles use `fallback`. */
  materials?: Record<string, WallMaterial>;
  fallback?: WallMaterial;
  /** Horizontal field of view in radians. Default 66 degrees. */
  fov?: number;
  /** Cell width / cell height of the font. Default 0.5. */
  aspect?: number;
  /** Glyphs for walls, darkest first. Should not contain a space. */
  wallRamp?: Ramp;
  floor?: SurfaceStyle;
  ceiling?: SurfaceStyle;
  /** Distance at which things fade to nothing. Default 14 tiles. */
  fogDistance?: number;
  /** Fade distance for floor and ceiling, which read better fading sooner. Default fogDistance * 0.45. */
  surfaceFog?: number;
  /** Brightness of north/south faces relative to east/west. Default 0.72. */
  sideShade?: number;
  /** Eye height as a fraction of wall height. Default 0.5. */
  eye?: number;
  /** Draw '_' and '‾' where a wall's top or bottom edge cuts through a cell. Default true. */
  edges?: boolean;
}

export interface Sprite {
  x: number;
  y: number;
  /**
   * ASCII art, one or more sizes of the same picture (level of detail). The
   * renderer picks the tallest art that fits the sprite's height on screen.
   * Spaces are transparent.
   */
  art: readonly (readonly string[])[];
  /** Height in wall units (1 = a full wall). */
  height: number;
  /** Height of the sprite's bottom above the floor. Default 0. */
  lift?: number;
  color: Color;
  /** Per-character colors, overriding `color`. */
  palette?: Readonly<Record<string, Color>>;
  /** Ignore fog (glowing things). */
  glow?: boolean;
  /**
   * Spaces between a row's first and last character are drawn as blank cells
   * (hiding what is behind) instead of see-through, so faces and bodies read
   * clearly against busy walls. Default true.
   */
  solid?: boolean;
}

const TEXEL: Record<string, number> = { '#': 1, '=': 0.85, '+': 0.7, ':': 0.55, '.': 0.4, ' ': 0.25 };
const UNDERSCORE = '_'.codePointAt(0)!;
const OVERLINE = '‾'.codePointAt(0)!;
const SPACE = 32;

export class Raycaster {
  readonly fov: number;
  readonly aspect: number;
  readonly fogDistance: number;
  readonly surfaceFog: number;
  readonly sideShade: number;
  readonly eye: number;
  readonly edges: boolean;
  readonly wallRamp: Ramp;
  readonly floor: SurfaceStyle;
  readonly ceiling: SurfaceStyle;
  private readonly materials = new Map<number, { color: Color; tex: Float32Array[] | undefined }>();
  private readonly fallback: { color: Color; tex: Float32Array[] | undefined };
  /** Perpendicular wall distance for each view column after render(). */
  zbuffer = new Float32Array(0);
  private readonly hit = newRayHit();

  constructor(options: RaycasterOptions = {}) {
    this.fov = options.fov ?? (66 * Math.PI) / 180;
    this.aspect = options.aspect ?? 0.5;
    this.fogDistance = options.fogDistance ?? 14;
    this.surfaceFog = options.surfaceFog ?? this.fogDistance * 0.45;
    this.sideShade = options.sideShade ?? 0.72;
    this.eye = options.eye ?? 0.5;
    this.edges = options.edges ?? true;
    this.wallRamp = options.wallRamp ?? new Ramp('.,:;-=+*#%');
    this.floor = options.floor ?? { color: rgb(120, 100, 80), ramp: new Ramp(' .,-~:') };
    this.ceiling = options.ceiling ?? { color: rgb(60, 60, 80), ramp: new Ramp("  .'`") };
    const compile = (m: WallMaterial) => ({
      color: m.color,
      tex: m.texture?.map((row) => Float32Array.from([...row], (c) => TEXEL[c] ?? 1)),
    });
    this.fallback = compile(options.fallback ?? { color: rgb(180, 180, 180) });
    for (const [ch, m] of Object.entries(options.materials ?? {})) this.materials.set(ch.codePointAt(0)!, compile(m));
  }

  /** Columns per world unit at distance 1. */
  focal(view: Viewport): number {
    return view.w / 2 / Math.tan(this.fov / 2);
  }

  /** 0..1 light falloff with distance. */
  light(dist: number, fog = this.fogDistance): number {
    const t = 1 - dist / fog;
    return t <= 0 ? 0 : t >= 1 ? 1 : t * (1.6 - 0.6 * t);
  }

  /** Draw walls, floor and ceiling for `cam` into the viewport. Fills zbuffer. */
  render(buf: CellBuffer, map: GridMap, cam: Camera, view: Viewport): void {
    if (this.zbuffer.length !== view.w) this.zbuffer = new Float32Array(view.w);
    const dirX = Math.cos(cam.angle);
    const dirY = Math.sin(cam.angle);
    const half = Math.tan(this.fov / 2);
    const planeX = -dirY * half;
    const planeY = dirX * half;
    const rowsPerUnit = this.focal(view) * this.aspect;
    const horizon = view.h / 2;
    const { floor, ceiling, wallRamp } = this;

    for (let col = 0; col < view.w; col++) {
      const camX = (2 * (col + 0.5)) / view.w - 1;
      const rx = dirX + planeX * camX;
      const ry = dirY + planeY * camX;
      const hit = castRay(map, cam.x, cam.y, rx, ry, this.fogDistance * 2, this.hit);
      const dist = Math.max(hit.dist, 1e-3);
      this.zbuffer[col] = hit.hit ? dist : Infinity;
      const scale = rowsPerUnit / dist;
      const top = horizon - (1 - this.eye) * scale;
      const bottom = horizon + this.eye * scale;
      const mat = this.materials.get(hit.tile) ?? this.fallback;
      const lit = this.light(dist) * (hit.side === 1 ? this.sideShade : 1);
      const tex = mat.tex;
      const texCol = tex ? Math.floor(hit.u * tex[0]!.length) : 0;
      const x = view.x + col;

      for (let row = 0; row < view.h; row++) {
        const y = view.y + row;
        const i = buf.index(x, y);
        if (i < 0) continue;
        const r0 = row;
        const r1 = row + 1;
        const cover = hit.hit ? Math.min(r1, bottom) - Math.max(r0, top) : 0;
        if (cover >= 0.3) {
          let v = (row + 0.5 - top) / (bottom - top);
          v = v < 0 ? 0 : v > 0.999 ? 0.999 : v;
          const texel = tex ? tex[Math.floor(v * tex.length)]![texCol % tex[0]!.length]! : 1;
          let glyph: number;
          if (this.edges && cover < 0.75 && top > r0) glyph = UNDERSCORE;
          else if (this.edges && cover < 0.75 && bottom < r1) glyph = OVERLINE;
          else glyph = wallRamp.at(lit * texel);
          buf.glyph[i] = glyph;
          buf.fg[i] = shade(mat.color, 0.15 + 0.85 * lit * (0.55 + 0.45 * texel));
          buf.depth[i] = dist;
          continue;
        }
        // Floor below the horizon, ceiling above: distance from the row's angle.
        const below = row + 0.5 >= horizon;
        const dy = Math.abs(row + 0.5 - horizon);
        const d = ((below ? this.eye : 1 - this.eye) * rowsPerUnit) / dy;
        const l = this.light(d, this.surfaceFog);
        const surf = below ? floor : ceiling;
        let color = surf.color;
        if (surf.checker !== undefined) {
          const fx = Math.floor(cam.x + rx * d);
          const fy = Math.floor(cam.y + ry * d);
          if (((fx + fy) & 1) === 1) color = surf.checker;
        }
        buf.glyph[i] = surf.ramp.at(l);
        buf.fg[i] = shade(color, 0.2 + 0.8 * l);
        buf.depth[i] = Infinity;
      }
    }
  }

  /**
   * Where a world point lands in the view: column (fractional, view-relative)
   * and depth along the view direction. Undefined when behind the camera.
   */
  project(cam: Camera, view: Viewport, x: number, y: number): { col: number; depth: number } | undefined {
    const dirX = Math.cos(cam.angle);
    const dirY = Math.sin(cam.angle);
    const rx = x - cam.x;
    const ry = y - cam.y;
    const depth = rx * dirX + ry * dirY;
    if (depth < 0.05) return undefined;
    const lateral = -rx * dirY + ry * dirX;
    return { col: view.w / 2 + (lateral / depth) * this.focal(view), depth };
  }

  /** Draw billboards over a render(), hidden behind nearer walls and each other. */
  drawSprites(buf: CellBuffer, cam: Camera, sprites: readonly Sprite[], view: Viewport): void {
    const rowsPerUnit = this.focal(view) * this.aspect;
    const horizon = view.h / 2;
    for (const s of sprites) {
      const p = this.project(cam, view, s.x, s.y);
      if (!p) continue;
      const scale = rowsPerUnit / p.depth;
      const hRows = s.height * scale;
      if (hRows < 0.6) continue;
      const art = pickArt(s.art, hRows);
      const artRows = art.length;
      const artCols = Math.max(...art.map((r) => r.length));
      // Art is drawn in cells, so keeping its rows:cols ratio keeps its shape.
      const wCols = (hRows * artCols) / artRows;
      const bottom = horizon + (this.eye - (s.lift ?? 0)) * scale;
      const top = bottom - hRows;
      const left = p.col - wCols / 2;
      const lit = s.glow ? 1 : this.light(p.depth);
      if (lit <= 0) continue;
      const c0 = Math.max(0, Math.floor(left));
      const c1 = Math.min(view.w - 1, Math.ceil(left + wCols) - 1);
      const rTop = Math.max(0, Math.floor(top));
      const rBot = Math.min(view.h - 1, Math.ceil(bottom) - 1);
      for (let col = c0; col <= c1; col++) {
        if (this.zbuffer[col]! <= p.depth) continue;
        const ax = Math.floor(((col + 0.5 - left) / wCols) * artCols);
        if (ax < 0 || ax >= artCols) continue;
        for (let row = rTop; row <= rBot; row++) {
          const ay = Math.floor(((row + 0.5 - top) / hRows) * artRows);
          if (ay < 0 || ay >= artRows) continue;
          const line = art[ay]!;
          const ch = line[ax];
          if (ch === undefined) continue;
          if (ch === ' ') {
            if (s.solid === false) continue;
            const [first, last] = rowSpan(line);
            if (ax > first && ax < last) buf.setDepth(view.x + col, view.y + row, p.depth, SPACE, 0);
            continue;
          }
          const fg = shade(s.palette?.[ch] ?? s.color, 0.2 + 0.8 * lit);
          buf.setDepth(view.x + col, view.y + row, p.depth, ch, fg);
        }
      }
    }
  }
}

const spans = new Map<string, [number, number]>();

/** Index of the first and last non-space character in an art row. */
function rowSpan(line: string): [number, number] {
  let span = spans.get(line);
  if (!span) {
    const first = line.search(/\S/);
    span = [first, first < 0 ? -1 : line.length - 1 - [...line].reverse().join('').search(/\S/)];
    spans.set(line, span);
  }
  return span;
}

/**
 * The tallest art that fits the on-screen height (with a little slack), else the
 * smallest. Stretching small art repeats characters, which still reads;
 * squeezing big art drops characters, which breaks the picture.
 */
function pickArt(lods: readonly (readonly string[])[], rows: number): readonly string[] {
  let best: readonly string[] | undefined;
  let smallest = lods[0]!;
  for (const a of lods) {
    if (a.length < smallest.length) smallest = a;
    if (a.length <= rows + 0.75 && (!best || a.length > best.length)) best = a;
  }
  return best ?? smallest;
}
