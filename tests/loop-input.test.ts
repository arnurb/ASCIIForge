import { describe, expect, it } from 'vitest';
import { FixedStepLoop, Input } from '../src';

describe('FixedStepLoop', () => {
  it('runs a fixed number of steps regardless of frame timing', () => {
    let steps = 0;
    let renders = 0;
    const loop = new FixedStepLoop({ update: () => steps++, render: () => renders++ }, { stepRate: 60 });
    loop.tick(0);
    for (let t = 0; t <= 1000; t += 7) loop.tick(t); // uneven 7 ms frames for one second
    expect(steps).toBeGreaterThanOrEqual(59);
    expect(steps).toBeLessThanOrEqual(60);
    expect(renders).toBeGreaterThan(steps);
  });

  it('caps catch-up steps after a stall', () => {
    let steps = 0;
    const loop = new FixedStepLoop({ update: () => steps++, render: () => {} }, { stepRate: 60, maxStepsPerFrame: 5 });
    loop.tick(0);
    loop.tick(10_000);
    expect(steps).toBe(5);
  });
});

describe('Input', () => {
  it('maps keys to actions with per-step edges', () => {
    const input = new Input({ fire: ['Space'] });
    input.keyDown('Space');
    expect(input.pressed('fire')).toBe(true);
    expect(input.down('fire')).toBe(true);
    input.endStep();
    expect(input.pressed('fire')).toBe(false);
    expect(input.down('fire')).toBe(true);
    input.keyUp('Space');
    expect(input.released('fire')).toBe(true);
    expect(input.down('fire')).toBe(false);
  });

  it('computes axes', () => {
    const input = new Input({ left: ['ArrowLeft'], right: ['ArrowRight'] });
    input.keyDown('ArrowRight');
    expect(input.axis('left', 'right')).toBe(1);
    input.keyDown('ArrowLeft');
    expect(input.axis('left', 'right')).toBe(0);
  });
});
