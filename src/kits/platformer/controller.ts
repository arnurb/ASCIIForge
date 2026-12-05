import { type Body, type MoveOptions, moveBody } from './body';
import type { TileMap } from './tilemap';

/**
 * Feel settings for a running, jumping character. Heights in rows, speeds in
 * cells per second. Jump velocity and gravity come from the jump height and
 * the time to reach it, which is easier to tune than raw numbers.
 */
export interface ControllerTuning {
  /** Top running speed, columns per second. */
  runSpeed: number;
  /** Speeding up and slowing down on the ground, columns per second squared. */
  groundAccel: number;
  groundDecel: number;
  /** The same in the air, usually gentler. */
  airAccel: number;
  airDecel: number;
  /** Peak of a full (held) jump, in rows. */
  jumpHeight: number;
  /** Seconds from takeoff to the peak of a full jump. */
  timeToApex: number;
  /** Gravity multiplier while falling, for a snappier descent. */
  fallGravity: number;
  /** Upward speed is multiplied by this when jump is let go early: the short hop. */
  jumpCut: number;
  /** Terminal falling speed, rows per second. */
  maxFall: number;
  /** Seconds after walking off a ledge during which a jump still works. */
  coyoteTime: number;
  /** Seconds a jump pressed just before landing is remembered. */
  jumpBuffer: number;
  /** Upward speed from a stomp or spring that is not a full jump, as a fraction of jump speed. */
  bounce: number;
}

export const defaultTuning: ControllerTuning = {
  runSpeed: 20,
  groundAccel: 190,
  groundDecel: 230,
  airAccel: 130,
  airDecel: 60,
  jumpHeight: 4.6,
  timeToApex: 0.36,
  fallGravity: 1.6,
  jumpCut: 0.45,
  maxFall: 40,
  coyoteTime: 0.1,
  jumpBuffer: 0.12,
  bounce: 0.8,
};

/** One step of player intent. */
export interface ControllerInput {
  /** -1 left, 0, 1 right (or anything between for analog). */
  x: number;
  /** Jump went down this step. */
  jump: boolean;
  /** Jump is held. Letting go early cuts the jump short. */
  jumpHeld: boolean;
  /** Down is held: with jump, drops through ledges and platforms. */
  down?: boolean;
}

export interface ControllerEvents {
  jumped: boolean;
  landed: boolean;
  dropped: boolean;
  bumped: boolean;
}

function approach(v: number, target: number, rate: number): number {
  return v < target ? Math.min(target, v + rate) : Math.max(target, v - rate);
}

/**
 * Turns input into motion for a Body: acceleration, variable-height jumps,
 * coyote time, jump buffering, dropping through ledges, faster falls.
 * Holds a little state of its own (timers), so use one per character.
 */
export class PlatformerController {
  readonly tuning: ControllerTuning;
  /** Seconds of coyote time left. */
  coyote = 0;
  /** Seconds a buffered jump stays live. */
  buffer = 0;
  /** In a jump that jump-release can still cut. */
  rising = false;
  /** Last horizontal direction pressed: -1 or 1. */
  facing = 1;

  constructor(tuning: Partial<ControllerTuning> = {}) {
    this.tuning = { ...defaultTuning, ...tuning };
  }

  get gravity(): number {
    return (2 * this.tuning.jumpHeight) / (this.tuning.timeToApex * this.tuning.timeToApex);
  }

  get jumpSpeed(): number {
    return (2 * this.tuning.jumpHeight) / this.tuning.timeToApex;
  }

  /** Launch upward from something other than a jump: a stomp, a spring. Holding jump keeps it full. */
  launch(b: Body, scale = this.tuning.bounce): void {
    b.vy = -this.jumpSpeed * scale;
    b.onGround = false;
    b.platform = undefined;
    this.rising = true;
    this.coyote = 0;
  }

  step(b: Body, map: TileMap, input: ControllerInput, dt: number, options: MoveOptions = {}): ControllerEvents {
    const t = this.tuning;
    const ev: ControllerEvents = { jumped: false, landed: false, dropped: false, bumped: false };
    if (input.x > 0) this.facing = 1;
    else if (input.x < 0) this.facing = -1;

    this.coyote = b.onGround ? t.coyoteTime : Math.max(0, this.coyote - dt);
    this.buffer = input.jump ? t.jumpBuffer : Math.max(0, this.buffer - dt);

    // Run.
    const target = input.x * t.runSpeed;
    const pushing = input.x !== 0 && Math.sign(input.x) === Math.sign(b.vx || input.x);
    const rate = b.onGround ? (pushing ? t.groundAccel : t.groundDecel) : pushing ? t.airAccel : t.airDecel;
    b.vx = approach(b.vx, target, rate * dt);

    // Drop through a ledge or platform, or jump.
    const onThin = b.onGround && (b.ground === 'ledge' || b.ground === 'platform');
    if (this.buffer > 0 && input.down && onThin) {
      b.dropTimer = 0.2;
      b.onGround = false;
      b.platform = undefined;
      this.buffer = 0;
      this.coyote = 0;
      ev.dropped = true;
    } else if (this.buffer > 0 && this.coyote > 0) {
      b.vy = -this.jumpSpeed;
      b.onGround = false;
      b.platform = undefined;
      this.buffer = 0;
      this.coyote = 0;
      this.rising = true;
      ev.jumped = true;
    }

    // Short hop: letting go while rising cuts the climb.
    if (this.rising && !input.jumpHeld && b.vy < 0) {
      b.vy *= t.jumpCut;
      this.rising = false;
    }
    if (b.vy >= 0) this.rising = false;

    const g = this.gravity * (b.vy > 0 ? t.fallGravity : 1);
    b.vy = Math.min(t.maxFall, b.vy + g * dt);

    const was = b.onGround;
    moveBody(map, b, dt, options);
    if (b.onGround && !was) ev.landed = true;
    if (b.hitCeiling) {
      ev.bumped = true;
      this.rising = false;
    }
    return ev;
  }
}
