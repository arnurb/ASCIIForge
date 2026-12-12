import { Random } from '../../src';
import { MAX_SPEED as VOLLEY_MAX_SPEED, newPong, PADDLE_H, type PongState, stepPong, WIN_SCORE } from '../../examples/sketches/pong';
import {
  type BrickState,
  BRICKS_Y,
  BRICK_H,
  COLS,
  FIELD_X,
  BRICK_W,
  LEVELS,
  MAX_SPEED as BRICK_MAX_SPEED,
  newBricksmith,
  stepBricksmith,
} from '../../examples/sketches/bricksmith';

/**
 * RL adapters: each wraps one game's pure rules (the same newX/stepX the
 * browser game and its tests use) behind a tiny interface the runner can
 * batch. Nothing here draws or touches the browser, so a step costs only the
 * game's own physics.
 *
 * Every game runs at the engine's fixed 60 Hz step. One agent step repeats
 * the chosen action for `frameskip` engine steps, like Atari's action repeat.
 */

/** Engine fixed step, matching the browser loop. */
export const DT = 1 / 60;

/** Action -1 hands control to the game's built-in CPU player (a reference baseline). */
export const AUTOPILOT = -1;

export interface GameSpec {
  id: string;
  /** Human-readable meaning of each discrete action. */
  actions: string[];
  /** Length of the flat observation vector. */
  obsSize: number;
  /** Names of the observation entries, for docs and debugging. */
  obsNames: string[];
  /** Short description of the game-level metric reported as `score`. */
  scoreLabel: string;
  create(seed: number): GameEnv;
}

/** Shared empty list, so ticks without events allocate nothing. */
const NONE: readonly string[] = [];

export interface GameEnv {
  /** Start a new episode. */
  reset(seed: number): void;
  /** Advance one engine step with a discrete action (or AUTOPILOT). Returns the reward. */
  tick(action: number): number;
  /** True once the episode has ended by the game's own rules. */
  done(): boolean;
  /** Write the observation into out[offset .. offset + obsSize). */
  observe(out: Float32Array, offset: number): void;
  /** Game-level metric for reports (points won, bricks score...). */
  score(): number;
  /** The game's own state object, for drawing (replay viewer). Read only. */
  readonly state: unknown;
  /** Events the last tick produced (sounds, sparks), for drawing. */
  readonly events: readonly string[];
}

/** Court size used by the golden frames (80x45 cells, last row is the status line). */
const W = 80;
const H = (45 - 1) * 2;

// ---------------------------------------------------------------------------
// Volley: the engine's two-paddle rally game (examples/sketches/pong.ts).
// The agent plays the left paddle against the built-in CPU on the right.
// Reward +1 for each point won, -1 for each point lost; first to 7 ends it.
// ---------------------------------------------------------------------------

const VOLLEY_OBS = ['ball_x', 'ball_y', 'ball_vx', 'ball_vy', 'own_y', 'cpu_y', 'serving', 'score_diff'];

export class Volley implements GameEnv {
  private s!: PongState;
  private random = new Random(1);
  events: readonly string[] = NONE;

  get state(): PongState {
    return this.s;
  }

  constructor(seed: number) {
    this.reset(seed);
  }

  reset(seed: number): void {
    this.random = new Random(seed);
    // Alternate who receives the first serve, from the seed.
    this.s = newPong(W, H, 'one', (seed & 1) as 0 | 1);
  }

  tick(action: number): number {
    const move = action === AUTOPILOT ? undefined : action === 1 ? -1 : action === 2 ? 1 : 0;
    const before = this.s.paddles.map((p) => p.score);
    const ev = stepPong(this.s, [move, undefined], DT, this.random);
    this.events = ev.length ? ev : NONE;
    return this.s.paddles[0].score - before[0]! - (this.s.paddles[1].score - before[1]!);
  }

  done(): boolean {
    return this.s.phase === 'over';
  }

  observe(out: Float32Array, o: number): void {
    const s = this.s;
    const b = s.ball;
    out[o] = (b.x / s.w) * 2 - 1;
    out[o + 1] = (b.y / s.h) * 2 - 1;
    out[o + 2] = b.vx / VOLLEY_MAX_SPEED;
    out[o + 3] = b.vy / VOLLEY_MAX_SPEED;
    out[o + 4] = ((s.paddles[0].y + PADDLE_H / 2) / s.h) * 2 - 1;
    out[o + 5] = ((s.paddles[1].y + PADDLE_H / 2) / s.h) * 2 - 1;
    out[o + 6] = s.phase === 'serve' ? 1 : 0;
    out[o + 7] = (s.paddles[0].score - s.paddles[1].score) / WIN_SCORE;
  }

  score(): number {
    return this.s.paddles[0].score - this.s.paddles[1].score;
  }
}

export const volley: GameSpec = {
  id: 'volley',
  actions: ['stay', 'up', 'down'],
  obsSize: VOLLEY_OBS.length,
  obsNames: VOLLEY_OBS,
  scoreLabel: 'points won minus points lost (first to 7)',
  create: (seed) => new Volley(seed),
};

// ---------------------------------------------------------------------------
// Bricksmith: the engine's brick breaker (examples/sketches/bricksmith.ts).
// Reward is the change in the game's own score; the episode ends when the
// last life is lost or all five levels are cleared.
// ---------------------------------------------------------------------------

const GRID_ROWS = Math.max(...LEVELS.map((l) => l.rows.length));
const BRICK_HEAD = [
  'paddle_x',
  'paddle_w',
  'ball_x',
  'ball_y',
  'ball_vx',
  'ball_vy',
  'balls',
  'capsule_x',
  'capsule_y',
  'lives',
  'level',
  'serving',
];
const BRICK_OBS = [...BRICK_HEAD];
for (let r = 0; r < GRID_ROWS; r++) for (let c = 0; c < COLS; c++) BRICK_OBS.push(`brick_${r}_${c}`);

export class Bricksmith implements GameEnv {
  private s!: BrickState;
  private random = new Random(1);
  events: readonly string[] = NONE;

  /**
   * autoLaunch (v1): the ball launches by itself once the serve timer runs
   * out, as it does for the in-game CPU. Without it (v0) a policy can stall
   * a whole episode by never pressing launch.
   */
  constructor(
    seed: number,
    private autoLaunch = true,
  ) {
    this.reset(seed);
  }

  get state(): BrickState {
    return this.s;
  }

  reset(seed: number): void {
    this.random = new Random(seed);
    this.s = newBricksmith(W, H, 'play');
  }

  tick(action: number): number {
    const before = this.s.score;
    const move = action === AUTOPILOT ? undefined : action === 2 ? -1 : action === 3 ? 1 : 0;
    const launch = action === 1 || (this.autoLaunch && this.s.phase === 'serve' && this.s.timer <= 0);
    const ev = stepBricksmith(this.s, { move, launch }, DT, this.random);
    this.events = ev.length ? ev : NONE;
    return this.s.score - before;
  }

  done(): boolean {
    return this.s.phase === 'over' || this.s.phase === 'won';
  }

  observe(out: Float32Array, o: number): void {
    const s = this.s;
    const p = s.paddle;
    // The ball that matters most: the lowest one (closest to being lost).
    let ball = s.balls[0];
    for (const b of s.balls) if (ball && b.y > ball.y) ball = b;
    const cap = s.capsules[0];
    out[o] = ((p.x + p.w / 2) / s.w) * 2 - 1;
    out[o + 1] = p.w / 12;
    out[o + 2] = ball ? (ball.x / s.w) * 2 - 1 : 0;
    out[o + 3] = ball ? (ball.y / s.h) * 2 - 1 : 0;
    out[o + 4] = ball ? ball.vx / BRICK_MAX_SPEED : 0;
    out[o + 5] = ball ? ball.vy / BRICK_MAX_SPEED : 0;
    out[o + 6] = s.balls.length / 6;
    out[o + 7] = cap ? (cap.x / s.w) * 2 - 1 : 0;
    out[o + 8] = cap ? (cap.y / s.h) * 2 - 1 : -1;
    out[o + 9] = s.lives / 6;
    out[o + 10] = s.level / (LEVELS.length - 1);
    out[o + 11] = s.phase === 'serve' ? 1 : 0;
    // Brick field: hits left / 3, steel as -1, empty as 0.
    const g = o + BRICK_HEAD.length;
    out.fill(0, g, g + GRID_ROWS * COLS);
    for (const b of s.bricks) {
      if (b.hits <= 0) continue;
      const col = Math.round((b.x - FIELD_X) / BRICK_W);
      const row = Math.round((b.y - BRICKS_Y) / BRICK_H);
      out[g + row * COLS + col] = b.hits === Infinity ? -1 : b.hits / 3;
    }
  }

  score(): number {
    return this.s.score;
  }
}

export const bricksmith: GameSpec = {
  id: 'bricksmith',
  actions: ['stay', 'launch', 'left', 'right'],
  obsSize: BRICK_OBS.length,
  obsNames: BRICK_OBS,
  scoreLabel: 'in-game score',
  create: (seed) => new Bricksmith(seed),
};

/** The original Bricksmith env (no auto-launch), kept so v0 results stay reproducible. */
export const bricksmithV0: GameSpec = { ...bricksmith, id: 'bricksmith-v0', create: (seed) => new Bricksmith(seed, false) };

export const GAMES: Record<string, GameSpec> = { volley, bricksmith, 'bricksmith-v0': bricksmithV0 };
