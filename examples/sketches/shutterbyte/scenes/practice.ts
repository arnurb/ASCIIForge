import { fbm1, fbm2, hash3, noise1, sdBox, sdCapsule, sdCircle, sdEllipse, sdTriangle } from '../../../../src';
import { G, hexc, mix, PlaneLayer, type RGB, RidgeLayer, ramp, SkyLayer, smoothstep, type Thing, ThingLayer } from '../lens';
import type { Built, SceneDef } from '../scene';

/**
 * Practice field: a bright, simple meadow for the tutorial. A red balloon on
 * a string, a scarecrow past a low fence, a windmill on the far hill. Every
 * subject is easy to find, so each lesson is about one control at a time.
 */

const SKY: [number, RGB][] = [
  [-0.05, hexc('#cfe4ee')],
  [0.0, hexc('#d8ecf2')],
  [0.12, hexc('#9fcbe6')],
  [0.4, hexc('#5f9ed6')],
  [1.0, hexc('#3a72b8')],
];

export const BALLOON = 1;
export const SCARECROW = 2;
export const WINDMILL = 3;

/** Where the practice subjects stand (scene depth, sideways x). */
export const PRACTICE = {
  fence: 9,
  scarecrow: { depth: 20, x: 4 },
  balloon: { depth: 46, x: -9, y: 9 },
  windmill: { depth: 160, x: -28 },
} as const;

function build(seed: number): Built {
  const sky = new SkyLayer((a, v, t, i, f) => {
    let c = ramp(SKY, v);
    const band = smoothstep(0.03, 0.1, v) * (1 - smoothstep(0.35, 0.5, v));
    const n = fbm2(a * 2.4 + t * 0.006, v * 9, seed + 3, 4);
    const cl = Math.max(0, n - 0.5) * 3 * band;
    if (cl > 0) {
      c = mix(c, [1.05, 1.05, 1.08], Math.min(0.9, cl));
      if (cl > 0.3) {
        f.glyph[i] = G(cl > 0.6 ? '=' : cl > 0.45 ? '~' : '-');
        f.setFg(i, [1.15, 1.15, 1.2]);
      }
    }
    f.setBg(i, c);
  });

  const far = new RidgeLayer(2600, {
    height: (x) => 90 + 220 * fbm1(x / 900, seed + 1, 4),
    body: () => hexc('#8fb0c8'),
    rim: hexc('#e0eef6'),
    haze: [hexc('#cfe4ee'), 0.35],
  });
  const hill = new RidgeLayer(600, {
    height: (x) => 12 + 40 * fbm1(x / 300, seed + 2, 3),
    body: (x, y) => mix(hexc('#5e9a4a'), hexc('#86b85a'), smoothstep(0, 40, y + noise1(x / 40, seed) * 10)),
    rim: hexc('#c8e8a0'),
    texture: (x, y, below, fine) => (below > 2 && hash3(Math.floor(x / fine), Math.floor(y / fine), 3) < 0.12 ? G('"') : 32),
    ink: () => hexc('#a8d080'),
    haze: [hexc('#cfe4ee'), 0.15],
  });
  const hedge = new RidgeLayer(70, {
    height: (x) => 0.8 + 1.4 * fbm1(x / 9, seed + 4, 3) * smoothstep(0, 1, Math.abs(Math.sin(x / 23))),
    body: () => hexc('#2e5a2a'),
    rim: hexc('#7ab860'),
    texture: (x, y, _b, fine) => (hash3(Math.floor(x / fine), Math.floor(y / fine), 8) < 0.4 ? G('%') : 32),
    ink: () => hexc('#4a8040'),
  });

  const meadow = new PlaneLayer({
    near: 0.3,
    far: 2600,
    depth: 2600,
    paint: (x, z, fine, i, f) => {
      const n = fbm2(x * 0.05, z * 0.05, seed + 5, 3);
      f.setBg(i, mix(hexc('#4a7a34'), hexc('#7aa84a'), n));
      // Mown stripes toward the hedge, flowers here and there.
      const stripe = Math.floor(x / 3) % 2 === 0 && z < 70;
      if (stripe) f.mixBg(i, hexc('#8ab85a'), 0.25);
      const hsh = hash3(Math.floor(x / (z * f.da)), Math.floor(z / fine), 6);
      if (fine < 1.5 && hsh < 0.05) {
        f.glyph[i] = G(hsh < 0.012 ? '*' : hsh < 0.03 ? ',' : '\'');
        f.setFg(i, hsh < 0.012 ? hexc('#fff0a0') : hexc('#a8d880'));
      }
    },
  });

  const posts: Thing[] = [];
  for (let k = -6; k <= 6; k++) {
    posts.push({
      id: 0,
      name: 'fence',
      depth: PRACTICE.fence,
      at: () => [k * 2.4, 0],
      bounds: [-1.25, 0, 1.25, 1.3],
      sdf: (x, y) => Math.min(sdBox(x, y - 0.6, 0.07, 0.6), sdBox(x, y - 1.0, 1.2, 0.05), sdBox(x, y - 0.55, 1.2, 0.05)),
      paint: (_x, _y, _in, _fine, i, f) => {
        f.setBg(i, hexc('#8a6a48'));
        f.glyph[i] = G('=');
        f.setFg(i, hexc('#b08a60'));
      },
      rim: hexc('#e0c8a0'),
      edge: hexc('#6a5038'),
    });
  }

  const { scarecrow: sc, balloon: bl, windmill: wm } = PRACTICE;
  const scarecrow: Thing = {
    id: SCARECROW,
    name: 'scarecrow',
    depth: sc.depth,
    at: () => [sc.x, 0],
    bounds: [-1.1, 0, 1.1, 2.3],
    sdf: (x, y, t) => {
      const sway = Math.sin(t * 0.9) * 0.05;
      return Math.min(
        sdBox(x, y - 0.9, 0.05, 0.9),
        sdBox(x - sway, y - 1.5, 1.0, 0.07),
        sdTriangle(x, y, -0.35, 0.8, 0.35, 0.8, 0, 1.7),
        sdCircle(x, y - 1.92, 0.2),
        sdTriangle(x, y, -0.4, 2.05, 0.4, 2.05, 0, 2.3),
      );
    },
    paint: (x, y, _in, _fine, i, f) => {
      if (y > 2.04) {
        f.setBg(i, hexc('#c8a040'));
        f.glyph[i] = G('^');
        f.setFg(i, hexc('#e8c060'));
      } else if (y > 1.72) {
        f.setBg(i, hexc('#e8d8b0'));
        f.glyph[i] = Math.abs(x) < 0.12 && y > 1.85 ? G('o') : 32;
        f.setFg(i, hexc('#3a2a20'));
      } else {
        f.setBg(i, hexc('#b04030'));
        f.glyph[i] = G('#');
        f.setFg(i, hexc('#d86048'));
      }
    },
    rim: hexc('#fff0d0'),
    tiny: 'Y',
  };

  const balloonY = (t: number) => bl.y + Math.sin(t * 0.6) * 0.4;
  const balloon: Thing = {
    id: BALLOON,
    name: 'red balloon',
    depth: bl.depth,
    at: (t) => [bl.x + Math.sin(t * 0.4) * 0.5, balloonY(t)],
    bounds: [-1.2, -9.4, 1.2, 1.6],
    sdf: (x, y, t) => {
      const s = Math.sin(t * 0.4) * 0.5;
      return Math.min(sdEllipse(x, y, 1.05, 1.3), sdTriangle(x, y, -0.25, -1.5, 0.25, -1.5, 0, -1.15), sdCapsule(x, y, 0, -1.4, -s, -balloonY(t), 0.03));
    },
    paint: (x, y, _in, _fine, i, f) => {
      if (y < -1.2) {
        f.setBg(i, hexc('#e0e0e0'));
        f.glyph[i] = G('|');
        f.setFg(i, hexc('#ffffff'));
        return;
      }
      const shine = Math.hypot(x + 0.35, y - 0.5) < 0.3;
      f.setBg(i, shine ? hexc('#ffb0a0') : mix(hexc('#c01818'), hexc('#ff3a2a'), smoothstep(-1, 1, y - x * 0.5)));
      f.glyph[i] = shine ? G('o') : 32;
      f.setFg(i, [1.3, 1.2, 1.1]);
    },
    rim: hexc('#ffd0c0'),
    tiny: 'o',
  };

  const spin = (t: number) => t * 0.9;
  const windmill: Thing = {
    id: WINDMILL,
    name: 'windmill',
    depth: wm.depth,
    at: () => [wm.x, 9],
    bounds: [-7.5, -9, 7.5, 7.5],
    sdf: (x, y, t) => {
      const tower = sdTriangle(x, y, -2.4, -9, 2.4, -9, 0, 1.2);
      const cap = sdCircle(x, y, 0.7);
      let blades = Infinity;
      for (let k = 0; k < 4; k++) {
        const a = spin(t) + (k * Math.PI) / 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        // Each sail: a thin box along its arm, out from the hub.
        const u = x * ca + y * sa;
        const v = -x * sa + y * ca;
        blades = Math.min(blades, sdBox(u - 3.6, v - 0.35, 3.2, 0.45), sdBox(u - 3.6, v, 3.4, 0.08));
      }
      return Math.min(tower, cap, blades);
    },
    paint: (x, y, _in, _fine, i, f) => {
      if (y < -0.4 && Math.abs(x) < 2.4 - (y + 9) * 0.2) {
        f.setBg(i, hexc('#8a5a3a'));
        f.glyph[i] = Math.abs(x) < 0.4 && y < -7.5 ? G('#') : G('=');
        f.setFg(i, hexc('#b07a50'));
        return;
      }
      f.setBg(i, hexc('#7a2a20'));
      f.glyph[i] = G('+');
      f.setFg(i, hexc('#e8d0b0'));
    },
    rim: hexc('#3a1a10'),
    edge: hexc('#6a3a28'),
    tiny: 'X',
    // The best moment is a sail pointing straight up (an X turned to a +).
    moment: (t) => {
      const a = (spin(t) % (Math.PI / 2)) / (Math.PI / 2);
      return 1 - Math.min(a, 1 - a) * 2;
    },
  };

  const things = [windmill, balloon, scarecrow, ...posts];
  return {
    scene: { layers: [sky, far, hill, hedge, meadow, ...things.map((th) => new ThingLayer(th.depth, [th]))], things },
    cam: { x: 0, z: 0, h: 1.7, yaw: 0.05, pitch: 0.04, zoom: 1, roll: 0, focus: 9, ev: 0 },
    limits: { x: [-30, 30], z: [-10, 40], h: [0.5, 20], yaw: [-1.2, 1.2], pitch: [-0.5, 0.6], zoom: [1, 6], focus: [1, 3000] },
    key: 0.5,
    subjects: [balloon, scarecrow, windmill],
  };
}

export const practice: SceneDef = {
  id: 'practice',
  name: 'Practice field',
  mood: 'a bright meadow to learn the camera',
  seed: 3,
  build: (seed) => build(seed),
  assignments: [{ title: 'Scarecrow on a third', brief: 'Put the scarecrow on a third line, focus on it and shoot.', subject: SCARECROW, fill: [0.005, 0.2], weights: { thirds: 2, focus: 1.5, depth: 0.5, moment: 0 } }],
};
