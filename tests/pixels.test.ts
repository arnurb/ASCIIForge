import { describe, expect, it } from 'vitest';
import { CellBuffer, getPixel, named, pixelText, pixelTextWidth, setPixel, sweep } from '../src';

describe('half-block pixels', () => {
  it('packs two pixels per cell and reads them back', () => {
    const b = new CellBuffer(4, 2);
    setPixel(b, 1, 0, named.red);
    expect(b.getGlyph(1, 0)).toBe('▀');
    setPixel(b, 1, 1, named.blue);
    expect(b.getGlyph(1, 0)).toBe('▀');
    expect(getPixel(b, 1, 0)).toBe(named.red);
    expect(getPixel(b, 1, 1)).toBe(named.blue);
    setPixel(b, 1, 0, named.blue);
    expect(b.getGlyph(1, 0)).toBe('█');
    setPixel(b, 2, 3, named.green);
    expect(b.getGlyph(2, 1)).toBe('▄');
    expect(getPixel(b, 2, 2)).toBe(named.transparent);
    setPixel(b, 2, 3, named.transparent);
    expect(b.getGlyph(2, 1)).toBe(' ');
  });

  it('ignores pixels out of range', () => {
    const b = new CellBuffer(2, 1);
    setPixel(b, -1, 0, named.red);
    setPixel(b, 0, 2, named.red);
    expect(b.toText()).toBe('  ');
  });

  it('draws the 3x5 pixel font', () => {
    const b = new CellBuffer(3, 3);
    pixelText(b, 0, 0, '1', named.white);
    expect(b.toText()).toBe('▄█ \n █ \n▀▀▀');
    expect(pixelTextWidth('10', 2)).toBe(14);
  });
});

describe('sweep', () => {
  const wall = { x: 10, y: 0, w: 1, h: 10 };
  it('finds the contact time and normal on a fast move', () => {
    const hit = sweep({ x: 0, y: 4, w: 2, h: 2 }, 50, 0, wall);
    expect(hit).toEqual({ t: 8 / 50, nx: -1, ny: 0 });
  });
  it('misses when the path clears the box', () => {
    expect(sweep({ x: 0, y: 20, w: 2, h: 2 }, 50, 0, wall)).toBeUndefined();
    expect(sweep({ x: 0, y: 4, w: 2, h: 2 }, 5, 0, wall)).toBeUndefined();
  });
});
