import { type BodyOptions, type Color, PauseMenu, type RigidBody, RigidWorld, type SketchSetup, rgb, shade } from '../../src';

/**
 * Rigid body sandbox: drop crates, balls and planks into a yard with a ramp
 * and a shelf. They fall, tumble, stack, slide and bounce under gravity,
 * friction and restitution. Grab and fling anything with the mouse, switch
 * materials (wood, ice, rubber, stone) to feel the difference, and show the
 * contact points the solver works with.
 *
 * World units are square: a column is 1 and a row is 2.
 */

export interface Material {
  name: string;
  friction: number;
  restitution: number;
  density: number;
  fill: string;
  color: Color;
}

export const MATERIALS: Material[] = [
  { name: 'wood', friction: 0.6, restitution: 0.15, density: 1, fill: '=', color: rgb(220, 160, 90) },
  { name: 'ice', friction: 0.02, restitution: 0.05, density: 0.9, fill: '.', color: rgb(150, 220, 255) },
  { name: 'rubber', friction: 0.9, restitution: 0.85, density: 0.8, fill: 'o', color: rgb(255, 100, 150) },
  { name: 'stone', friction: 0.7, restitution: 0.05, density: 3, fill: '%', color: rgb(175, 175, 185) },
];

export type ShapeKind = 'crate' | 'ball' | 'plank' | 'boulder';
export const SHAPES: ShapeKind[] = ['crate', 'ball', 'plank', 'boulder'];

const HUD_ROWS = 3;
/** Play area height in world units (42 rows). */
export const YARD_H = 84;
/** Top of the floor: the bottom row of the yard is floor. */
export const FLOOR_Y = YARD_H - 2;

/** The yard: floor, walls, a ramp and a shelf. Static bodies are tagged 'static'. */
export function newYard(): RigidWorld {
  const w = new RigidWorld({ gravity: 40, iterations: 12 });
  const wall = (o: Omit<BodyOptions, 'density'>) => w.add({ ...o, density: 0, tag: 'static', friction: 0.6 });
  wall({ x: 40, y: YARD_H + 2, shape: { kind: 'box', hw: 45, hh: 4 } });
  wall({ x: -2, y: YARD_H / 2, shape: { kind: 'box', hw: 2.5, hh: YARD_H } });
  wall({ x: 82, y: YARD_H / 2, shape: { kind: 'box', hw: 2.5, hh: YARD_H } });
  wall({ x: 19, y: 44, shape: { kind: 'box', hw: 15, hh: 1 }, angle: 0.32 });
  wall({ x: 63, y: 36, shape: { kind: 'box', hw: 10, hh: 1 } });
  return w;
}

export function spawn(w: RigidWorld, kind: ShapeKind, m: Material, x: number, y: number, angle = 0): RigidBody {
  const shape =
    kind === 'crate' ? ({ kind: 'box', hw: 2.5, hh: 2.5 } as const)
    : kind === 'ball' ? ({ kind: 'circle', r: 2.2 } as const)
    : kind === 'plank' ? ({ kind: 'box', hw: 7, hh: 1 } as const)
    : ({ kind: 'circle', r: 3.6 } as const);
  return w.add({ x, y, angle, shape, friction: m.friction, restitution: m.restitution, density: m.density, tag: m.name });
}

/** A pyramid of crates and a few balls, the scene you start with. */
export function startScene(w: RigidWorld): void {
  const wood = MATERIALS[0]!;
  for (let row = 0; row < 4; row++) {
    for (let i = 0; i < 4 - row; i++) spawn(w, 'crate', wood, 46 + i * 5.1 + row * 2.55, FLOOR_Y - 2.5 - row * 5.01);
  }
  spawn(w, 'ball', MATERIALS[2]!, 12, 20);
  spawn(w, 'ball', MATERIALS[1]!, 8, 28);
  spawn(w, 'plank', wood, 63, 30);
  spawn(w, 'crate', MATERIALS[3]!, 60, 28);
}

/** A glyph for an edge running at `angle` (world radians), as it looks on screen with tall cells. */
function edgeGlyph(angle: number): string {
  const a = Math.atan2(Math.sin(angle) / 2, Math.cos(angle));
  let t = ((a % Math.PI) + Math.PI) % Math.PI; // 0..pi
  t = t / Math.PI;
  if (t < 0.125 || t >= 0.875) return '-';
  if (t < 0.375) return '\\';
  if (t < 0.625) return '|';
  return '/';
}

export const rigidSandbox: SketchSetup = (g) => {
  g.input.bind('shape1', ['Digit1']);
  g.input.bind('shape2', ['Digit2']);
  g.input.bind('shape3', ['Digit3']);
  g.input.bind('shape4', ['Digit4']);
  g.input.bind('material', ['Tab', 'KeyM']);
  g.input.bind('gravity', ['KeyG']);
  g.input.bind('contacts', ['KeyC']);
  g.input.bind('quake', ['Space']);
  g.input.bind('clear', ['KeyR']);
  const pause = new PauseMenu({ cols: g.cols, rows: g.rows, restart: true, titleLabel: 'Reset yard' });

  let w = newYard();
  startScene(w);
  let shapeIx = 0;
  let matIx = 0;
  let showContacts = false;
  let gravityOn = true;
  let auto = true;
  let autoClock = 0;
  let grab: RigidBody | undefined;
  const H = g.rows - HUD_ROWS;

  const reset = () => {
    w = newYard();
    startScene(w);
    grab = undefined;
  };

  g.update = (dt) => {
    if (pause.open) {
      const a = pause.update(g);
      if (a === 'restart' || a === 'title') reset();
      return;
    }
    if (g.pressed('pause')) return pause.show();
    for (let i = 0; i < 4; i++) if (g.pressed(`shape${i + 1}`)) shapeIx = i;
    if (g.pressed('material')) matIx = (matIx + 1) % MATERIALS.length;
    if (g.pressed('contacts')) showContacts = !showContacts;
    if (g.pressed('gravity')) {
      gravityOn = !gravityOn;
      w.gravity = gravityOn ? 40 : 0;
      w.wakeAll();
    }
    if (g.pressed('clear')) reset();
    if (g.pressed('quake')) {
      for (const b of w.bodies) if (!b.isStatic) b.applyImpulse(g.random.range(-8, 8) / b.invMass / 10, -g.random.range(15, 30) / b.invMass / 10, b.x + g.random.range(-1, 1), b.y);
      g.beep({ freq: 70, to: 40, duration: 0.25, wave: 'noise' });
    }

    const p = g.pointer;
    const wx = p.x;
    const wy = p.y * 2;
    if (p.pressed || p.rightPressed) auto = false;
    if (p.pressed && p.inside && p.y < H) {
      grab = w.pick(wx, wy);
      if (!grab) {
        spawn(w, SHAPES[shapeIx]!, MATERIALS[matIx]!, wx, wy, g.random.range(-0.3, 0.3));
        g.beep({ freq: 300 + shapeIx * 80, duration: 0.04, wave: 'triangle' });
      }
    }
    if (!p.down) grab = undefined;
    if (grab) {
      // A stiff mouse spring: steer the body's velocity toward the pointer; letting go flings it.
      grab.wake();
      grab.vx = (wx - grab.x) * 12;
      grab.vy = (wy - grab.y) * 12;
      grab.w *= 0.9;
    }
    if (p.rightPressed && p.inside) {
      const b = w.pick(wx, wy);
      if (b) w.remove(b);
    }

    if (auto) {
      // Attract mode: keep dropping things, and shake the yard when it fills up.
      autoClock += dt;
      if (autoClock > 0.7) {
        autoClock = 0;
        const dyn = w.bodies.filter((b) => !b.isStatic);
        if (dyn.length > 26) {
          w.remove(dyn[0]!);
        } else {
          spawn(w, g.random.pick(SHAPES), g.random.pick(MATERIALS), g.random.range(8, 72), 6, g.random.range(-1, 1));
        }
      }
    }

    w.step(dt);
    // Anything flung out of the yard is gone.
    for (const b of w.bodies) if (!b.isStatic && (b.y > YARD_H + 20 || b.x < -10 || b.x > 90)) w.remove(b);
  };

  const drawBody = (b: RigidBody) => {
    const m = MATERIALS.find((mm) => mm.name === b.tag);
    const base = b.isStatic ? rgb(120, 125, 140) : (m?.color ?? rgb(255, 255, 255));
    const fg = b.asleep ? shade(base, 0.6) : base;
    const fill = b.isStatic ? '#' : (m?.fill ?? '#');
    const r = b.bound;
    const x0 = Math.max(0, Math.floor(b.x - r));
    const x1 = Math.min(g.cols - 1, Math.floor(b.x + r));
    const y0 = Math.max(0, Math.floor((b.y - r) / 2));
    const y1 = Math.min(H - 1, Math.floor((b.y + r) / 2));
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const px = cx + 0.5;
        const py = (cy + 0.5) * 2;
        const l = b.toLocal(px, py);
        if (b.shape.kind === 'circle') {
          const d = Math.hypot(l.x, l.y);
          const rr = b.shape.r;
          if (d > rr) continue;
          if (rr - d < 0.9) {
            g.char(cx, cy, edgeGlyph(Math.atan2(py - b.y, px - b.x) + Math.PI / 2), fg);
          } else {
            // A spoke shows the spin.
            const along = l.x > 0 && Math.abs(l.y) < 0.9;
            g.char(cx, cy, along ? '+' : fill, along ? rgb(255, 255, 255) : shade(fg, 0.75));
          }
        } else {
          // Thin shapes are drawn at least a cell thick, so a tilted plank stays one line.
          const hw = Math.max(b.shape.hw, 0.6);
          const hh = Math.max(b.shape.hh, 1.15);
          if (Math.abs(l.x) > hw || Math.abs(l.y) > hh) continue;
          const ex = hw - Math.abs(l.x);
          const ey = hh - Math.abs(l.y);
          const e = 0.85;
          if (ex < e && ey < e) g.char(cx, cy, '+', fg);
          else if (ey < e) g.char(cx, cy, edgeGlyph(b.angle), fg);
          else if (ex < e) g.char(cx, cy, edgeGlyph(b.angle + Math.PI / 2), fg);
          else g.char(cx, cy, fill, b.isStatic ? rgb(60, 64, 78) : shade(fg, 0.7));
        }
      }
    }
  };

  g.draw = () => {
    g.clear();
    for (const b of w.bodies) if (b.isStatic) drawBody(b);
    for (const b of w.bodies) if (!b.isStatic) drawBody(b);
    if (showContacts) {
      for (const c of w.contacts) {
        for (const pt of c.points) {
          g.char(pt.x, pt.y / 2, '*', rgb(255, 70, 70));
          g.char(pt.x + c.nx * 1.5, (pt.y + c.ny * 3) / 2, '·', rgb(255, 160, 70));
        }
      }
    }
    if (grab) g.char(g.pointer.x, g.pointer.y, '¤', rgb(255, 255, 120));

    const dim = rgb(110, 115, 130);
    const bg = rgb(10, 11, 14);
    g.rect(0, H, g.cols, HUD_ROWS, ' ', dim, bg);
    const m = MATERIALS[matIx]!;
    const dyn = w.bodies.filter((b) => !b.isStatic);
    const sleeping = dyn.filter((b) => b.asleep).length;
    g.text(1, H, 'RIGID SANDBOX', rgb(255, 190, 110), bg);
    g.text(15, H, `${SHAPES[shapeIx]} / `, dim, bg);
    g.text(15 + SHAPES[shapeIx]!.length + 3, H, m.name, m.color, bg);
    g.text(34, H, `bodies ${dyn.length} (${sleeping} asleep)  gravity ${gravityOn ? 'on' : 'off'}`, dim, bg);
    g.text(1, H + 1, 'click: drop/grab+fling  right click: delete  1-4 shape  Tab material  G gravity', dim, bg);
    g.text(1, H + 2, `friction ${m.friction}  bounce ${m.restitution}  density ${m.density}   C contacts  Space quake  R reset`, rgb(70, 74, 86), bg);
    pause.draw(g.buffer);
  };
};
