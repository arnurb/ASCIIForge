import { describe, expect, it } from 'vitest';
import { headless } from '../src';
import { BANNER_COLS, BANNER_ROWS, forgeBanner, heatColor } from '../examples/landing/forge-banner';

describe('forge banner', () => {
  it('spells ASCIIFORGE beside the cube and hammer, and keeps running', () => {
    const { g, loop } = headless({ cols: BANNER_COLS, rows: BANNER_ROWS, seed: 7 }, forgeBanner);
    for (let i = 0; i < 20; i++) loop.step(30);
    const text = g.buffer.toText();
    // The top row of the A in the 3x5 font is a single bit, drawn two cells wide.
    expect(text).toContain('AA');
    expect(text).toContain('FFFFFF');
    expect(text).toContain('====');
    // The logo's cube sits on the left, before the lettering starts.
    const firstLetter = Math.min(...text.split('\n').map((l) => l.search(/[A-Z]/)).filter((i) => i >= 0));
    expect(text.split('\n').some((l) => l.indexOf('|') >= 0 && l.indexOf('|') < firstLetter)).toBe(true);
  });

  it('maps heat from dull red to near white', () => {
    expect(heatColor(0) >>> 24).toBeLessThan(120);
    expect((heatColor(1) >>> 8) & 255).toBeGreaterThan(200);
    expect(heatColor(-1)).toBe(heatColor(0));
    expect(heatColor(2)).toBe(heatColor(1));
  });
});
