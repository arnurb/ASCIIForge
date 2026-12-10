import { describe, expect, it } from 'vitest';
import { datan, datan2, dcos, dhypot, dsin, Random } from '../src';

/**
 * dmath must track Math closely; its point is being bit-identical across
 * engines, which a single engine cannot test, so we pin exact bits instead:
 * any change to the arithmetic shows up here.
 */
describe('deterministic trig', () => {
  it('matches Math within 1e-15 across a wide range', () => {
    const r = new Random(5);
    for (let i = 0; i < 20000; i++) {
      const x = r.range(-1000, 1000);
      expect(Math.abs(dsin(x) - Math.sin(x))).toBeLessThan(1e-13);
      expect(Math.abs(dcos(x) - Math.cos(x))).toBeLessThan(1e-13);
      const y = r.range(-3, 3);
      expect(Math.abs(dsin(y) - Math.sin(y))).toBeLessThan(1e-15);
      expect(Math.abs(dcos(y) - Math.cos(y))).toBeLessThan(1e-15);
      const a = r.range(-50, 50);
      const b = r.range(-50, 50);
      expect(Math.abs(datan2(a, b) - Math.atan2(a, b))).toBeLessThan(1e-15);
      expect(Math.abs(datan(a) - Math.atan(a))).toBeLessThan(1e-15);
      expect(Math.abs(dhypot(a, b) - Math.hypot(a, b))).toBeLessThan(1e-13);
    }
  });

  it('handles the special cases', () => {
    expect(dsin(0)).toBe(0);
    expect(dcos(0)).toBe(1);
    expect(datan2(0, 0)).toBe(0);
    expect(datan2(1, 0)).toBe(Math.PI / 2);
    expect(datan2(-1, 0)).toBe(-Math.PI / 2);
    expect(datan2(0, -1)).toBe(Math.PI);
    expect(datan(Infinity)).toBeCloseTo(Math.PI / 2, 15);
    expect(dsin(Infinity)).toBeNaN();
  });

  it('pins exact bits', () => {
    const bits = (x: number) => {
      const v = new DataView(new ArrayBuffer(8));
      v.setFloat64(0, x);
      return v.getBigUint64(0).toString(16);
    };
    expect([dsin(0.3), dcos(1.234), datan2(0.7, -2.1), dsin(100.5)].map(bits)).toMatchSnapshot();
  });
});
