import { fbm1, fbm2, hash3, noise1, noise2, ridge1, sdBox, sdCapsule, sdEllipse, sdTaper, sdTriangle, smoothUnion } from '../../../../src';
import { type Frame, G, hexc, mix, PlaneLayer, type RGB, RidgeLayer, ramp, SkyLayer, smoothstep, SprinkleLayer, type Thing, ThingLayer } from '../lens';
import { type Built, flock, mirrorFrame, type SceneDef, star, starGlyph } from '../scene';

/**
 * Saltlight: a headland at dusk. The sun sinks into the sea, a striped
 * lighthouse sweeps its beam across the bay, a sailboat drifts home and,
 * every so often, a whale lifts its tail out of the water.
 */

const SKY: [number, RGB][] = [
  [-0.05, hexc('#ff7a3c')],
  [0.0, hexc('#ff8a4a')],
  [0.04, hexc('#f06a5a')],
  [0.12, hexc('#b0507a')],
  [0.25, hexc('#5a3a78')],
  [0.5, hexc('#221c4a')],
  [0.9, hexc('#0c0c22')],
];

export const LIGHTHOUSE = 1;
export const BOAT = 2;
export const WHALE = 3;
export const SUN = 4;

function build(seed: number, w: number, h: number): Built {
  const reflection = mirrorFrame(w, h);
  const sunA = -0.35 + (hash3(seed, 3) - 0.5) * 0.2;
  const sunV = (t: number) => 0.06 - ((t * 0.0006) % 0.08);
  const lhX = 95;
  const lhD = 150;
  const cliffTop = (x: number) => (x < 40 ? -30 : 22 + 10 * fbm1(x / 30, seed + 1) + smoothstep(40, 60, x) * 8);
  const lhBase = cliffTop(lhX);
  // Beam direction: 0 = toward the viewer.
  const beam = (t: number) => (t * 0.9) % (Math.PI * 2);

  const sky = new SkyLayer((a, v, t, i, f) => {
    let c = ramp(SKY, v);
    const d = Math.hypot((a - sunA) * 0.7, v - sunV(t));
    const glow = Math.exp(-d * 6) * 0.8 + Math.exp(-d * 30) * 1.2;
    c = mix(c, [1.3, 0.75, 0.4], Math.min(1, glow));
    // Long lit cloud streaks.
    const n = fbm2(a * 1.6 + t * 0.003, v * 22, seed + 3, 4);
    const band = smoothstep(0.03, 0.08, v) * (1 - smoothstep(0.22, 0.35, v));
    const cl = Math.max(0, n - 0.5) * 3.2 * band;
    if (cl > 0) {
      const lit = mix(hexc('#ff9a70'), hexc('#ffd0a0'), Math.min(1, glow * 1.5));
      c = mix(c, mix(hexc('#6a3060'), lit, smoothstep(0.1, 0.5, cl)), Math.min(0.9, cl));
      if (cl > 0.3) {
        f.glyph[i] = G(cl > 0.6 ? '=' : '-');
        f.setFg(i, mix(lit, [1.1, 1, 0.9], 0.2));
      }
    } else if (v > 0.25) {
      const s = star(a, v, f.da, f.dv, 0.02, seed);
      if (s > 0) {
        f.glyph[i] = starGlyph(s, 0);
        f.setFg(i, [0.85, 0.8, 1], s * smoothstep(0.25, 0.5, v));
        if (s > 0.85) f.light[i] = 1;
      }
    }
    // The lighthouse beam: a soft wedge in the sky from the lamp.
    const lampA = (lhX - 0) / lhD;
    const lampV = (lhBase + 17.5 - 1.7) / lhD;
    const b = beam(t);
    const dir = Math.sin(b);
    const facing = Math.cos(b);
    if (facing < 0.98) {
      const len = 0.9 * Math.abs(dir) + 0.05;
      const ang = Math.atan2(v - lampV, (a - lampA) * Math.sign(dir || 1));
      const along = (a - lampA) * Math.sign(dir || 1);
      if (along > 0 && along < len) {
        const width = 0.012 + along * 0.06;
        const k = Math.exp(-((v - lampV - along * 0.02) ** 2) / (width * width)) * (1 - along / len) * (0.4 + 0.6 * Math.abs(dir));
        if (k > 0.03) {
          c = mix(c, [1.3, 1.2, 0.95], k * 0.55);
          if (k > 0.25 && f.glyph[i] === 32) {
            f.glyph[i] = G('-');
            f.setFg(i, [1.4, 1.3, 1]);
          }
        }
      }
      void ang;
    }
    f.setBg(i, c);
  });

  const farHead = new RidgeLayer(4000, {
    height: (x) => (x < -300 ? 60 + 140 * ridge1(x / 700, seed + 4, 4) : -50 + 40 * noise1(x / 300, seed)),
    body: () => hexc('#3a2a52'),
    rim: hexc('#c07090'),
    haze: [hexc('#e07a6a'), 0.35],
  });

  const cliff = new RidgeLayer(lhD + 2, {
    height: cliffTop,
    body: (_x, y, below, slope) => {
      const rock = mix(hexc('#4a3040'), hexc('#2a1c28'), smoothstep(0, 25, below));
      const grass = smoothstep(2.5, 0.5, below);
      return mix(rock, hexc('#3a4a30'), grass).map((k) => k * (slope < 0 ? 1.15 : 0.9)) as RGB;
    },
    rim: hexc('#ffb080'),
    texture: (x, y, below, fine) => {
      const n = hash3(Math.floor(x / fine), Math.floor(y / fine), 61);
      if (below < 2) return n < 0.5 ? G('"') : n < 0.6 ? G(',') : 32;
      return n < 0.04 ? G('#') : n < 0.1 ? G('%') : n < 0.2 ? G(':') : 32;
    },
    ink: (_x, _y, below) => (below < 2 ? hexc('#6a8a50') : hexc('#5a4050')),
    haze: [hexc('#e07a6a'), 0.06],
  });

  // Dark rocks in the foreground surf.
  const rocks = new RidgeLayer(9, {
    height: (x) => (x < -6 ? -1.2 + 2.2 * fbm1(x / 2.5, seed + 7) + smoothstep(-6, -12, x) * 1.5 : -3),
    body: (_x, _y, below) => mix(hexc('#20161e'), hexc('#0e0a10'), smoothstep(0, 1.5, below)),
    rim: hexc('#e08060'),
    texture: (x, y, _b, fine) => (hash3(Math.floor(x / fine), Math.floor(y / fine), 71) < 0.2 ? G('%') : 32),
    ink: () => hexc('#3a2a34'),
  });

  const sea = new PlaneLayer(
    {
      near: 2,
      far: 9000,
      depth: 9000,
      mirror: { tint: hexc('#1a2a4a'), amount: 0.3, ripple: 1.6 },
      paint: (x, z, fine, i, f, t, m) => {
        const r = m!;
        const k = 0.6 + 0.15 * smoothstep(50, 2000, z);
        const deep = mix(hexc('#1a2240'), hexc('#3a2a50'), smoothstep(100, 3000, z));
        const bg = mix(r.bg, deep, 0.45).map((c) => c * k) as RGB;
        f.setBg(i, bg);
        const sc = 1 / Math.max(0.6, z * f.da * 2.5);
        const wave = noise2(x * sc * 2.4 + t * 0.3, z * 0.8 / Math.max(0.6, fine) - t * 0.4, 21) * 1.1 + noise1(z * 0.9 - t * 0.5, 9) * 0.3;
        const lum = r.bg[0] * 0.4 + r.bg[1] * 0.5 + r.bg[2] * 0.1;
        if (lum > 0.8 && wave > 0.55) {
          // The sun's road of glitter.
          f.glyph[i] = G(wave > 0.95 ? '*' : wave > 0.75 ? '+' : '-');
          f.setFg(i, [1.4, 0.95, 0.6]);
          if (wave > 0.95) f.light[i] = 1;
        } else if (wave > 0.98) {
          f.glyph[i] = G(z < 25 ? '^' : '~');
          f.setFg(i, mix(bg, [1, 0.8, 0.8], 0.4));
        } else if (wave < 0.18 && z < 60) {
          f.glyph[i] = G('-');
          f.setFg(i, mix(bg, [0.6, 0.5, 0.7], 0.3));
        }
        // Surf foam at the rocks.
        if (z < 12 && x < -5 && noise1(x * 2 + t * 1.5, 3) > 0.7) {
          f.glyph[i] = G(noise1(x * 3, 5) > 0.5 ? '*' : '~');
          f.setFg(i, [1, 0.9, 0.85]);
        }
      },
    },
    reflection,
  );

  const lighthouse: Thing = {
    id: LIGHTHOUSE,
    name: 'lighthouse',
    depth: lhD,
    at: () => [lhX, lhBase],
    bounds: [-3.4, -0.2, 3.4, 19],
    sdf: (x, y) => {
      const tower = sdTaper(x, y, 0, 0, 0, 14, 2.2, 1.3);
      const gallery = sdBox(x, y - 14.3, 2, 0.35);
      const lamp = sdBox(x, y - 15.6, 1.05, 1.0);
      const roof = sdTriangle(x, y, -1.5, 16.5, 1.5, 16.5, 0, 18.6);
      const house = sdBox(x - 2.6, y - 1.2, 1.3, 1.2);
      return Math.min(tower, gallery, lamp, roof, house);
    },
    paint: (x, y, inside, fine, i, f, t) => {
      if (y > 14.6 && y < 16.6 && Math.abs(x) < 1.05) {
        const b = beam(t);
        const glow = 0.6 + 0.8 * Math.max(0, Math.cos(b)) ** 4;
        f.setBg(i, [1.3 * glow, 1.15 * glow, 0.7 * glow]);
        f.glyph[i] = G(Math.cos(b) > 0.9 ? '@' : '#');
        f.setFg(i, [1.6, 1.5, 1.1]);
        f.light[i] = 1;
        return;
      }
      if (y > 16.5) {
        f.setBg(i, hexc('#5a1a1e'));
        f.glyph[i] = G(x < 0 ? '/' : '\\');
        f.setFg(i, hexc('#a04040'));
        return;
      }
      if (x > 1.4 && y < 2.4) {
        f.setBg(i, hexc('#c8b8a8').map((k) => k * 0.7) as RGB);
        const win = Math.abs(x - 2.7) < 0.4 && Math.abs(y - 1.2) < 0.4;
        f.glyph[i] = win ? G('#') : 32;
        f.setFg(i, [1.4, 1.0, 0.5]);
        if (win) f.light[i] = 1;
        return;
      }
      const stripe = Math.floor(y / 3) % 2 === 0;
      const lit = 0.75 + 0.35 * smoothstep(1.5, -1.5, x);
      const base = stripe ? hexc('#e8ded0') : hexc('#b8323a');
      f.setBg(i, base.map((k) => k * lit) as RGB);
      f.glyph[i] = inside > fine && y < 14 && Math.abs(x) < 0.3 && Math.floor(y) % 4 === 1 ? G('o') : 32;
      f.setFg(i, hexc('#40303a'));
    },
    rim: hexc('#ffd0b0'),
    moment: (t) => Math.max(0, Math.cos(beam(t))) ** 6,
  };

  const boatPath = (t: number): [number, number] => [-40 + ((t * 1.2) % 160) - 40, 0];
  const boat: Thing = {
    id: BOAT,
    name: 'sailboat',
    depth: 420,
    at: boatPath,
    bounds: [-6, -0.6, 6, 13],
    sdf: (x, y, t) => {
      const bob = Math.sin(t * 1.3) * 0.2;
      const yy = y - bob;
      const hull = Math.max(sdBox(x, yy - 0.4, 5, 0.8), -(yy - 1.2 - 0) + Math.abs(x) * 0.08 - 0.9);
      const mast = sdCapsule(x, yy, 0, 1, 0, 12, 0.12);
      const main = sdTriangle(x, yy, 0.3, 2, 0.3, 11.5, 4.6, 2);
      const jib = sdTriangle(x, yy, -0.3, 2.5, -0.3, 10.5, -4.2, 2.2);
      return Math.min(hull, mast, main, jib);
    },
    paint: (x, y, _inside, _fine, i, f) => {
      if (y < 1.2) {
        f.setBg(i, hexc('#2a1e26'));
        f.glyph[i] = G('=');
        f.setFg(i, hexc('#6a4a40'));
      } else {
        const lit = x < 0 ? 1.1 : 0.85;
        f.setBg(i, mix(hexc('#f0d0c0'), hexc('#ffb080'), 0.4).map((k) => k * lit) as RGB);
        f.glyph[i] = 32;
      }
    },
    rim: hexc('#ffe0d0'),
    edge: hexc('#c09090'),
    tiny: 'A',
  };

  // Tail out of the water every 18 seconds: rise, hold, sink.
  const tailPhase = (t: number) => {
    const p = (t % 18) / 18;
    if (p < 0.55) return 0;
    if (p < 0.68) return smoothstep(0.55, 0.68, p);
    if (p < 0.85) return 1;
    return 1 - smoothstep(0.85, 0.97, p);
  };
  const whale: Thing = {
    id: WHALE,
    name: 'whale',
    depth: 230,
    at: (t) => [-30 + Math.floor(t / 18) % 3 * 25, 0],
    bounds: [-5.5, -1, 5.5, 8],
    sdf: (x, y, t) => {
      const up = tailPhase(t);
      if (up <= 0.01) return 99;
      const lift = -6 + up * 6;
      const yy = y - lift;
      const stalk = sdTaper(x, yy, 0, -2, 0, 4.2, 1.1, 0.45);
      const l = sdEllipse((x + 2.4) * 0.9 - (yy - 5.2) * 0.4, (yy - 5.2) * 0.9 + (x + 2.4) * 0.4, 2.6, 0.75);
      const r = sdEllipse((x - 2.4) * 0.9 + (yy - 5.2) * 0.4, (yy - 5.2) * 0.9 - (x - 2.4) * 0.4, 2.6, 0.75);
      return Math.max(smoothUnion(stalk, Math.min(l, r), 0.5), -y);
    },
    paint: (x, y, _in, fine, i, f) => {
      const c = mix(hexc('#1a1820'), hexc('#3a3040'), smoothstep(-2, 2, -x));
      f.setBg(i, c);
      f.glyph[i] = y < fine * 1.2 ? G('~') : 32;
      f.setFg(i, [0.9, 0.85, 0.9]);
    },
    rim: hexc('#ffc0a0'),
    edge: hexc('#2a2430'),
    moment: (t) => (tailPhase(t) > 0.97 ? 1 : tailPhase(t) * 0.5),
    reflects: true,
  };
  // Spray around the tail as it comes up.
  const spray = new SprinkleLayer(229, (x, y, i, f, t) => {
    const up = tailPhase(t);
    if (up <= 0.05 || up >= 0.99) return false;
    const [wx] = whale.at(t);
    const dx = x - wx;
    if (Math.abs(dx) > 6 || y < 0 || y > 3) return false;
    if (hash3(Math.floor(x * 3), Math.floor(y * 3 - t * 6), 5) > 0.25 * (1 - y / 3)) return false;
    f.glyph[i] = G(hash3(Math.floor(x * 5), 1, 2) > 0.5 ? "'" : '.');
    f.setFg(i, [1.1, 1.0, 1.0]);
    return true;
  });

  const sun: Thing = {
    id: SUN,
    name: 'sun',
    depth: Infinity,
    at: (t) => [sunA, sunV(t)],
    bounds: [-0.04, -0.04, 0.04, 0.04],
    sdf: (x, y) => Math.hypot(x, y) - 0.034,
    paint: (x, y, inside, _f, i, f) => {
      f.setBg(i, mix([2, 1.1, 0.55], [2.6, 1.8, 1.0], Math.min(1, inside / 0.02)));
      // Bands where the sun meets the haze.
      f.glyph[i] = Math.floor(y * 400) % 3 === 0 && y < 0 ? G('-') : 32;
      f.setFg(i, [1.4, 0.6, 0.3]);
      if (Math.abs(x) < f.da && Math.abs(y) < f.dv) f.light[i] = 1;
    },
    rim: [2.2, 1.3, 0.7],
    edge: [1.6, 0.9, 0.5],
    round: true,
    tiny: 'O',
  };

  const gulls = flock(seed + 11, 9, 260, 30, 5, hexc('#2a1a30'));
  const layers = [sun, lighthouse, boat, whale, ...gulls].map((th) => new ThingLayer(th.depth === Infinity ? 1e9 : th.depth, [th]));
  return {
    scene: { layers: [sky, farHead, sea, cliff, rocks, spray, ...layers], reflection, things: [lighthouse, boat, whale, sun] },
    cam: { x: 0, h: 3, yaw: 0.1, pitch: 0.06, zoom: 1, roll: 0, focus: 150, ev: 0 },
    limits: { x: [-25, 25], yaw: [-0.9, 1.1], pitch: [-0.25, 0.45], zoom: [1, 6], focus: [2, 5000] },
    key: 0.3,
    subjects: [lighthouse, boat, whale, sun],
  };
}

export const saltlight: SceneDef = {
  id: 'saltlight',
  name: 'Saltlight',
  mood: 'headland at dusk',
  seed: 11,
  build,
  assignments: [
    { title: 'Keeper of the bay', brief: 'The lighthouse with its beam swung toward you.', subject: LIGHTHOUSE, fill: [0.03, 0.2], weights: { moment: 2, thirds: 1.5, focus: 1.5 } },
    { title: 'Sailing home', brief: 'The sailboat on the glittering road of the setting sun.', subject: BOAT, fill: [0.004, 0.06], weights: { exposure: 1.5, horizon: 2, contrast: 1.5, moment: 0 }, with: [SUN] },
    { title: 'Flukes', brief: 'The whale\'s tail fully out of the water. Be patient.', subject: WHALE, fill: [0.01, 0.12], weights: { moment: 3, focus: 1.5 } },
  ],
};
