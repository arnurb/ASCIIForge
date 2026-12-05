import type { SketchSetup } from '../../src';

const GLYPHS = [...'01アイウエオカキクケコサシスセソ<>/\\|=+*#ABCDEFXYZ'];

/** Falling glyph rain with fading trails. */
export const rain: SketchSetup = (g) => {
  const drops = Array.from({ length: g.cols }, () => ({
    y: g.random.range(-g.rows, 0),
    speed: g.random.range(8, 24),
    length: g.random.int(6, 20),
  }));

  g.update = (dt) => {
    for (const d of drops) {
      d.y += d.speed * dt;
      if (d.y - d.length > g.rows) {
        d.y = g.random.range(-10, 0);
        d.speed = g.random.range(8, 24);
        d.length = g.random.int(6, 20);
      }
    }
  };

  g.draw = () => {
    g.clear();
    drops.forEach((d, x) => {
      const head = Math.floor(d.y);
      for (let i = 0; i < d.length; i++) {
        const y = head - i;
        if (y < 0 || y >= g.rows) continue;
        const fade = 1 - i / d.length;
        // Deterministic glyph per cell and frame bucket so trails flicker without Math.random.
        const glyph = GLYPHS[(x * 31 + y * 17 + Math.floor(g.frame / 6) * (i === 0 ? 7 : 1)) % GLYPHS.length]!;
        const color = i === 0 ? g.rgb(220, 255, 220) : g.rgb(0, Math.round(80 + 175 * fade), Math.round(40 * fade));
        g.char(x, y, glyph, color);
      }
    });
  };
};
