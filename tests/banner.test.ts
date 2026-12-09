import { describe, expect, it } from 'vitest';
import { headless } from '../src';
import { BANNER_COLS, BANNER_ROWS, lightColor, lipiBanner } from '../examples/landing/banner';

describe('landing banner', () => {
  it('spells NATYALIPI beside the stylus and palm leaf, and keeps running', () => {
    const { g, loop } = headless({ cols: BANNER_COLS, rows: BANNER_ROWS, seed: 7 }, lipiBanner);
    for (let i = 0; i < 20; i++) loop.step(30);
    const text = g.buffer.toText();
    expect(text).toContain('NNNN');
    expect(text).toContain('LLLLLL');
    expect(text).toContain('=-=-');
    // The leaf sits on the left, before the lettering starts.
    const lines = text.split('\n');
    const firstLetter = Math.min(...lines.map((l) => l.search(/[A-Z]/)).filter((i) => i >= 0));
    expect(lines.some((l) => l.indexOf('(') >= 0 && l.indexOf('(') < firstLetter)).toBe(true);
  });

  it('maps light from brown to near white', () => {
    expect(lightColor(0) >>> 24).toBeLessThan(130);
    expect((lightColor(1) >>> 8) & 255).toBeGreaterThan(200);
    expect(lightColor(-1)).toBe(lightColor(0));
    expect(lightColor(2)).toBe(lightColor(1));
  });
});
