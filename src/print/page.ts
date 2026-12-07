/**
 * Printouts: text laid out in fixed columns on continuous fanfold paper, the
 * way a dot-matrix printer prints. A document is a list of lines; a line can
 * be emphasized (bold, struck twice) or wide (double-width letters).
 */
export type PrintLine = string | { text: string; bold?: boolean; wide?: boolean };

export interface PageSetup {
  /** Characters per line. Default 80 (8 inches at 10 characters per inch). */
  cols?: number;
  /** Lines per page. Default 66 (11 inches at 6 lines per inch). */
  pageLines?: number;
  /** Blank lines at the top and bottom of every page, over the perforation. Default 3 each. */
  top?: number;
  bottom?: number;
}

export const PAGE_DEFAULTS = { cols: 80, pageLines: 66, top: 3, bottom: 3 } as const;

export function lineText(l: PrintLine): string {
  return typeof l === 'string' ? l : l.text;
}

export function lineStyle(l: PrintLine): { bold: boolean; wide: boolean } {
  return typeof l === 'string' ? { bold: false, wide: false } : { bold: !!l.bold, wide: !!l.wide };
}

/** Printable ASCII only, cut to fit the line (wide lines hold half as many). */
export function fitLine(l: PrintLine, cols: number = PAGE_DEFAULTS.cols): PrintLine {
  const { bold, wide } = lineStyle(l);
  const text = lineText(l)
    .replace(/[^\x20-\x7e]/g, '?')
    .slice(0, wide ? Math.floor(cols / 2) : cols)
    .replace(/\s+$/, '');
  return bold || wide ? { text, bold, wide } : text;
}

/**
 * Split a document into pages: each page is exactly pageLines lines, with
 * the margins as blank lines. Every page is full, as on fanfold paper.
 */
export function paginate(lines: readonly PrintLine[], setup: PageSetup = {}): PrintLine[][] {
  const { cols, pageLines, top, bottom } = { ...PAGE_DEFAULTS, ...setup };
  const body = pageLines - top - bottom;
  const pages: PrintLine[][] = [];
  for (let i = 0; i < Math.max(1, lines.length); i += body) {
    const chunk = lines.slice(i, i + body).map((l) => fitLine(l, cols));
    const page: PrintLine[] = [...Array<string>(top).fill(''), ...chunk];
    while (page.length < pageLines) page.push('');
    pages.push(page);
  }
  return pages;
}

/** Plain text: one line per row, a form feed between pages. Prints as is on any printer. */
export function toPlainText(pages: readonly PrintLine[][]): string {
  return pages
    .map((p) =>
      trimPage(p)
        .map((l) => {
          const { wide } = lineStyle(l);
          const t = lineText(l);
          return wide ? t.split('').join(' ') : t;
        })
        .join('\r\n'),
    )
    .join('\r\n\f');
}

/** A page without its trailing blank lines: the form feed moves the paper on from there. */
function trimPage(page: readonly PrintLine[]): readonly PrintLine[] {
  let n = page.length;
  while (n > 0 && lineText(page[n - 1]!) === '') n--;
  return page.slice(0, n);
}

const ESC = 0x1b;

/**
 * Bytes for an Epson ESC/P (or compatible 9-pin / 24-pin) printer: reset,
 * 6 lines per inch, 11-inch pages, draft quality; bold lines use emphasized
 * mode and wide lines double-width mode; a form feed ends each page. Send
 * the file to the printer raw: `lp -o raw recap.prn` (macOS, Linux) or
 * `copy /b recap.prn LPT1` (Windows).
 */
export function toEscP(pages: readonly PrintLine[][], setup: PageSetup = {}): Uint8Array {
  const { pageLines } = { ...PAGE_DEFAULTS, ...setup };
  const out: number[] = [ESC, 0x40, ESC, 0x32, ESC, 0x43, pageLines, ESC, 0x78, 0x00];
  for (const page of pages) {
    for (const l of trimPage(page)) {
      const { bold, wide } = lineStyle(l);
      if (bold) out.push(ESC, 0x45);
      if (wide) out.push(ESC, 0x57, 0x01);
      for (const ch of lineText(l)) {
        const c = ch.charCodeAt(0);
        out.push(c >= 0x20 && c <= 0x7e ? c : 0x3f);
      }
      if (wide) out.push(ESC, 0x57, 0x00);
      if (bold) out.push(ESC, 0x46);
      out.push(0x0d, 0x0a);
    }
    out.push(0x0c);
  }
  return Uint8Array.from(out);
}
