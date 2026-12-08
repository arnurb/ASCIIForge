import { fbm1, fbm2, hash3, noise1, noise2, sdBox, sdCapsule, sdEllipse, sdTaper, sdTriangle, smoothUnion } from '../../../../src';
import { type Frame, G, hexc, mix, PlaneLayer, type RGB, RidgeLayer, ramp, SkyLayer, smoothstep, SprinkleLayer, type Thing, ThingLayer } from '../lens';
import { type Built, type SceneDef, star, starGlyph } from '../scene';

/**
 * Dunesea: a desert under a huge rising moon and the band of the galaxy.
 * Dune crests run in silver lines, a lone acacia stands on a ridge, a fox
 * trots along the sand and stops to look, a tent glows by its fire, and
 * shooting stars cross now and then.
 */

const SKY: [number, RGB][] = [
  [-0.05, hexc('#2a2a4a')],
  [0.0, hexc('#3a3456')],
  [0.06, hexc('#22264a')],
  [0.2, hexc('#121a38')],
  [0.5, hexc('#080c22')],
  [1.0, hexc('#04060f')],
];

export const ACACIA = 1;
export const FOX = 2;
export const MOON = 3;
export const METEOR = 4;

const dune = (x: number, seed: number, len: number, amp: number) => {
  // Sharp-crested dunes: a skewed wave, steep lee side, long windward slope.
  const u = x / len + fbm1(x / (len * 3), seed) * 1.2;
  const p = u - Math.floor(u);
  const shape = p < 0.75 ? smoothstep(0, 0.75, p) : 1 - smoothstep(0.75, 1, p);
  return amp * (0.35 + 0.65 * shape) * (0.6 + 0.6 * noise1(x / (len * 2.3), seed + 5));
};

function build(seed: number, _w: number, _h: number): Built {
  const moonA = 0.35 + (hash3(seed, 9) - 0.5) * 0.15;
  const moonV = (t: number) => 0.03 + ((t * 0.0007) % 0.25);
  // The galaxy: a tilted band across the sky.
  const band = (a: number, v: number) => {
    const d = (v - 0.32 - a * 0.45) * 0.9;
    return Math.exp(-(d * d) / 0.012);
  };
  // A shooting star every 9 s, at a hashed place.
  const meteorAt = (t: number) => {
    const k = Math.floor(t / 9);
    const p = (t % 9) / 9;
    const a0 = -0.6 + 1.2 * hash3(k, seed, 1);
    const v0 = 0.35 + 0.3 * hash3(k, seed, 2);
    return { p, a0, v0, k };
  };

  const sky = new SkyLayer((a, v, t, i, f) => {
    let c = ramp(SKY, v);
    const md = Math.hypot((a - moonA) * 0.8, v - moonV(t));
    c = mix(c, hexc('#4a5a80'), Math.min(0.7, Math.exp(-md * 5) * 0.8));
    const b = band(a, v);
    if (b > 0.05) {
      const dust = fbm2(a * 6, v * 9, seed + 1, 4);
      const lane = smoothstep(0.45, 0.6, fbm2(a * 10 + 3, v * 14, seed + 2, 3));
      c = mix(c, mix(hexc('#3a3a6a'), hexc('#9a88a8'), dust), b * (0.35 + 0.6 * dust) * (1 - lane * 0.75));
      if (dust > 0.62 && b > 0.4 && f.glyph[i] === 32 && hash3(Math.floor(a * 300), Math.floor(v * 300), 4) < 0.25) {
        f.glyph[i] = G(':');
        f.setFg(i, [0.7, 0.65, 0.85], b);
      }
    }
    if (v > -0.01) {
      const s = star(a, v, f.da, f.dv, 0.014 + b * 0.07, seed);
      if (s > 0) {
        const tw = noise1(t * 3 + a * 900, Math.floor(v * 900));
        f.glyph[i] = starGlyph(s, tw);
        f.setFg(i, mix([0.8, 0.85, 1], [1, 0.9, 0.75], hash3(Math.floor(a * 500), Math.floor(v * 500), 6)), s * (0.6 + 0.4 * tw) * smoothstep(-0.01, 0.06, v));
        if (s > 0.8) f.light[i] = 1;
      }
    }
    f.setBg(i, c);
  });

  const meteor: Thing = {
    id: METEOR,
    name: 'shooting star',
    depth: Infinity,
    at: (t) => {
      const m = meteorAt(t);
      return [m.a0 + m.p * 0.5, m.v0 - m.p * 0.18];
    },
    bounds: [-0.12, -0.02, 0.02, 0.06],
    sdf: (x, y, t) => {
      const m = meteorAt(t);
      if (m.p > 0.22) return 1;
      return sdTaper(x, y, 0, 0, -0.11, 0.04, 0.003, 0.0005);
    },
    paint: (x, _y, _in, _fine, i, f) => {
      f.setBg(i, [0.5, 0.55, 0.8]);
      f.glyph[i] = G(x > -0.02 ? '*' : '/');
      f.setFg(i, [1.6, 1.5, 1.3]);
      f.light[i] = 1;
    },
    rim: [1.4, 1.3, 1.2],
    edge: [0.3, 0.3, 0.5],
    moment: (t) => {
      const m = meteorAt(t);
      return m.p < 0.2 ? 1 - Math.abs(m.p - 0.1) * 5 : 0;
    },
  };

  const moon: Thing = {
    id: MOON,
    name: 'moon',
    depth: Infinity,
    at: (t) => [moonA, moonV(t)],
    bounds: [-0.07, -0.07, 0.07, 0.07],
    sdf: (x, y) => Math.hypot(x, y) - 0.062,
    paint: (x, y, _inside, _fine, i, f) => {
      const n = fbm2(x * 40 + 5, y * 40, 77, 4);
      const mare = smoothstep(0.48, 0.58, n);
      const c = mix([1.5, 1.45, 1.25], [1.0, 1.0, 0.95], mare);
      f.setBg(i, c);
      f.glyph[i] = mare > 0.5 ? G(n > 0.62 ? 'o' : ':') : n < 0.35 ? G('.') : 32;
      f.setFg(i, mix(c, [0.6, 0.6, 0.65], 0.5));
    },
    rim: [1.6, 1.55, 1.4],
    edge: [1.1, 1.1, 1.0],
    round: true,
    tiny: 'O',
  };

  const moonlit = (slope: number, base: RGB, lit: RGB) => mix(base, lit, 0.15 + 0.5 * smoothstep(-0.05, 0.4, -slope));

  const ridges: RidgeLayer[] = [
    [3000, 2200, 140, '#1a1c34', '#3a3a5a', 0.4],
    [900, 700, 60, '#201e36', '#4a4466', 0.25],
    [260, 160, 22, '#2a2238', '#6a5a74', 0.12],
  ].map(
    ([d, len, amp, base, lit, haze], k) =>
      new RidgeLayer(d as number, {
        height: (x) => dune(x, seed + k * 13, len as number, amp as number) - (amp as number) * 0.15,
        body: (_x, _y, below, slope) => moonlit(slope, hexc(base as string), hexc(lit as string)).map((c) => c * (1 - Math.min(0.4, below / ((amp as number) * 3)))) as RGB,
        rim: mix(hexc('#c8d0f0'), hexc(lit as string), 0.3),
        texture: (x, y, below, fine) => (below < (amp as number) * 0.3 && hash3(Math.floor(x / fine), Math.floor(y / fine), 33 + k) < 0.08 ? G('~') : 32),
        ink: () => hexc(lit as string),
        haze: [hexc('#2a3050'), haze as number],
      }),
  );

  // The near dune the fox walks on, with the acacia on its crest.
  const nearDune = (x: number) => 2 + dune(x, seed + 50, 70, 9);
  const near = new RidgeLayer(60, {
    height: nearDune,
    body: (_x, _y, below, slope) => moonlit(slope, hexc('#2e2436'), hexc('#8a7a8c')).map((c) => c * (1 - Math.min(0.5, below / 20))) as RGB,
    rim: hexc('#e0e4ff'),
    texture: (x, y, below, fine) => {
      // Wind ripples: wavy lines along the slope.
      const r = Math.sin(x * 1.3 + y * 4 + noise1(x * 0.3, 3) * 3);
      return below > 0.5 && r > 0.85 && hash3(Math.floor(x / fine), Math.floor(y / fine), 5) < 0.6 ? G('~') : 32;
    },
    ink: () => hexc('#5a4c66'),
  });

  const ground = new PlaneLayer({
    near: 1,
    far: 55,
    depth: 55,
    paint: (x, z, fine, i, f) => {
      const r = Math.sin(x * 0.9 + z * 2.2 + noise1(x * 0.2, 9) * 4);
      const c = mix(hexc('#2a2232'), hexc('#4a3e52'), 0.5 + 0.3 * r);
      f.setBg(i, c);
      if (r > 0.75 && fine < 3) {
        f.glyph[i] = G(fine < 0.8 ? '~' : '-');
        f.setFg(i, hexc('#6a5e78'));
      } else if (hash3(Math.floor(x / (z * f.da)), Math.floor(z / fine), 3) < 0.04) {
        f.glyph[i] = G('.');
        f.setFg(i, hexc('#8a80a0'));
      }
    },
  });

  const acX = 18;
  const acacia: Thing = {
    id: ACACIA,
    name: 'acacia',
    depth: 61,
    at: () => [acX, nearDune(acX) - 0.3],
    bounds: [-6.5, -0.2, 6.5, 7.5],
    sdf: (x, y) => {
      const trunk = Math.min(
        sdTaper(x, y, 0, 0, -0.6, 3.6, 0.35, 0.18),
        sdTaper(x, y, -0.4, 2.6, -2.8, 5.4, 0.18, 0.08),
        sdTaper(x, y, -0.5, 3.2, 1.8, 5.6, 0.16, 0.08),
        sdTaper(x, y, -0.6, 3.6, -0.2, 5.8, 0.14, 0.07),
      );
      const n = noise1(x * 1.3, 4) * 0.5;
      const canopy = sdEllipse(x + 0.3, y - 6.1 - n * 0.4, 6.0, 0.9 + n * 0.6);
      return smoothUnion(trunk, canopy, 0.3);
    },
    paint: (x, y, inside, fine, i, f) => {
      const top = y > 6.3;
      f.setBg(i, top ? hexc('#2a2a3a') : hexc('#0e0a14'));
      f.glyph[i] = y > 5 ? G(hash3(Math.floor(x * 3), Math.floor(y * 3), 2) < 0.5 ? '%' : '#') : inside > fine ? 32 : G('|');
      f.setFg(i, top ? hexc('#5a6a7a') : hexc('#1e1828'));
    },
    rim: hexc('#aab4e0'),
    edge: hexc('#141018'),
  };

  const foxX = (t: number) => {
    const p = t % 30;
    // Trot, stop and look up for a while, trot on.
    return -40 + Math.min(p, 12) * 2.5 + Math.max(0, p - 18) * 2.5;
  };
  const foxStop = (t: number) => {
    const p = t % 30;
    return p > 12 && p < 18 ? Math.min(1, (p - 12) * 2, (18 - p) * 2) : 0;
  };
  const fox: Thing = {
    id: FOX,
    name: 'fox',
    depth: 59,
    at: (t) => [foxX(t), nearDune(foxX(t)) - 0.1],
    bounds: [-1.2, 0, 1.3, 1.2],
    sdf: (x, y, t) => {
      const look = foxStop(t);
      const step = look > 0 ? 0 : Math.sin(t * 9) * 0.12;
      const body = sdEllipse(x, y - 0.55, 0.55, 0.2);
      const hx = 0.6;
      const hy = 0.72 + look * 0.18;
      const head = sdEllipse(x - hx, y - hy, 0.2, 0.15);
      const snout = sdTaper(x, y, hx + 0.1, hy - 0.02, hx + 0.36, hy - 0.08, 0.08, 0.03);
      const ears = Math.min(sdTriangle(x, y, hx - 0.15, hy + 0.08, hx - 0.02, hy + 0.08, hx - 0.1, hy + 0.36), sdTriangle(x, y, hx + 0.02, hy + 0.08, hx + 0.14, hy + 0.08, hx + 0.08, hy + 0.34));
      const legs = Math.min(
        sdCapsule(x, y, -0.35, 0.45, -0.35 + step, 0, 0.05),
        sdCapsule(x, y, -0.2, 0.45, -0.2 - step, 0, 0.05),
        sdCapsule(x, y, 0.3, 0.45, 0.3 - step, 0, 0.05),
        sdCapsule(x, y, 0.42, 0.45, 0.42 + step, 0, 0.05),
      );
      const tail = sdTaper(x, y, -0.5, 0.6, -1.15, 0.35 + look * 0.15, 0.1, 0.16);
      return Math.min(smoothUnion(body, head, 0.08), snout, ears, legs, tail);
    },
    paint: (x, _y, _in, _fine, i, f) => {
      const c = x < -0.95 ? hexc('#d8d0d0') : hexc('#9a5a3a');
      f.setBg(i, c.map((k) => k * 0.8) as RGB);
      f.glyph[i] = 32;
    },
    rim: hexc('#f0c8a0'),
    edge: hexc('#5a3020'),
    tiny: 'n',
    moment: (t) => foxStop(t),
  };

  const tentX = -12;
  const tent: Thing = {
    id: 0,
    name: 'tent',
    depth: 70,
    at: () => [tentX, 0.6],
    bounds: [-2.4, -0.1, 2.6, 2.2],
    sdf: (x, y) => Math.min(sdTriangle(x, y, -2.2, 0, 2.2, 0, 0, 2.1), sdBox(x - 2.4, y - 0.15, 0.18, 0.15)),
    paint: (x, y, _in, _fine, i, f, t) => {
      if (x > 2) {
        const fl = 0.8 + 0.4 * noise1(t * 8, 2);
        f.setBg(i, [1.6 * fl, 0.8 * fl, 0.3 * fl]);
        f.glyph[i] = G('^');
        f.setFg(i, [2, 1.4, 0.6]);
        f.light[i] = 1;
        return;
      }
      const glow = 0.6 + 0.5 * smoothstep(-1, 2, x);
      f.setBg(i, [0.9 * glow, 0.5 * glow, 0.25 * glow]);
      f.glyph[i] = Math.abs(x) < 0.25 && y < 1.4 ? G('|') : 32;
      f.setFg(i, [0.4, 0.2, 0.1]);
    },
    rim: hexc('#ffb070'),
    tiny: 'A',
  };
  const sparks = new SprinkleLayer(69.5, (x, y, i, f, t) => {
    const dx = x - (tentX + 2.4);
    if (Math.abs(dx) > 1.2 || y < 1 || y > 4.5) return false;
    const k = Math.floor((y - t * 1.5) * 2);
    if (hash3(k, Math.floor((dx + Math.sin(y * 2 + k) * 0.3) * 4), 9) > 0.05) return false;
    f.glyph[i] = G('.');
    f.setFg(i, [1.8, 1.0, 0.4]);
    f.light[i] = 1;
    return true;
  });

  const things = [meteor, moon, acacia, fox, tent];
  return {
    scene: { layers: [sky, ...ridges, near, ground, sparks, ...things.map((th) => new ThingLayer(th.depth === Infinity ? 1e9 : th.depth, [th]))], things },
    cam: { x: 0, h: 1.6, yaw: 0.2, pitch: 0.12, zoom: 1, roll: 0, focus: 60, ev: 0.3 },
    limits: { x: [-30, 30], yaw: [-0.9, 1.0], pitch: [-0.2, 0.6], zoom: [1, 6], focus: [1.5, 3000] },
    key: 0.16,
    subjects: [acacia, fox, moon, meteor],
  };
}

export const dunesea: SceneDef = {
  id: 'dunesea',
  name: 'Dunesea',
  mood: 'desert under a rising moon',
  seed: 23,
  build,
  assignments: [
    { title: 'Tree against the moon', brief: 'Walk until the acacia stands in front of the moon. Both in the frame.', subject: ACACIA, fill: [0.02, 0.2], weights: { contrast: 2, focus: 1, horizon: 1 }, with: [MOON] },
    { title: 'Fox on the ridge', brief: 'The fox when it stops to look, sharp, with sky around it.', subject: FOX, fill: [0.004, 0.06], weights: { moment: 2, focus: 2, thirds: 1.5 } },
    { title: 'Falling star', brief: 'A shooting star crossing the galaxy. Wide lens, be ready.', subject: METEOR, fill: [0.0002, 0.02], weights: { moment: 2.5, exposure: 1.5, focus: 0, subject: 0.5 } },
  ],
};
