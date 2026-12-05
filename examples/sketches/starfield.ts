import { type SketchSetup, ramps } from '../../src';

/** 3D starfield: perspective projection with a depth buffer and brightness by distance. */
export const starfield: SketchSetup = (g) => {
  const COUNT = 400;
  const stars = Array.from({ length: COUNT }, () => ({
    x: g.random.range(-1, 1),
    y: g.random.range(-1, 1),
    z: g.random.range(0.05, 1),
  }));
  let speed = 0.25;

  g.update = (dt) => {
    if (g.down('up')) speed = Math.min(1.5, speed + dt);
    if (g.down('down')) speed = Math.max(0.02, speed - dt);
    for (const s of stars) {
      s.z -= speed * dt;
      if (s.z <= 0.02) {
        s.x = g.random.range(-1, 1);
        s.y = g.random.range(-1, 1);
        s.z = 1;
      }
    }
  };

  g.draw = () => {
    g.clear();
    const cx = g.cols / 2;
    const cy = g.rows / 2;
    // Cells are about twice as tall as wide, so vertical scale is halved.
    const sx = g.cols * 0.5;
    const sy = g.cols * 0.25;
    for (const s of stars) {
      const px = cx + (s.x / s.z) * sx;
      const py = cy + (s.y / s.z) * sy;
      const b = 1 - s.z;
      g.buffer.setDepth(px, py, s.z, ramps.standard.at(0.3 + b * 0.7), g.hsl(0.6, 0.3 * s.z, 0.3 + b * 0.7));
    }
    g.text(1, 0, ` starfield  speed ${speed.toFixed(2)}  [hold up/down] `, g.color('white'), g.color('black'));
  };
};
