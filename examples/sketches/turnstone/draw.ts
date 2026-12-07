import {
  Camera3D,
  type CellBuffer,
  type Color,
  drawBody,
  drawBox,
  drawVoxels,
  type FaceNormal,
  type FaceStyle,
  LightMap,
  PhysicsView,
  rgb,
  shade,
  type V3,
  VoxelGrid,
} from '../../../src';
import { Kind, PROP_DEPTH, type PropState, propSize, type Ramp, type TState } from './rules';

/** Screen layout: the world sits in rows TOP..BOTTOM, centred on column CX. */
export const CX = 40;
export const WORLD_TOP = 2;
export const WORLD_BOTTOM = 41;

export const C = {
  sky0: rgb(8, 10, 22),
  sky1: rgb(34, 26, 52),
  star: rgb(170, 170, 210),
  hud: rgb(206, 204, 222),
  hudBg: rgb(14, 14, 24),
  dim: rgb(120, 118, 148),
  title: rgb(255, 214, 140),
  accent: rgb(140, 220, 255),
  marble: rgb(220, 240, 255),
  marbleBg: rgb(40, 70, 110),
  beacon: rgb(255, 210, 110),
  beaconLit: rgb(255, 250, 200),
  plate: rgb(200, 170, 110),
  platePressed: rgb(150, 255, 170),
  wood: rgb(214, 160, 96),
  woodBg: rgb(70, 44, 22),
  frozen: rgb(120, 170, 230),
  frozenBg: rgb(22, 34, 58),
};

const bgOf = (r: number, g: number, b: number) => rgb(r, g, b);

/** Face art per kind: the front rows, and a top row for faces with open sky above. */
const KIND_STYLE: Record<number, { fg: Color; bg: Color; art: string[][]; top?: string; topFg?: Color }> = {
  [Kind.Stone]: { fg: rgb(184, 194, 222), bg: bgOf(74, 82, 108), art: [['.  :', ' :. '], [': . ', ' . :']], top: '^~^~', topFg: rgb(120, 200, 130) },
  [Kind.Sand]: { fg: rgb(232, 186, 126), bg: bgOf(96, 66, 40), art: [['=__=', '_==_'], ['_==_', '=__=']], top: '""""', topFg: rgb(255, 222, 160) },
  [Kind.Moss]: { fg: rgb(130, 210, 140), bg: bgOf(30, 62, 40), art: [['%;,%', ',%%;'], [';%%,', '%,;%']], top: '^^^^' },
  [Kind.Brick]: { fg: rgb(230, 140, 120), bg: bgOf(92, 36, 30), art: [['_|__', '__|_'], ['__|_', '_|__']], top: '----' },
  [Kind.Bridge]: { fg: rgb(255, 216, 120), bg: bgOf(96, 70, 20), art: [['=##=', '=##='], ['#==#', '#==#']], top: '====' },
  [Kind.Gate]: { fg: rgb(255, 120, 110), bg: bgOf(70, 16, 20), art: [['|##|', '|##|'], ['#||#', '#||#']], top: 'TTTT' },
  [Kind.Wood]: { fg: rgb(214, 160, 96), bg: bgOf(70, 44, 22), art: [['-==-', '-==-'], ['=--=', '=--=']], top: '____' },
};

/** Cheap hash for per-voxel variety. */
const hash3 = (x: number, y: number, z: number) => ((x * 73856093) ^ (y * 19349663) ^ (z * 83492791)) >>> 0;

export interface DrawFrame {
  /** 0..1 swing between views, eased, while turning. */
  swing: number;
  yaw: number;
  pitch: number;
  scale: number;
  /** Width across the screen at rest (for layout). */
  width: number;
}

/** Camera for the current moment: exactly flat at rest, swung and tilted while turning. */
export function cameraFor(s: TState): { cam: Camera3D; frame: DrawFrame } {
  const cam = new Camera3D();
  const g = s.grid;
  const t = s.turning;
  let yaw = s.view.yaw;
  let swing = 0;
  if (t) {
    const e = t.t < 0.5 ? 2 * t.t * t.t : 1 - 2 * (1 - t.t) * (1 - t.t);
    swing = t.blocked ? Math.sin(Math.PI * t.t) * 0.22 : e;
    yaw = s.view.yaw + t.dir * (t.blocked ? swing : swing * (Math.PI / 2));
  }
  const lift = t ? Math.sin(Math.PI * t.t) * (t.blocked ? 0.25 : 1) : 0;
  cam.yaw = yaw;
  cam.pitch = 0.36 * lift;
  cam.scale = 4 * (1 - 0.24 * lift);
  cam.pivot = [g.w / 2, 0, g.d / 2];
  const top = worldTop(s);
  cam.screenX = CX;
  cam.screenY = top + g.h * 2 - lift * 4;
  return { cam, frame: { swing, yaw, pitch: cam.pitch, scale: cam.scale, width: s.view.width } };
}

/** Row where the top of the world sits, so the world is centred in the play area. */
export function worldTop(s: TState): number {
  const h = s.grid.h * 2;
  const room = WORLD_BOTTOM + 1 - WORLD_TOP;
  return WORLD_TOP + Math.max(0, Math.floor((room - h) / 2));
}

/** The flat view's mapping from physics units to cells. */
export function physicsView(s: TState): PhysicsView {
  return new PhysicsView({ left: CX - s.view.width * 2, top: worldTop(s), cols: s.view.width * 4, rows: s.grid.h * 2, scale: 4 });
}

function faceStyle(s: TState, kind: number, n: FaceNormal, x: number, y: number, z: number): FaceStyle | undefined {
  const st = KIND_STYLE[kind] ?? KIND_STYLE[Kind.Stone]!;
  const h = hash3(x, y, z);
  let art = st.art[h % st.art.length]!;
  let fg = st.fg;
  let bg = st.bg;
  if (kind === Kind.Bridge) {
    // Bridges build up over half a second after their plate.
    const grp = s.level.groups?.find((gr) => gr.kind === Kind.Bridge && gr.boxes.some((b) => inBox(b, x, y, z)));
    const at = grp ? s.openedAt.get(grp.id) : undefined;
    if (at !== undefined) {
      const k = Math.min(1, (s.time - at) * 2.5 - (h % 7) * 0.06);
      if (k < 1) {
        fg = shade(rgb(255, 255, 220), Math.max(0.2, k));
        bg = shade(st.bg, Math.max(0, k));
        if (k < 0.5) art = ['.  .', ' .. '];
      }
    }
  }
  if (n[1] === 0 && st.top && s.grid.get(x, y + 1, z) === Kind.Empty) art = [st.top.replace(/./g, (c, i) => st.top![(i + h) % st.top!.length] ?? c), art[1]!];
  if (n[1] === 1) art = [st.top ?? art[0]!, st.top ?? art[1]!];
  return { art, fg, bg };
}

/** Bridges not built yet, as a faint dotted outline so you can see what a plate will make. */
const ghosts = new WeakMap<TState, VoxelGrid>();
function ghostGrid(s: TState): VoxelGrid {
  let g = ghosts.get(s);
  if (!g) {
    g = new VoxelGrid(s.grid.w, s.grid.h, s.grid.d);
    for (const grp of s.level.groups ?? []) if (grp.kind === Kind.Bridge) for (const b of grp.boxes) g.fill(b[0], b[1], b[2], b[3], b[4], b[5], 1);
    ghosts.set(s, g);
  }
  return g;
}

function inBox(b: [number, number, number, number, number, number], x: number, y: number, z: number): boolean {
  return x >= Math.min(b[0], b[3]) && x <= Math.max(b[0], b[3]) && y >= Math.min(b[1], b[4]) && y <= Math.max(b[1], b[4]) && z >= Math.min(b[2], b[5]) && z <= Math.max(b[2], b[5]);
}

/** Night sky with stars that slide as the world turns. */
function drawSky(buf: CellBuffer, yaw: number, time: number): void {
  for (let y = 0; y < buf.rows; y++) {
    const k = y / (buf.rows - 1);
    const bg = rgb(
      Math.round(8 + (34 - 8) * k),
      Math.round(10 + (26 - 10) * k),
      Math.round(22 + (52 - 22) * k),
    );
    for (let x = 0; x < buf.cols; x++) buf.set(x, y, ' ', C.star, bg);
  }
  const shift = (yaw / (Math.PI * 2)) * 240;
  for (let i = 0; i < 70; i++) {
    const h = hash3(i, 7, 3);
    const sx = (((h % 240) - shift) % 240 + 240) % 240;
    if (sx >= buf.cols) continue;
    const sy = 1 + ((h >>> 8) % (buf.rows - 6));
    const tw = 0.5 + 0.5 * Math.sin(time * (0.6 + ((h >>> 4) % 7) * 0.2) + i);
    const ch = (h >>> 12) % 9 === 0 ? '*' : (h >>> 12) % 3 === 0 ? '+' : '.';
    buf.set(Math.floor(sx), sy, ch, shade(C.star, 0.35 + 0.65 * tw));
  }
}

/** 3D frame of a prop in world space: centre and the three half-extent axes. */
function propBox(s: TState, p: PropState): { center: V3; axes: [V3, V3, V3] } {
  const size = propSize(p.def);
  const hw = size.r ?? size.hw;
  const hh = size.r ?? size.hh;
  const c = Math.cos(p.angle);
  const sn = Math.sin(p.angle);
  const y = s.grid.h - p.py;
  if (p.def.axis === 'x') {
    return { center: [p.a, y, p.def.at + 0.5], axes: [[c * hw, -sn * hw, 0], [-sn * hh, -c * hh, 0], [0, 0, PROP_DEPTH]] };
  }
  // The z plane is seen face on from view 1, where u = z and depth = w - x.
  return { center: [p.def.at + 0.5, y, p.a], axes: [[0, -sn * hw, c * hw], [0, -c * hh, -sn * hh], [-PROP_DEPTH, 0, 0]] };
}

function rampBox(s: TState, r: Ramp): { center: V3; axes: [V3, V3, V3] } {
  const t = 0.15;
  const da = r.a1 - r.a0;
  const dy = r.y1 - r.y0;
  const len = Math.hypot(da, dy);
  const ua = da / len;
  const uy = dy / len;
  // Normal pointing up from the slope.
  const na = -uy * Math.sign(ua || 1);
  const ny = Math.abs(ua);
  const ca = (r.a0 + r.a1) / 2 - na * t;
  const cy = (r.y0 + r.y1) / 2 - ny * t;
  if (r.axis === 'x') return { center: [ca, cy, r.at + 0.5], axes: [[(ua * len) / 2, (uy * len) / 2, 0], [na * t, ny * t, 0], [0, 0, 0.5]] };
  return { center: [r.at + 0.5, cy, ca], axes: [[0, (uy * len) / 2, (ua * len) / 2], [0, ny * t, na * t], [0.5, 0, 0]] };
}

const WOOD_FACE: FaceStyle = { art: ['=-=-', '-=-='], fg: C.wood, bg: C.woodBg };
const PROP_ART: Record<string, string[]> = { domino: [':', ':'], crate: ['+--+', '|><|'], weight: ['@'], seesaw: ['=-=-'] };

/** Draw the world: sky, voxels (3D), ramps and props, plates, the beacon and the marble. */
export function drawWorld(buf: CellBuffer, s: TState, lights: LightMap, options: { glow?: number } = {}): void {
  const { cam, frame } = cameraFor(s);
  drawSky(buf, frame.yaw, s.time);
  // The sky is behind everything.
  buf.depth.fill(Infinity);
  const half = s.view.depthSize / 2;
  drawVoxels(buf, s.grid, cam, {
    style: (kind, n, x, y, z) => faceStyle(s, kind, n, x, y, z),
    fog: (d) => 1 - 0.42 * Math.max(0, Math.min(1, (d + half) / (half * 2))),
  });
  if (s.level.groups?.some((grp) => grp.kind === Kind.Bridge && !s.opened.has(grp.id))) {
    const ghost: FaceStyle = { art: ['.  .', '    '], fg: rgb(150, 130, 80) };
    drawVoxels(buf, ghostGrid(s), cam, {
      style: (_k, _n, x, y, z) => (s.grid.get(x, y, z) === Kind.Empty ? ghost : undefined),
      light: () => 1,
    });
  }
  const turning = s.turning !== undefined;
  const pv = physicsView(s);

  // Plates sit on the voxel below; drawn as a thin slab at the bottom of their cell.
  for (const pl of s.plates) {
    const color = pl.pressed ? C.platePressed : C.plate;
    const face: FaceStyle = { art: [pl.pressed ? '____' : '_==_'], fg: color, bg: pl.pressed ? rgb(20, 70, 30) : rgb(70, 54, 24) };
    drawBox(buf, cam, [pl.x + 0.5, pl.y + 0.08, pl.z + 0.5], [[0.42, 0, 0], [0, 0.08, 0], [0, 0, 0.42]], face);
  }

  // Ramps and props: physics outlines when flat (crisp at any angle), 3D boxes while turning.
  if (turning) {
    for (const r of s.level.ramps ?? []) {
      const b = rampBox(s, r);
      drawBox(buf, cam, b.center, b.axes, WOOD_FACE);
    }
    for (const p of s.props) {
      const b = propBox(s, p);
      drawBox(buf, cam, b.center, b.axes, propFace(p));
      if (p.def.kind === 'seesaw') {
        const c: V3 = p.def.axis === 'x' ? [p.def.a, s.grid.h - (s.grid.h - p.def.y) - 0.35, p.def.at + 0.5] : [p.def.at + 0.5, p.def.y - 0.35, p.def.a];
        drawBox(buf, cam, c, [[0.12, 0, 0], [0, 0.22, 0], [0, 0, 0.12]], WOOD_FACE);
      }
    }
  } else {
    for (const b of s.statics) if (b.tag === 'ramp') drawBody(buf, pv, b, { color: C.wood, fill: '=', fillColor: shade(C.wood, 0.7), bg: C.woodBg }, { dimSleeping: false });
    for (const p of s.props) {
      if (p.pivot) drawBody(buf, pv, p.pivot, { color: C.wood, fill: '|', bg: C.woodBg }, { dimSleeping: false });
      if (!p.body) continue;
      if (p.def.kind === 'weight' && !p.frozen) {
        // A heavy iron ball, drawn like the marble so it reads as round.
        const cx = Math.round(pv.cellX(p.body.x));
        const cy = Math.floor(pv.cellY(p.body.y));
        buf.set(cx - 1, cy, '(', rgb(220, 220, 232), rgb(60, 60, 76));
        buf.set(cx, cy, '@', rgb(240, 240, 250), rgb(60, 60, 76));
        buf.set(cx + 1, cy, ')', rgb(220, 220, 232), rgb(60, 60, 76));
        continue;
      }
      const style = p.frozen
        ? { color: C.frozen, fill: ':', fillColor: shade(C.frozen, 0.6), bg: C.frozenBg }
        : p.def.kind === 'weight'
          ? { color: rgb(200, 200, 215), fill: '@', fillColor: rgb(150, 150, 170), bg: rgb(50, 50, 64) }
          : p.def.kind === 'crate'
            ? { color: rgb(230, 180, 110), fill: 'x', fillColor: rgb(170, 120, 70), bg: rgb(64, 40, 18) }
            : { color: rgb(240, 236, 220), fill: ':', fillColor: rgb(200, 190, 170), bg: rgb(60, 56, 50) };
      drawBody(buf, pv, p.body, style, { dimSleeping: false, spokes: true });
    }
  }

  // Beacon: a lantern in its cell.
  const [bx, by, bz] = s.level.beacon;
  const bp = cam.project([bx + 0.5, by + 0.5, bz + 0.5]);
  const lit = s.won;
  const pulse = 0.75 + 0.25 * Math.sin(s.time * 4);
  const bFg = lit ? C.beaconLit : shade(C.beacon, pulse);
  const lantern = lit ? ['\\**/', '/**\\'] : [' /\\ ', '[<>]'];
  for (let r = 0; r < 2; r++)
    for (let k = 0; k < 4; k++) {
      const ch = lantern[r]![k]!;
      if (ch !== ' ') buf.setDepth(Math.round(bp[0] - 2 + k), Math.round(bp[1] - 1 + r), bp[2] - 0.6, ch, bFg, lit ? rgb(120, 90, 20) : undefined);
    }

  // Marble: always in front, so you never lose it behind a wall.
  const m = s.marble;
  const world = s.view.toWorld(m.x, s.depth);
  const mp = cam.project([world.x, s.grid.h - m.y, world.z]);
  const spokes = ['|', '/', '-', '\\'];
  const spoke = spokes[((Math.round((m.angle / Math.PI) * 4) % 4) + 4) % 4]!;
  const mx = Math.round(mp[0]);
  const my = Math.floor(mp[1]);
  const glow = options.glow ?? 0;
  const mbg = shade(C.marbleBg, 1 + glow);
  buf.set(mx - 1, my, '(', C.marble, mbg);
  buf.set(mx, my, spoke, C.marble, mbg);
  buf.set(mx + 1, my, ')', C.marble, mbg);

  // Light: dusk everywhere, the marble's own glow, the beacon, pressed plates.
  lights.clear(rgb(205, 200, 225));
  lights.add({ x: mx + 0.5, y: my + 0.5, color: rgb(150, 190, 255), radius: 14, intensity: 0.55 });
  lights.add({ x: bp[0], y: bp[1], color: rgb(255, 190, 90), radius: lit ? 40 : 16, intensity: lit ? 1.1 : 0.7, flicker: 0.15 }, undefined, s.time);
  for (const pl of s.plates) {
    if (!pl.pressed) continue;
    const p = cam.project([pl.x + 0.5, pl.y + 0.2, pl.z + 0.5]);
    lights.add({ x: p[0], y: p[1], color: rgb(110, 255, 150), radius: 10, intensity: 0.5 });
  }
  lights.shade(buf, (_x, y) => y < WORLD_TOP || y > WORLD_BOTTOM);
}

function propFace(p: PropState): FaceStyle {
  const art = PROP_ART[p.def.kind] ?? [':'];
  if (p.def.kind === 'weight') return { art, fg: rgb(200, 200, 215), bg: rgb(50, 50, 64) };
  if (p.def.kind === 'crate') return { art, fg: rgb(230, 180, 110), bg: rgb(64, 40, 18) };
  if (p.def.kind === 'seesaw') return WOOD_FACE;
  return { art, fg: rgb(240, 236, 220), bg: rgb(60, 56, 50) };
}

const SIDES = ['front', 'right', 'back', 'left'];

/** Compass of the four sides, the current one lit. */
export function viewLabel(turn: number): string {
  return SIDES[turn]!;
}

export function drawCompass(buf: CellBuffer, x: number, y: number, turn: number, swing: number): void {
  const marks = SIDES.map((name, i) => (i === turn ? `[${name}]` : ` ${name} `));
  let cx = x;
  for (let i = 0; i < 4; i++) {
    const on = i === turn;
    buf.text(cx, y, marks[i]!, on ? (swing > 0 ? C.accent : C.title) : C.dim, C.hudBg);
    cx += marks[i]!.length;
  }
}
