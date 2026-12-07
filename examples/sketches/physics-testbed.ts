import {
  type Color,
  PauseMenu,
  PhysicsView,
  type RigidBody,
  RigidWorld,
  type SketchSetup,
  drawBodies,
  drawContacts,
  drawJoints,
  hsl,
  platform,
  rgb,
} from '../../src';

/**
 * Physics testbed: a bench of small rigid body scenes in the spirit of the
 * classic physics engine sample browsers. Pick a scene from the panel, then
 * poke it: drag bodies around, drop bombs, pause and single step, show
 * contacts and joints, and turn the solver's iterations up and down to see
 * what they do to stacks.
 *
 * World units are square: a column is 1 and a row is 2.
 */

export const VIEW_COLS = 57;
const PANEL_X = VIEW_COLS + 1;
/** World size of the view: 57 x 90 units (45 rows). */
export const WORLD_W = VIEW_COLS;
export const GROUND_Y = 86;

export interface Label {
  x: number;
  y: number;
  text: string;
  /** Follow this body (the label sits above it) instead of staying at x, y. */
  body?: RigidBody;
}

export interface Scene {
  name: string;
  blurb: string;
  build: (w: RigidWorld) => Label[] | void;
  /** Draw joint arms (pin to body centre), for pendulum-like scenes. */
  arms?: boolean;
}

const ground = (w: RigidWorld, friction = 0.6) => {
  w.add({ x: WORLD_W / 2, y: GROUND_Y + 4, shape: { kind: 'box', hw: WORLD_W / 2 + 4, hh: 4 }, density: 0, tag: 'static', friction });
  w.add({ x: -2, y: 45, shape: { kind: 'box', hw: 2.4, hh: 60 }, density: 0, tag: 'static' });
  w.add({ x: WORLD_W + 2, y: 45, shape: { kind: 'box', hw: 2.4, hh: 60 }, density: 0, tag: 'static' });
};

export const SCENES: Scene[] = [
  {
    name: 'Vertical stack',
    blurb: 'Two towers of crates. Warm starting keeps them still; bomb them.',
    build: (w) => {
      ground(w);
      for (let i = 0; i < 12; i++) w.add({ x: 18 + (i % 2) * 0.15, y: GROUND_Y - 2.5 - i * 5.01, shape: { kind: 'box', hw: 2.5, hh: 2.5 }, tag: 'crate' });
      for (let i = 0; i < 9; i++) w.add({ x: 38, y: GROUND_Y - 3 - i * 6.01, shape: { kind: 'box', hw: 4, hh: 3 }, tag: 'domino' });
    },
  },
  {
    name: 'Pyramid',
    blurb: 'Twenty-eight crates. Turn iterations down to watch it sag.',
    build: (w) => {
      ground(w);
      const n = 7;
      for (let row = 0; row < n; row++) {
        for (let i = 0; i < n - row; i++) {
          w.add({ x: WORLD_W / 2 - (n - 1) * 2.55 + i * 5.1 + row * 2.55, y: GROUND_Y - 2.5 - row * 5.01, shape: { kind: 'box', hw: 2.5, hh: 2.5 }, tag: 'crate' });
        }
      }
    },
  },
  {
    name: 'Dominoes',
    blurb: 'A ball rolls down the ramp and topples a row of tiles.',
    build: (w) => {
      ground(w);
      w.add({ x: 8, y: 36, shape: { kind: 'box', hw: 9, hh: 0.8 }, angle: 0.45, density: 0, tag: 'static' });
      w.add({ x: 3, y: 26, shape: { kind: 'circle', r: 2.2 }, tag: 'ball', density: 2 });
      for (let i = 0; i < 9; i++) w.add({ x: 17 + i * 4.4, y: GROUND_Y - 6, shape: { kind: 'box', hw: 0.7, hh: 6 }, tag: 'domino', friction: 0.5 });
    },
  },
  {
    name: 'Friction',
    blurb: 'Same crate, same slope, five frictions. The slope needs 0.31 to hold.',
    build: (w) => {
      ground(w);
      w.add({ x: 22, y: 30, shape: { kind: 'box', hw: 22, hh: 0.8 }, angle: 0.3, density: 0, tag: 'static', friction: 1 });
      w.add({ x: 52, y: 44, shape: { kind: 'box', hw: 1, hh: 4 }, density: 0, tag: 'static' });
      w.add({ x: 34, y: 62, shape: { kind: 'box', hw: 22, hh: 0.8 }, angle: -0.3, density: 0, tag: 'static', friction: 1 });
      w.add({ x: 5, y: 66, shape: { kind: 'box', hw: 1, hh: 4 }, density: 0, tag: 'static' });
      // Friction mixes as sqrt(a * b) and the ramps have 1, so a crate's own value is the square of the friction it gets.
      const fr = [0.8, 0.5, 0.3, 0.15, 0];
      const labels: Label[] = [];
      fr.forEach((f, i) => {
        const x = 4 + i * 5.2;
        const y = 30 + (x - 22) * Math.tan(0.3) - 3.6;
        const body = w.add({ x, y, angle: 0.3, shape: { kind: 'box', hw: 1.8, hh: 1.8 }, friction: f * f, tag: `f${i}` });
        labels.push({ x, y, text: String(f).replace(/^0\./, '.'), body });
      });
      return labels;
    },
  },
  {
    name: 'Restitution',
    blurb: 'Seven balls dropped from one height, bounce 0 to 1.',
    build: (w) => {
      ground(w);
      const labels: Label[] = [];
      for (let i = 0; i < 7; i++) {
        const e = i / 6;
        const x = 5 + i * 7.8;
        const body = w.add({ x, y: 20, shape: { kind: 'circle', r: 2.2 }, restitution: e, friction: 0.3, tag: `e${i}` });
        labels.push({ x, y: 0, text: e.toFixed(2).replace(/^0/, ''), body });
      }
      return labels;
    },
  },
  {
    name: 'Bridge',
    blurb: 'Fourteen planks pinned end to end. Drop crates on it.',
    build: (w) => {
      ground(w);
      const left = w.add({ x: 3, y: 60, shape: { kind: 'box', hw: 3, hh: 13 }, density: 0, tag: 'static' });
      const right = w.add({ x: WORLD_W - 3, y: 60, shape: { kind: 'box', hw: 3, hh: 13 }, density: 0, tag: 'static' });
      const n = 14;
      const span = WORLD_W - 12;
      const len = span / n;
      let prev = left;
      for (let i = 0; i < n; i++) {
        const p = w.add({ x: 6 + len * (i + 0.5), y: 47, shape: { kind: 'box', hw: len / 2, hh: 0.6 }, tag: 'plank', friction: 0.8 });
        w.join(prev, p, 6 + len * i, 47);
        prev = p;
      }
      w.join(prev, right, 6 + span, 47);
      for (let i = 0; i < 4; i++) w.add({ x: 16 + i * 8, y: 20 - i * 6, shape: { kind: 'box', hw: 2, hh: 2 }, tag: 'crate', angle: i * 0.3 });
    },
  },
  {
    name: 'Chain',
    blurb: 'A chain of pinned links let go sideways, with a weight on the end.',
    arms: true,
    build: (w) => {
      ground(w);
      const anchor = w.add({ x: 12, y: 8, shape: { kind: 'box', hw: 1, hh: 1 }, density: 0, tag: 'static' });
      let prev: RigidBody = anchor;
      const link = 2.6;
      for (let i = 0; i < 14; i++) {
        const l = w.add({ x: 12 + link * (i + 0.5), y: 8, shape: { kind: 'box', hw: link / 2 + 0.2, hh: 0.45 }, tag: 'link', friction: 0.2 });
        w.join(prev, l, 12 + link * i, 8);
        prev = l;
      }
      const end = 12 + link * 14;
      const weight = w.add({ x: end + 2.5, y: 8, shape: { kind: 'circle', r: 2.5 }, density: 3, tag: 'weight' });
      w.join(prev, weight, end, 8);
      for (let i = 0; i < 3; i++) w.add({ x: 22 + i * 5.1, y: GROUND_Y - 2.5, shape: { kind: 'box', hw: 2.5, hh: 2.5 }, tag: 'crate' });
    },
  },
  {
    name: 'Seesaw',
    blurb: 'A plank on a pin. A heavy crate lands on one end and launches the ball.',
    arms: false,
    build: (w) => {
      ground(w);
      const post = w.add({ x: 28, y: GROUND_Y - 4, shape: { kind: 'box', hw: 1.2, hh: 4 }, density: 0, tag: 'static' });
      const plank = w.add({ x: 28, y: GROUND_Y - 8.6, shape: { kind: 'box', hw: 18, hh: 0.6 }, angle: -0.22, tag: 'plank', friction: 0.8 });
      w.join(post, plank, 28, GROUND_Y - 8.6);
      w.add({ x: 44, y: GROUND_Y - 16, shape: { kind: 'circle', r: 2 }, tag: 'ball', friction: 0.4 });
      w.add({ x: 13, y: 4, shape: { kind: 'box', hw: 3.5, hh: 3.5 }, density: 4, tag: 'weight' });
      return [{ x: 0, y: 0, text: 'pin', body: post }];
    },
  },
  {
    name: 'Pile',
    blurb: 'Seventy mixed bodies rain into a funnel and fall asleep.',
    build: (w) => {
      ground(w);
      w.add({ x: 12, y: 50, shape: { kind: 'box', hw: 13, hh: 0.8 }, angle: 0.5, density: 0, tag: 'static' });
      w.add({ x: WORLD_W - 12, y: 50, shape: { kind: 'box', hw: 13, hh: 0.8 }, angle: -0.5, density: 0, tag: 'static' });
      for (let i = 0; i < 70; i++) {
        const x = 6 + ((i * 37) % 45);
        const y = -10 - i * 3;
        if (i % 3 === 0) w.add({ x, y, shape: { kind: 'circle', r: 1.4 + (i % 4) * 0.3 }, tag: 'ball' });
        else w.add({ x, y, angle: i, shape: { kind: 'box', hw: 1.3 + (i % 3) * 0.5, hh: 1.3 + (i % 2) * 0.4 }, tag: 'crate' });
      }
    },
  },
];

/** A fresh world for scene `i`, and the labels it draws. */
export function buildScene(i: number): { world: RigidWorld; labels: Label[] } {
  const world = new RigidWorld({ gravity: 40, iterations: 10 });
  const labels = SCENES[i]!.build(world) ?? [];
  return { world, labels };
}

const TAG_COLORS: Record<string, Color> = {
  crate: rgb(225, 165, 95),
  ball: rgb(120, 200, 255),
  domino: rgb(240, 240, 220),
  plank: rgb(200, 150, 90),
  link: rgb(190, 190, 205),
  weight: rgb(255, 120, 90),
  bomb: rgb(255, 80, 80),
};

function bodyColor(b: RigidBody): Color {
  const t = b.tag ?? '';
  if (TAG_COLORS[t] !== undefined) return TAG_COLORS[t]!;
  // Numbered tags (f0.., e0.., c0..) get a hue each so the variants are easy to tell apart.
  const n = Number(t.slice(1));
  return Number.isFinite(n) ? hsl(0.08 + n * 0.12, 0.7, 0.62) : rgb(230, 230, 240);
}

export const physicsTestbed: SketchSetup = (g) => {
  g.input.bind('next', ['ArrowRight', 'PageDown', 'BracketRight']);
  g.input.bind('prev', ['ArrowLeft', 'PageUp', 'BracketLeft']);
  g.input.bind('run', ['Space']);
  g.input.bind('step', ['KeyN']);
  g.input.bind('contacts', ['KeyC']);
  g.input.bind('joints', ['KeyJ']);
  g.input.bind('sleep', ['KeyS']);
  g.input.bind('more', ['Equal', 'NumpadAdd']);
  g.input.bind('less', ['Minus', 'NumpadSubtract']);
  g.input.bind('restart', ['KeyR']);
  for (let i = 0; i < 9; i++) g.input.bind(`scene${i}`, [`Digit${i + 1}`]);
  const pause = new PauseMenu({ credits: g.credits, cols: g.cols, rows: g.rows, restart: true, titleLabel: 'First scene' });

  const view = new PhysicsView({ cols: VIEW_COLS, rows: g.rows });
  let sceneIx = 0;
  let { world, labels } = buildScene(0);
  let running = true;
  let stepOnce = false;
  let showContacts = false;
  let showJoints = true;
  let iterations = 10;
  let sleepOn = true;
  let grab: RigidBody | undefined;
  let stepMs = 0;
  let auto = true;
  let autoClock = 0;

  const load = (i: number) => {
    sceneIx = (i + SCENES.length) % SCENES.length;
    ({ world, labels } = buildScene(sceneIx));
    world.iterations = iterations;
    if (!sleepOn) world.sleep = false;
    grab = undefined;
  };

  g.update = (dt) => {
    if (pause.open) {
      const a = pause.update(g);
      if (a === 'restart') load(sceneIx);
      if (a === 'title') load(0);
      return;
    }
    if (g.pressed('pause')) return pause.show();
    const anyKey = ['next', 'prev', 'run', 'step', 'contacts', 'joints', 'sleep', 'more', 'less', 'restart'].some((k) => g.pressed(k));
    if (anyKey || g.pointer.pressed || g.pointer.rightPressed) auto = false;
    if (g.pressed('next')) load(sceneIx + 1);
    if (g.pressed('prev')) load(sceneIx - 1);
    for (let i = 0; i < SCENES.length; i++) if (g.pressed(`scene${i}`)) {
      auto = false;
      load(i);
    }
    if (g.pressed('restart')) load(sceneIx);
    if (g.pressed('run')) running = !running;
    if (g.pressed('step')) {
      running = false;
      stepOnce = true;
    }
    if (g.pressed('contacts')) showContacts = !showContacts;
    if (g.pressed('joints')) showJoints = !showJoints;
    if (g.pressed('sleep')) {
      sleepOn = !sleepOn;
      world.sleep = sleepOn;
      world.wakeAll();
    }
    if (g.pressed('more')) world.iterations = iterations = Math.min(40, iterations + 2);
    if (g.pressed('less')) world.iterations = iterations = Math.max(1, iterations - 2);

    const p = g.pointer;
    // Panel: click a scene name to load it.
    if (p.pressed && p.inside && p.x >= PANEL_X) {
      const row = Math.floor(p.y) - 3;
      if (row >= 0 && row < SCENES.length) load(row);
    }
    const wx = view.worldX(p.x);
    const wy = view.worldY(p.y);
    const inView = p.inside && view.inside(p.x, p.y);
    if (p.pressed && inView) grab = world.pick(wx, wy);
    if (!p.down) grab = undefined;
    if (grab) {
      grab.wake();
      grab.vx = (wx - grab.x) * 10;
      grab.vy = (wy - grab.y) * 10;
      grab.w *= 0.9;
    }
    if (p.rightPressed && inView) {
      const bomb = world.add({ x: wx, y: Math.min(wy, 4), shape: { kind: 'circle', r: 1.3 }, density: 4, vy: 60, restitution: 0.1, tag: 'bomb' });
      bomb.vx = (wx - bomb.x) * 2;
      g.beep({ freq: 220, to: 110, duration: 0.08, wave: 'square' });
    }

    if (auto) {
      autoClock += dt;
      if (autoClock > 9) {
        autoClock = 0;
        load(sceneIx + 1);
      }
    }

    if (running || stepOnce) {
      const t0 = platform.now();
      world.step(dt);
      stepMs = stepMs * 0.9 + (platform.now() - t0) * 0.1;
      stepOnce = false;
    }
    for (const b of world.bodies) if (!b.isStatic && (b.y > 140 || b.x < -20 || b.x > WORLD_W + 20)) world.remove(b);
  };

  g.draw = () => {
    g.clear();
    drawBodies(g.buffer, view, world, {
      style: (b) => (b.isStatic ? { color: rgb(110, 115, 130), fill: '#', fillColor: rgb(50, 54, 66) } : { color: bodyColor(b), fill: b.shape.kind === 'circle' ? ' ' : ':' }),
    });
    if (showJoints) drawJoints(g.buffer, view, world, rgb(120, 230, 160), SCENES[sceneIx]!.arms);
    if (showContacts) drawContacts(g.buffer, view, world);
    for (const l of labels) {
      const x = l.body ? l.body.x : l.x;
      const y = l.body ? l.body.y - l.body.bound - 3 : l.y;
      g.text(view.cellX(x) - l.text.length / 2, view.cellY(y), l.text, rgb(170, 175, 190));
    }
    if (grab) g.char(g.pointer.x, g.pointer.y, '¤', rgb(255, 255, 120));

    // Panel.
    const bg = rgb(12, 14, 18);
    const dim = rgb(110, 115, 130);
    const hi = rgb(255, 200, 120);
    g.rect(VIEW_COLS, 0, g.cols - VIEW_COLS, g.rows, ' ', dim, bg);
    for (let y = 0; y < g.rows; y++) g.char(VIEW_COLS, y, '│', rgb(40, 44, 54), bg);
    g.text(PANEL_X + 1, 1, 'PHYSICS TESTBED', hi, bg);
    SCENES.forEach((s, i) => {
      const on = i === sceneIx;
      g.text(PANEL_X, 3 + i, `${on ? '>' : ' '}${i + 1} ${s.name}`.padEnd(g.cols - PANEL_X), on ? rgb(255, 255, 255) : dim, on ? rgb(40, 46, 60) : bg);
    });
    const wrap = (text: string, y: number, color: Color) => {
      const words = text.split(' ');
      let line = '';
      for (const w of words) {
        if ((line + ' ' + w).trim().length > g.cols - PANEL_X - 2) {
          g.text(PANEL_X + 1, y++, line.trim(), color, bg);
          line = '';
        }
        line += ' ' + w;
      }
      if (line.trim()) g.text(PANEL_X + 1, y++, line.trim(), color, bg);
      return y;
    };
    let y = wrap(SCENES[sceneIx]!.blurb, 13, rgb(160, 165, 180)) + 1;
    const dyn = world.bodies.filter((b) => !b.isStatic);
    const contacts = world.contacts.reduce((n, c) => n + c.points.length, 0);
    const stat = (k: string, v: string) => {
      g.text(PANEL_X + 1, y, k, dim, bg);
      g.text(PANEL_X + 12, y++, v, rgb(200, 205, 215), bg);
    };
    stat('bodies', String(dyn.length));
    stat('awake', String(dyn.filter((b) => !b.asleep).length));
    stat('contacts', String(contacts));
    stat('joints', String(world.joints.length));
    stat('iterations', String(iterations));
    // Wall-clock time differs run to run, so headless runs (tests, golden frames) show a placeholder.
    stat('step', platform.hasFrames() ? `${stepMs.toFixed(2)} ms` : '- ms');
    stat('sim', running ? 'running' : 'paused');
    y++;
    const keys = [
      ['1-9 <- ->', 'scene'],
      ['drag', 'grab & throw'],
      ['right clk', 'drop bomb'],
      ['Space', 'run/pause'],
      ['N', 'single step'],
      ['- / =', 'iterations'],
      [`C ${showContacts ? '*' : ' '}`, 'contacts'],
      [`J ${showJoints ? '*' : ' '}`, 'joints'],
      [`S ${sleepOn ? '*' : ' '}`, 'sleeping'],
      ['R', 'restart'],
    ];
    for (const [k, v] of keys) {
      g.text(PANEL_X + 1, y, k!, rgb(150, 190, 255), bg);
      g.text(PANEL_X + 11, y++, v!, dim, bg);
    }
    pause.draw(g.buffer);
  };
};
