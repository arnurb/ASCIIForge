import { describe, expect, it } from 'vitest';
import { DotFont, FONT_5X7, fanfoldPageSize, paginate, toEscP, toPlainText } from '../src';

describe('print', () => {
  it('has a dot glyph for every printable ASCII character', () => {
    const have = new Set(FONT_5X7.map(([ch]) => ch));
    for (let c = 33; c < 127; c++) expect(have, String.fromCharCode(c)).toContain(String.fromCharCode(c));
    const font = new DotFont();
    expect(font.art('A').slice(0, 7)).toEqual(['..###..', '.#...#.', '.#...#.', '.#...#.', '.#####.', '.#...#.', '.#...#.']);
    // Ruled lines fill the cell so they join up.
    expect(font.art('-')[3]).toBe('#######');
    // Unknown characters print as '?'.
    expect(font.art('é')).toEqual(font.art('?'));
  });

  it('paginates onto full 66-line fanfold pages', () => {
    const lines = Array.from({ length: 70 }, (_, i) => `line ${i}`);
    const pages = paginate(lines);
    expect(pages).toHaveLength(2);
    expect(pages.every((p) => p.length === 66)).toBe(true);
    expect(pages[0]![3]).toBe('line 0');
    expect(pages[1]![3]).toBe('line 60');
    expect(paginate(['x'.repeat(100), 'café'])[0]!.slice(3, 5)).toEqual(['x'.repeat(80), 'caf?']);
    expect(fanfoldPageSize({}, { dpi: 100 })).toEqual({ width: 950, height: 1100 });
  });

  it('exports text with form feeds and ESC/P with modes', () => {
    const pages = paginate(['Hi', { text: 'BOLD', bold: true }, { text: 'WIDE', wide: true }]);
    expect(toPlainText(pages)).toBe('\r\n\r\n\r\nHi\r\nBOLD\r\nW I D E');
    const bytes = [...toEscP(pages)];
    const esc = (...b: number[]) => bytes.join(',').includes(b.join(','));
    expect(bytes.slice(0, 10)).toEqual([0x1b, 0x40, 0x1b, 0x32, 0x1b, 0x43, 66, 0x1b, 0x78, 0]);
    expect(esc(0x1b, 0x45, ...[...'BOLD'].map((c) => c.charCodeAt(0)), 0x1b, 0x46)).toBe(true);
    expect(esc(0x1b, 0x57, 1, ...[...'WIDE'].map((c) => c.charCodeAt(0)), 0x1b, 0x57, 0)).toBe(true);
    // Trailing blank lines are left to the form feed, so the next page starts at its top.
    expect(bytes.at(-1)).toBe(0x0c);
    expect(bytes.at(-3)).toBe(0x0d);
  });
});
