import { type Box, bannerWidth, clamp, datan2, dcos, dhypot, Debris, dsin, type Random, type Sketch, type SketchSetup, sweepAll, PauseMenu } from '../../src';

/**
 * Bricksmith, a brick breaker drawn entirely with characters: bracketed
 * bricks whose fill shows how many hits they have left, a spelled-out paddle
 * that literally gets more D's when it widens, an 'O' ball, and lettered
 * power-up capsules.
 *
 * Physics uses Pong's half-row units: x in columns, y in half-rows, so a unit
 * is square on screen. Walls, paddle and bricks are all boxes, and the ball
 * resolves its move with sweepAll(), so nothing tunnels at any speed.
 * Game rules are plain functions on a plain state object for headless tests.
 */

export const COLS = 13;
export const BRICK_W = 6;
export const BRICK_H = 2;
/** Left edge of the brick field, just inside the left wall. */
export const FIELD_X = 1;
/** Top of the play area (below the HUD row and the ceiling row). */
export const TOP = 4;
/** First brick row, in half-rows. */
export const BRICKS_Y = 10;
export const BALL_W = 1;
export const BALL_H = 2;
export const PADDLE_Y = 80;
export const PADDLE_H = 2;
export const PADDLE_W = 8;
export const WIDE_W = 12;
export const PADDLE_SPEED = 80;
export const BALL_SPEED = 48;
export const MAX_SPEED = 92;
export const START_LIVES = 3;
const SPEEDUP = 1.012;
const MAX_ANGLE = (60 * Math.PI) / 180;
const WIDE_TIME = 20;
const CAPSULE_SPEED = 18;
const DROP_CHANCE = 0.14;
const CLEAR_PAUSE = 2.5;

/**
 * Levels: 13 characters per row. '.' empty, '1' to '3' hits to break, 'X' steel.
 * All original layouts on a forge theme.
 */
export const LEVELS: { name: string; rows: string[] }[] = [
  {
    name: 'FIRST HEAT',
    rows: ['2222222222222', '1111111111111', '1.1.1.1.1.1.1', '1111111111111', '.1.1.1.1.1.1.'],
  },
  {
    name: 'ANVIL',
    rows: ['3333333333333', '.33222222233.', '...2222222...', '....11111....', '....11111....', '...1111111...', '..111111111..'],
  },
  {
    name: 'SPARK',
    rows: [
      '......3......',
      '.....323.....',
      '....32123....',
      '...3211123...',
      '..321111123..',
      '...3211123...',
      '....32123....',
      '.....323.....',
      '......3......',
    ],
  },
  {
    name: 'GRATE',
    rows: ['2222222222222', '1111111111111', 'XX.XXXXXXX.XX', '.............', '3131313131313', '1111111111111', 'XXXXX...XXXXX'],
  },
  {
    name: 'HAMMER',
    rows: ['2333333333332', '2333333333332', '.....222.....', '.....212.....', '.....212.....', '.....212.....', '.....111.....', 'XXX.......XXX'],
  },
];

export type Mode = 'attract' | 'play';
export type Phase = 'serve' | 'play' | 'clear' | 'over' | 'won';
export type PowerKind = 'W' | 'M' | 'S' | '+';
export type BrickEvent =
  | 'launch'
  | 'paddle'
  | 'wall'
  | 'brick'
  | 'dent'
  | 'steel'
  | 'drop'
  | 'power'
  | 'lose'
  | 'clear'
  | 'over'
  | 'won';

export interface Brick extends Box {
  /** Hits left; 0 is broken. Steel bricks have Infinity. */
  hits: number;
  /** Starting hits, for scoring. */
  max: number;
  row: number;
  /** Steps left of the hit flash. */
  flash: number;
}

export interface Ball extends Box {
  vx: number;
  vy: number;
  speed: number;
  trail: { x: number; y: number }[];
}

export interface Capsule extends Box {
  kind: PowerKind;
}

export interface BrickState {
  w: number;
  h: number;
  mode: Mode;
  phase: Phase;
  level: number;
  /** Laps through all levels; each lap starts faster. */
  lap: number;
  score: number;
  lives: number;
  /** Seconds left in a timed phase. */
  timer: number;
  paddle: Box & { flash: number; wide: number };
  balls: Ball[];
  bricks: Brick[];
  capsules: Capsule[];
  walls: Box[];
  /** CPU aim offset along the paddle, rerolled every hit. */
  aim: number;
}

/** Controls for one step: paddle direction -1, 0 or 1 (undefined lets the CPU play), and launch. */
export interface BrickControls {
  move: number | undefined;
  launch: boolean;
}

export function newBricksmith(w: number, h: number, mode: Mode, level = 0): BrickState {
  const s: BrickState = {
    w,
    h,
    mode,
    phase: 'serve',
    level: 0,
    lap: 0,
    score: 0,
    lives: START_LIVES,
    timer: 0,
    paddle: { x: (w - PADDLE_W) / 2, y: PADDLE_Y, w: PADDLE_W, h: PADDLE_H, flash: 0, wide: 0 },
    balls: [],
    bricks: [],
    capsules: [],
    // Thick boxes outside the field: left, right and ceiling. The floor is open.
    walls: [
      { x: -20, y: -100, w: 21, h: h + 200 },
      { x: w - 1, y: -100, w: 21, h: h + 200 },
      { x: -20, y: TOP - 20, w: w + 40, h: 20 },
    ],
    aim: 0,
  };
  loadLevel(s, level);
  return s;
}

export function loadLevel(s: BrickState, level: number): void {
  s.level = level % LEVELS.length;
  s.bricks = [];
  LEVELS[s.level]!.rows.forEach((line, row) => {
    [...line].forEach((c, col) => {
      if (c === '.') return;
      const hits = c === 'X' ? Infinity : Number(c);
      s.bricks.push({ x: FIELD_X + col * BRICK_W, y: BRICKS_Y + row * BRICK_H, w: BRICK_W, h: BRICK_H, hits, max: hits, row, flash: 0 });
    });
  });
  s.capsules = [];
  s.paddle.wide = 0;
  setPaddleWidth(s, PADDLE_W);
  serve(s);
}

function serve(s: BrickState): void {
  s.phase = 'serve';
  s.timer = 2.5;
  s.balls = [newBall(s)];
  stickBall(s, s.balls[0]!);
}

function newBall(s: BrickState): Ball {
  return { x: 0, y: 0, w: BALL_W, h: BALL_H, vx: 0, vy: 0, speed: baseSpeed(s), trail: [] };
}

function baseSpeed(s: BrickState): number {
  return Math.min(MAX_SPEED, BALL_SPEED + s.lap * 8);
}

function stickBall(s: BrickState, b: Ball): void {
  b.x = Math.floor(s.paddle.x + s.paddle.w / 2);
  b.y = s.paddle.y - BALL_H;
}

function setPaddleWidth(s: BrickState, w: number): void {
  const center = s.paddle.x + s.paddle.w / 2;
  s.paddle.w = w;
  s.paddle.x = clamp(center - w / 2, 1, s.w - 1 - w);
}

export function breakableLeft(s: BrickState): number {
  let n = 0;
  for (const b of s.bricks) if (b.hits > 0 && b.hits !== Infinity) n++;
  return n;
}

/** Advance one fixed step. Returns the sound-worthy events that happened. */
export function stepBricksmith(s: BrickState, c: BrickControls, dt: number, random: Random): BrickEvent[] {
  const events: BrickEvent[] = [];
  const p = s.paddle;
  for (const b of s.bricks) if (b.flash > 0) b.flash--;
  if (p.flash > 0) p.flash--;

  if (s.phase === 'over' || s.phase === 'won') return events;

  if (s.phase === 'clear') {
    s.timer -= dt;
    if (s.timer <= 0) {
      const next = s.level + 1;
      if (next >= LEVELS.length) {
        if (s.mode === 'play' && s.lap === 0) {
          // One full lap is a win; attract mode just loops.
          s.phase = 'won';
          events.push('won');
          return events;
        }
        s.lap++;
      }
      loadLevel(s, next);
    }
    return events;
  }

  // Paddle.
  const move = c.move ?? cpuMove(s);
  p.x = clamp(p.x + move * PADDLE_SPEED * dt, 1, s.w - 1 - p.w);
  if (p.wide > 0) {
    p.wide -= dt;
    if (p.wide <= 0) setPaddleWidth(s, PADDLE_W);
  }

  if (s.phase === 'serve') {
    stickBall(s, s.balls[0]!);
    s.timer -= dt;
    const auto = c.move === undefined && s.timer <= 0;
    if (c.launch || auto) {
      s.phase = 'play';
      const b = s.balls[0]!;
      const angle = random.range(-0.4, 0.4);
      b.vx = b.speed * dsin(angle);
      b.vy = -b.speed * dcos(angle);
      events.push('launch');
    }
    return events;
  }

  // Balls.
  for (const b of s.balls) moveBall(s, b, dt, random, events);
  const before = s.balls.length;
  s.balls = s.balls.filter((b) => b.y < s.h + 4);
  if (s.balls.length === 0 && before > 0) {
    s.lives--;
    s.capsules = [];
    p.wide = 0;
    setPaddleWidth(s, PADDLE_W);
    events.push('lose');
    if (s.lives <= 0 && s.mode === 'play') {
      s.phase = 'over';
      events.push('over');
      return events;
    }
    if (s.mode === 'attract' && s.lives <= 0) s.lives = START_LIVES;
    serve(s);
    return events;
  }

  // Capsules.
  for (const cap of s.capsules) {
    cap.y += CAPSULE_SPEED * dt;
    if (cap.y + cap.h >= p.y && cap.y <= p.y + p.h && cap.x + cap.w > p.x && cap.x < p.x + p.w) {
      cap.y = Infinity;
      applyPower(s, cap.kind, random);
      p.flash = 10;
      events.push('power');
    }
  }
  s.capsules = s.capsules.filter((cap) => cap.y < s.h);

  if (breakableLeft(s) === 0) {
    s.phase = 'clear';
    s.timer = CLEAR_PAUSE;
    s.capsules = [];
    s.score += 100 * (s.level + 1);
    events.push('clear');
  }
  return events;
}

function moveBall(s: BrickState, b: Ball, dt: number, random: Random, events: BrickEvent[]): void {
  b.trail.unshift({ x: b.x, y: b.y });
  if (b.trail.length > 3) b.trail.length = 3;

  const p = s.paddle;
  // Targets in one list: walls, then the paddle, then bricks.
  const targets: Box[] = [...s.walls, p, ...s.bricks];
  const paddleIndex = s.walls.length;
  const firstBrick = paddleIndex + 1;
  let rest = 1;
  for (let iter = 0; iter < 4 && rest > 0; iter++) {
    const dx = b.vx * dt * rest;
    const dy = b.vy * dt * rest;
    const hit = sweepAll(b, dx, dy, targets, (_, i) => i >= firstBrick && s.bricks[i - firstBrick]!.hits <= 0);
    if (!hit) {
      b.x += dx;
      b.y += dy;
      break;
    }
    b.x += dx * hit.t;
    b.y += dy * hit.t;
    rest *= 1 - hit.t;

    if (hit.index === paddleIndex && hit.ny < 0) {
      // Top face of the paddle: angle from where it struck, like Pong.
      const offset = clamp((b.x + b.w / 2 - (p.x + p.w / 2)) / (p.w / 2 + b.w / 2), -1, 1);
      const angle = offset * MAX_ANGLE;
      b.vx = b.speed * dsin(angle);
      b.vy = -b.speed * dcos(angle);
      p.flash = 6;
      s.aim = random.range(-0.7, 0.7);
      events.push('paddle');
      continue;
    }

    if (hit.nx !== 0) b.vx = hit.nx * Math.abs(b.vx);
    if (hit.ny !== 0) b.vy = hit.ny * Math.abs(b.vy);

    if (hit.index < paddleIndex) {
      events.push('wall');
    } else if (hit.index >= firstBrick) {
      hitBrick(s, s.bricks[hit.index - firstBrick]!, b, random, events);
    }
  }
  // Never let a ball settle into a near-horizontal loop.
  const minVy = b.speed * 0.25;
  if (Math.abs(b.vy) < minVy) {
    b.vy = (b.vy < 0 ? -1 : 1) * minVy;
    b.vx = Math.sign(b.vx || 1) * Math.sqrt(b.speed * b.speed - minVy * minVy);
  }
}

function hitBrick(s: BrickState, brick: Brick, b: Ball, random: Random, events: BrickEvent[]): void {
  brick.flash = 6;
  if (brick.hits === Infinity) {
    events.push('steel');
    return;
  }
  brick.hits--;
  b.speed = Math.min(MAX_SPEED, b.speed * SPEEDUP);
  const k = b.speed / dhypot(b.vx, b.vy);
  b.vx *= k;
  b.vy *= k;
  if (brick.hits > 0) {
    s.score += 5;
    events.push('dent');
    return;
  }
  s.score += 10 * brick.max + Math.max(0, 6 - brick.row);
  events.push('brick');
  if (random.next() < DROP_CHANCE) {
    const kind = random.pick<PowerKind>(['W', 'W', 'M', 'M', 'S', '+']);
    s.capsules.push({ x: brick.x + 1.5, y: brick.y, w: 3, h: 2, kind });
    events.push('drop');
  }
}

function applyPower(s: BrickState, kind: PowerKind, random: Random): void {
  s.score += 50;
  if (kind === 'W') {
    setPaddleWidth(s, WIDE_W);
    s.paddle.wide = WIDE_TIME;
  } else if (kind === '+') {
    s.lives = Math.min(s.lives + 1, 6);
  } else if (kind === 'S') {
    for (const b of s.balls) {
      const k = baseSpeed(s) / b.speed;
      b.speed = baseSpeed(s);
      b.vx *= k;
      b.vy *= k;
    }
  } else if (kind === 'M') {
    const extra: Ball[] = [];
    for (const b of s.balls) {
      if (s.balls.length + extra.length >= 6) break;
      for (const turn of [-0.45, 0.45]) {
        const a = datan2(b.vy, b.vx) + turn + random.range(-0.05, 0.05);
        extra.push({ ...b, trail: [], vx: dcos(a) * b.speed, vy: dsin(a) * b.speed });
      }
    }
    s.balls.push(...extra);
  }
}

/** Where a ball will cross height y, folding side-wall bounces. */
export function predictX(s: BrickState, b: Ball, y: number): number {
  if (b.vy <= 0) return b.x;
  const t = (y - b.y) / b.vy;
  const lo = 1;
  const span = s.w - 2 - b.w;
  const period = span * 2;
  let x = b.x + b.vx * t - lo;
  x = ((x % period) + period) % period;
  return lo + (x > span ? period - x : x);
}

function cpuMove(s: BrickState): number {
  const p = s.paddle;
  // Chase the falling ball that will arrive first; otherwise drift to center.
  let target = s.w / 2;
  let soonest = Infinity;
  for (const b of s.balls) {
    if (b.vy <= 0 || s.phase !== 'play') continue;
    const t = (p.y - b.y) / b.vy;
    if (t < soonest) {
      soonest = t;
      target = predictX(s, b, p.y - b.h) + b.w / 2 + s.aim * (p.w / 2);
    }
  }
  if (soonest === Infinity) {
    const cap = s.capsules[0];
    if (cap) target = cap.x + cap.w / 2;
  }
  const diff = target - (p.x + p.w / 2);
  if (Math.abs(diff) < 0.8) return 0;
  return clamp(diff / 3, -1, 1);
}

/** The paddle's text at a width: <PADDLE>, and when wide <PADDDDDLE>. */
export function paddleText(w: number): string {
  return `<PA${'D'.repeat(Math.max(2, w - 6))}LE>`;
}

export const bricksmith: SketchSetup = (g) => {
  g.input.bind('launch', ['Space', 'ArrowUp', 'KeyW', 'Enter']);
  g.input.bind('start', ['Digit1', 'Space', 'Enter']);
  g.input.bind('mute', ['KeyM']);

  const W = g.cols;
  const H = (g.rows - 1) * 2;
  let s = newBricksmith(W, H, 'attract');
  const pause = new PauseMenu({ credits: g.credits, cols: g.cols, rows: g.rows });
  const view = bricksmithView(g);

  const sounds: Partial<Record<BrickEvent, () => void>> = {
    launch: () => g.beep({ freq: 660, duration: 0.04, volume: 0.6 }),
    paddle: () => g.beep({ freq: 330, duration: 0.05 }),
    wall: () => g.beep({ freq: 220, duration: 0.03, volume: 0.6 }),
    brick: () => g.beep({ freq: 520 + g.random.int(0, 4) * 60, duration: 0.05 }),
    dent: () => g.beep({ freq: 300, duration: 0.04, wave: 'triangle' }),
    steel: () => g.beep({ freq: 1400, duration: 0.03, wave: 'triangle', volume: 0.6 }),
    drop: () => g.beep({ freq: 900, to: 1300, duration: 0.08, volume: 0.4 }),
    power: () => g.jingle([660, 880, 1320], { step: 0.05 }),
    lose: () => g.beep({ freq: 400, to: 60, duration: 0.5 }),
    clear: () => g.jingle([523, 659, 784, 1047, 0, 1047], { step: 0.09 }),
    over: () => g.jingle([392, 330, 262, 196], { step: 0.18, wave: 'triangle', delay: 0.5 }),
    won: () => g.jingle([523, 659, 784, 1047, 784, 1047, 1319], { step: 0.11 }),
  };

  g.update = (dt) => {
    if (g.pressed('mute')) g.sound.muted = !g.sound.muted;
    if (pause.open) {
      const a = pause.update(g);
      if (a === 'restart') s = newBricksmith(W, H, 'play');
      else if (a === 'title') s = newBricksmith(W, H, 'attract');
      view.reset();
      return;
    }
    const idle = s.mode === 'attract' || s.phase === 'over' || s.phase === 'won';
    if (idle && g.pressed('start')) {
      s = newBricksmith(W, H, 'play');
      view.reset();
      g.input.endStep(); // the start key should not also launch
      return;
    }
    if (!idle && g.pressed('pause')) return pause.show();

    const alive = view.before(s);
    const controls: BrickControls =
      s.mode === 'attract' ? { move: undefined, launch: false } : { move: g.input.axis('left', 'right'), launch: g.pressed('launch') };
    const events = stepBricksmith(s, controls, dt, g.random);
    view.after(s, alive, events, dt);
    if (s.mode !== 'attract') for (const e of events) sounds[e]?.();
  };

  g.draw = () => {
    view.draw(s, { prompts: true, footer: `${g.sound.muted ? 'sound off' : 'sound on '} [M]   menu [Esc]` });
    pause.draw(g.buffer);
  };
};

export interface BricksmithViewOptions {
  /** Show the title, serve and game-over key prompts (off for replays). */
  prompts?: boolean;
  /** Text for the status line under the field. */
  footer?: string;
}

/**
 * Bricksmith's drawing and its purely visual effects (sparks, screen shake),
 * separate from input and rules, so other tools (such as the agent replay
 * viewer) draw a BrickState exactly as the game does. Effects use the
 * sketch's own random, never the rules' random, so they cannot change play.
 */
export function bricksmithView(g: Sketch) {
  const W = g.cols;
  let shake = 0;
  const debris = new Debris();
  debris.gravity = 60;

  const white = g.color('white');
  const dim = g.rgb(90, 90, 100);
  const faint = g.rgb(55, 55, 65);
  const steel = g.rgb(150, 155, 170);
  const ballTrail = [
    { ch: 'o', fg: g.rgb(170, 170, 180) },
    { ch: '.', fg: g.rgb(110, 110, 120) },
    { ch: '.', fg: g.rgb(60, 60, 70) },
  ];
  // Forge heat by row: yellow at the top cooling to deep red.
  const heat = (row: number) => g.hsl(0.16 - Math.min(row, 8) * 0.03, 0.9, 0.6);
  // Tougher bricks are cooler metals: brass for two hits, silver-blue for three.
  const brass = g.rgb(200, 170, 110);
  const silver = g.rgb(170, 200, 230);
  const fillFor = (hits: number) => (hits >= 3 ? '@' : hits === 2 ? '#' : '=');
  const capsuleColor: Record<PowerKind, number> = {
    W: g.color('cyan'),
    M: g.color('magenta'),
    S: g.color('green'),
    '+': g.color('yellow'),
  };
  const sparkFade = [g.rgb(255, 230, 140), g.rgb(240, 150, 60), g.rgb(170, 70, 40), g.rgb(80, 40, 30)];

  /** Brick hits before a step, for after(). */
  const before = (s: BrickState) => s.bricks.map((b) => b.hits);
  /** Sparks for bricks that broke this step, and a shake when a ball is lost. */
  const after = (s: BrickState, alive: number[], events: BrickEvent[], dt: number) => {
    s.bricks.forEach((b, i) => {
      if (alive[i]! > 0 && b.hits <= 0) {
        debris.burst(b.x + b.w / 2, b.y + 1, g.random, { count: 7, speed: 24, life: 0.45, glyphs: `${fillFor(b.max)}.'\`,` });
      }
    });
    if (events.includes('lose')) shake = 0.25;
    debris.step(dt);
    if (shake > 0) shake -= dt;
  };
  const reset = () => {
    debris.clear();
    shake = 0;
  };

  const row = (y: number) => Math.round(y / 2);
  const centerText = (r: number, str: string, fg = white) => g.text(Math.floor((W - str.length) / 2), r, str, fg);

  const draw = (s: BrickState, o: BricksmithViewOptions = {}) => {
    g.clear();
    const attract = s.mode === 'attract';
    const sx = shake > 0 ? (Math.floor(shake * 40) % 2 === 0 ? 1 : -1) : 0;

    // HUD and frame.
    const lvl = LEVELS[s.level]!;
    g.text(1, 0, `SCORE ${String(s.score).padStart(6, '0')}`, attract ? faint : white);
    const label = `LEVEL ${s.level + 1 + s.lap * LEVELS.length}  ${lvl.name}`;
    g.text(Math.floor((W - label.length) / 2), 0, label, attract ? faint : dim);
    const lives = 'O '.repeat(Math.max(0, s.lives - 1)).trim();
    g.text(W - 1 - Math.max(5, lives.length), 0, lives || '', attract ? faint : g.color('cyan'));
    g.text(0, 1, `+${'='.repeat(W - 2)}+`, dim);
    for (let r = 2; r < g.rows - 1; r++) {
      g.char(0, r, '|', dim);
      g.char(W - 1, r, '|', dim);
    }

    // Sparks first, so they never cover a standing brick.
    debris.draw(g.buffer, sparkFade, 0.5);

    // Bricks: [====] one hit, [####] two, [@@@@] three, [XXXX] steel.
    for (const b of s.bricks) {
      if (b.hits <= 0) continue;
      const isSteel = b.hits === Infinity;
      const fg = b.flash > 0 ? white : isSteel ? steel : b.max >= 3 ? silver : b.max === 2 ? brass : heat(b.row);
      const fill = isSteel ? 'XXXX' : fillFor(b.hits).repeat(4);
      g.text(b.x + sx, row(b.y), `[${fill}]`, attract ? dimmed(fg) : fg);
    }


    // Capsules fall as (W) (M) (S) (+).
    for (const cap of s.capsules) g.text(Math.floor(cap.x), row(cap.y), `(${cap.kind})`, capsuleColor[cap.kind]);

    // Balls with a short trail.
    for (const b of s.balls) {
      if (s.phase === 'play') {
        for (let i = b.trail.length - 1; i >= 0; i--) {
          const t = b.trail[i]!;
          g.char(Math.floor(t.x), row(t.y), ballTrail[i]!.ch, ballTrail[i]!.fg);
        }
      }
      if (s.phase !== 'clear') g.char(Math.floor(b.x), row(b.y), 'O', white);
    }

    // Paddle spelled out; a wider paddle has more D's.
    const p = s.paddle;
    const pfg = p.flash > 0 ? g.color('yellow') : p.wide > 0 ? g.color('cyan') : white;
    const blink = p.wide > 0 && p.wide < 3 && Math.floor(p.wide * 6) % 2 === 0;
    g.text(Math.round(p.x) + sx, row(p.y), paddleText(p.w), blink ? dim : pfg);

    if (attract) {
      const title = 'BRICKSMITH';
      const big = { ink: 'self', scaleX: 2 };
      g.banner(Math.floor((W - bannerWidth(title, big)) / 2), 25, title, g.color('orange'), big);
      if (o.prompts) {
        centerText(32, '[1] or [Space]  start', white);
        centerText(34, 'Move: Left / Right or A / D     Launch: Space', dim);
        centerText(36, '(W) wide  (M) multi-ball  (S) slow  (+) life', dim);
      }
    } else if (s.phase === 'serve') {
      centerText(30, `${lvl.name}`, g.color('orange'));
      if (o.prompts) centerText(32, '[Space] launch', dim);
    } else if (s.phase === 'clear') {
      const big = { ink: 'self', scaleX: 1 };
      g.banner(Math.floor((W - bannerWidth('CLEAR', big)) / 2), 26, 'CLEAR', g.color('yellow'), big);
    } else if (s.phase === 'over' || s.phase === 'won') {
      const msg = s.phase === 'won' ? 'FORGED!' : 'GAME OVER';
      const big = { ink: 'self', scaleX: 1 };
      g.banner(Math.floor((W - bannerWidth(msg, big)) / 2), 24, msg, s.phase === 'won' ? g.color('yellow') : g.color('red'), big);
      centerText(31, `SCORE ${s.score}`, white);
      if (o.prompts) centerText(33, '[1] or [Space]  play again', dim);
    }
    if (o.footer) g.text(1, g.rows - 1, o.footer, faint);
  };

  function dimmed(c: number): number {
    const r = c >>> 24;
    const gr = (c >>> 16) & 255;
    const b = (c >>> 8) & 255;
    return g.rgb(Math.round(r * 0.55), Math.round(gr * 0.55), Math.round(b * 0.55));
  }
  return { before, after, reset, draw };
}
