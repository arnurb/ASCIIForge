import { type SketchSetup, drawLogo, logoSize } from '../../src';

/** Cube size and wordmark scale for the landing page header. */
const LOGO = { size: 15, wordScale: 2, gap: 1 } as const;
const { width, height } = logoSize(LOGO);
/** One cell of margin around the logo. */
export const LOGO_COLS = width + 2;
export const LOGO_ROWS = height + 1;

/** The landing page header: the ASCIIForge logo, its hammer striking the cube every few seconds. */
export const logoHeader: SketchSetup = (g) => {
  g.draw = () => {
    g.clear();
    drawLogo(g.buffer, 1, 0, { ...LOGO, time: g.time });
  };
};
