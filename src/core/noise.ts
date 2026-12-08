/**
 * Deterministic hash and value noise for generative art: terrain silhouettes,
 * clouds, textures. Same inputs, same output, on every machine, so a scene
 * made from a seed can be rebuilt exactly (photos store only the seed).
 */

/** Integer hash of up to three ints to [0, 1). */
export function hash3(x: number, y = 0, z = 0): number {
  let h = (Math.imul(x | 0, 0x27d4eb2d) + Math.imul(y | 0, 0x165667b1) + Math.imul(z | 0, 0x9e3779b1)) | 0;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return ((h ^ (h >>> 12)) >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * (3 - 2 * t);

/** Smooth 1D value noise in [0, 1). */
export function noise1(x: number, seed = 0): number {
  const i = Math.floor(x);
  const f = fade(x - i);
  const a = hash3(i, seed);
  return a + (hash3(i + 1, seed) - a) * f;
}

/** Smooth 2D value noise in [0, 1). */
export function noise2(x: number, y: number, seed = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = fade(x - ix);
  const fy = fade(y - iy);
  const a = hash3(ix, iy, seed);
  const b = hash3(ix + 1, iy, seed);
  const c = hash3(ix, iy + 1, seed);
  const d = hash3(ix + 1, iy + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Fractal sum of 1D noise: `octaves` layers, each twice the frequency and `gain` the amplitude. Result in [0, 1). */
export function fbm1(x: number, seed = 0, octaves = 4, gain = 0.5): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += noise1(x, seed + o * 101) * amp;
    norm += amp;
    amp *= gain;
    x *= 2;
  }
  return sum / norm;
}

/** Fractal sum of 2D noise, in [0, 1). */
export function fbm2(x: number, y: number, seed = 0, octaves = 4, gain = 0.5): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += noise2(x, y, seed + o * 101) * amp;
    norm += amp;
    amp *= gain;
    x *= 2;
    y *= 2;
  }
  return sum / norm;
}

/** Ridged 1D fractal noise in [0, 1): sharp crests, like mountain ranges. */
export function ridge1(x: number, seed = 0, octaves = 5, gain = 0.5): number {
  let sum = 0;
  let amp = 1;
  let norm = 0;
  let weight = 1;
  for (let o = 0; o < octaves; o++) {
    let n = 1 - Math.abs(noise1(x, seed + o * 131) * 2 - 1);
    n *= n * weight;
    weight = Math.min(1, n * 2);
    sum += n * amp;
    norm += amp;
    amp *= gain;
    x *= 2.03;
  }
  return sum / norm;
}
