import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CellBuffer,
  Input,
  LEAF_LINES,
  LOGO_BEAT_AT,
  LOGO_PERIOD,
  SPLASH_SECONDS,
  Splash,
  bufferToSvg,
  drawLogo,
  drawMark,
  drawWordmark,
  beatGlow,
  logoSize,
  markLayout,
  rgb,
  wordmarkWidth,
} from '../src';
import { iconSvg } from '../examples/site/icon';

function logoAt(time: number, size = 12): CellBuffer {
  const s = logoSize({ size });
  const buf = new CellBuffer(s.width, s.height);
  drawLogo(buf, 0, 0, { size, time });
  return buf;
}

describe('logo', () => {
  it('draws the same frame for the same time, and moves with time', () => {
    expect(logoAt(1.7).hash()).toBe(logoAt(1.7).hash());
    expect(logoAt(0.4).hash()).not.toBe(logoAt(1.0).hash());
  });

  it('is all real characters: no half blocks or box drawing', () => {
    for (const t of [0, 0.5, 1.2, LOGO_BEAT_AT + 0.1, 2.5]) {
      for (const ch of logoAt(t).toText()) expect(ch.charCodeAt(0), ch).toBeLessThan(127);
    }
  });

  it('writes a line, lifts the stylus on the beat, and glows brightest then', () => {
    expect(beatGlow(LOGO_BEAT_AT)).toBeCloseTo(1, 5);
    expect(beatGlow(LOGO_BEAT_AT + 1)).toBeLessThan(0.2);
    // Half way to the beat, half of this cycle's line is on the leaf.
    const text = logoAt(LOGO_BEAT_AT / 2).toText();
    expect(text).not.toContain(LEAF_LINES[1]);
    expect(logoAt(LOGO_BEAT_AT + 0.05).toText()).toContain(LEAF_LINES[1]);
  });

  it('keeps the whole mark inside its layout box', () => {
    for (const size of [4, 9, 15]) {
      const m = markLayout(0, 0, size);
      for (let k = 0; k < 32; k++) {
        const t = (k / 32) * LOGO_PERIOD;
        const pad = 30;
        const out = new CellBuffer(m.width + pad * 2, m.height + pad * 2);
        drawMark(out, pad + m.cx, pad + m.cy, { size, time: t });
        for (let y = 0; y < out.rows; y++) {
          for (let x = 0; x < out.cols; x++) {
            if (out.getGlyph(x, y) === ' ') continue;
            expect(x >= pad && x < pad + m.width && y >= pad && y < pad + m.height, `size ${size} t ${t.toFixed(2)} cell ${x - pad},${y - pad}`).toBe(true);
          }
        }
      }
    }
  });

  it('spells Natya in palm-leaf gold and lipi in ink orange', () => {
    const buf = new CellBuffer(wordmarkWidth(2), 9);
    drawWordmark(buf, 0, 0);
    const color = (x0: number, x1: number) => {
      for (let y = 0; y < 9; y++) for (let x = x0; x < x1; x++) if (buf.getGlyph(x, y) !== ' ') return buf.fg[y * buf.cols + x]!;
      return 0;
    };
    const gold = color(0, 10);
    const ink = color(70, 80);
    expect((gold >>> 8) & 255).toBeGreaterThan((ink >>> 8) & 255); // more blue in the pale gold
    expect((gold >>> 16) & 255).toBeGreaterThan((ink >>> 16) & 255); // and more green
  });

  it('stacked logo frame', async () => {
    const buf = logoAt(LOGO_BEAT_AT + 0.2, 15);
    await expect(`hash ${buf.hash()}\n${buf.toText()}\n`).toMatchFileSnapshot('./__golden__/brand-logo.txt');
  });
});

describe('Made with Natyalipi intro', () => {
  const quiet = { input: { anyPressed: () => false }, pointer: { pressed: false } };

  it('runs for SPLASH_SECONDS of steps, then hands over', () => {
    const s = new Splash(80, 45);
    let steps = 0;
    while (s.update(1 / 60, quiet)) steps++;
    expect(steps / 60).toBeCloseTo(SPLASH_SECONDS, 1);
    expect(s.done).toBe(true);
  });

  it('any key or click skips it', () => {
    const input = new Input();
    const s = new Splash(80, 45);
    s.update(1 / 60, { input, pointer: { pressed: false } });
    expect(s.done).toBe(false);
    input.keyDown('KeyQ');
    expect(input.anyPressed()).toBe(true);
    expect(s.update(1 / 60, { input, pointer: { pressed: false } })).toBe(false);
    const t = new Splash(80, 45);
    expect(t.update(1 / 60, { input: { anyPressed: () => false }, pointer: { pressed: true } })).toBe(false);
  });

  it('fits the logo and wordmark on an 80 x 45 game, and falls back to text on tiny screens', () => {
    const s = new Splash(80, 45);
    for (let i = 0; i < 100; i++) s.update(1 / 60, quiet);
    const buf = new CellBuffer(80, 45);
    s.draw(buf);
    const text = buf.toText();
    expect(text).toContain('made with');
    expect(text).toContain('any key to skip');
    expect(text).toMatch(/[/]/); // the stylus
    expect(text).toMatch(/[()]/); // the leaf's ends
    const tiny = new Splash(30, 12);
    for (let i = 0; i < 60; i++) tiny.update(1 / 60, quiet);
    const small = new CellBuffer(30, 12);
    tiny.draw(small);
    expect(small.toText()).toContain('Made with Natyalipi');
  });

  it('frame after one second', async () => {
    const s = new Splash(80, 45);
    for (let i = 0; i < 60; i++) s.update(1 / 60, quiet);
    const buf = new CellBuffer(80, 45);
    s.draw(buf);
    await expect(`hash ${buf.hash()}\n${buf.toText()}\n`).toMatchFileSnapshot('./__golden__/brand-splash.txt');
  });
});

describe('icons', () => {
  it('the committed favicon is the engine render', () => {
    expect(readFileSync(resolve(__dirname, '../public/favicon.svg'), 'utf8')).toBe(iconSvg());
  });

  it('bufferToSvg writes escaped text glyphs on the cell grid', () => {
    const buf = new CellBuffer(3, 1);
    buf.text(0, 0, '<&', rgb(255, 0, 0));
    const svg = bufferToSvg(buf, { cell: 10, background: '#000' });
    expect(svg).toContain('viewBox="0 0 30 20"');
    expect(svg).toContain('&lt;</text>');
    expect(svg).toContain('&amp;</text>');
    expect(svg.match(/<text /g)).toHaveLength(2);
  });

  it('every page links the favicon', () => {
    for (const page of ['index.html', 'examples/play.html', 'examples/editor.html', 'examples/docs.html', 'examples/community.html']) {
      expect(readFileSync(resolve(__dirname, '..', page), 'utf8'), page).toContain('href="/favicon.svg"');
    }
  });
});

describe('site footer', () => {
  it('every page carries the same footer as the landing page', () => {
    const footer = (page: string) => readFileSync(resolve(__dirname, '..', page), 'utf8').match(/<footer class="site-footer">[\s\S]*?<\/footer>/)?.[0];
    const landing = footer('index.html');
    expect(landing).toContain('Natyalipi');
    expect(landing).toContain('github.com/arnurb/Natyalipi');
    for (const page of ['examples/play.html', 'examples/editor.html', 'examples/docs.html', 'examples/community.html', 'examples/community-play.html', 'examples/gallery.html']) {
      expect(footer(page), page).toBe(landing);
    }
  });
});
