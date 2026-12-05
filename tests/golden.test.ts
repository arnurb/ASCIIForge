import { describe, expect, it } from 'vitest';
import { headless } from '../src';
import { demos } from '../examples/sketches';

/**
 * Golden-frame tests: run each demo headlessly for a fixed number of steps and
 * compare the cell buffer with a stored snapshot. Glyphs are stored as text so
 * diffs are readable; colors are covered by the hash on the first line.
 * Update snapshots after an intended visual change with: npx vitest run -u
 */
describe('golden frames', () => {
  for (const demo of demos) {
    it(`${demo.id} after 120 steps`, async () => {
      const { g, loop } = headless({ cols: 80, rows: 45, seed: 42 }, demo.setup);
      loop.step(120);
      const frame = `hash ${g.buffer.hash()}\n${g.buffer.toText()}\n`;
      await expect(frame).toMatchFileSnapshot(`./__golden__/${demo.id}.txt`);
    });
  }
});
