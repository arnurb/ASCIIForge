import { describe, expect, it } from 'vitest';
import { CellBuffer, GridMap, LightMap, falloff, fieldOfView, flicker, headless, reaches, rgb } from '../src';
import { newShadowRoom, sentriesSeeing, shadowCaster } from '../examples/sketches/shadow-caster';
import { CELLAR_ROWS, newCellar, torchCellar } from '../examples/sketches/torch-cellar';

const room = GridMap.parse([
  '##########',
  '#        #',
  '#   #    #',
  '#        #',
  '##########',
]);
const wall = (x: number, y: number) => room.solidCell(x, y);

describe('light', () => {
  it('falls off smoothly to zero at the radius', () => {
    expect(falloff(0, 10)).toBe(1);
    expect(falloff(5, 10)).toBeCloseTo(0.5625);
    expect(falloff(10, 10)).toBe(0);
    expect(falloff(3, 10)).toBeGreaterThan(falloff(4, 10));
  });

  it('flickers below full brightness, deterministically', () => {
    expect(flicker(1.3, 0)).toBe(1);
    const values = Array.from({ length: 50 }, (_, i) => flicker(i * 0.05, 0.4, 2));
    for (const v of values) expect(v).toBeGreaterThanOrEqual(0.6 - 1e-9);
    for (const v of values) expect(v).toBeLessThanOrEqual(1);
    expect(new Set(values.map((v) => v.toFixed(3))).size).toBeGreaterThan(10);
    expect(flicker(0.7, 0.4, 2)).toBe(flicker(0.7, 0.4, 2));
  });

  it('walls block light and lit wall faces are visible', () => {
    // Light at (2.5, 2.5), wall at (4, 2): cell (6, 2) is behind it, (4, 2) is the lit face.
    expect(reaches(wall, 2.5, 2.5, 4, 2)).toBe(true);
    expect(reaches(wall, 2.5, 2.5, 6, 2)).toBe(false);
    expect(reaches(wall, 2.5, 2.5, 4, 1)).toBe(true);
    const lm = new LightMap(10, 5, { aspect: 1 });
    lm.clear();
    lm.add({ x: 2.5, y: 2.5, color: rgb(255, 255, 255), radius: 8 }, wall);
    expect(lm.level(6, 2)).toBe(0);
    expect(lm.level(4, 2)).toBeGreaterThan(0);
    expect(lm.level(3, 2)).toBeGreaterThan(lm.level(6, 1));
  });

  it('adds colored lights so overlaps mix', () => {
    const lm = new LightMap(20, 5, { aspect: 1 });
    lm.clear();
    lm.add({ x: 9.5, y: 2.5, color: rgb(255, 0, 0), radius: 6 });
    lm.add({ x: 10.5, y: 2.5, color: rgb(0, 0, 255), radius: 6 });
    const i = 2 * 20 + 10;
    expect(lm.r[i]).toBeGreaterThan(0.3);
    expect(lm.b[i]).toBeGreaterThan(0.3);
    expect(lm.g[i]).toBe(0);
    const c = lm.tint(rgb(200, 200, 200), 10, 2);
    expect((c >>> 24) & 255).toBeGreaterThan(50); // red
    expect((c >>> 8) & 255).toBeGreaterThan(50); // blue
    expect((c >>> 16) & 255).toBe(0); // no green
    // Off lights add nothing; ambient fills everything.
    lm.clear(rgb(51, 51, 51));
    lm.add({ x: 2, y: 2, color: rgb(255, 255, 255), radius: 5, on: false });
    expect(lm.level(2, 2)).toBeCloseTo(0.2);
  });

  it('counts rows as two columns so pools look round', () => {
    const lm = new LightMap(40, 20);
    lm.clear();
    lm.add({ x: 20.5, y: 10.5, color: rgb(255, 255, 255), radius: 10 });
    expect(lm.level(24, 10)).toBeCloseTo(lm.level(20, 12), 5); // 4 cols right = 2 rows down
    expect(lm.level(20, 16)).toBe(0); // 6 rows = 12 cols > radius
  });

  it('shades a drawn buffer by the light on it', () => {
    const buf = new CellBuffer(10, 5);
    buf.rect(0, 0, 10, 5, '#', rgb(200, 200, 200), rgb(100, 100, 100));
    const lm = new LightMap(10, 5);
    lm.clear(rgb(0, 0, 0));
    lm.add({ x: 1, y: 1, color: rgb(255, 255, 255), radius: 3 });
    lm.shade(buf);
    expect(buf.fg[9 + 4 * 10]).toBe(rgb(0, 0, 0));
    expect(buf.fg[1 + 1 * 10]! >>> 24).toBeGreaterThan(100);
  });

  it('field of view stops at walls', () => {
    const fov = fieldOfView(wall, 2.5, 2.5, 20, 10, 5, 1);
    expect(fov[2 * 10 + 3]).toBe(1);
    expect(fov[2 * 10 + 4]).toBe(1); // the wall itself
    expect(fov[2 * 10 + 6]).toBe(0); // behind it
  });
});

describe('torch cellar', () => {
  it('has a full-size map with every kind of light', () => {
    expect(CELLAR_ROWS.every((r) => r.length === 80)).toBe(true);
    expect(CELLAR_ROWS.length).toBe(42);
    const kinds = new Set(newCellar().lights.map((l) => l.kind));
    expect([...kinds].sort()).toEqual(['brazier', 'fungus', 'lantern', 'torch', 'wisp']);
  });

  it('is dark away from lights and shaded through the ramp near them', () => {
    const { g, loop } = headless({ cols: 80, rows: 45, seed: 1 }, torchCellar);
    loop.step(30);
    const text = g.buffer.toText();
    for (const ch of ' .:-=+') expect(text).toContain(ch);
    // Some floor is pitch dark.
    expect(text.split('\n').slice(0, 42).join('').split(' ').length).toBeGreaterThan(300);
  });

  it('places and removes lights with the mouse', () => {
    const { g, loop } = headless({ cols: 80, rows: 45, seed: 1 }, torchCellar);
    loop.step(2);
    g.pointer.press(40.5, 20.5);
    loop.step(1);
    g.pointer.release();
    loop.step(1);
    expect(g.buffer.getGlyph(40, 20)).toBe('◊');
    g.pointer.pressRight(40.5, 20.5);
    loop.step(1);
    g.pointer.releaseRight();
    loop.step(1);
    expect(g.buffer.getGlyph(40, 20)).not.toBe('◊');
  });
});

describe('shadow caster', () => {
  it('sentries see the lamp only along a clear line', () => {
    const s = newShadowRoom();
    s.lamp = { x: 6.5, y: 3.5 };
    const seeing = sentriesSeeing(s);
    expect(seeing.some((e) => Math.floor(e.x) === 5 && Math.floor(e.y) === 2)).toBe(true);
    // Hide the lamp behind the top-left block (rows 4-6, cols 10-13) from that sentry.
    s.lamp = { x: 15.5, y: 6.5 };
    expect(sentriesSeeing(s).some((e) => Math.floor(e.x) === 5 && Math.floor(e.y) === 2)).toBe(false);
  });

  it('drags the lamp with the mouse and builds walls with right click', () => {
    const { g, loop } = headless({ cols: 80, rows: 45, seed: 1 }, shadowCaster);
    loop.step(2);
    g.pointer.press(30.5, 30.5);
    loop.step(10);
    g.pointer.release();
    loop.step(1);
    expect(g.buffer.getGlyph(30, 30)).toBe('☼');
    expect(g.buffer.getGlyph(40, 30)).not.toBe('#');
    g.pointer.pressRight(40.5, 30.5);
    loop.step(1);
    g.pointer.releaseRight();
    loop.step(1);
    expect(g.buffer.getGlyph(40, 30)).toBe('#');
  });
});
