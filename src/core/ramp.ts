/**
 * A glyph ramp maps brightness in [0, 1] to a glyph, darkest first.
 * Phase 0 uses hand-ordered ramps; measured ramps (sorted by rendered ink
 * coverage of the active font) come with the shading work.
 */
export class Ramp {
  readonly codes: Uint32Array;

  constructor(glyphs: string) {
    const chars = [...glyphs];
    if (chars.length < 2) throw new Error('A ramp needs at least two glyphs');
    this.codes = Uint32Array.from(chars, (c) => c.codePointAt(0)!);
  }

  /** Code point for brightness v (clamped to [0, 1]). */
  at(v: number): number {
    const n = this.codes.length;
    const i = Math.min(n - 1, Math.max(0, Math.floor(v * n)));
    return this.codes[i]!;
  }

  get length(): number {
    return this.codes.length;
  }
}

export const ramps = {
  /** Classic 10-step ASCII ramp. */
  standard: new Ramp(' .:-=+*#%@'),
  /** Unicode shade blocks. */
  blocks: new Ramp(' ░▒▓█'),
  /** Longer ASCII ramp for smooth gradients. */
  fine: new Ramp(" .'`^\",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$"),
} as const;
