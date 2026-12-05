/**
 * Colors are packed 32-bit RGBA integers (0xRRGGBBAA) so they live in typed arrays
 * and compare with ===.
 */
export type Color = number;

export function rgb(r: number, g: number, b: number, a = 255): Color {
  return (((r & 255) << 24) | ((g & 255) << 16) | ((b & 255) << 8) | (a & 255)) >>> 0;
}

/** Parse '#rgb', '#rrggbb' or '#rrggbbaa'. */
export function hex(value: string): Color {
  let h = value.startsWith('#') ? value.slice(1) : value;
  if (h.length === 3) h = h.replace(/./g, (c) => c + c);
  if (h.length === 6) h += 'ff';
  if (h.length !== 8 || /[^0-9a-f]/i.test(h)) throw new Error(`Invalid hex color: ${value}`);
  return parseInt(h, 16) >>> 0;
}

/** Hue in [0, 1), saturation and lightness in [0, 1]. */
export function hsl(h: number, s: number, l: number): Color {
  h = ((h % 1) + 1) % 1;
  const k = (n: number) => (n + h * 12) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return rgb(Math.round(f(0) * 255), Math.round(f(8) * 255), Math.round(f(4) * 255));
}

export function alpha(c: Color): number {
  return c & 255;
}

export function toCss(c: Color): string {
  const a = c & 255;
  return `rgba(${c >>> 24},${(c >>> 16) & 255},${(c >>> 8) & 255},${a === 255 ? 1 : +(a / 255).toFixed(3)})`;
}

/** A small named palette so sketches can write g.color('yellow'). */
export const named = {
  black: rgb(0, 0, 0),
  white: rgb(255, 255, 255),
  gray: rgb(128, 128, 128),
  red: rgb(230, 60, 60),
  green: rgb(80, 220, 100),
  blue: rgb(70, 120, 255),
  yellow: rgb(250, 220, 60),
  cyan: rgb(80, 220, 230),
  magenta: rgb(220, 80, 220),
  orange: rgb(250, 150, 40),
  transparent: rgb(0, 0, 0, 0),
} as const;

export type ColorName = keyof typeof named;

/** Scale a color's RGB by k (0 = black, 1 = unchanged), keeping alpha. */
export function shade(c: Color, k: number): Color {
  if (k >= 1) return c;
  if (k <= 0) return (c & 255) >>> 0;
  return rgb(((c >>> 24) * k) | 0, (((c >>> 16) & 255) * k) | 0, (((c >>> 8) & 255) * k) | 0, c & 255);
}
