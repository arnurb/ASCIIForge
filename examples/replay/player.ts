import { AUTOPILOT, GAMES, type GameEnv, type GameSpec } from '../../rl/js/games';

/**
 * Replay playback for agents trained with the optional RL package (rl/).
 *
 * A replay is a game id, a seed and one character per agent step (see
 * rl/natyalipi_rl/replay.py). Games are deterministic, so stepping the same
 * rules adapter the training runner uses reproduces the episode exactly, frame
 * by frame, with no recorded video. No DOM here, so tests can drive it.
 */

export const REPLAY_FORMAT = 'natyalipi-replay';
export const REPLAY_VERSION = 1;

export interface Replay {
  format: string;
  version: number;
  env_id: string;
  game: string;
  seed: number;
  frameskip: number;
  max_steps?: number;
  length: number;
  total_reward: number;
  score?: number | null;
  terminated?: boolean;
  truncated?: boolean;
  action_names?: string[];
  /** One char per agent step: '0'..'9' an action index, '*' the built-in CPU. */
  actions: string;
  /** Optional per-step data from the recorder, e.g. probs and value. */
  extras?: { probs?: number[][]; value?: number[]; [key: string]: unknown[] | undefined };
  meta?: Record<string, unknown>;
}

export function parseReplay(text: string): Replay {
  let r: Replay;
  try {
    r = JSON.parse(text) as Replay;
  } catch {
    throw new Error('not a JSON file');
  }
  if (r?.format !== REPLAY_FORMAT) throw new Error(`not a ${REPLAY_FORMAT} file`);
  if (r.version > REPLAY_VERSION) throw new Error(`replay version ${r.version} is newer than this viewer (${REPLAY_VERSION})`);
  if (!GAMES[r.game]) throw new Error(`unknown game '${r.game}'`);
  if (typeof r.actions !== 'string' || !/^[0-9*]*$/.test(r.actions)) throw new Error('bad action string');
  if (r.actions.length !== r.length) throw new Error(`replay says ${r.length} steps but has ${r.actions.length} actions`);
  return r;
}

export function decodeAction(c: string): number {
  return c === '*' ? AUTOPILOT : c.charCodeAt(0) - 48;
}

export interface TickHooks {
  /** Called before each engine frame, with the game's state. */
  before?(state: unknown): void;
  /** Called after each engine frame, with the events it produced and the frame time. */
  after?(state: unknown, events: readonly string[], dt: number): void;
}

/** Whole-episode facts from one silent pass, for the timeline and the check. */
export interface Trace {
  /** Reward earned in each agent step. */
  rewards: Float32Array;
  /** Return after each agent step. */
  returns: Float32Array;
  /** Engine frames played in each step (the last can be short when the game ends). */
  frames: Uint8Array;
  total: number;
  length: number;
  /** The episode reached the end of its actions, or the game ended, at the recorded length. */
  verified: boolean;
  /** Steps after which the game ended before the actions ran out (a replay/version mismatch). */
  endedEarly: boolean;
}

export class ReplayPlayer {
  readonly spec: GameSpec;
  env!: GameEnv;
  /** Agent steps fully played. */
  step = 0;
  /** Engine frames played inside the current step. */
  sub = 0;
  /** Return so far. */
  total = 0;
  /** Reward of the last finished step. */
  lastReward = 0;
  readonly trace: Trace;
  private readonly obs: Float32Array;

  constructor(
    readonly replay: Replay,
    private readonly hooks: TickHooks = {},
  ) {
    this.spec = GAMES[replay.game]!;
    this.obs = new Float32Array(this.spec.obsSize);
    this.trace = ReplayPlayer.trace(replay);
    this.restart();
  }

  /** Play the whole replay once without drawing. */
  static trace(replay: Replay): Trace {
    const spec = GAMES[replay.game]!;
    const env = spec.create(replay.seed);
    const n = replay.length;
    const rewards = new Float32Array(n);
    const returns = new Float32Array(n);
    const frames = new Uint8Array(n);
    let total = 0;
    let played = 0;
    let endedEarly = false;
    for (let k = 0; k < n; k++) {
      if (env.done()) {
        endedEarly = true;
        break;
      }
      const a = decodeAction(replay.actions[k]!);
      let r = 0;
      let f = 0;
      for (; f < replay.frameskip && !env.done(); f++) r += env.tick(a);
      rewards[k] = r;
      total += r;
      returns[k] = total;
      frames[k] = f;
      played++;
    }
    const verified = !endedEarly && played === n && Math.abs(total - replay.total_reward) < 1e-6;
    return { rewards, returns, frames, total, length: played, verified, endedEarly };
  }

  get done(): boolean {
    return this.step >= this.trace.length;
  }

  /** Action taken in the current step (or the last one at the end). */
  get action(): number {
    const k = Math.min(this.step, this.replay.length - 1);
    return decodeAction(this.replay.actions[k] ?? '0');
  }

  get state(): unknown {
    return this.env.state;
  }

  /** Current observation, as the agent saw it at the start of this step. */
  observation(): Float32Array {
    this.env.observe(this.obs, 0);
    return this.obs;
  }

  restart(): void {
    this.env = this.spec.create(this.replay.seed);
    this.step = 0;
    this.sub = 0;
    this.total = 0;
    this.lastReward = 0;
  }

  /** Play one engine frame (1/60 s). Returns false once the replay has ended. */
  frame(dt = 1 / 60): boolean {
    if (this.done) return false;
    const a = decodeAction(this.replay.actions[this.step]!);
    this.hooks.before?.(this.env.state);
    const r = this.env.tick(a);
    this.hooks.after?.(this.env.state, this.env.events, dt);
    this.total += r;
    this.sub++;
    if (this.sub >= this.trace.frames[this.step]!) {
      this.lastReward = this.trace.rewards[this.step]!;
      this.step++;
      this.sub = 0;
    }
    return !this.done;
  }

  /** Jump to the start of agent step k (re-simulates from the start when going back). */
  seek(k: number): void {
    k = Math.max(0, Math.min(Math.round(k), this.trace.length));
    if (k < this.step || (k === this.step && this.sub > 0)) this.restart();
    while (this.step < k) this.frame();
  }
}
