import { type SketchSetup, ramps } from '../../src';

/**
 * Phase 0 spike: a lit, spinning cube rasterized per cell with a depth test and
 * flat Lambert shading mapped to a glyph ramp. This is the quick look-test
 * the design doc asks for before the real mesh pipeline (Phase 3).
 */
type V3 = [number, number, number];

const FACES: { n: V3; quad: [V3, V3, V3, V3]; hue: number }[] = [
  { n: [0, 0, -1], quad: [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1]], hue: 0.0 },
  { n: [0, 0, 1], quad: [[1, -1, 1], [-1, -1, 1], [-1, 1, 1], [1, 1, 1]], hue: 0.08 },
  { n: [-1, 0, 0], quad: [[-1, -1, 1], [-1, -1, -1], [-1, 1, -1], [-1, 1, 1]], hue: 0.33 },
  { n: [1, 0, 0], quad: [[1, -1, -1], [1, -1, 1], [1, 1, 1], [1, 1, -1]], hue: 0.55 },
  { n: [0, 1, 0], quad: [[-1, 1, -1], [1, 1, -1], [1, 1, 1], [-1, 1, 1]], hue: 0.75 },
  { n: [0, -1, 0], quad: [[-1, -1, 1], [1, -1, 1], [1, -1, -1], [-1, -1, -1]], hue: 0.15 },
];

const LIGHT: V3 = normalize([-0.5, 0.7, -0.6]);

function normalize([x, y, z]: V3): V3 {
  const l = Math.hypot(x, y, z) || 1;
  return [x / l, y / l, z / l];
}

function rotate([x, y, z]: V3, ax: number, ay: number): V3 {
  // Rotate around Y, then X.
  const cy = Math.cos(ay), sy = Math.sin(ay);
  const x1 = x * cy + z * sy;
  const z1 = -x * sy + z * cy;
  const cx = Math.cos(ax), sx = Math.sin(ax);
  return [x1, y * cx - z1 * sx, y * sx + z1 * cx];
}

export const cube: SketchSetup = (g) => {
  let ax = 0.5;
  let ay = 0.3;
  let spin = 1;

  g.update = (dt) => {
    if (g.pressed('fire')) spin = spin ? 0 : 1;
    ay += dt * 0.9 * spin + g.input.axis('left', 'right') * dt * 2;
    ax += dt * 0.5 * spin + g.input.axis('up', 'down') * dt * 2;
  };

  g.draw = () => {
    g.clear();
    const cx = g.cols / 2;
    const cy = g.rows / 2;
    const f = g.rows * 1.6;
    const aspect = 0.5; // cell width / height
    const project = (p: V3): V3 => {
      const z = p[2] + 4.5;
      return [cx + (p[0] / z) * f, cy - (p[1] / z) * f * aspect, z];
    };

    for (const face of FACES) {
      const n = rotate(face.n, ax, ay);
      if (n[2] >= 0) continue; // back face
      const lum = 0.12 + 0.88 * Math.max(0, n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]);
      const glyph = ramps.standard.at(lum);
      const color = g.hsl(face.hue, 0.7, 0.2 + 0.55 * lum);
      const [a, b, c, d] = face.quad.map((p) => project(rotate(p, ax, ay))) as [V3, V3, V3, V3];
      fillTriangle(a, b, c, glyph, color);
      fillTriangle(a, c, d, glyph, color);
    }
    g.text(1, 0, ' lit cube  [arrows] rotate  [space] pause ', g.color('white'), g.color('black'));
  };

  function fillTriangle(a: V3, b: V3, c: V3, glyph: number, color: number): void {
    const minX = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0])));
    const maxX = Math.min(g.cols - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const minY = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1])));
    const maxY = Math.min(g.rows - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (area === 0) return;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
        const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
        const w2 = 1 - w0 - w1;
        if (w0 < 0 || w1 < 0 || w2 < 0) continue;
        const z = w0 * a[2] + w1 * b[2] + w2 * c[2];
        g.buffer.setDepth(x, y, z, glyph, color);
      }
    }
  }
};
