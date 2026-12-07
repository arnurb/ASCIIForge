import {
  Bounds,
  circle,
  type Color,
  Cruise,
  DirectionalField,
  Emitter,
  type Entity,
  type Field,
  ParticleRenderer,
  ParticleSystem,
  PointForce,
  Recolor,
  rect,
  rgb,
  shade,
  Sink,
  type SketchSetup,
  type Song,
  World,
  bannerWidth,
  clamp,
  PauseMenu,
} from '../../src';

/**
 * Driftchord, a particle-flow music puzzle. A source pours a stream of motes
 * across the screen; the player drags field controls (push arrows, pull wells,
 * push wells) to steer it into jars. Each jar that fills brings a layer of the
 * song in, and its volume follows how full it is. Colored rings dye motes
 * passing through, and some jars only take one color. Fill every jar at once to
 * clear the level.
 *
 * World units: x in columns (0..80), y in half-rows (0..90), so a unit is
 * square on screen. Rules are plain functions on a plain state for headless
 * tests; the sketch adds pointer dragging, drawing and music.
 */

export const W = 80;
export const H = 90;
/** Motes a jar holds when full. */
export const JAR_CAP = 1500;
/** Motes per second a jar loses, so it has to be fed steadily. */
export const JAR_DECAY = 95;
/** Seconds every jar must stay full to clear the level. */
export const CLEAR_HOLD = 1.5;
export const FLOW_SPEED = 26;
export const MIN_R = 4;
export const MAX_R = 16;

/** Mote colors. 0 is undyed. */
export const HUES: readonly Color[] = [rgb(225, 232, 245), rgb(255, 110, 80), rgb(80, 170, 255), rgb(110, 230, 140)];
export const HUE_NAMES = ['white', 'ember', 'azure', 'jade'] as const;
export type Hue = 0 | 1 | 2 | 3;

export type ControlType = 'push' | 'pull' | 'repel';

export interface Placement {
  x: number;
  y: number;
  r: number;
  /** Push direction, radians, y down. Ignored by wells. */
  angle: number;
}

export interface LevelSpec {
  name: string;
  hint: string;
  song: number;
  source: { x: number; y: number; angle: number; width?: number; rate?: number };
  jars: { x: number; y: number; w: number; h: number; want?: Hue; label: string; stems: string[] }[];
  filters: { x: number; y: number; r: number; hue: Hue }[];
  dampers: { x: number; y: number; w: number; h: number }[];
  controls: (Placement & { type: ControlType })[];
  /** A known solution, one placement per control. Attract mode plays it and tests check it. */
  solution: Placement[];
}

export const LEVELS: LevelSpec[] = [
  {
    name: 'FIRST LIGHT',
    hint: 'drag the arrow into the stream; drag its ring to turn it',
    song: 0,
    source: { x: 4, y: 64, angle: 0 },
    jars: [{ x: 50, y: 8, w: 12, h: 14, label: 'SONG', stems: ['bass', 'drums', 'arp', 'lead'] }],
    filters: [],
    dampers: [],
    controls: [{ type: 'push', x: 18, y: 22, r: 7, angle: -Math.PI / 2 }],
    solution: [{ x: 50, y: 64, r: 8, angle: -1.5 }],
  },
  {
    name: 'TWO VOICES',
    hint: 'a push well splits a stream around it',
    song: 0,
    source: { x: 40, y: 4, angle: Math.PI / 2 },
    jars: [
      { x: 4, y: 68, w: 12, h: 14, label: 'RHYTHM', stems: ['bass', 'drums'] },
      { x: 64, y: 68, w: 12, h: 14, label: 'MELODY', stems: ['arp', 'lead'] },
    ],
    filters: [],
    dampers: [],
    controls: [{ type: 'repel', x: 10, y: 30, r: 8, angle: 0 }],
    solution: [{ x: 40, y: 52, r: 11, angle: 0 }],
  },
  {
    name: 'PRISM',
    hint: 'rings dye motes; colored jars take only their color',
    song: 1,
    source: { x: 4, y: 46, angle: 0 },
    jars: [
      { x: 44, y: 4, w: 12, h: 12, want: 1, label: 'EMBER', stems: ['bass', 'drums'] },
      { x: 64, y: 72, w: 12, h: 12, want: 2, label: 'AZURE', stems: ['arp', 'lead'] },
    ],
    filters: [
      { x: 36, y: 26, r: 6, hue: 1 },
      { x: 36, y: 66, r: 6, hue: 2 },
    ],
    dampers: [{ x: 50, y: 40, w: 3, h: 14 }],
    controls: [
      { type: 'repel', x: 12, y: 14, r: 8, angle: 0 },
      { type: 'push', x: 12, y: 80, r: 7, angle: -Math.PI / 2 },
    ],
    solution: [
      { x: 22, y: 46, r: 10, angle: 0 },
      { x: 50, y: 74, r: 8, angle: 0 },
    ],
  },
  {
    name: 'DELTA',
    hint: 'arrows can take part of a wide river; pull wells gather it',
    song: 1,
    source: { x: 3, y: 46, angle: 0, width: 30, rate: 1350 },
    jars: [
      { x: 30, y: 4, w: 12, h: 12, label: 'BASS', stems: ['bass', 'drums'] },
      { x: 66, y: 62, w: 12, h: 12, want: 1, label: 'EMBER', stems: ['arp'] },
      { x: 30, y: 76, w: 12, h: 12, want: 3, label: 'JADE', stems: ['lead'] },
    ],
    filters: [
      { x: 52, y: 46, r: 5, hue: 1 },
      { x: 31, y: 68, r: 5, hue: 3 },
    ],
    dampers: [],
    controls: [
      { type: 'push', x: 10, y: 10, r: 7, angle: 0 },
      { type: 'push', x: 10, y: 80, r: 7, angle: 0 },
      { type: 'pull', x: 60, y: 14, r: 7, angle: 0 },
    ],
    solution: [
      { x: 26, y: 36, r: 7, angle: -1.3 },
      { x: 26, y: 56, r: 7, angle: 1.3 },
      { x: 62, y: 54, r: 13, angle: 0 },
    ],
  },
];

// ---------------------------------------------------------------------------
// Entities

export interface SourceThing extends Entity {
  kind: 'source';
  x: number;
  y: number;
  angle: number;
  width: number;
}

export interface ControlThing extends Entity, Placement {
  kind: 'control';
  type: ControlType;
  field: DirectionalField | PointForce;
}

export interface FilterThing extends Entity {
  kind: 'filter';
  x: number;
  y: number;
  r: number;
  hue: Hue;
}

export interface JarThing extends Entity {
  kind: 'jar';
  x: number;
  y: number;
  w: number;
  h: number;
  want: Hue | undefined;
  label: string;
  stems: string[];
  sink: Sink;
  /** Motes held, 0..JAR_CAP. */
  count: number;
  full: boolean;
}

export interface DamperThing extends Entity {
  kind: 'damper';
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Thing = SourceThing | ControlThing | FilterThing | JarThing | DamperThing;

export type Mode = 'attract' | 'play';
export type Phase = 'play' | 'clear';
export type DriftEvent = 'full' | 'lost' | 'clear';

export interface DriftState {
  mode: Mode;
  level: number;
  phase: Phase;
  world: World<Thing>;
  particles: ParticleSystem;
  /** Seconds every jar has been full together. */
  fullTime: number;
  /** Seconds since the level cleared. */
  clearTime: number;
  time: number;
}

const PUSH = 30;
const ALIGN = 6;
const PULL = 170;
const REPEL = 80;

function makeField(c: Placement & { type: ControlType }): DirectionalField | PointForce {
  if (c.type === 'push') return new DirectionalField(c.x, c.y, c.r, c.angle, PUSH, ALIGN);
  return new PointForce(c.x, c.y, c.r, c.type === 'pull' ? PULL : -REPEL, 1.5);
}

/** Build a level. `solved` places the controls at the known solution. */
export function newDrift(level: number, mode: Mode, solved = false, seed = 7): DriftState {
  const spec = LEVELS[level]!;
  const world = new World<Thing>();
  const ps = new ParticleSystem(12000, seed);

  const src = world.add<SourceThing>({ kind: 'source', tags: ['source'], x: spec.source.x, y: spec.source.y, angle: spec.source.angle, width: spec.source.width ?? 3 });
  ps.addEmitter(
    new Emitter({ x: src.x, y: src.y, angle: src.angle, spread: 0.07, width: src.width, speed: FLOW_SPEED, speedJitter: 0.08, rate: spec.source.rate ?? 900, life: 12, color: HUES[0] }),
  );

  // Fields run in this order: controls steer, cruise evens out speed, rings dye, jars and dampers absorb, edges kill.
  spec.controls.forEach((c, i) => {
    const at = solved ? { ...c, ...spec.solution[i]! } : { ...c };
    const field = makeField(at);
    world.add<ControlThing>({ kind: 'control', tags: ['control'], ...at, field });
    ps.addField(field);
  });
  ps.addField(new Cruise(FLOW_SPEED, 1.6));
  for (const f of spec.filters) {
    world.add<FilterThing>({ kind: 'filter', tags: ['filter'], ...f });
    ps.addField(new Recolor(circle(f.x, f.y, f.r), HUES[f.hue]!, f.hue));
  }
  for (const j of spec.jars) {
    const want = j.want;
    const sink = new Sink(rect(j.x, j.y, j.w, j.h), want === undefined ? undefined : (p, i) => p.tag[i] === want);
    world.add<JarThing>({ kind: 'jar', tags: ['jar'], ...j, want, sink, count: 0, full: false });
    ps.addField(sink);
  }
  for (const d of spec.dampers) {
    world.add<DamperThing>({ kind: 'damper', tags: ['damper'], ...d });
    ps.addField(new Sink(rect(d.x, d.y, d.w, d.h)));
  }
  ps.addField(new Bounds(0, 2, W, H - 2, 'kill'));

  return { mode, level, phase: 'play', world, particles: ps, fullTime: 0, clearTime: 0, time: 0 };
}

export const jars = (s: DriftState) => s.world.tagged('jar') as readonly JarThing[];
export const controls = (s: DriftState) => s.world.tagged('control') as readonly ControlThing[];
export const fill = (j: JarThing) => j.count / JAR_CAP;

/** Keep a control inside the field and its radius in range, and copy it onto its force field. */
export function syncControl(c: ControlThing): void {
  c.r = clamp(c.r, MIN_R, MAX_R);
  c.x = clamp(c.x, 1, W - 1);
  c.y = clamp(c.y, 3, H - 3);
  const f = c.field;
  f.x = c.x;
  f.y = c.y;
  f.radius = c.r;
  if (f instanceof DirectionalField) f.angle = c.angle;
}

export function stepDrift(s: DriftState, dt: number): DriftEvent[] {
  const events: DriftEvent[] = [];
  s.time += dt;
  for (const c of controls(s)) syncControl(c);
  s.particles.step(dt);
  let allFull = true;
  for (const j of jars(s)) {
    j.count = clamp(j.count + j.sink.taken - JAR_DECAY * dt, 0, JAR_CAP);
    if (!j.full && j.count >= JAR_CAP) {
      j.full = true;
      events.push('full');
    } else if (j.full && j.count < JAR_CAP * 0.85) {
      j.full = false;
      events.push('lost');
    }
    allFull &&= j.full;
  }
  if (s.phase === 'play') {
    s.fullTime = allFull ? s.fullTime + dt : 0;
    if (s.fullTime >= CLEAR_HOLD) {
      s.phase = 'clear';
      events.push('clear');
    }
  } else s.clearTime += dt;
  return events;
}

// ---------------------------------------------------------------------------
// Music: two original songs, each in five stems. The bed always plays; jars bring the rest in.

const bar = (...steps: string[]) => steps.join(' ');
const held = (chord: string[]) => [chord.join('+'), ...Array<string>(15).fill('-')].join(' ');
const arp = (tones: string[], order: number[]) => Array.from({ length: 16 }, (_, i) => tones[order[i % order.length]!]!).join(' ');

export const SONGS: Song[] = [
  {
    bpm: 92,
    stems: [
      { name: 'bed', wave: 'triangle', envelope: 'pad', volume: 0.55, level: 0.6, gate: 1, pattern: bar(held(['A3', 'C4', 'E4']), held(['F3', 'A3', 'C4']), held(['C4', 'E4', 'G4']), held(['G3', 'B3', 'D4'])) },
      {
        name: 'bass',
        wave: 'triangle',
        volume: 1,
        pattern: bar(
          'A2 . . A2 . . A2 . E2 . . E2 . . G2 .',
          'F2 . . F2 . . F2 . C3 . . C3 . . E2 .',
          'C3 . . C3 . . C3 . G2 . . G2 . . B2 .',
          'G2 . . G2 . . G2 . D3 . . D3 . . B2 .',
        ),
      },
      { name: 'drums', volume: 0.8, pattern: 'k . h . s . h k k . h . s . h h' },
      {
        name: 'arp',
        wave: 'square',
        envelope: 'pluck',
        volume: 0.3,
        pattern: bar(
          ...[
            ['A4', 'C5', 'E5', 'A5'],
            ['F4', 'A4', 'C5', 'F5'],
            ['C5', 'E5', 'G5', 'C6'],
            ['G4', 'B4', 'D5', 'G5'],
          ].map((t) => arp(t, [0, 1, 2, 3, 2, 1])),
        ),
      },
      {
        name: 'lead',
        wave: 'square',
        volume: 0.32,
        gate: 0.95,
        pattern: bar(
          'E5 - - - D5 - C5 - B4 - - - C5 - D5 -',
          'C5 - - - A4 - - - . . A4 - C5 - - -',
          'G5 - - - E5 - - - D5 - C5 - D5 - E5 -',
          'D5 - - - B4 - - - G4 - - - . . . .',
        ),
      },
    ],
  },
  {
    bpm: 104,
    stems: [
      { name: 'bed', wave: 'triangle', envelope: 'pad', volume: 0.55, level: 0.6, gate: 1, pattern: bar(held(['D4', 'F4', 'A4']), held(['Bb3', 'D4', 'F4']), held(['G3', 'Bb3', 'D4']), held(['A3', 'C#4', 'E4'])) },
      {
        name: 'bass',
        wave: 'triangle',
        volume: 1,
        pattern: bar(
          'D2 . D3 . D2 . D3 . D2 . D3 . A2 . C3 .',
          'Bb1 . Bb2 . Bb1 . Bb2 . Bb1 . Bb2 . F2 . A2 .',
          'G1 . G2 . G1 . G2 . G1 . G2 . D2 . F2 .',
          'A1 . A2 . A1 . A2 . A1 . A2 . E2 . C#3 .',
        ),
      },
      { name: 'drums', volume: 0.8, pattern: 'k . h h s . h . k . h k s . h h' },
      {
        name: 'arp',
        wave: 'square',
        envelope: 'pluck',
        volume: 0.3,
        pattern: bar(
          ...[
            ['D5', 'F5', 'A5', 'D6'],
            ['Bb4', 'D5', 'F5', 'Bb5'],
            ['G4', 'Bb4', 'D5', 'G5'],
            ['A4', 'C#5', 'E5', 'A5'],
          ].map((t) => arp(t, [0, 2, 1, 3, 1, 2, 0, 3])),
        ),
      },
      {
        name: 'lead',
        wave: 'square',
        volume: 0.32,
        gate: 0.95,
        pattern: bar(
          'A5 - - - F5 - - - E5 - D5 - E5 - F5 -',
          'D5 - - - - - . . F5 - E5 - D5 - C5 -',
          'Bb4 - - - D5 - - - G5 - - - F5 - E5 -',
          'E5 - - - C#5 - - - A4 - - - . . . .',
        ),
      },
    ],
  },
];

// ---------------------------------------------------------------------------
// The sketch

export interface DriftchordOptions {
  /** Called with every new game state, e.g. to stage a scene for screenshots. */
  onState?: (s: DriftState) => void;
}

/** Attract mode moves to the next level this long after a clear, or after ATTRACT_MAX seconds. */
const ATTRACT_LINGER = 4;
const ATTRACT_MAX = 26;
/** Attract mode opens on PRISM, the most colorful level. */
const ATTRACT_FIRST = 2;
const RING_GRAB = 1.6;

export const driftchord: SketchSetup = (g) => makeDriftchord()(g);

export const makeDriftchord = (options: DriftchordOptions = {}): SketchSetup => (g) => {
  g.input.bind('start', ['Enter', 'Space']);
  g.input.bind('next', ['Tab']);
  g.input.bind('turnL', ['KeyQ']);
  g.input.bind('turnR', ['KeyE']);
  g.input.bind('shrink', ['KeyZ', 'BracketLeft']);
  g.input.bind('grow', ['KeyX', 'BracketRight']);
  g.input.bind('reset', ['KeyR']);
  const pause = new PauseMenu({ credits: g.credits, cols: g.cols, rows: g.rows, restart: true });
  g.input.bind('mute', ['KeyM']);

  let s: DriftState;
  let songIndex = -1;
  const fresh = (level: number, mode: Mode) => {
    s = newDrift(level, mode, mode === 'attract');
    view.reset();
    selected = undefined;
    drag = undefined;
    const song = LEVELS[level]!.song;
    if (song !== songIndex || !g.music.playing) {
      songIndex = song;
      g.music.play(SONGS[song]!);
    }
    options.onState?.(s);
  };

  const view = new ParticleRenderer(g.cols, g.rows, { full: 40, trail: 0.35, threshold: 0.6, minBrightness: 0.35, glyphs: '.:-=+*#%@' });
  let selected: ControlThing | undefined;
  let drag: { c: ControlThing; mode: 'move' | 'ring'; dx: number; dy: number } | undefined;
  let attractLevel = ATTRACT_FIRST;
  fresh(attractLevel, 'attract');

  // Pointer position in world units.
  const px = () => g.pointer.x;
  const py = () => g.pointer.y * 2;

  /** The control under the pointer, and whether it is on the ring (turn/resize) or inside (move). */
  const hover = (): { c: ControlThing; mode: 'move' | 'ring' } | undefined => {
    if (!g.pointer.inside || s.mode !== 'play') return undefined;
    const x = px();
    const y = py();
    let best: { c: ControlThing; mode: 'move' | 'ring'; score: number } | undefined;
    for (const c of controls(s)) {
      const d = Math.hypot(x - c.x, y - c.y);
      const ring = Math.abs(d - c.r);
      let hit: { c: ControlThing; mode: 'move' | 'ring'; score: number } | undefined;
      if (ring <= RING_GRAB) hit = { c, mode: 'ring', score: ring };
      else if (d < c.r) hit = { c, mode: 'move', score: d };
      if (hit && (!best || hit.score < best.score)) best = hit;
    }
    return best;
  };

  const sounds: Record<DriftEvent, () => void> = {
    full: () => g.jingle([659, 988], { step: 0.07, wave: 'triangle', volume: 0.5 }),
    lost: () => g.beep({ freq: 330, to: 220, duration: 0.15, wave: 'triangle', volume: 0.4 }),
    clear: () => g.jingle([523, 659, 784, 1047, 1319], { step: 0.09, wave: 'triangle', envelope: 'pluck' }),
  };

  g.update = (dt) => {
    if (g.pressed('mute')) g.sound.muted = !g.sound.muted;
    if (pause.open) {
      const a = pause.update(g);
      if (a === 'restart') fresh(s.level, 'play');
      else if (a === 'title') fresh((attractLevel = ATTRACT_FIRST), 'attract');
      return;
    }
    if (s.mode !== 'attract' && g.pressed('pause')) return pause.show();
    const click = g.pointer.pressed;

    if (s.mode === 'attract') {
      if (g.pressed('start') || click) {
        fresh(0, 'play');
        return;
      }
      if (s.clearTime > ATTRACT_LINGER || s.time > ATTRACT_MAX) fresh((attractLevel = (attractLevel + 1) % LEVELS.length), 'attract');
    } else if (s.phase === 'clear') {
      if ((g.pressed('start') || click) && s.clearTime > 0.6) {
        if (s.level + 1 < LEVELS.length) fresh(s.level + 1, 'play');
        else fresh((attractLevel = ATTRACT_FIRST), 'attract');
        return;
      }
    } else {
      if (g.pressed('reset')) {
        fresh(s.level, 'play');
        return;
      }
      // Mouse: press inside a control to move it, on its ring to turn (arrows) and resize it.
      if (click) {
        const h = hover();
        if (h) {
          selected = h.c;
          drag = { c: h.c, mode: h.mode, dx: h.c.x - px(), dy: h.c.y - py() };
        }
      }
      if (drag && g.pointer.down) {
        const c = drag.c;
        if (drag.mode === 'move') {
          c.x = px() + drag.dx;
          c.y = py() + drag.dy;
        } else {
          const dx = px() - c.x;
          const dy = py() - c.y;
          c.r = Math.hypot(dx, dy);
          if (c.type === 'push') c.angle = Math.atan2(dy, dx);
        }
      } else drag = undefined;
      if (g.pointer.wheel && hover()) hover()!.c.r -= g.pointer.wheel;

      // Keyboard: Tab picks a control; arrows move it, Q/E turn, Z/X resize.
      const list = controls(s);
      if (g.pressed('next')) selected = list[(selected ? list.indexOf(selected) + 1 : 0) % list.length];
      if (selected) {
        const speed = 30 * dt;
        selected.x += g.input.axis('left', 'right') * speed;
        selected.y += g.input.axis('up', 'down') * speed;
        selected.angle += g.input.axis('turnL', 'turnR') * 2.5 * dt;
        selected.r += g.input.axis('shrink', 'grow') * 8 * dt;
      }
    }

    const events = stepDrift(s, dt);
    if (s.mode === 'play') for (const e of events) sounds[e]();

    // Each jar's stems follow how full it is; a cleared level plays everything.
    for (const name of g.music.stemNames) if (name !== 'bed') g.music.setLevel(name, 0, 1);
    for (const j of jars(s)) {
      const f = fill(j);
      const level = s.phase === 'clear' ? 1 : j.full ? 1 : f * f * 0.7;
      for (const st of j.stems) g.music.setLevel(st, level, j.full ? 0.4 : 1.2);
    }
  };

  // ---- drawing ----
  const black = g.color('black');
  const white = g.color('white');
  const dim = rgb(95, 102, 115);
  const faint = rgb(26, 29, 36);
  const ink = rgb(170, 178, 192);
  const pushColor = rgb(250, 210, 90);
  const pullColor = rgb(190, 140, 255);
  const repelColor = rgb(255, 160, 70);
  const LINES = '-\\|/';
  const HEADS = '>v<^';

  const cell = (x: number, y: number) => [Math.floor(x), Math.floor(y / 2)] as const;
  const put = (x: number, y: number, ch: string, fg: Color) => {
    const [c, r] = cell(x, y);
    if (r >= 1 && r < g.rows - 1) g.char(c, r, ch, fg);
  };
  const ring = (x: number, y: number, r: number, ch: string, fg: Color, phase = 0, gap = 0) => {
    const n = Math.max(12, Math.round(r * 2.2));
    for (let k = 0; k < n; k++) {
      if (gap && k % gap === 0) continue;
      const a = phase + (k / n) * Math.PI * 2;
      put(x + Math.cos(a) * r, y + Math.sin(a) * r, ch, fg);
    }
  };
  const lineGlyph = (a: number) => {
    let f = a % Math.PI;
    if (f < 0) f += Math.PI;
    return LINES[Math.round(f / (Math.PI / 4)) % 4]!;
  };
  const headGlyph = (a: number) => HEADS[((Math.round(a / (Math.PI / 2)) % 4) + 4) % 4]!;

  const centerText = (row: number, str: string, fg = white) => g.text(Math.floor((g.cols - str.length) / 2), row, str, fg, black);

  const drawControl = (c: ControlThing, hot: 'move' | 'ring' | undefined) => {
    const base = c.type === 'push' ? pushColor : c.type === 'pull' ? pullColor : repelColor;
    const on = hot !== undefined || c === selected;
    const ringColor = shade(base, hot === 'ring' ? 1 : on ? 0.85 : 0.6);
    const spin = c.type === 'pull' ? -s.time * 0.6 : c.type === 'repel' ? s.time * 0.6 : 0;
    ring(c.x, c.y, c.r, c.type === 'push' ? '.' : c.type === 'pull' ? ':' : '+', ringColor, spin);
    if (c.type === 'push') {
      const dx = Math.cos(c.angle);
      const dy = Math.sin(c.angle);
      const len = c.r * 0.7;
      const shaft = lineGlyph(c.angle);
      for (let t = -len; t < len - 1; t += 0.5) put(c.x + dx * t, c.y + dy * t, shaft, shade(base, on ? 1 : 0.8));
      put(c.x + dx * len, c.y + dy * len, headGlyph(c.angle), on ? white : base);
      // Handle on the ring, ahead of the arrow: grab it to turn.
      put(c.x + dx * c.r, c.y + dy * c.r, 'o', hot === 'ring' ? white : base);
    } else {
      put(c.x, c.y, c.type === 'pull' ? '@' : '*', on ? white : base);
      // Ticks show which way the well moves motes.
      for (let k = 0; k < 4; k++) {
        const a = k * (Math.PI / 2) + Math.PI / 4 + spin;
        const t = c.r * 0.55;
        put(c.x + Math.cos(a) * t, c.y + Math.sin(a) * t, c.type === 'pull' ? headGlyph(a + Math.PI) : headGlyph(a), shade(base, 0.8));
      }
      put(c.x + c.r, c.y, 'o', hot === 'ring' ? white : base);
    }
  };

  const drawJar = (j: JarThing) => {
    const hue = j.want === undefined ? HUES[0]! : HUES[j.want]!;
    const f = fill(j);
    const pulse = j.stems.reduce((m, st) => Math.max(m, g.music.pulse(st)), 0);
    const glow = j.full ? 0.75 + 0.25 * pulse : 0.45 + 0.3 * f;
    const border = shade(hue, glow);
    const c0 = Math.floor(j.x);
    const r0 = Math.floor(j.y / 2);
    const cw = Math.round(j.w);
    const rh = Math.round(j.h / 2);
    const inner = rh - 2;
    const level = f * inner;
    for (let r = 0; r < rh; r++) {
      for (let c = 0; c < cw; c++) {
        const top = r === 0;
        const bottom = r === rh - 1;
        const side = c === 0 || c === cw - 1;
        if (top || bottom) g.char(c0 + c, r0 + r, side ? (top ? '.' : "'") : top ? ' ' : '-', border);
        else if (side) g.char(c0 + c, r0 + r, '|', border);
        else {
          const fromBottom = rh - 2 - r; // 0 for the lowest inner row
          const amount = level - fromBottom;
          if (amount >= 1) g.char(c0 + c, r0 + r, j.full && (c + r + Math.floor(s.time * 6)) % 7 === 0 ? '*' : '=', shade(hue, 0.55 + 0.45 * (j.full ? pulse : f)));
          else if (amount > 0.5) g.char(c0 + c, r0 + r, '-', shade(hue, 0.55));
          else if (amount > 0.15) g.char(c0 + c, r0 + r, '_', shade(hue, 0.5));
          else g.char(c0 + c, r0 + r, ' ', black);
        }
      }
    }
  };

  /** The label sits in the top border: SONG, RHYTHM, EMBER... Drawn last so rings never cover it. */
  const drawJarLabel = (j: JarThing) => {
    const hue = j.want === undefined ? HUES[0]! : HUES[j.want]!;
    const label = j.full ? `*${j.label}*` : ` ${j.label} `;
    const cw = Math.round(j.w);
    g.text(Math.floor(j.x) + Math.floor((cw - label.length) / 2), Math.floor(j.y / 2), label, j.full ? white : shade(hue, 0.45 + 0.3 * fill(j)));
  };

  g.draw = () => {
    g.clear(' ', white, black);
    // A faint dot grid, like staff paper.
    for (let r = 2; r < g.rows - 1; r += 3) for (let c = 2; c < g.cols; c += 6) g.char(c, r, '.', faint);

    const hot = hover();
    const attract = s.mode === 'attract';

    for (const d of s.world.tagged('damper') as readonly DamperThing[]) {
      const [c0, r0] = cell(d.x, d.y);
      for (let r = 0; r < Math.round(d.h / 2); r++)
        for (let c = 0; c < Math.round(d.w); c++) g.char(c0 + c, r0 + r, (c + r) % 2 ? '/' : ' ', dim);
    }
    view.render(g.buffer, s.particles.pool);
    for (const f of s.world.tagged('filter') as readonly FilterThing[]) {
      ring(f.x, f.y, f.r, '~', shade(HUES[f.hue]!, 0.75), s.time * 0.4);
    }
    for (const j of jars(s)) drawJar(j);
    for (const c of controls(s)) drawControl(c, hot?.c === c ? hot.mode : drag?.c === c ? drag.mode : undefined);
    for (const j of jars(s)) drawJarLabel(j);

    // The source: a small sun that pulses with the beat.
    const src = s.world.first('source') as SourceThing;
    const beat = Math.exp(-(g.music.beat % 1) * 5);
    const sun = shade(HUES[0]!, 0.6 + 0.4 * beat);
    put(src.x, src.y, 'O', white);
    put(src.x - 1, src.y - 2, '\\', sun);
    put(src.x + 1, src.y - 2, '/', sun);
    put(src.x - 1, src.y + 2, '/', sun);
    put(src.x + 1, src.y + 2, '\\', sun);
    put(src.x, src.y - 2, '|', sun);
    put(src.x, src.y + 2, '|', sun);
    put(src.x - 1, src.y, '-', sun);
    put(src.x + 1, src.y, '-', sun);

    // HUD
    const spec = LEVELS[s.level]!;
    g.text(1, 0, 'DRIFTCHORD', pushColor);
    g.text(13, 0, `${s.level + 1}/${LEVELS.length} ${spec.name}`, ink);
    const voices = jars(s).filter((j) => j.full).length;
    const right = `voices ${voices}/${jars(s).length}   ${s.particles.count} motes`;
    g.text(g.cols - right.length - 1, 0, right, dim);
    if (!attract && s.phase === 'play' && s.fullTime === 0) g.text(1, g.rows - 1, `${spec.hint}  |  R reset  M mute  Esc menu`.slice(0, g.cols - 2), dim);

    if (attract) {
      const title = 'DRIFTCHORD';
      const bw = bannerWidth(title);
      const bx = Math.floor((g.cols - bw) / 2);
      g.rect(bx - 2, 15, bw + 4, 9, ' ', white, black);
      g.banner(bx, 16, title, pushColor);
      centerText(22, 'steer the stream, fill the jars, wake the song', ink);
      if (Math.floor(g.time * 2) % 2 === 0) centerText(g.rows - 1, ' click or press SPACE to play ', white);
    } else if (s.phase === 'clear') {
      const last = s.level + 1 >= LEVELS.length;
      const lines = last ? ['THE CHORD IS COMPLETE', 'every level cleared'] : ['ALL VOICES IN', `level ${s.level + 1} clear`];
      const prompt = last ? 'click to return to the title' : 'click or SPACE for the next level';
      const bw = prompt.length + 6;
      const bx = Math.floor((g.cols - bw) / 2);
      g.rect(bx, 18, bw, 7, ' ', white, black);
      g.text(bx, 18, `.${'-'.repeat(bw - 2)}.`, dim);
      g.text(bx, 24, `'${'-'.repeat(bw - 2)}'`, dim);
      for (let r = 19; r < 24; r++) {
        g.char(bx, r, '|', dim);
        g.char(bx + bw - 1, r, '|', dim);
      }
      centerText(20, lines[0]!, pushColor);
      centerText(21, lines[1]!, ink);
      if (s.clearTime > 0.6) centerText(23, prompt, white);
    } else if (s.fullTime > 0) {
      centerText(g.rows - 1, ` hold it... ${'#'.repeat(Math.ceil((s.fullTime / CLEAR_HOLD) * 10)).padEnd(10, '.')} `, white);
    }
    pause.draw(g.buffer);
  };
};
