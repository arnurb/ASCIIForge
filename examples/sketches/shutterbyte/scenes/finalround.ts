import { hash3, noise1, sdBox, sdCapsule, sdCircle, sdEllipse, sdTaper, sdTriangle, smoothUnion } from '../../../../src';
import { G, hexc, letterAt, mix, PlaneLayer, type RGB, RidgeLayer, SkyLayer, smoothstep, SprinkleLayer, type Thing, ThingLayer } from '../lens';
import { boxMark, type Built, mirrorFrame, type SceneDef } from '../scene';

/**
 * Final Round: the grand final of an esports cup in a dark arena. Beams sweep
 * through the haze, a wall-sized screen replays the deciding rally of a
 * paddle game and then a brick-breaker, the crowd waves glow sticks, and the
 * winner lifts the trophy into a storm of confetti. Rise over the crowd, or
 * stay in it and let the glow sticks melt into bokeh.
 */

export const CHAMP = 1;
export const SCREEN = 2;
export const CROWD = 3;

/** The trophy goes up every 14 seconds. */
const lift = (t: number) => {
  const p = t % 14;
  return p > 7 && p < 12 ? Math.min(1, (p - 7) * 2, (12 - p) * 2) : 0;
};

const STICKS: RGB[] = [hexc('#40f0ff'), hexc('#ff40c0'), hexc('#ffe040'), hexc('#80ff60')];

function build(seed: number, w: number, h: number): Built {
  const reflection = mirrorFrame(w, h);

  // The roof: black, a lighting truss, haze lit by sweeping beams.
  const beams = [
    { a: -0.6, c: hexc('#5a40ff'), s: 0.31 },
    { a: -0.2, c: hexc('#ff3aa0'), s: -0.23 },
    { a: 0.25, c: hexc('#3ad0ff'), s: 0.27 },
    { a: 0.65, c: hexc('#ffb040'), s: -0.35 },
  ];
  const sky = new SkyLayer((a, v, t, i, f) => {
    let c: RGB = mix(hexc('#0c0a18'), hexc('#05040a'), smoothstep(0, 0.6, v));
    for (const b of beams) {
      // A beam from the truss down toward the stage, swinging.
      const ang = b.a + Math.sin(t * b.s + b.a * 3) * 0.35;
      const dx = a - ang - (0.5 - v) * Math.sin(t * b.s * 0.7) * 0.6;
      const width = 0.02 + (0.5 - v) * 0.06;
      const k = Math.exp(-((dx / width) ** 2)) * smoothstep(-0.05, 0.1, v) * (1 - smoothstep(0.42, 0.5, v));
      if (k > 0.02) c = mix(c, b.c, Math.min(0.6, k * 0.55));
      if (k > 0.5 && hash3(Math.floor(a * 300), Math.floor(v * 160 + t * 4), 2) < 0.15) {
        f.glyph[i] = G('.');
        f.setFg(i, mix(b.c, [1.4, 1.4, 1.4], 0.4));
      }
    }
    // The truss and its lamps.
    if (v > 0.44 && v < 0.5) {
      const lattice = Math.abs(((a * 60 + (v - 0.44) * 200) % 2) - 1) < 0.15 || Math.abs(((a * 60 - (v - 0.44) * 200) % 2) - 1) < 0.15;
      c = hexc('#1a1824');
      f.glyph[i] = G(lattice ? 'X' : '=');
      f.setFg(i, hexc('#4a4858'));
      const lamp = Math.abs(((a + 2) % 0.12) - 0.06) < f.da && v < 0.45;
      if (lamp) {
        f.glyph[i] = G('o');
        f.setFg(i, [1.6, 1.5, 1.3]);
        f.light[i] = 1;
      }
    }
    f.setBg(i, c);
  });

  // ---- the back wall and the big screen
  const wall = new RidgeLayer(64, {
    height: (x) => 26 + 4 * Math.cos(x / 30),
    body: (x, y) => mix(hexc('#1c1a2a'), hexc('#2a2440'), smoothstep(0, 26, y)),
    rim: hexc('#3a3450'),
    texture: (x, y, _b, fine) => (Math.abs(((x / 4) % 1 + 1) % 1 - 0.5) < 0.04 && hash3(Math.floor(x / 4), Math.floor(y / fine), 3) < 0.6 ? G('|') : 32),
    ink: () => hexc('#2a2638'),
    // LED strips along the wall.
    lit: (x, y) => Math.abs(y - 3) < 0.25 && Math.floor(x * 2) % 3 === 0,
    litColor: [0.6, 0.4, 1.6],
  });

  const SW = 18;
  const SH = 9;
  const screenY = 14;
  /** What the screen shows: a paddle rally, then a brick-breaker, swapping every 20 s. */
  const screenPaint = (x: number, y: number, fine: number, i: number, f: { setBg: (i: number, c: RGB) => void; setFg: (i: number, c: RGB, k?: number) => void; glyph: Uint32Array; light: Uint8Array }, t: number) => {
    const u = (x + SW) / (2 * SW);
    const v = (y + SH) / (2 * SH);
    const bezel = u < 0.01 || u > 0.99 || v < 0.02 || v > 0.98;
    if (bezel) {
      f.setBg(i, hexc('#0a0a10'));
      f.glyph[i] = 32;
      return;
    }
    const game = Math.floor(t / 20) % 2;
    f.setBg(i, game === 0 ? hexc('#081830') : hexc('#180820'));
    const ink = (ch: string, c: RGB) => {
      f.glyph[i] = G(ch);
      f.setFg(i, c);
      f.light[i] = 1;
    };
    const cellU = fine / (2 * SW) / 2;
    const cellV = fine / (2 * SH);
    // Title strip along the top.
    const title = game === 0 ? 'ROUND 5  -  MATCH POINT' : 'SUDDEN DEATH: BRICKS';
    const ch = letterAt(title, x, y, -SW * 0.6, SH * 0.82, (SW * 1.2) / title.length, fine);
    if (ch) {
      f.glyph[i] = ch;
      f.setFg(i, [1.6, 1.4, 0.6]);
      f.light[i] = 1;
      return;
    }
    if (game === 0) {
      // The ball bounces between two paddles; the paddles track it.
      const p = (t % 4) / 4;
      const bx = 0.12 + 0.76 * (p < 0.5 ? p * 2 : 2 - p * 2);
      const by = 0.45 + 0.3 * Math.sin(t * 2.3);
      const lp = 0.45 + 0.3 * Math.sin((t - 0.2) * 2.3);
      if (Math.abs(u - 0.08) < Math.max(0.006, cellU) && Math.abs(v - lp) < 0.12) return ink('|', [1.6, 1.6, 1.6]);
      if (Math.abs(u - 0.92) < Math.max(0.006, cellU) && Math.abs(v - lp) < 0.12) return ink('|', [1.6, 1.6, 1.6]);
      if (Math.abs(u - bx) < Math.max(0.01, cellU) && Math.abs(v - by) < Math.max(0.02, cellV)) return ink('O', [1.8, 1.6, 0.8]);
      if (Math.abs(u - 0.5) < cellU && Math.floor(v * 30) % 2 === 0 && v < 0.75) return ink(':', [0.4, 0.5, 0.8]);
      const score = letterAt('4   4', x, y, -SW * 0.17, SH * 0.45, (SW * 0.34) / 5, fine);
      if (score) return ink(String.fromCodePoint(score), [0.9, 1, 1.4]);
    } else {
      // Rows of bricks and a ball chipping at them.
      const rows = 4;
      const top = 0.72;
      if (v > top - rows * 0.06 && v < top) {
        const r = Math.floor((top - v) / 0.06);
        const c = Math.floor(u * 12);
        const gone = hash3(c, r, Math.floor(t / 2)) < 0.25;
        if (!gone) {
          const brick = [hexc('#ff5050'), hexc('#ffa040'), hexc('#f0e040'), hexc('#60e060')][r]!;
          const edge = ((u * 12) % 1) < 0.08;
          return ink(edge ? '[' : '=', brick);
        }
      }
      const bx = 0.5 + 0.38 * Math.sin(t * 1.7);
      const by = 0.25 + 0.2 * Math.abs(Math.sin(t * 2.6));
      if (Math.abs(u - bx) < Math.max(0.01, cellU) && Math.abs(v - by) < Math.max(0.02, cellV)) return ink('o', [1.8, 1.8, 1.6]);
      const px = 0.5 + 0.38 * Math.sin((t - 0.15) * 1.7);
      if (Math.abs(v - 0.1) < Math.max(0.015, cellV * 0.5) && Math.abs(u - px) < 0.07) return ink('=', [1.4, 1.4, 1.6]);
    }
    f.glyph[i] = hash3(Math.floor(u * 160), Math.floor(v * 60), 9) < 0.04 ? G('.') : 32;
    f.setFg(i, [0.3, 0.4, 0.7]);
  };
  const screen: Thing = {
    id: SCREEN,
    name: 'big screen',
    depth: 62,
    at: () => [0, screenY],
    bounds: [-SW - 0.5, -SH - 0.5, SW + 0.5, SH + 0.5],
    sdf: (x, y) => sdBox(x, y, SW, SH),
    paint: (x, y, _in, fine, i, f, t) => screenPaint(x, y, fine, i, f, t),
    rim: hexc('#6a70a0'),
    edge: hexc('#0a0a10'),
  };
  const BANNER = 'ASCIIFORGE CUP  GRAND FINAL';
  const banner: Thing = {
    id: 0,
    name: 'banner',
    depth: 61.5,
    at: () => [0, screenY + SH + 2.3],
    bounds: [-15, -1.1, 15, 1.1],
    sdf: (x, y) => sdBox(x, y, 14.5, 1),
    paint: (x, y, _in, fine, i, f) => {
      f.setBg(i, hexc('#2a1030'));
      const ch = letterAt(BANNER, x, y, -13, 0, 26 / BANNER.length, fine);
      f.glyph[i] = ch || 32;
      f.setFg(i, [1.8, 1.1, 0.4]);
      if (ch) f.light[i] = 1;
    },
    rim: hexc('#ff9040'),
    edge: hexc('#1a0820'),
  };

  // ---- the stage: a glossy floor that mirrors the screen
  const stage = new PlaneLayer(
    {
      near: 14,
      far: 64,
      depth: 64,
      mirror: { tint: hexc('#101018'), amount: 0.4, ripple: 0 },
      paint: (x, z, fine, i, f, _t, m) => {
        const r = m!;
        f.setBg(i, mix(r.bg, hexc('#0a0a12'), 0.55));
        if (r.glyph !== 32) {
          f.glyph[i] = r.glyph;
          f.setFg(i, mix(r.fg, hexc('#0a0a12'), 0.5));
        } else if (Math.abs(((x / 3) % 1 + 1) % 1 - 0.5) < 0.03 && fine < 2) {
          f.glyph[i] = G('|');
          f.setFg(i, hexc('#2a2840'));
        }
        // The stage edge glows.
        if (z < 15.5) {
          f.glyph[i] = G('=');
          f.setFg(i, [0.4, 0.8, 1.6]);
          f.light[i] = 1;
        }
      },
    },
    reflection,
  );
  const pit = new PlaneLayer({
    near: 0.3,
    far: 14,
    depth: 14,
    paint: (x, z, fine, i, f) => {
      f.setBg(i, hexc('#0c0b12'));
      if (hash3(Math.floor(x / Math.max(0.2, fine)), Math.floor(z / Math.max(0.2, fine)), 5) < 0.04) {
        f.glyph[i] = G('.');
        f.setFg(i, hexc('#3a3448'));
      }
    },
  });

  // Team desks with monitors.
  const desk = (cx: number, color: RGB): Thing => ({
    id: 0,
    name: 'team desk',
    depth: 44,
    at: () => [cx, 0],
    bounds: [-6.5, 0, 6.5, 2.4],
    sdf: (x, y) => {
      let d = sdBox(x, y - 0.5, 6.2, 0.5);
      for (let k = -2; k <= 2; k++) d = Math.min(d, sdBox(x - k * 2.4, y - 1.55, 0.9, 0.5), sdBox(x - k * 2.4, y - 1.05, 0.08, 0.1));
      return d;
    },
    paint: (x, y, _in, _fine, i, f) => {
      if (y > 1) {
        f.setBg(i, mix(color, [1, 1, 1], 0.2));
        f.glyph[i] = G(':');
        f.setFg(i, [1.2, 1.2, 1.4]);
        f.light[i] = 1;
        return;
      }
      f.setBg(i, hexc('#1a1826'));
      f.glyph[i] = Math.abs(y - 0.85) < 0.12 ? G('=') : 32;
      f.setFg(i, color);
      void x;
    },
    rim: color,
    edge: hexc('#1a1826'),
  });
  const desks = [desk(-15, hexc('#3ac0ff')), desk(15, hexc('#ff4aa0'))];

  // ---- the champion, lifting the trophy
  const champX = 0;
  const champ: Thing = {
    id: CHAMP,
    name: 'champion',
    depth: 30,
    at: () => [champX, 0],
    bounds: [-1.3, 0, 1.3, 3.1],
    sdf: (x, y, t) => {
      const k = lift(t);
      const legs = Math.min(sdCapsule(x, y, -0.18, 0.95, -0.22, 0, 0.12), sdCapsule(x, y, 0.18, 0.95, 0.22, 0, 0.12));
      const torso = sdTaper(x, y, 0, 0.95, 0, 1.5, 0.28, 0.33);
      const head = sdCircle(x, y - 1.75, 0.16);
      const hy = 1.4 + k * 0.85;
      const arms = Math.min(sdCapsule(x, y, -0.28, 1.45, -0.32 + k * 0.12, hy, 0.07), sdCapsule(x, y, 0.28, 1.45, 0.32 - k * 0.12, hy, 0.07));
      const cupY = hy + 0.15;
      const cup = Math.min(sdTriangle(x, y, -0.3, cupY + 0.55, 0.3, cupY + 0.55, 0, cupY + 0.1), sdBox(x, y - cupY, 0.05, 0.12), sdBox(x, y - cupY + 0.05, 0.16, 0.04), sdEllipse(x + 0.34, y - cupY - 0.38, 0.1, 0.12), sdEllipse(x - 0.34, y - cupY - 0.38, 0.1, 0.12));
      return Math.min(smoothUnion(torso, legs, 0.05), head, arms, cup);
    },
    paint: (x, y, _in, _fine, i, f, t) => {
      const k = lift(t);
      const cupY = 1.4 + k * 0.85 + 0.1;
      if (y > cupY - 0.05 && y < cupY + 0.6) {
        f.setBg(i, hexc('#c89a20'));
        f.glyph[i] = Math.abs(x + 0.1) < 0.08 && y > cupY + 0.3 ? G('*') : G('U');
        f.setFg(i, [1.8, 1.5, 0.6]);
        f.light[i] = Math.abs(x + 0.1) < 0.08 && y > cupY + 0.3 ? 1 : 0;
        return;
      }
      if (y > 1.6) {
        f.setBg(i, hexc('#c89070'));
        f.glyph[i] = y > 1.82 ? G('^') : 32;
        f.setFg(i, hexc('#2a1810'));
        return;
      }
      // The team jersey with a stripe.
      f.setBg(i, y > 0.95 ? hexc('#1a70c0') : hexc('#1a1a24'));
      f.glyph[i] = y > 0.95 && Math.abs(y - 1.25) < 0.06 ? G('=') : 32;
      f.setFg(i, hexc('#e8f0ff'));
    },
    rim: hexc('#e0f0ff'),
    edge: hexc('#101018'),
    tiny: 'Y',
    moment: lift,
  };
  // A spotlight pool around the champion.
  const spot = new SprinkleLayer(30.5, (x, y, i, f, t) => {
    const r = Math.hypot((x - champX) / 3, (y - 1.4) / 3.4);
    if (r > 1) return false;
    f.mixBg(i, [1.2, 1.1, 0.9], 0.45 * (1 - r) * (0.6 + 0.4 * lift(t)));
    return true;
  });
  // Confetti when the trophy is up.
  const confetti = new SprinkleLayer(28, (x, y, i, f, t) => {
    const k = lift(t);
    if (k < 0.05 || y < 0 || y > 14 || Math.abs(x - champX) > 14) return false;
    const col = Math.floor(x * 1.5);
    const fall = y + ((t * 2.2) % 20);
    const row = Math.floor(fall * 1.2);
    const hsh = hash3(col, row, 7);
    if (hsh > 0.05 * k) return false;
    f.glyph[i] = G(hsh < 0.02 * k ? '*' : hsh < 0.035 * k ? '%' : ',');
    f.setFg(i, [hexc('#ffd040'), hexc('#ff60a0'), hexc('#60d0ff'), hexc('#f0f0f0')][Math.floor(hash3(col, row, 3) * 4)]!, 1.4);
    return true;
  });

  // ---- the crowd: heads, raised arms and glow sticks, in two rows
  const crowdRow = (depth: number, rowSeed: number, tall: number) =>
    new RidgeLayer(depth, {
      height: (x, t) => {
        const k = Math.floor(x / 0.55);
        let best = 0;
        for (let j = k - 1; j <= k + 1; j++) {
          const cx = (j + 0.5) * 0.55 + (hash3(j, rowSeed, 1) - 0.5) * 0.2;
          const hgt = tall * (0.9 + 0.15 * hash3(j, rowSeed, 2));
          const dx = Math.abs(x - cx);
          // Shoulders and a head.
          if (dx < 0.25) best = Math.max(best, hgt - 0.25 + Math.sqrt(Math.max(0, 0.0144 - (dx * 0.8) ** 2)) * 2);
          if (dx < 0.27) best = Math.max(best, hgt - 0.35);
          // Some hold an arm up, waving.
          if (hash3(j, rowSeed, 4) < 0.35) {
            const wave = Math.sin(t * 3 + j) * 0.12;
            if (Math.abs(x - cx - 0.22 - wave) < 0.05) best = Math.max(best, hgt + 0.45);
          }
        }
        return best;
      },
      body: () => hexc('#0a0910'),
      rim: hexc('#3a3058'),
      subject: CROWD,
      // Glow sticks at the top of raised arms.
      lit: (x, y) => {
        const j = Math.floor(x / 0.55);
        return hash3(j, rowSeed, 4) < 0.35 && y > tall + 0.2 && hash3(j, rowSeed, 6) < 0.9;
      },
      litColor: STICKS[Math.floor(hash3(rowSeed, 1) * 4)],
      reflects: false,
    });
  const crowdNear = crowdRow(5, seed + 1, 1.55);
  const crowdFar = crowdRow(9.5, seed + 2, 1.6);
  // Phone screens and sticks dotted through the crowd.
  const phones = new SprinkleLayer(7, (x, y, i, f, t) => {
    if (y > 1.9 || y < 1.2) return false;
    const col = Math.floor(x * 2);
    if (hash3(col, Math.floor(y * 3), seed + 5) > 0.04) return false;
    const c = STICKS[Math.floor(hash3(col, 2) * 4)]!;
    f.glyph[i] = G(hash3(col, Math.floor(t * 2)) < 0.5 ? '|' : '!');
    f.setFg(i, c, 1.3);
    f.light[i] = 1;
    return true;
  });

  // Haze over everything.
  const haze = new SprinkleLayer(30, (x, y, i, f, t) => {
    const n = noise1(x * 0.08 + t * 0.05, seed) * 0.5 + noise1(y * 0.15 - t * 0.03 + x * 0.02, seed + 3) * 0.5;
    if (n < 0.45) return false;
    f.mixBg(i, hexc('#2a2440'), (n - 0.45) * 0.5);
    return true;
  });

  const things = [banner, screen, ...desks, champ];
  const crowdThing: Thing = {
    id: CROWD,
    name: 'crowd',
    depth: 5,
    at: () => [0, 0],
    bounds: [-6, 0, 6, 2],
    sdf: () => 1,
    paint: () => undefined,
    rim: [0, 0, 0],
  };
  return {
    scene: { layers: [sky, wall, stage, pit, haze, spot, confetti, crowdFar, phones, crowdNear, ...things.map((th) => new ThingLayer(th.depth, [th])), boxMark(CROWD)], reflection, things },
    cam: { x: 0, z: 0, h: 1.75, yaw: 0, pitch: 0.12, zoom: 1, roll: 0, focus: 30, ev: 0.6 },
    limits: { x: [-20, 20], z: [-6, 12], h: [1.2, 14], yaw: [-1, 1], pitch: [-0.4, 0.6], zoom: [1, 6], focus: [1, 500] },
    key: 0.14,
    subjects: [champ, screen, crowdThing],
  };
}

export const finalround: SceneDef = {
  id: 'finalround',
  name: 'Final Round',
  mood: 'grand final of an esports cup, inside the arena',
  seed: 71,
  build,
  assignments: [
    { title: 'Champion', brief: 'The winner lifting the trophy into the confetti. Rise over the crowd for a clear view.', subject: CHAMP, fill: [0.005, 0.12], weights: { moment: 2.5, focus: 2, horizon: 0.5 } },
    { title: 'Match point', brief: 'The big screen mid-rally, with the champion on stage below it.', subject: SCREEN, fill: [0.05, 0.5], weights: { exposure: 2, balance: 1.5, horizon: 1 }, with: [CHAMP] },
    { title: 'The sixth player', brief: 'The crowd: glow sticks up, the stage blurred into light behind them.', subject: CROWD, fill: [0.08, 0.6], weights: { focus: 1.5, depth: 2, contrast: 1.5, horizon: 0.3 } },
  ],
};
