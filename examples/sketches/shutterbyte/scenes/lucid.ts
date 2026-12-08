import { fbm2, hash3, noise1, sdBox, sdCircle, sdEllipse, sdTaper, sdTriangle, smoothUnion } from '../../../../src';
import { G, hexc, mix, PlaneLayer, type RGB, ramp, SkyLayer, smoothstep, SprinkleLayer, type Thing, ThingLayer } from '../lens';
import { type Built, mirrorFrame, type SceneDef, star, starGlyph } from '../scene';

/**
 * Lucid: a dream that will not hold still. A checkerboard floor runs out
 * into a mirror-flat rose sea, a door stands open on nothing with a summer
 * day behind it, a stair climbs into the sky, an island drifts with its
 * waterfall pouring into air, and a whale swims slowly overhead.
 */

const SKY: [number, RGB][] = [
  [-0.05, hexc('#f0a8a0')],
  [0.0, hexc('#f4b8a8')],
  [0.06, hexc('#d898b8')],
  [0.2, hexc('#8a70b0')],
  [0.45, hexc('#3a3a80')],
  [1.0, hexc('#14163a')],
];

export const WHALE = 1;
export const DOOR = 2;
export const ISLAND = 3;

const TILE = 2.2;
const FLOOR_END = 70;

function build(seed: number, w: number, h: number): Built {
  const reflection = mirrorFrame(w, h);
  const moonA = -0.32;
  const moonV = 0.22;

  const sky = new SkyLayer((a, v, t, i, f) => {
    let c = ramp(SKY, v);
    // Slow ribbons of cloud that curl like smoke.
    const n = fbm2(a * 2 + Math.sin(v * 9 + t * 0.05) * 0.3, v * 6 - t * 0.004, seed + 4, 4);
    const band = smoothstep(0.02, 0.08, v) * (1 - smoothstep(0.3, 0.5, v));
    const cl = Math.max(0, n - 0.55) * 3.2 * band;
    if (cl > 0) {
      c = mix(c, hexc('#ffd8e8'), Math.min(0.8, cl));
      if (cl > 0.3) {
        f.glyph[i] = G(cl > 0.6 ? '@' : cl > 0.45 ? '%' : '~');
        f.setFg(i, hexc('#fff0f8'));
      }
    }
    const s = star(a, v, f.da, f.dv, 0.025, seed);
    if (s > 0 && v > 0.18 && f.glyph[i] === 32) {
      f.glyph[i] = starGlyph(s, noise1(t * 2 + a * 50, seed));
      f.setFg(i, [1, 0.95, 1], s);
      if (s > 0.9) f.light[i] = 1;
    }
    // A moon far too big, with a ring.
    const dm = Math.hypot((a - moonA) * 1, v - moonV);
    if (dm < 0.11) {
      const crater = fbm2(a * 60, v * 60, seed + 9, 3);
      c = mix(hexc('#f8f0e0'), hexc('#c8b8c8'), smoothstep(0.45, 0.7, crater));
      if (crater > 0.6) {
        f.glyph[i] = G(crater > 0.68 ? 'o' : '.');
        f.setFg(i, hexc('#a898b0'));
      }
    } else if (dm < 0.16) c = mix(c, hexc('#ffe8f0'), (1 - (dm - 0.11) / 0.05) * 0.45);
    const ring = Math.abs(Math.hypot((a - moonA) * 0.42, (v - moonV - (a - moonA) * 0.25) * 2.4) - 0.085);
    if (ring < 0.006 && !(dm < 0.11 && v - moonV - (a - moonA) * 0.25 > 0)) {
      f.glyph[i] = G(ring < 0.003 ? '=' : '-');
      f.setFg(i, hexc('#fff4d8'));
      c = mix(c, hexc('#f8e0c0'), 0.4);
    }
    f.setBg(i, c);
  });

  // Checkerboard out to the shore, then a mirror-still sea.
  const floor = new PlaneLayer(
    {
      near: 0.3,
      far: 3000,
      depth: 3000,
      mirror: { tint: hexc('#f0b0b0'), amount: 0.2, ripple: 0.08 },
      paint: (x, z, fine, i, f, t, m) => {
        if (z < FLOOR_END + noise1(x * 0.05, seed) * 12) {
          const black = (Math.floor(x / TILE) + Math.floor(z / TILE)) % 2 === 0;
          const base = black ? hexc('#5a4a70') : hexc('#f0e4d8');
          // Tiles reflect a little of the sky.
          f.setBg(i, mix(base, m!.bg, black ? 0.18 : 0.12));
          const edge = Math.min(Math.abs((x / TILE) % 1), Math.abs(((z / TILE) % 1 + 1) % 1));
          if (fine < 1.2 && edge < 0.06) {
            f.glyph[i] = G('+');
            f.setFg(i, black ? hexc('#6a5a8a') : hexc('#b8a8a0'));
          } else if (m!.glyph !== 32 && fine < 3) {
            f.glyph[i] = m!.glyph;
            f.setFg(i, mix(m!.fg, base, 0.6));
          }
          return;
        }
        const r = m!;
        f.setBg(i, mix(r.bg, hexc('#e8a0a8'), 0.2));
        if (r.glyph !== 32) {
          f.glyph[i] = r.glyph;
          f.setFg(i, mix(r.fg, hexc('#f0b0b8'), 0.25));
        } else if (hash3(Math.floor(x / (z * f.da)), Math.floor(z / fine), 2) < 0.02) {
          f.glyph[i] = G('~');
          f.setFg(i, hexc('#ffd0d8'));
        }
        void t;
      },
    },
    reflection,
  );

  // ---- the door, open on a summer day
  const doorX = 3;
  const swing = (t: number) => 0.5 + 0.5 * Math.sin(t * 0.25);
  const door: Thing = {
    id: DOOR,
    name: 'door',
    depth: 26,
    at: () => [doorX, 0],
    bounds: [-1.1, 0, 2.6, 2.5],
    sdf: (x, y, t) => {
      const frame = sdBox(x, y - 1.2, 0.75, 1.2);
      // The open leaf, foreshortened as it swings.
      const leaf = sdBox(x - 0.75 - 0.75 * swing(t), y - 1.1, Math.max(0.05, 0.75 * swing(t)), 1.1);
      return Math.min(frame, leaf);
    },
    paint: (x, y, _in, fine, i, f, t) => {
      if (Math.abs(x) < 0.62 && y > 0.05 && y < 2.25) {
        // Through the door: a blue day with a cloud and grass.
        if (y < 0.4) {
          f.setBg(i, hexc('#5aa040'));
          f.glyph[i] = G('"');
          f.setFg(i, hexc('#9ad870'));
        } else {
          f.setBg(i, mix(hexc('#a8d8f8'), hexc('#5a9ae0'), smoothstep(0.4, 2.2, y)));
          const cloud = Math.hypot((x + 0.1) * 1.2, (y - 1.5) * 2.2) < 0.32 || Math.hypot((x - 0.18) * 1.4, (y - 1.58) * 2.6) < 0.25;
          f.glyph[i] = cloud ? G('@') : 32;
          f.setFg(i, [1.3, 1.3, 1.3]);
        }
        f.light[i] = y > 1.2 && Math.abs(x) < 0.2 && fine > 0.3 ? 1 : 0;
        return;
      }
      if (x > 0.75) {
        f.setBg(i, hexc('#4a8a8a'));
        f.glyph[i] = Math.abs(y - 1.15) < 0.06 + fine * 0.3 && x > 0.75 + 1.3 * swing(t) ? G('o') : G('|');
        f.setFg(i, hexc('#8ac8c0'));
        return;
      }
      f.setBg(i, hexc('#f0e8e0'));
      f.glyph[i] = G('#');
      f.setFg(i, hexc('#c8b8b0'));
    },
    rim: hexc('#fff8f0'),
    edge: hexc('#d0c0c0'),
    tiny: 'I',
  };
  // Daylight spills out of the door onto the tiles.
  const spill = new SprinkleLayer(25.6, (x, y, i, f) => {
    if (y > 0.2 || y < -2) return false;
    const k = (1 - Math.abs(x - doorX - 0.3) / 2.2) * (1 - Math.max(0, -y) / 2);
    if (k <= 0) return false;
    f.mixBg(i, [1.3, 1.25, 1], Math.min(0.5, k * 0.6));
    return true;
  });

  // ---- a stair that climbs into the sky
  const stairs: Thing = {
    id: 0,
    name: 'stair',
    depth: 70,
    at: () => [-24, 0],
    bounds: [-2, 0, 30, 30],
    sdf: (x, y) => {
      let d = Infinity;
      for (let k = 0; k < 15; k++) d = Math.min(d, sdBox(x - k * 1.9, y - k * 2 - 0.6, 1.4, 0.6));
      return d;
    },
    paint: (x, y, _in, _fine, i, f) => {
      const tread = ((y % 2) + 2) % 2 > 0.95;
      f.setBg(i, mix(hexc('#e8d8e0'), hexc('#a898c0'), smoothstep(0, 32, y)));
      f.glyph[i] = tread ? G('=') : 32;
      f.setFg(i, hexc('#7a6a90'));
      void x;
    },
    rim: hexc('#fff0ff'),
    edge: hexc('#c8b8d8'),
  };

  // ---- a floating island with a waterfall into nothing
  const islandX = 58;
  const bob = (t: number) => Math.sin(t * 0.3) * 0.8;
  const island: Thing = {
    id: ISLAND,
    name: 'floating island',
    depth: 150,
    at: (t) => [islandX, 17 + bob(t)],
    bounds: [-12, -26, 12, 12],
    sdf: (x, y) => {
      const rock = sdTriangle(x, y, -11, 0.5, 11, 0.5, 1, -12);
      const top = sdEllipse(x, y - 0.4, 11, 1.4);
      const trunk = sdBox(x + 3, y - 3.5, 0.45, 3);
      const crown = smoothUnion(sdCircle(x + 3, y - 8, 3.2), sdCircle(x + 5.5, y - 6.5, 2.2), 1);
      const falls = sdBox(x - 7.5, y + 12, 0.9 + Math.max(0, -y - 2) * 0.04, 12);
      return Math.min(smoothUnion(rock, top, 1), trunk, crown, falls);
    },
    paint: (x, y, _in, fine, i, f, t) => {
      if (Math.abs(x - 7.5) < 1.4 && y < 0) {
        // The waterfall thins into mist as it falls.
        const fade = smoothstep(-24, -6, y);
        f.setBg(i, mix(hexc('#c8b0d8'), hexc('#e8f4ff'), fade));
        const flow = hash3(Math.floor(x / Math.max(fine * 0.5, 0.05)), Math.floor(y * 2 + t * 6), 3);
        f.glyph[i] = flow < 0.5 * fade + 0.1 ? G(fade > 0.5 ? '|' : ':') : 32;
        f.setFg(i, [1.1, 1.2, 1.3]);
        return;
      }
      if (y > 4.5) {
        f.setBg(i, mix(hexc('#3a7a5a'), hexc('#7ac08a'), smoothstep(5, 10, y + x * 0.2)));
        f.glyph[i] = G('&');
        f.setFg(i, hexc('#a8e0a8'));
        return;
      }
      if (y > 0.6) {
        f.setBg(i, hexc('#5a3a40'));
        f.glyph[i] = G('|');
        f.setFg(i, hexc('#8a6058'));
        return;
      }
      if (y > -0.6) {
        f.setBg(i, hexc('#6aa860'));
        f.glyph[i] = G('"');
        f.setFg(i, hexc('#b0e890'));
        return;
      }
      f.setBg(i, mix(hexc('#8a6a80'), hexc('#4a3858'), smoothstep(0, -12, y)));
      f.glyph[i] = hash3(Math.floor(x / fine), Math.floor(y / fine), 5) < 0.3 ? G('%') : 32;
      f.setFg(i, hexc('#b090a8'));
    },
    rim: hexc('#fff0f8'),
    edge: hexc('#6a5070'),
    tiny: 'v',
  };

  // ---- the sky whale
  const whaleX = (t: number) => ((t * 1.6 + 90) % 200) - 100;
  const beat = (t: number) => Math.sin(t * 0.7);
  const whale: Thing = {
    id: WHALE,
    name: 'sky whale',
    depth: 150,
    at: (t) => [whaleX(t), 36 + Math.sin(t * 0.13) * 2],
    bounds: [-22, -8, 16, 9],
    sdf: (x, y, t) => {
      const k = beat(t);
      const body = sdEllipse(x, y + x * 0.05, 13, 4.2);
      const head = sdEllipse(x - 8, y + 0.4, 6.5, 4.6);
      const tailBase = sdTaper(x, y, -9, 0, -17, k * 2.5, 2.6, 0.7);
      const fluke = sdTriangle(x, y, -16, k * 2.5, -21.5, k * 2.5 + 4.5, -21.5, k * 2.5 - 4.5);
      const fin = sdTaper(x, y, 2, -3, -1, -6.5 - k * 0.8, 1.1, 0.25);
      return Math.min(smoothUnion(smoothUnion(body, head, 2), tailBase, 1.5), fluke, fin);
    },
    paint: (x, y, _in, fine, i, f) => {
      const belly = y < -1.2 + x * -0.03;
      if (belly && x > -9) {
        f.setBg(i, hexc('#d8d0e8'));
        const groove = Math.abs(((y * 3) % 1 + 1) % 1 - 0.5) < 0.2;
        f.glyph[i] = groove ? G('=') : 32;
        f.setFg(i, hexc('#9a90b8'));
        return;
      }
      f.setBg(i, mix(hexc('#3a4878'), hexc('#5a6aa0'), smoothstep(-2, 4, y)));
      const eye = Math.hypot(x - 10.5, y - 0.2) < Math.max(0.6, fine * 0.5);
      if (eye) {
        f.glyph[i] = G('o');
        f.setFg(i, [1.2, 1.2, 1.4]);
        return;
      }
      f.glyph[i] = hash3(Math.floor(x / Math.max(fine, 0.5)), Math.floor(y / Math.max(fine, 0.5)), 8) < 0.12 ? G('.') : 32;
      f.setFg(i, hexc('#a8b8e8'));
    },
    rim: hexc('#e8e8ff'),
    edge: hexc('#2a3060'),
    tiny: 'w',
    // Tail sweeping up is the shot.
    moment: (t) => Math.max(0, beat(t)) * Math.max(0, 1 - Math.abs(whaleX(t)) / 90),
  };
  // Bubbles drifting up from the whale's blowhole.
  const bubbles = new SprinkleLayer(149.5, (x, y, i, f, t) => {
    const wx = whaleX(t) + 6;
    const wy = 36 + Math.sin(t * 0.13) * 2 + 4;
    const dy = y - wy;
    if (dy < 0 || dy > 30 || Math.abs(x - wx) > 8) return false;
    const col = Math.floor((x - wx) / 1.6);
    const ph = hash3(col, seed, 3);
    const yy = (dy - t * 3 - ph * 30) % 6;
    if (Math.abs(yy) > 0.9 || hash3(col, Math.floor((dy - t * 3) / 6), 1) > 0.25) return false;
    f.glyph[i] = G('o');
    f.setFg(i, hexc('#f0f0ff'), 1 - dy / 30);
    return true;
  });

  const things = [whale, island, stairs, door];
  return {
    scene: { layers: [sky, floor, spill, bubbles, ...things.map((th) => new ThingLayer(th.depth, [th]))], reflection, things },
    cam: { x: 0, z: 0, h: 1.7, yaw: 0.02, pitch: 0.1, zoom: 1, roll: 0, focus: 26, ev: 0 },
    limits: { x: [-40, 40], z: [-10, 60], h: [0.5, 40], yaw: [-1.1, 1.1], pitch: [-0.4, 0.8], zoom: [1, 6], focus: [1.5, 3000] },
    key: 0.32,
    subjects: [whale, door, island],
  };
}

export const lucid: SceneDef = {
  id: 'lucid',
  name: 'Lucid',
  mood: 'a dream that will not hold still',
  seed: 53,
  build,
  assignments: [
    { title: 'Another day', brief: 'The open door with the summer day inside it, sharp, on a third.', subject: DOOR, fill: [0.003, 0.12], weights: { focus: 2, thirds: 1.5, horizon: 1 } },
    { title: 'Whale song', brief: 'The sky whale with its tail sweeping up. Rise high to meet it.', subject: WHALE, fill: [0.02, 0.3], weights: { moment: 2.5, balance: 1, horizon: 0.3 } },
    { title: 'Adrift', brief: 'The floating island and its waterfall, doubled in the rose sea.', subject: ISLAND, fill: [0.01, 0.2], weights: { depth: 1.5, horizon: 2, thirds: 1 } },
  ],
};
