import { type Box, bannerWidth, clamp, dcos, dsin, type Random, type Sketch, type SketchSetup, sweep, PauseMenu } from '../../src';

/**
 * Pong, the first Phase 1 game, drawn entirely with characters: lettered
 * paddles, an 'O' ball, '#' banner scores and '=' walls.
 *
 * Physics runs in "half-rows": x in columns, y in units of half a row, so a
 * unit is square on screen (cells are about twice as tall as wide) and speeds
 * look the same in both directions. Drawing divides y by 2 to pick a row.
 * Game rules live in plain functions on a plain state object, so tests can
 * play whole matches without a screen.
 */

/** Paddles are spelled with their letters, one per row. */
export const PADDLE_TEXT = 'PADDLE';
export const PADDLE_H = PADDLE_TEXT.length * 2;
/** Two columns: the letters, plus a bracket face toward the court. */
export const PADDLE_W = 2;
/** The ball is one cell: 1 column by 2 half-rows. */
export const BALL_W = 1;
export const BALL_H = 2;
/** Each wall is one row thick. */
export const WALL = 2;
export const PADDLE_SPEED = 75; // pixels per second
export const SERVE_SPEED = 45;
export const MAX_SPEED = 130;
export const SPEEDUP = 1.07;
export const WIN_SCORE = 7;
const MAX_BOUNCE = (55 * Math.PI) / 180;
const SERVE_DELAY = 1; // seconds

export type Mode = 'attract' | 'one' | 'two';
export type Phase = 'serve' | 'play' | 'over';
export type Side = 0 | 1;
export type PongEvent = 'paddle' | 'wall' | 'score' | 'serve' | 'win';

export interface Paddle extends Box {
  score: number;
  /** Steps left of the hit flash. */
  flash: number;
  /** CPU aim error in pixels, rerolled every hit. */
  aimError: number;
}

export interface PongState {
  w: number;
  h: number;
  mode: Mode;
  phase: Phase;
  /** Seconds left before the ball launches. */
  timer: number;
  ball: Box & { vx: number; vy: number; speed: number };
  trail: { x: number; y: number }[];
  paddles: [Paddle, Paddle];
  /** Side the next serve goes toward. */
  serveTo: Side;
  winner: Side | undefined;
  rally: number;
}

/** Per-paddle movement this step: -1 up, 0, 1 down. undefined means the CPU plays it. */
export type Controls = [number | undefined, number | undefined];

export function newPong(w: number, h: number, mode: Mode, serveTo: Side = 0): PongState {
  const paddle = (x: number): Paddle => ({ x, y: (h - PADDLE_H) / 2, w: PADDLE_W, h: PADDLE_H, score: 0, flash: 0, aimError: 0 });
  const s: PongState = {
    w,
    h,
    mode,
    phase: 'serve',
    timer: SERVE_DELAY,
    ball: { x: 0, y: 0, w: BALL_W, h: BALL_H, vx: 0, vy: 0, speed: SERVE_SPEED },
    trail: [],
    paddles: [paddle(3), paddle(w - 3 - PADDLE_W)],
    serveTo,
    winner: undefined,
    rally: 0,
  };
  centerBall(s);
  return s;
}

function centerBall(s: PongState): void {
  s.ball.x = Math.floor((s.w - BALL_W) / 2);
  s.ball.y = (s.h - BALL_H) / 2;
  s.ball.vx = 0;
  s.ball.vy = 0;
  s.ball.speed = SERVE_SPEED;
  s.trail.length = 0;
  s.rally = 0;
}

/** Advance one fixed step. Returns the sound-worthy events that happened. */
export function stepPong(s: PongState, controls: Controls, dt: number, random: Random): PongEvent[] {
  const events: PongEvent[] = [];
  const top = WALL;
  const bottom = s.h - WALL;

  for (const side of [0, 1] as const) {
    const p = s.paddles[side];
    const dir = controls[side] ?? cpuMove(s, side);
    p.y = clamp(p.y + dir * PADDLE_SPEED * dt, top, bottom - p.h);
    if (p.flash > 0) p.flash--;
  }

  if (s.phase === 'over') return events;

  if (s.phase === 'serve') {
    s.timer -= dt;
    if (s.timer > 0) return events;
    s.phase = 'play';
    const angle = random.range(-0.35, 0.35);
    const dir = s.serveTo === 0 ? -1 : 1;
    s.ball.vx = dir * SERVE_SPEED * dcos(angle);
    s.ball.vy = SERVE_SPEED * dsin(angle);
    for (const p of s.paddles) p.aimError = random.range(-PADDLE_H * 0.6, PADDLE_H * 0.6);
    events.push('serve');
    return events;
  }

  const b = s.ball;
  s.trail.unshift({ x: b.x, y: b.y });
  if (s.trail.length > 4) s.trail.length = 4;

  let dx = b.vx * dt;
  let dy = b.vy * dt;

  // Paddles: sweep so a fast ball cannot pass through a 1-pixel paddle.
  for (const side of [0, 1] as const) {
    const p = s.paddles[side];
    const hit = sweep(b, dx, dy, p);
    if (!hit) continue;
    b.x += dx * hit.t;
    b.y += dy * hit.t;
    const rest = 1 - hit.t;
    if (hit.nx !== 0) {
      // Face hit: bounce angle from where it struck the paddle, and speed up.
      const offset = clamp((b.y + b.h / 2 - (p.y + p.h / 2)) / (p.h / 2 + b.h / 2), -1, 1);
      const angle = offset * MAX_BOUNCE;
      b.speed = Math.min(MAX_SPEED, b.speed * SPEEDUP);
      b.vx = hit.nx * b.speed * dcos(angle);
      b.vy = b.speed * dsin(angle);
      s.rally++;
      p.flash = 8;
      for (const q of s.paddles) q.aimError = random.range(-PADDLE_H * 0.6, PADDLE_H * 0.6);
    } else {
      // Edge hit on the paddle's top or bottom.
      b.vy = hit.ny * Math.abs(b.vy || b.speed * 0.5);
    }
    dx = b.vx * dt * rest;
    dy = b.vy * dt * rest;
    events.push('paddle');
    break;
  }

  b.x += dx;
  b.y += dy;

  if (b.y < top) {
    b.y = top + (top - b.y);
    b.vy = Math.abs(b.vy);
    events.push('wall');
  } else if (b.y + b.h > bottom) {
    b.y = bottom - b.h - (b.y + b.h - bottom);
    b.vy = -Math.abs(b.vy);
    events.push('wall');
  }

  const scorer: Side | undefined = b.x + b.w < 0 ? 1 : b.x > s.w ? 0 : undefined;
  if (scorer !== undefined) {
    s.paddles[scorer].score++;
    events.push('score');
    // The player who lost the point receives the next serve.
    s.serveTo = scorer === 0 ? 1 : 0;
    centerBall(s);
    if (s.paddles[scorer].score >= WIN_SCORE && s.mode !== 'attract') {
      s.phase = 'over';
      s.winner = scorer;
      events.push('win');
    } else {
      if (s.mode === 'attract' && s.paddles[scorer].score >= WIN_SCORE) for (const p of s.paddles) p.score = 0;
      s.phase = 'serve';
      s.timer = SERVE_DELAY;
    }
  }
  return events;
}

/** Where the ball's top edge will be when it reaches x, folding wall bounces. */
export function predictY(s: PongState, x: number): number {
  const b = s.ball;
  if (b.vx === 0) return b.y;
  const t = (x - b.x) / b.vx;
  if (t < 0) return b.y;
  const lo = WALL;
  const span = s.h - 2 * WALL - b.h;
  let y = b.y + b.vy * t - lo;
  const period = span * 2;
  y = ((y % period) + period) % period;
  return lo + (y > span ? period - y : y);
}

function cpuMove(s: PongState, side: Side): number {
  const p = s.paddles[side];
  const b = s.ball;
  const coming = side === 0 ? b.vx < 0 : b.vx > 0;
  let target: number;
  if (s.phase === 'play' && coming) {
    const faceX = side === 0 ? p.x + p.w : p.x - b.w;
    target = predictY(s, faceX) + b.h / 2 + p.aimError;
  } else {
    target = s.h / 2;
  }
  const diff = target - (p.y + p.h / 2);
  if (Math.abs(diff) < 1.5) return 0;
  // A little slower than a person, so it can be beaten.
  return Math.sign(diff) * 0.8;
}

export const pong: SketchSetup = (g) => {
  g.input.bind('p1up', ['KeyW']);
  g.input.bind('p1down', ['KeyS']);
  g.input.bind('p2up', ['ArrowUp']);
  g.input.bind('p2down', ['ArrowDown']);
  g.input.bind('one', ['Digit1', 'Space', 'Enter']);
  g.input.bind('two', ['Digit2']);
  g.input.bind('mute', ['KeyM']);

  const W = g.cols;
  // The court is every row but the last, which holds the status line.
  const COURT_ROWS = g.rows - 1;
  const H = COURT_ROWS * 2;
  let s = newPong(W, H, 'attract');
  const pause = new PauseMenu({ credits: g.credits, cols: g.cols, rows: g.rows });

  const drawPong = pongView(g);

  const sounds: Record<PongEvent, () => void> = {
    paddle: () => g.beep({ freq: 480 + s.rally * 12, duration: 0.05 }),
    wall: () => g.beep({ freq: 240, duration: 0.04 }),
    score: () => g.beep({ freq: 420, to: 90, duration: 0.35 }),
    serve: () => g.beep({ freq: 880, duration: 0.03, volume: 0.5 }),
    win: () => {
      [523, 659, 784, 1047].forEach((f, i) => g.beep({ freq: f, duration: 0.1, delay: 0.4 + i * 0.11 }));
    },
  };

  g.update = (dt) => {
    if (g.pressed('mute')) g.sound.muted = !g.sound.muted;
    if (pause.open) {
      const a = pause.update(g);
      if (a === 'restart') s = newPong(W, H, s.mode);
      else if (a === 'title') s = newPong(W, H, 'attract');
      return;
    }

    if (s.mode === 'attract' || s.phase === 'over') {
      if (g.pressed('one')) s = newPong(W, H, 'one');
      else if (g.pressed('two')) s = newPong(W, H, 'two');
    } else if (g.pressed('pause')) return pause.show();

    const axis = (up: string, down: string) => (g.down(down) ? 1 : 0) - (g.down(up) ? 1 : 0);
    let controls: Controls;
    if (s.mode === 'attract') controls = [undefined, undefined];
    else if (s.mode === 'one') controls = [clamp(axis('p1up', 'p1down') + axis('p2up', 'p2down'), -1, 1), undefined];
    else controls = [axis('p1up', 'p1down'), axis('p2up', 'p2down')];

    for (const e of stepPong(s, controls, dt, g.random)) if (s.mode !== 'attract') sounds[e]();
  };

  g.draw = () => {
    drawPong(s, { prompts: true, footer: `${g.sound.muted ? 'sound off' : 'sound on '} [M]   menu [Esc]` });
    pause.draw(g.buffer);
  };
};

export interface PongViewOptions {
  /** Show the title and game-over key prompts (off for replays). */
  prompts?: boolean;
  /** Text for the status line under the court. */
  footer?: string;
  /** Names for the left and right side in the winner banner, e.g. ['AGENT', 'CPU']. */
  names?: readonly [string, string];
}

/**
 * The court drawing, separate from input and rules, so other tools (such as
 * the agent replay viewer) draw a PongState exactly as the game does.
 */
export function pongView(g: Sketch): (s: PongState, o?: PongViewOptions) => void {
  const W = g.cols;
  // The court is every row but the last, which holds the status line.
  const COURT_ROWS = g.rows - 1;
  const white = g.color('white');
  const dim = g.rgb(90, 90, 100);
  const faint = g.rgb(55, 55, 65);
  const trail = [
    { ch: 'o', fg: g.rgb(170, 170, 180) },
    { ch: '+', fg: g.rgb(120, 120, 130) },
    { ch: '.', fg: g.rgb(85, 85, 95) },
    { ch: '.', fg: g.rgb(55, 55, 65) },
  ];
  const sideColor = [g.color('cyan'), g.color('orange')] as const;
  const flashColor = g.color('yellow');

  /** Half-row y to the row a cell-sized object occupies. */
  const row = (y: number) => Math.round(y / 2);
  const TITLE_ROW = 11;
  const centerText = (r: number, str: string, fg = white) => g.text(Math.floor((W - str.length) / 2), r, str, fg);

  return (s: PongState, o: PongViewOptions = {}) => {
    g.clear();
    const attract = s.mode === 'attract';

    // Court: '=' walls, ':' net.
    g.text(0, 0, '='.repeat(W), dim);
    g.text(0, COURT_ROWS - 1, '='.repeat(W), dim);
    const mid = Math.floor(W / 2);
    for (let r = 1; r < COURT_ROWS - 1; r++) {
      const behindTitle = attract && r >= TITLE_ROW && r < TITLE_ROW + 10;
      if (r % 2 === 1 && !behindTitle) g.char(mid, r, ':', faint);
    }

    // Scores as '#' banners.
    const [l, r] = s.paddles;
    const ls = String(l.score);
    const scoreInk = { ink: '#', scaleX: 2 };
    g.banner(mid - 4 - bannerWidth(ls, scoreInk), 2, ls, attract ? faint : sideColor[0], scoreInk);
    g.banner(mid + 5, 2, String(r.score), attract ? faint : sideColor[1], scoreInk);

    // Ball trail, then the ball.
    const b = s.ball;
    if (s.phase === 'play') {
      for (let i = s.trail.length - 1; i >= 0; i--) {
        const t = s.trail[i]!;
        g.char(Math.floor(t.x), row(t.y), trail[i]!.ch, trail[i]!.fg);
      }
    }
    if (s.phase !== 'over' && (s.phase === 'play' || Math.floor(s.timer * 6) % 2 === 0)) {
      g.char(Math.floor(b.x), row(b.y), 'O', white);
    }

    // Paddles spelled out, one letter per row, with a bracket face toward the court.
    s.paddles.forEach((p, i) => {
      const fg = p.flash > 0 ? flashColor : attract ? white : sideColor[i]!;
      const top = row(p.y);
      const letters = i === 0 ? p.x : p.x + 1;
      const edge = i === 0 ? p.x + 1 : p.x;
      for (let k = 0; k < PADDLE_TEXT.length; k++) g.char(letters, top + k, PADDLE_TEXT[k]!, fg);
      g.char(edge, top, i === 0 ? '\\' : '/', dim);
      for (let k = 1; k < PADDLE_TEXT.length - 1; k++) g.char(edge, top + k, '|', dim);
      g.char(edge, top + PADDLE_TEXT.length - 1, i === 0 ? '/' : '\\', dim);
    });

    if (attract) {
      const title = 'PONG';
      const big = { ink: 'self', scaleX: 3, scaleY: 2 };
      g.banner(Math.floor((W - bannerWidth(title, big)) / 2), TITLE_ROW, title, white, big);
      if (o.prompts) {
        centerText(25, '[1] or [Space]  1 player vs CPU');
        centerText(27, '[2]  2 players');
        centerText(30, 'Left: W / S     Right: Up / Down', dim);
      }
    } else if (s.phase === 'over') {
      const names = o.names ?? (s.mode === 'one' ? ['YOU', 'CPU'] : ['LEFT', 'RIGHT']);
      const who = s.winner === undefined ? '' : names[s.winner] === 'YOU' ? 'YOU WIN' : `${names[s.winner]} WINS`;
      const big = { ink: 'self', scaleX: 1 };
      g.banner(Math.floor((W - bannerWidth(who, big)) / 2), 14, who, s.winner === undefined ? white : sideColor[s.winner], big);
      if (o.prompts) centerText(22, '[1] 1 player   [2] 2 players');
    }
    if (o.footer) g.text(1, g.rows - 1, o.footer, faint);
  };
}
