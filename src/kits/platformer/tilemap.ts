import type { Box } from '../../physics/collide';

/**
 * What a platformer tile does to bodies. Tiles are one cell: tile (x, y)
 * covers [x, x+1) by [y, y+1), with y growing downward.
 */
export const Tile = {
  Empty: 0,
  /** Blocks from every side. */
  Solid: 1,
  /** A ledge: lands you from above, lets you jump up through it and drop down through it. */
  OneWay: 2,
  /** Hurts on touch (spikes, lava). Does not block. */
  Hazard: 3,
  /** 45 degree ramp rising to the right, like '/'. Floor at the left edge is the tile's bottom. */
  SlopeUp: 4,
  /** 45 degree ramp falling to the right, like '\'. */
  SlopeDown: 5,
} as const;
export type Tile = (typeof Tile)[keyof typeof Tile];

/** Map characters to tile behaviour. Characters not in the legend are markers. */
export type TileLegend = Readonly<Record<string, Tile>>;

/** The legend most levels want: # and = solid, - ledge, ^ and ~ hazards, / and \ ramps. */
export const defaultLegend: TileLegend = {
  '#': Tile.Solid,
  '=': Tile.Solid,
  '-': Tile.OneWay,
  '^': Tile.Hazard,
  '~': Tile.Hazard,
  '/': Tile.SlopeUp,
  '\\': Tile.SlopeDown,
};

/** A character in the level text that is not a tile: a spawn point, pickup, enemy. */
export interface Marker {
  ch: string;
  x: number;
  y: number;
}

export interface TileMapEdges {
  /** Tile reported for x < 0. Default Solid, a wall. */
  left?: Tile;
  /** Tile reported for x >= w. Default Solid. */
  right?: Tile;
  /** Tile reported for y < 0. Default Empty, so you can jump above the top row. */
  top?: Tile;
  /** Tile reported for y >= h. Default Empty, so bodies can fall out (and the game decides what that means). */
  bottom?: Tile;
}

export interface ParsedLevel {
  map: TileMap;
  markers: Marker[];
}

const EPS = 1e-6;

/**
 * A grid of platformer tiles plus the glyph each tile was written with, so
 * renderers can draw '=' and '#' differently while both are solid.
 */
export class TileMap {
  readonly tiles: Uint8Array;
  readonly glyphs: Uint32Array;
  private readonly edge: Required<TileMapEdges>;

  constructor(
    readonly w: number,
    readonly h: number,
    edges: TileMapEdges = {},
  ) {
    this.tiles = new Uint8Array(w * h);
    this.glyphs = new Uint32Array(w * h).fill(32);
    this.edge = { left: Tile.Solid, right: Tile.Solid, top: Tile.Empty, bottom: Tile.Empty, ...edges };
  }

  /**
   * Build a map from text rows. Characters in `legend` become tiles; `blank`
   * characters (default ' ' and '.') are empty; anything else is returned as a
   * marker and its cell left empty.
   */
  static parse(rows: readonly string[], legend: TileLegend = defaultLegend, options: { blank?: string; edges?: TileMapEdges } = {}): ParsedLevel {
    const blank = options.blank ?? ' .';
    const lines = rows.map((r) => [...r]);
    const w = Math.max(1, ...lines.map((r) => r.length));
    const map = new TileMap(w, lines.length, options.edges);
    const markers: Marker[] = [];
    lines.forEach((line, y) =>
      line.forEach((ch, x) => {
        const t = legend[ch];
        if (t !== undefined) map.set(x, y, t, ch);
        else if (!blank.includes(ch)) markers.push({ ch, x, y });
      }),
    );
    return { map, markers };
  }

  inside(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }

  /** Tile at integer cell coordinates, with the edge rules outside. */
  get(x: number, y: number): Tile {
    if (x < 0) return this.edge.left;
    if (x >= this.w) return this.edge.right;
    if (y < 0) return this.edge.top;
    if (y >= this.h) return this.edge.bottom;
    return this.tiles[y * this.w + x] as Tile;
  }

  /** Tile under a point in world units. */
  at(x: number, y: number): Tile {
    return this.get(Math.floor(x), Math.floor(y));
  }

  /** The character the tile was written with, or ' '. */
  glyph(x: number, y: number): string {
    return this.inside(x, y) ? String.fromCodePoint(this.glyphs[y * this.w + x]!) : ' ';
  }

  set(x: number, y: number, tile: Tile, ch = ' '): void {
    if (!this.inside(x, y)) return;
    const i = y * this.w + x;
    this.tiles[i] = tile;
    this.glyphs[i] = ch.codePointAt(0) ?? 32;
  }

  isSolid(x: number, y: number): boolean {
    return this.get(x, y) === Tile.Solid;
  }

  /** True when any cell the box overlaps has the given tile. */
  touches(box: Box, tile: Tile): boolean {
    const x0 = Math.floor(box.x);
    const x1 = Math.floor(box.x + box.w - EPS);
    const y0 = Math.floor(box.y);
    const y1 = Math.floor(box.y + box.h - EPS);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (this.get(x, y) === tile) return true;
    return false;
  }

  /**
   * Floor height of a ramp tile at world x (clamped to the tile), or
   * undefined when the tile is not a ramp.
   */
  slopeFloor(tx: number, ty: number, x: number): number | undefined {
    const t = this.get(tx, ty);
    if (t !== Tile.SlopeUp && t !== Tile.SlopeDown) return undefined;
    const u = Math.min(1, Math.max(0, x - tx));
    return t === Tile.SlopeUp ? ty + 1 - u : ty + u;
  }
}
