import { describe, expect, it } from 'vitest';
import { Random } from '../src';
import { BALL_H, MAX_SPEED, newPong, predictY, SERVE_SPEED, stepPong, WIN_SCORE } from '../examples/sketches/pong';

const DT = 1 / 60;

describe('pong rules', () => {
  it('serves toward the receiving side after the delay', () => {
    const s = newPong(80, 90, 'one', 1);
    const r = new Random(1);
    let events: string[] = [];
    for (let i = 0; i < 61 && s.phase === 'serve'; i++) events = stepPong(s, [0, 0], DT, r);
    expect(s.phase).toBe('play');
    expect(events).toContain('serve');
    expect(s.ball.vx).toBeGreaterThan(0);
  });

  it('bounces off a paddle face, speeds up and never tunnels at max speed', () => {
    const s = newPong(80, 90, 'two');
    s.phase = 'play';
    const p = s.paddles[0];
    s.ball.speed = MAX_SPEED;
    s.ball.vx = -MAX_SPEED;
    s.ball.vy = 0;
    s.ball.x = p.x + p.w + 1;
    s.ball.y = p.y + p.h / 2 - BALL_H / 2;
    const events = stepPong(s, [0, 0], DT, new Random(1));
    expect(events).toContain('paddle');
    expect(s.ball.vx).toBeGreaterThan(0);
    expect(s.ball.x).toBeGreaterThanOrEqual(p.x + p.w);
  });

  it('bounces off the walls', () => {
    const s = newPong(80, 90, 'two');
    s.phase = 'play';
    s.ball.x = 40;
    s.ball.y = 2.2;
    s.ball.vx = 10;
    s.ball.vy = -60;
    expect(stepPong(s, [0, 0], DT, new Random(1))).toContain('wall');
    expect(s.ball.vy).toBeGreaterThan(0);
    expect(s.ball.y).toBeGreaterThanOrEqual(2);
  });

  it('scores when the ball leaves the court and serves to the loser', () => {
    const s = newPong(80, 90, 'two');
    s.phase = 'play';
    s.paddles[0].y = 2; // out of the way
    s.ball.x = 0.5;
    s.ball.y = 80;
    s.ball.vx = -SERVE_SPEED;
    s.ball.vy = 0;
    let events: string[] = [];
    for (let i = 0; i < 10 && !events.includes('score'); i++) events = stepPong(s, [0, 0], DT, new Random(1));
    expect(s.paddles[1].score).toBe(1);
    expect(s.serveTo).toBe(0);
    expect(s.phase).toBe('serve');
  });

  it('predicts the ball through wall bounces', () => {
    const s = newPong(80, 90, 'two');
    s.ball.x = 40;
    s.ball.y = 10;
    s.ball.vx = 10;
    s.ball.vy = -10;
    // 2 seconds to reach x=60: y = 10 - 20 = -10, 12 above the wall at 2 -> folds to 2 + 12 = 14
    expect(predictY(s, 60)).toBeCloseTo(14);
  });

  it('a full CPU-vs-CPU match ends with a winner in reasonable time', () => {
    const s = newPong(80, 90, 'one');
    const r = new Random(7);
    let steps = 0;
    while (s.phase !== 'over' && steps < 60 * 60 * 10) {
      stepPong(s, [undefined, undefined], DT, r);
      steps++;
    }
    expect(s.phase).toBe('over');
    expect(Math.max(s.paddles[0].score, s.paddles[1].score)).toBe(WIN_SCORE);
  });
});
