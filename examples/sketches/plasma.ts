import { type SketchSetup, ramps } from '../../src';

/** Classic plasma: overlapping sine fields mapped to a glyph ramp and a hue. */
export const plasma: SketchSetup = (g) => {
  let speed = 1;
  let t = 0;

  g.update = (dt) => {
    if (g.pressed('up')) speed = Math.min(4, speed + 0.25);
    if (g.pressed('down')) speed = Math.max(0, speed - 0.25);
    t += dt * speed;
  };

  g.draw = () => {
    for (let y = 0; y < g.rows; y++) {
      for (let x = 0; x < g.cols; x++) {
        const u = x / g.cols;
        const v = y / g.rows;
        const s =
          Math.sin(u * 10 + t) +
          Math.sin((v * 10 + t) / 2) +
          Math.sin((u * 10 + v * 10 + t) / 2) +
          Math.sin(Math.hypot(u - 0.5, v - 0.5) * 16 - t * 2);
        const n = (s + 4) / 8; // 0..1
        g.char(x, y, ramps.fine.at(n), g.hsl(n + t * 0.05, 0.8, 0.35 + n * 0.4));
      }
    }
    g.text(1, 0, ` plasma  speed ${speed.toFixed(2)}  [up/down] `, g.color('white'), g.color('black'));
  };
};
