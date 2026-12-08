import { fbm2, hash3, noise1, sdBox, sdCapsule, sdCircle, sdEllipse, sdTaper, sdTriangle, smoothUnion } from '../../../../src';
import { G, hexc, mix, PlaneLayer, type RGB, RidgeLayer, ramp, SkyLayer, smoothstep, type Thing, ThingLayer } from '../lens';
import type { Built, SceneDef } from '../scene';

/**
 * Undergrowth: a macro world after rain, where one unit is a centimetre.
 * Grass blades tower like trees, dew hangs from a leaf tip and holds the
 * whole garden upside down, a ladybug opens its wing cases on a stem and an
 * ant hauls a scrap of leaf along a twig. Focus is razor thin this close.
 */

/** The soft, out-of-focus garden far behind: greens with gold light. */
const BACK: [number, RGB][] = [
  [-0.1, hexc('#2a4a20')],
  [0.05, hexc('#4a7a34')],
  [0.25, hexc('#8ab050')],
  [0.5, hexc('#c8d890')],
  [1.0, hexc('#e8f0c8')],
];

export const LADYBUG = 1;
export const DEWDROP = 2;
export const ANT = 3;

/** Tall blades of grass: the crest height at x from a row of thin spikes. */
function blades(seed: number, spacing: number, tall: number, x: number): number {
  const k = Math.floor(x / spacing);
  let best = 0;
  for (let j = k - 3; j <= k + 3; j++) {
    const cx = (j + hash3(j, seed, 1)) * spacing;
    const hgt = tall * (0.35 + 0.8 * hash3(j, seed, 2));
    const lean = (hash3(j, seed, 3) - 0.5) * hgt * 0.5;
    const half = spacing * 0.3;
    // A blade leans: its tip sits lean to the side of its root.
    for (let s = 0; s <= 1; s += 0.25) {
      const px = cx + lean * s * s;
      const w = half * (1 - s * 0.85);
      if (Math.abs(x - px) < w) best = Math.max(best, hgt * (s + (1 - Math.abs(x - px) / w) * 0.25));
    }
  }
  return best;
}

function build(seed: number): Built {
  const sky = new SkyLayer((a, v, t, i, f) => {
    // Everything back here is blur: blobs of leaf and light.
    const n = fbm2(a * 4, v * 4, seed + 2, 3);
    let c = mix(ramp(BACK, v), hexc('#2a5020'), smoothstep(0.45, 0.7, n) * 0.6);
    const sun = Math.exp(-Math.hypot(a - 0.35, v - 0.42) * 5);
    c = mix(c, [1.2, 1.1, 0.75], Math.min(0.8, sun));
    // Glints of light through leaves become bokeh when the lens is close.
    const cell = 0.035;
    const gx = Math.floor(a / cell);
    const gy = Math.floor(v / cell);
    const hsh = hash3(gx, gy, seed + 7);
    if (hsh < 0.045 && v > -0.05) {
      const cxa = (gx + 0.5) * cell;
      const cyv = (gy + 0.5) * cell;
      if (Math.abs(a - cxa) < f.da * 0.6 && Math.abs(v - cyv) < f.dv * 0.6) {
        f.glyph[i] = G('*');
        f.setFg(i, mix([1.4, 1.3, 0.9], [1, 1.3, 1], hsh * 4));
        f.light[i] = 1;
      }
    }
    void t;
    f.setBg(i, c);
  });

  const farGrass = new RidgeLayer(240, {
    height: (x) => 20 + blades(seed + 1, 7, 90, x),
    body: (x, y) => mix(hexc('#2a5a28'), hexc('#6a9a48'), smoothstep(0, 90, y + noise1(x / 20, seed) * 20)),
    rim: hexc('#a8d880'),
    haze: [hexc('#a8c878'), 0.35],
  });
  const midGrass = new RidgeLayer(70, {
    height: (x) => blades(seed + 2, 3.2, 38, x),
    body: (x, y) => mix(hexc('#1e4a1c'), hexc('#5a9038'), smoothstep(0, 30, y)),
    rim: hexc('#c8f0a0'),
    texture: (x, y, below, fine) => (below > 1 && hash3(Math.floor(x / fine), Math.floor(y / fine), 4) < 0.15 ? G('|') : 32),
    ink: () => hexc('#7ab858'),
    // Dew beads on the blades.
    lit: (x, y) => hash3(Math.floor(x * 1.2), Math.floor(y * 0.8), seed + 3) < 0.008,
    litColor: [1.3, 1.4, 1.3],
  });

  const ground = new PlaneLayer({
    near: 0.2,
    far: 240,
    depth: 240,
    paint: (x, z, fine, i, f) => {
      const n = fbm2(x * 0.3, z * 0.3, seed + 5, 3);
      f.setBg(i, mix(hexc('#2a3a18'), hexc('#5a6a28'), n));
      const hsh = hash3(Math.floor(x / Math.max(0.15, z * f.da)), Math.floor(z / Math.max(0.15, fine)), 6);
      if (hsh < 0.3) {
        f.glyph[i] = G(hsh < 0.01 ? 'o' : hsh < 0.12 ? '*' : ',');
        f.setFg(i, hsh < 0.01 ? hexc('#c8e8f8') : hexc('#8ab048'));
        if (hsh < 0.004) f.light[i] = 1;
      }
    },
  });

  // ---- a twig and the ant hauling a leaf scrap along it
  const twig: Thing = {
    id: 0,
    name: 'twig',
    depth: 34,
    at: () => [-6, 2.5],
    bounds: [-22, -3, 22, 3],
    sdf: (x, y) => Math.min(sdCapsule(x, y, -22, -2.5, 22, 1.2, 0.55), sdCapsule(x, y, 6, 0.3, 11, 3, 0.25)),
    paint: (x, y, _in, fine, i, f) => {
      f.setBg(i, mix(hexc('#4a3020'), hexc('#7a5838'), smoothstep(-0.5, 0.5, y - x * 0.085)));
      f.glyph[i] = hash3(Math.floor(x / Math.max(fine * 0.5, 0.1)), Math.floor(y / fine), 2) < 0.35 ? G('=') : 32;
      f.setFg(i, hexc('#9a7850'));
    },
    rim: hexc('#c8a878'),
    edge: hexc('#3a2418'),
  };
  const antU = (t: number) => ((t * 1.6) % 52) - 26;
  const ant: Thing = {
    id: ANT,
    name: 'ant',
    depth: 33.8,
    at: (t) => {
      const u = antU(t);
      return [-6 + u, 2.5 + 0.55 + (u + 22) * (3.7 / 44) - 2.5 + 0.1];
    },
    bounds: [-2.4, -0.3, 2.6, 3.4],
    sdf: (x, y, t) => {
      const step = Math.sin(t * 14);
      const abd = sdEllipse(x + 1.15, y - 0.55, 0.75, 0.48);
      const thorax = sdEllipse(x, y - 0.55, 0.45, 0.26);
      const head = sdCircle(x - 0.8, y - 0.65, 0.33);
      const legs = Math.min(
        sdCapsule(x, y, -0.2, 0.45, -0.6 + step * 0.25, 0, 0.05),
        sdCapsule(x, y, 0, 0.45, 0.1 - step * 0.25, 0, 0.05),
        sdCapsule(x, y, 0.2, 0.45, 0.7 + step * 0.25, 0, 0.05),
      );
      const ant2 = sdCapsule(x, y, -0.95, 0.85, -1.4, 1.35, 0.04);
      // The leaf scrap, held high in the mandibles.
      const leaf = sdEllipse(x + 0.6, y - 2.3, 1.6 + 0.05 * step, 0.85);
      const stem = sdCapsule(x, y, -0.95, 0.75, -0.6, 1.6, 0.06);
      return Math.min(smoothUnion(smoothUnion(abd, thorax, 0.15), head, 0.1), legs, ant2, leaf, stem);
    },
    paint: (x, y, _in, _fine, i, f) => {
      if (y > 1.45) {
        f.setBg(i, mix(hexc('#5a9a30'), hexc('#a8d048'), smoothstep(1.5, 3, y + x * 0.2)));
        f.glyph[i] = Math.abs(y - 2.3 - x * 0.1) < 0.12 ? G('-') : G('"');
        f.setFg(i, hexc('#d8f088'));
        return;
      }
      f.setBg(i, hexc('#2a1410'));
      f.glyph[i] = Math.hypot(x - 0.9, y - 0.72) < 0.1 ? G('.') : 32;
      f.setFg(i, hexc('#c88060'));
    },
    rim: hexc('#e8a888'),
    edge: hexc('#1a0c08'),
    tiny: 'a',
    moment: (t) => Math.max(0, 1 - Math.abs(antU(t) - 4) / 14),
  };

  // ---- a stem with the ladybug
  const stemX = 6;
  const wings = (t: number) => {
    const p = t % 13;
    return p > 8 && p < 12 ? Math.min(1, (p - 8) * 2.5, (12 - p) * 2.5) : 0;
  };
  const stem: Thing = {
    id: 0,
    name: 'stem',
    depth: 18.2,
    at: () => [stemX, 0],
    bounds: [-4, 0, 5, 11],
    sdf: (x, y) =>
      Math.min(
        sdTaper(x, y, 0, 0, 0.5, 10.5, 0.4, 0.25),
        // A leaf off to the side.
        sdEllipse((x - 2.6) * 0.95 + (y - 5.5) * 0.35, (y - 5.5) * 0.95 - (x - 2.6) * 0.35, 2.4, 0.7),
      ),
    paint: (x, y, _in, fine, i, f) => {
      const vein = Math.abs((y - 5.5) * 0.95 - (x - 2.6) * 0.35) < Math.max(0.06, fine * 0.3) && x > 0.6;
      f.setBg(i, mix(hexc('#3a7a28'), hexc('#7ab848'), smoothstep(-1, 1, x - 0.2)));
      f.glyph[i] = vein ? G('-') : x > 0.6 ? 32 : G('|');
      f.setFg(i, hexc('#b0e080'));
    },
    rim: hexc('#c8f0a0'),
    edge: hexc('#2a5a20'),
  };
  const ladybug: Thing = {
    id: LADYBUG,
    name: 'ladybug',
    depth: 18,
    at: () => [stemX + 0.4, 11.2],
    bounds: [-1.8, -1.2, 1.8, 1.6],
    sdf: (x, y, t) => {
      const k = wings(t);
      const shellL = sdEllipse(x + 0.05 + k * 0.5, y - k * 0.35, 0.95, 0.72);
      const shellR = sdEllipse(x - 0.05 - k * 0.5, y - k * 0.35, 0.95, 0.72);
      const shell = k > 0.05 ? Math.min(sdEllipse(x + 0.6 * k + 0.3, y - 0.2 - k * 0.5, 0.75, 0.62), sdEllipse(x - 0.6 * k - 0.3, y - 0.2 - k * 0.5, 0.75, 0.62)) : Math.min(shellL, shellR);
      const head = sdEllipse(x, y + 0.75, 0.45, 0.3);
      const hind = k > 0.05 ? Math.min(sdTriangle(x, y, -0.1, 0, -1.7 * k, -0.4, -1.4 * k, 0.6), sdTriangle(x, y, 0.1, 0, 1.7 * k, -0.4, 1.4 * k, 0.6)) : Infinity;
      return Math.min(shell, head, hind, sdBox(x, y - 0.05, 0.6, 0.55));
    },
    paint: (x, y, _in, fine, i, f, t) => {
      const k = wings(t);
      if (y < -0.5) {
        f.setBg(i, hexc('#141010'));
        f.glyph[i] = Math.abs(Math.abs(x) - 0.2) < 0.08 && y < -0.7 ? G('o') : 32;
        f.setFg(i, hexc('#f8f0e8'));
        return;
      }
      const spots = [
        [-0.45, 0.25],
        [0.45, 0.25],
        [-0.3, -0.2],
        [0.3, -0.2],
        [-0.55, 0.0],
        [0.55, 0.0],
        [0, 0.45],
      ];
      const inSpot = spots.some(([sx, sy]) => Math.hypot(x - sx! * (1 + k), y - sy! - k * 0.4) < 0.16);
      if (k > 0.3 && Math.abs(x) < 1.6 * k && y < 0.4 && y > -0.4 && !inSpot && Math.abs(x) > 0.7) {
        // The thin hind wings, see-through.
        f.setBg(i, hexc('#8a8478'));
        f.glyph[i] = G(':');
        f.setFg(i, hexc('#e0d8c8'));
        return;
      }
      f.setBg(i, inSpot ? hexc('#141010') : mix(hexc('#b01810'), hexc('#ff4a2a'), smoothstep(-0.6, 0.7, y - x * 0.3)));
      const shine = Math.hypot(x + 0.35, y - 0.45) < Math.max(0.12, fine * 0.4);
      f.glyph[i] = shine ? G('o') : Math.abs(x) < Math.max(0.04, fine * 0.25) && k < 0.05 ? G('|') : 32;
      f.setFg(i, shine ? [1.5, 1.4, 1.3] : hexc('#4a0808'));
      if (shine) f.light[i] = 1;
    },
    rim: hexc('#ffd0b8'),
    edge: hexc('#601008'),
    tiny: 'o',
    moment: wings,
  };

  // ---- dew drop hanging from a leaf tip, holding the garden upside down
  const dropX = -2.5;
  const swell = (t: number) => (t % 9) / 9;
  const leafTip: Thing = {
    id: 0,
    name: 'leaf',
    depth: 10.2,
    at: () => [dropX, 7.6],
    bounds: [-9, -0.4, 1, 3],
    sdf: (x, y) => sdTaper(x, y, -9, 2.4, 0, 0, 1.4, 0.12),
    paint: (x, y, _in, fine, i, f) => {
      const vein = Math.abs(y - (-x * 2.4) / 9) < Math.max(0.05, fine * 0.3);
      f.setBg(i, mix(hexc('#2a6a24'), hexc('#6ab040'), smoothstep(-1, 1, y + x * 0.2)));
      f.glyph[i] = vein ? G('\\') : 32;
      f.setFg(i, hexc('#a8e078'));
    },
    rim: hexc('#c8f0a0'),
    edge: hexc('#1a4a18'),
  };
  const dropR = (t: number) => 0.55 + 0.45 * swell(t);
  const drop: Thing = {
    id: DEWDROP,
    name: 'dew drop',
    depth: 10,
    at: (t) => [dropX, 7.6 - (swell(t) > 0.97 ? (swell(t) - 0.97) * 200 : 0)],
    bounds: [-1.1, -2.1, 1.1, 0.2],
    sdf: (x, y, t) => {
      const r = dropR(t);
      return smoothUnion(sdCircle(x, y + r + 0.05, r), sdCapsule(x, y, 0, 0, 0, -r * 0.6, 0.08), 0.25);
    },
    paint: (x, y, _in, fine, i, f, t) => {
      const r = dropR(t);
      const u = x / r;
      const v = (y + r + 0.05) / r;
      // The garden seen through the drop, flipped: sky gold below, grass above.
      const flipV = -v;
      const scene = mix(hexc('#3a7a30'), hexc('#e8e0a0'), smoothstep(-0.4, 0.6, flipV));
      f.setBg(i, mix(scene, [0.9, 1, 1.05], 0.25));
      const glint = Math.hypot(u + 0.35, v - 0.4) < Math.max(0.18, fine * 0.4 / r);
      const ring = Math.hypot(u, v) > 0.85;
      if (glint) {
        f.glyph[i] = G('*');
        f.setFg(i, [1.8, 1.8, 1.7]);
        f.light[i] = 1;
      } else if (ring) {
        f.glyph[i] = G(u < 0 ? '(' : ')');
        f.setFg(i, hexc('#e8f8f0'));
      } else {
        f.glyph[i] = flipV > 0.1 && hash3(Math.floor(u * 6), Math.floor(v * 6), 4) < 0.3 ? G('"') : 32;
        f.setFg(i, hexc('#2a5a20'));
      }
    },
    rim: hexc('#f0fff8'),
    round: true,
    tiny: 'o',
    // The fattest drop, just before it falls.
    moment: (t) => smoothstep(0.6, 0.95, swell(t)) * (swell(t) < 0.97 ? 1 : 0),
  };

  // A mushroom off to the left, for depth.
  const mushroom: Thing = {
    id: 0,
    name: 'mushroom',
    depth: 46,
    at: () => [-22, 0],
    bounds: [-5, 0, 5, 9],
    sdf: (x, y) => Math.min(sdTaper(x, y, 0, 0, 0.3, 6.5, 1.1, 0.8), Math.max(sdEllipse(x, y - 6.5, 4.8, 2.6), -(y - 6.2))),
    paint: (x, y, _in, fine, i, f) => {
      if (y > 6.25) {
        f.setBg(i, mix(hexc('#a85030'), hexc('#e8a060'), smoothstep(6, 9, y)));
        const dot = hash3(Math.floor(x / 1.2), Math.floor(y / 1.1), 4) < 0.25;
        f.glyph[i] = dot ? G('o') : 32;
        f.setFg(i, hexc('#fff0d8'));
        return;
      }
      f.setBg(i, hexc('#e8dcc8'));
      f.glyph[i] = hash3(Math.floor(x / fine), Math.floor(y / fine), 9) < 0.2 ? G('|') : 32;
      f.setFg(i, hexc('#b8a890'));
    },
    rim: hexc('#fff0e0'),
    edge: hexc('#8a6a50'),
  };

  const things = [mushroom, twig, ant, stem, ladybug, leafTip, drop];
  return {
    scene: { layers: [sky, farGrass, midGrass, ground, ...things.map((th) => new ThingLayer(th.depth, [th]))], things },
    cam: { x: 0, z: 0, h: 6, yaw: 0, pitch: 0.12, zoom: 1, roll: 0, focus: 18, ev: 0, aperture: 6 },
    limits: { x: [-25, 25], z: [-15, 14], h: [0.6, 24], speed: 4, yaw: [-0.9, 0.9], pitch: [-0.4, 0.7], zoom: [1, 4], focus: [1, 3000] },
    key: 0.32,
    subjects: [ladybug, drop, ant],
    unit: 'cm',
  };
}

export const undergrowth: SceneDef = {
  id: 'undergrowth',
  name: 'Undergrowth',
  mood: 'a macro world after rain, in centimetres',
  seed: 61,
  build: (seed) => build(seed),
  assignments: [
    { title: 'Lift-off', brief: 'The ladybug opening its wing cases. Focus is paper thin: press F on it.', subject: LADYBUG, fill: [0.01, 0.2], weights: { moment: 2, focus: 2.5, horizon: 0 } },
    { title: 'A world in a drop', brief: 'The dew drop at its fattest, just before it falls, sharp against the blur.', subject: DEWDROP, fill: [0.005, 0.15], weights: { moment: 1.5, focus: 2.5, contrast: 1, horizon: 0 } },
    { title: 'Heavy load', brief: 'The ant hauling its leaf along the twig, mid-stride.', subject: ANT, fill: [0.01, 0.2], weights: { focus: 2, thirds: 1.5, horizon: 0 } },
  ],
};
