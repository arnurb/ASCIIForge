import { describe, expect, it } from 'vitest';
import { Random } from '../src';
import {
  BALL_H,
  breakableLeft,
  LEVELS,
  MAX_SPEED,
  newBricksmith,
  PADDLE_W,
  paddleText,
  stepBricksmith,
  WIDE_W,
} from '../examples/sketches/bricksmith';

const DT = 1 / 60;
const idle = { move: 0, launch: false };

describe('bricksmith rules', () => {
  it('every level is 13 bricks wide and can be cleared', () => {
    for (const level of LEVELS) {
      for (const row of level.rows) expect(row).toMatch(/^[.123X]{13}$/);
      expect(level.rows.join('')).toMatch(/[123]/);
    }
  });

  it('keeps the ball on the paddle until launch, then sends it up', () => {
    const s = newBricksmith(80, 88, 'play');
    const r = new Random(1);
    for (let i = 0; i < 300; i++) stepBricksmith(s, { move: 1, launch: false }, DT, r);
    expect(s.phase).toBe('serve');
    const b = s.balls[0]!;
    expect(b.y).toBe(s.paddle.y - BALL_H);
    expect(b.x).toBe(Math.floor(s.paddle.x + s.paddle.w / 2));
    expect(stepBricksmith(s, { move: 0, launch: true }, DT, r)).toContain('launch');
    expect(b.vy).toBeLessThan(0);
  });

  it('breaks a one-hit brick, dents a two-hit brick and bounces off steel', () => {
    const s = newBricksmith(80, 88, 'play', 3); // GRATE has 1, 2, 3 and steel
    s.phase = 'play';
    const r = new Random(1);
    const shoot = (i: number) => {
      const brick = s.bricks[i]!;
      const b = s.balls[0]!;
      b.x = brick.x + 2;
      b.y = brick.y + brick.h + 1;
      b.vx = 0;
      b.vy = -60;
      b.speed = 60;
      return stepBricksmith(s, idle, DT, r);
    };
    const two = s.bricks.findIndex((b) => b.max === 2);
    expect(shoot(two)).toContain('dent');
    expect(s.bricks[two]!.hits).toBe(1);
    expect(s.balls[0]!.vy).toBeGreaterThan(0);
    expect(shoot(two)).toContain('brick');
    expect(s.bricks[two]!.hits).toBe(0);
    const steel = s.bricks.findIndex((b) => b.hits === Infinity);
    expect(shoot(steel)).toContain('steel');
    expect(s.bricks[steel]!.hits).toBe(Infinity);
  });

  it('never tunnels through a brick at top speed', () => {
    const s = newBricksmith(80, 88, 'play', 0);
    s.phase = 'play';
    const brick = s.bricks[20]!;
    const b = s.balls[0]!;
    b.x = brick.x + 2;
    b.y = brick.y + brick.h + 0.2;
    b.vx = 0;
    b.vy = -MAX_SPEED * 3;
    b.speed = MAX_SPEED * 3;
    stepBricksmith(s, idle, DT, new Random(1));
    expect(brick.hits).toBe(0);
    expect(b.y).toBeGreaterThanOrEqual(brick.y + brick.h);
  });

  it('loses a life when the last ball falls out', () => {
    const s = newBricksmith(80, 88, 'play');
    s.phase = 'play';
    const b = s.balls[0]!;
    b.x = 2;
    b.y = 93;
    b.vx = 0;
    b.vy = 60;
    expect(stepBricksmith(s, idle, DT, new Random(1))).toContain('lose');
    expect(s.lives).toBe(2);
    expect(s.phase).toBe('serve');
  });

  it('a wide capsule grows the paddle and its spelling', () => {
    const s = newBricksmith(80, 88, 'play');
    s.phase = 'play';
    s.balls[0]!.y = 40;
    s.balls[0]!.vy = -1;
    s.capsules.push({ x: s.paddle.x + 2, y: s.paddle.y - 2, w: 3, h: 2, kind: 'W' });
    expect(stepBricksmith(s, idle, DT, new Random(1))).toContain('power');
    expect(s.paddle.w).toBe(WIDE_W);
    expect(paddleText(PADDLE_W)).toBe('<PADDLE>');
    expect(paddleText(WIDE_W)).toBe('<PADDDDDDLE>');
    expect(paddleText(WIDE_W)).toHaveLength(WIDE_W);
  });

  it('clearing the last brick moves to the next level', () => {
    const s = newBricksmith(80, 88, 'play');
    s.phase = 'play';
    for (const b of s.bricks) b.hits = 0;
    s.balls[0]!.y = 40;
    expect(stepBricksmith(s, idle, DT, new Random(1))).toContain('clear');
    for (let i = 0; i < 200; i++) stepBricksmith(s, idle, DT, new Random(1));
    expect(s.level).toBe(1);
    expect(breakableLeft(s)).toBeGreaterThan(0);
  });

  it('the CPU clears the first level on its own', () => {
    const s = newBricksmith(80, 88, 'attract');
    const r = new Random(3);
    let steps = 0;
    while (s.level === 0 && steps < 60 * 60 * 10) {
      stepBricksmith(s, { move: undefined, launch: false }, DT, r);
      steps++;
    }
    expect(s.level).toBe(1);
  });
});
