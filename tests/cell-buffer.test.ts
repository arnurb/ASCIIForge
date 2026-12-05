import { describe, expect, it } from 'vitest';
import { CellBuffer, hex, named, rgb } from '../src';

describe('CellBuffer', () => {
  it('starts cleared to spaces with infinite depth', () => {
    const b = new CellBuffer(4, 2);
    expect(b.toText()).toBe('    \n    ');
    expect(b.depth.every((d) => d === Infinity)).toBe(true);
  });

  it('ignores writes outside the grid', () => {
    const b = new CellBuffer(3, 1);
    b.set(-1, 0, 'X');
    b.set(3, 0, 'X');
    b.set(0, 5, 'X');
    expect(b.toText()).toBe('   ');
  });

  it('floors fractional positions', () => {
    const b = new CellBuffer(3, 1);
    b.set(1.9, 0.2, '@');
    expect(b.toText()).toBe(' @ ');
  });

  it('writes text with newlines and Unicode', () => {
    const b = new CellBuffer(4, 2);
    b.text(1, 0, 'a░\nb');
    expect(b.toText()).toBe(' a░ \n b  ');
  });

  it('keeps the closest fragment with setDepth', () => {
    const b = new CellBuffer(1, 1);
    expect(b.setDepth(0, 0, 5, 'f', named.white)).toBe(true);
    expect(b.setDepth(0, 0, 9, 'b', named.white)).toBe(false);
    expect(b.setDepth(0, 0, 2, 'n', named.white)).toBe(true);
    expect(b.getGlyph(0, 0)).toBe('n');
  });

  it('draws lines and clipped rects', () => {
    const b = new CellBuffer(5, 3);
    b.line(0, 0, 4, 2, '*');
    b.rect(3, 0, 10, 1, '#');
    expect(b.toText()).toBe('*  ##\n **  \n   **');
  });

  it('detects changed cells and fingerprints contents', () => {
    const a = new CellBuffer(2, 2);
    const b = new CellBuffer(2, 2);
    expect(a.hash()).toBe(b.hash());
    b.set(1, 1, '#', rgb(1, 2, 3));
    expect(a.cellDiffers(b, 3)).toBe(true);
    expect(a.cellDiffers(b, 0)).toBe(false);
    expect(a.hash()).not.toBe(b.hash());
  });
});

describe('colors', () => {
  it('packs and parses RGBA', () => {
    expect(hex('#ff8000')).toBe(rgb(255, 128, 0));
    expect(hex('#f80')).toBe(rgb(255, 136, 0));
    expect(() => hex('#zzz')).toThrow();
  });
});
