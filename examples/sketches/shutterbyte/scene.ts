import { hash3, noise1, Random } from '../../../src';
import { type Cam, Frame, type Layer, type RGB, type Scene, type Thing, G, mix } from './lens';

/** What a shot is scored on. */
export type Metric = 'subject' | 'thirds' | 'horizon' | 'focus' | 'exposure' | 'contrast' | 'balance' | 'depth' | 'moment';

export const METRICS: readonly Metric[] = ['subject', 'thirds', 'horizon', 'focus', 'exposure', 'contrast', 'balance', 'depth', 'moment'];

export const METRIC_LABEL: Record<Metric, string> = {
  subject: 'Framing',
  thirds: 'Thirds',
  horizon: 'Horizon',
  focus: 'Focus',
  exposure: 'Exposure',
  contrast: 'Contrast',
  balance: 'Balance',
  depth: 'Depth',
  moment: 'Moment',
};

/** One photo request on a scene: which subject, how big, and what matters most. */
export interface Assignment {
  title: string;
  /** One line shown when it is picked. */
  brief: string;
  /** Subject id the photo must show. */
  subject: number;
  /** Share of the frame the subject should fill, [min, max]. */
  fill: [number, number];
  /** Extra weight per metric (default 1 each; 0 leaves a metric out). */
  weights?: Partial<Record<Metric, number>>;
  /** Other subjects that must also be in the frame. */
  with?: number[];
}

export interface Limits {
  /** Sideways range. */
  x: [number, number];
  /** How far back (negative) and forward the camera may move. Default [-10, 30]. */
  z?: [number, number];
  /** Eye height range. Default [0.5, 12]. */
  h?: [number, number];
  /** Walking speed per second (default 6; small worlds move slower). */
  speed?: number;
  yaw: [number, number];
  pitch: [number, number];
  zoom: [number, number];
  focus: [number, number];
}

/** A built scene, ready to render. */
export interface Built {
  scene: Scene;
  /** Starting camera. */
  cam: Cam;
  limits: Limits;
  /** Mean brightness a good exposure lands near (night scenes are low key). */
  key: number;
  /** Subjects by id, for names and moments. */
  subjects: Thing[];
  /** How distances read on the camera: metres, or centimetres for a macro world (1 unit = 1 cm). */
  unit?: 'm' | 'cm';
}

export interface SceneDef {
  id: string;
  name: string;
  /** Time of day and place, shown under the name. */
  mood: string;
  /** The seed the assignments were made on; other seeds are free variations. */
  seed: number;
  assignments: Assignment[];
  build: (seed: number, w: number, h: number) => Built;
}

/** New frame for a mirror pass, sized like the view. */
export const mirrorFrame = (w: number, h: number) => new Frame(w, h);

/** A row of pines along x: the crest height added by the trees at x (triangle spikes). */
export function pines(seed: number, spacing: number, tall: number, x: number): number {
  const k = Math.floor(x / spacing);
  let best = 0;
  for (let j = k - 2; j <= k + 2; j++) {
    if (hash3(j, seed, 7) < 0.18) continue;
    const cx = (j + hash3(j, seed, 1)) * spacing;
    const hgt = tall * (0.55 + 0.6 * hash3(j, seed, 2));
    const half = hgt * 0.22;
    const dx = Math.abs(x - cx);
    if (dx < half) {
      // Tiered: little notches every third of the height.
      const tier = 1 - dx / half;
      const notch = 0.06 * hgt * Math.abs(Math.sin(tier * Math.PI * 3));
      best = Math.max(best, hgt * tier - notch);
    }
  }
  return best;
}

/** Sky stars: a sparse field fixed to view angles. Returns brightness 0..1 for the cell around (a, v), or 0. */
export function star(a: number, v: number, da: number, dv: number, density: number, seed = 0): number {
  // Stars live on a grid of angle buckets, each at a hashed spot inside its
  // bucket; a cell shows the brightest star whose spot falls inside it.
  const step = 0.006;
  const x0 = Math.floor((a - da / 2) / step);
  const x1 = Math.floor((a + da / 2) / step);
  const y0 = Math.floor((v - dv / 2) / step);
  const y1 = Math.floor((v + dv / 2) / step);
  let best = 0;
  for (let y = y0; y <= y1 && y - y0 < 8; y++) {
    for (let x = x0; x <= x1 && x - x0 < 8; x++) {
      const h = hash3(x, y, seed + 991);
      if (h >= density) continue;
      const sa = (x + hash3(x, y, seed + 17)) * step;
      const sv = (y + hash3(x, y, seed + 29)) * step;
      if (sa < a - da / 2 || sa >= a + da / 2 || sv < v - dv / 2 || sv >= v + dv / 2) continue;
      best = Math.max(best, 0.35 + (0.65 * h) / density);
    }
  }
  return best;
}

export const starGlyph = (b: number, tw: number) => G(b > 0.92 ? (tw > 0.5 ? '*' : '+') : b > 0.7 ? '+' : b > 0.5 ? '.' : '.');

/** Flying birds far off, as tiny things drifting across. */
export function flock(seed: number, n: number, depth: number, y: number, speed: number, color: RGB): Thing[] {
  const r = new Random(seed);
  const out: Thing[] = [];
  for (let k = 0; k < n; k++) {
    const ox = r.range(-80, 80);
    const oy = y + r.range(-6, 6);
    const ph = r.range(0, 6);
    const sp = speed * r.range(0.85, 1.15);
    const span = 600;
    out.push({
      id: 0,
      name: 'bird',
      depth,
      at: (t) => [((ox + t * sp + span * 10) % span) - span / 2, oy + Math.sin(t * 0.7 + ph) * 1.2],
      bounds: [-0.5, -0.2, 0.5, 0.3],
      sdf: (x, yy, t) => {
        const flap = Math.sin(t * 9 + ph) * 0.18;
        return Math.min(
          Math.hypot(x + 0.22, yy - flap - (x + 0.22) * 0) - 0.12,
          Math.hypot(x - 0.22, yy - flap) - 0.12,
        );
      },
      paint: (_x, _y, _in, _fine, i, f) => {
        f.glyph[i] = G('v');
        f.setFg(i, color);
      },
      rim: color,
      tiny: 'v',
    });
  }
  return out;
}

/** Wisps of mist low over water or ground at one depth. */
export function mistPaint(seed: number, color: RGB, top: number, strength: number) {
  return (x: number, y: number, i: number, f: Frame, t: number): boolean => {
    if (y > top || y < -1) return false;
    const n = noise1(x * 0.05 + t * 0.03, seed) * 0.6 + noise1(x * 0.17 - t * 0.05 + y * 0.3, seed + 3) * 0.4;
    const k = Math.max(0, n - 0.35) * strength * (1 - Math.max(0, y) / top);
    if (k <= 0.02) return false;
    f.mixBg(i, color, Math.min(0.7, k));
    if (k > 0.42 && f.glyph[i] === 32 && hash3(Math.floor(x * 2), Math.floor(y * 3), 5) < 0.4) {
      f.glyph[i] = G('~');
      f.setFg(i, mix(color, [1, 1, 1], 0.2), 0.9);
    } else if (f.glyph[i] !== 32) f.mixFg(i, color, Math.min(0.6, k));
    return true;
  };
}

export type { Layer };

/**
 * A layer drawn last that boxes every cell showing a subject drawn by a
 * ridge or the sky (which have no shape of their own), so framing can score it.
 */
export function boxMark(id: number): Layer {
  return {
    depth: -1,
    reflects: false,
    draw(f: Frame, c: { mirror: boolean }) {
      if (c.mirror) return;
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (let i = 0; i < f.size; i++) {
        if (f.id[i] !== id) continue;
        const x = i % f.w;
        const y = (i - x) / f.w;
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x + 1);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y + 1);
      }
      if (x1 > x0) f.boxes.set(id, { x0, y0, x1, y1 });
    },
  };
}
