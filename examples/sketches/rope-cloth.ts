import { PauseMenu, type SketchSetup, type VerletPoint, VerletWorld, rgb, shade } from '../../src';

/**
 * Rope and cloth: Verlet physics drawn in letters. A banner woven from the
 * letters of ASCIIFORGE flaps on a pole in gusty wind, and weighted ropes
 * hang from a beam. Grab any point and pull; pull too hard and the banner
 * tears. Right-drag to cut through ropes and cloth.
 *
 * World units are square: a column is 1 and a row is 2.
 */

export const BANNER_TEXT = 'ASCIIFORGE ';
export const FLAG_COLS = 40;
export const FLAG_ROWS = 12;
const HUD_ROWS = 3;
export const AREA_H = 84;

export interface RopeScene {
  world: VerletWorld;
  flag: VerletPoint[][];
  ropes: VerletPoint[][];
}

/** Wind along +x with slow gusts and a flutter that travels down the banner. */
export function windAt(p: VerletPoint, t: number, strength: number): [number, number] {
  if (strength === 0) return [0, 0];
  const gust = 1 + 0.25 * Math.sin(t * 0.9) + 0.15 * Math.sin(t * 2.3 + 1.7);
  const flutter = Math.sin(t * 7 - p.x * 0.45 + p.y * 0.2);
  return [strength * gust * (1 + 0.3 * flutter), strength * 0.35 * flutter];
}

export function newRopeScene(): RopeScene {
  const world = new VerletWorld({ gravity: 18, iterations: 24, damping: 0.99, bounds: { x: 0.5, y: 0.5, w: 79, h: AREA_H - 1 } });
  const flag = world.cloth(9, 8, {
    cols: FLAG_COLS,
    rows: FLAG_ROWS,
    dx: 1,
    dy: 2,
    pin: (c) => c === 0,
    tear: 3,
    letter: (c, r) => BANNER_TEXT[(c + (r % 2) * 5) % BANNER_TEXT.length]!,
  });
  const ropes: VerletPoint[][] = [];
  const xs = [57, 62, 67, 72, 76];
  xs.forEach((x, i) => {
    ropes.push(world.rope(x, 6, 14 + (i % 3) * 3, 0, 2.6, { weight: i === 2 ? 6 : 3, tag: 'rope' }));
  });
  return { world, flag, ropes };
}

/** A line glyph for a segment, as it looks on screen with cells twice as tall as wide. */
function segGlyph(dx: number, dy: number): string {
  const a = Math.atan2(dy / 2, dx);
  let t = ((a % Math.PI) + Math.PI) % Math.PI;
  t /= Math.PI;
  if (t < 0.125 || t >= 0.875) return '-';
  if (t < 0.375) return '\\';
  if (t < 0.625) return '|';
  return '/';
}

const STRIPES = [rgb(255, 90, 70), rgb(255, 235, 200), rgb(70, 140, 255)];

export const ropeCloth: SketchSetup = (g) => {
  g.input.bind('wind', ['KeyW']);
  g.input.bind('gust', ['Space']);
  g.input.bind('clear', ['KeyR']);
  g.input.bind('sticks', ['KeyV']);
  const pause = new PauseMenu({ cols: g.cols, rows: g.rows, restart: true, titleLabel: 'Rehang' });
  const H = g.rows - HUD_ROWS;

  let s = newRopeScene();
  let wind = 150;
  let windOn = true;
  let gust = 0;
  let showSticks = false;
  let held: VerletPoint | undefined;
  let auto = true;
  let autoClock = 0;
  let torn = 0;

  const install = () => {
    s.world.force = (p, t) => {
      // Ropes are sheltered from the wind except for gusts.
      if (p.tag === 'rope') return windAt(p, t, windOn ? gust * 0.05 : 0);
      return windAt(p, t, windOn ? wind + gust : 0);
    };
  };
  install();

  g.update = (dt) => {
    if (pause.open) {
      const a = pause.update(g);
      if (a === 'restart' || a === 'title') {
        s = newRopeScene();
        install();
      }
      return;
    }
    if (g.pressed('pause')) return pause.show();
    if (g.pressed('wind')) windOn = !windOn;
    if (g.pressed('sticks')) showSticks = !showSticks;
    if (g.down('right')) wind = Math.min(240, wind + 80 * dt);
    if (g.down('left')) wind = Math.max(0, wind - 80 * dt);
    if (g.pressed('gust')) gust = 260;
    if (g.pressed('clear')) {
      s = newRopeScene();
      install();
    }
    gust *= Math.pow(0.2, dt);

    const p = g.pointer;
    const wx = p.x;
    const wy = p.y * 2;
    if (p.pressed || p.rightPressed) auto = false;
    if (p.pressed && p.inside) held = s.world.nearest(wx, wy, 4);
    if (!p.down) held = undefined;
    if (held) {
      held.x = held.px = Math.max(0.5, Math.min(79.5, wx));
      held.y = held.py = Math.max(0.5, Math.min(AREA_H - 0.5, wy));
    }
    if (p.rightDown && p.inside) {
      const cut = s.world.cut(wx, wy, 1.6);
      if (cut) g.beep({ freq: 900, to: 400, duration: 0.04, wave: 'noise' });
    }

    if (auto) {
      // Attract mode: knock a rope weight now and then.
      autoClock += dt;
      if (autoClock > 2.2) {
        autoClock = 0;
        const rope = g.random.pick(s.ropes);
        const end = rope[rope.length - 1]!;
        end.px = end.x - g.random.range(-0.6, 0.6);
      }
    }

    const before = s.world.sticks.length;
    s.world.step(dt);
    torn += before - s.world.sticks.length;
    if (before - s.world.sticks.length > 0 && !p.rightDown) g.beep({ freq: 200, to: 90, duration: 0.06, wave: 'noise' });
  };

  g.draw = () => {
    g.clear();
    // Beam and pole.
    g.text(55, 2, '='.repeat(25), rgb(150, 120, 90));
    for (let y = 3; y < H; y++) g.char(8, y, '|', rgb(170, 150, 120));
    g.char(8, 2, 'o', rgb(255, 220, 120));
    g.text(5, H - 1, '_/|\\_', rgb(170, 150, 120));

    if (showSticks) {
      for (const st of s.world.sticks) {
        const mx = (st.a.x + st.b.x) / 2;
        const my = (st.a.y + st.b.y) / 4;
        g.char(mx, my, '·', rgb(60, 70, 100));
      }
    }

    // Ropes: each link drawn as a line in the direction it points.
    for (const st of s.world.sticks) {
      if (st.a.tag !== 'rope') continue;
      const dx = st.b.x - st.a.x;
      const dy = st.b.y - st.a.y;
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy) / 2)));
      const glyph = segGlyph(dx, dy);
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        g.char(st.a.x + dx * t, (st.a.y + dy * t) / 2, glyph, rgb(200, 170, 120));
      }
    }
    for (const rope of s.ropes) {
      const end = rope[rope.length - 1]!;
      g.char(end.x, end.y / 2, '@', rgb(255, 200, 90));
      g.char(rope[0]!.x, rope[0]!.y / 2, 'T', rgb(150, 120, 90));
    }

    // The banner: every point is a letter. Bunched-up cloth (folds) is darker, stretched cloth brighter.
    const rows = s.flag;
    for (let r = rows.length - 1; r >= 0; r--) {
      const row = rows[r]!;
      for (let c = 0; c < row.length; c++) {
        const pt = row[c]!;
        if (!s.world.points.includes(pt)) continue;
        const next = row[c + 1] ?? row[c - 1];
        let k = 1;
        if (next) {
          const across = Math.abs(next.x - pt.x); // 1 when flat facing us, ~0 when edge-on
          k = 0.35 + 0.65 * Math.min(1, across);
        }
        const color = STRIPES[Math.floor((r * STRIPES.length) / FLAG_ROWS) % STRIPES.length]!;
        g.char(pt.x, pt.y / 2, pt.tag ?? '#', shade(color, k));
      }
    }
    if (held) g.char(held.x, held.y / 2, '¤', rgb(255, 255, 120));
    if (g.pointer.rightDown && g.pointer.inside) g.char(g.pointer.x, g.pointer.y, 'X', rgb(255, 80, 80));

    const dim = rgb(110, 115, 130);
    const bg = rgb(10, 11, 14);
    g.rect(0, H, g.cols, HUD_ROWS, ' ', dim, bg);
    g.text(1, H, 'ROPE & CLOTH', rgb(140, 190, 255), bg);
    const bar = Math.round(((wind + gust) / 300) * 12);
    g.text(15, H, `wind ${windOn ? '>'.repeat(Math.min(12, bar)).padEnd(12, '.') : 'off'.padEnd(12)}  points ${s.world.points.length}  sticks ${s.world.sticks.length}  torn ${torn}`, dim, bg);
    g.text(1, H + 1, 'drag: pull a point  right-drag: cut  left/right: wind  W wind on/off  Space gust', dim, bg);
    g.text(1, H + 2, 'Verlet points joined by sticks; overstretched cloth tears.  V sticks  R rehang', rgb(70, 74, 86), bg);
    pause.draw(g.buffer);
  };
};
