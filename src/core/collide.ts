/** Axis-aligned box: x, y is the top-left corner. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Sweep a moving box against a static one over one step. Returns the fraction of
 * the move in [0, 1] at first contact and the hit side's normal, or undefined.
 * Stops fast objects from tunnelling through thin walls and paddles.
 */
export function sweep(
  moving: Box,
  dx: number,
  dy: number,
  target: Box,
): { t: number; nx: number; ny: number } | undefined {
  // Minkowski sum: grow the target by the mover and cast a ray from the mover's corner.
  const left = target.x - moving.w;
  const right = target.x + target.w;
  const top = target.y - moving.h;
  const bottom = target.y + target.h;
  let tEnter = 0;
  let tExit = 1;
  let nx = 0;
  let ny = 0;
  const axes: [number, number, number, number][] = [
    [moving.x, dx, left, right],
    [moving.y, dy, top, bottom],
  ];
  for (let a = 0; a < 2; a++) {
    const [p, d, lo, hi] = axes[a]!;
    if (d === 0) {
      if (p <= lo || p >= hi) return undefined;
      continue;
    }
    let t0 = (lo - p) / d;
    let t1 = (hi - p) / d;
    let n = -1;
    if (t0 > t1) {
      [t0, t1] = [t1, t0];
      n = 1;
    }
    if (t0 > tEnter) {
      tEnter = t0;
      nx = a === 0 ? n : 0;
      ny = a === 1 ? n : 0;
    }
    tExit = Math.min(tExit, t1);
    if (tEnter > tExit) return undefined;
  }
  if (nx === 0 && ny === 0) return undefined; // already overlapping at the start
  return { t: tEnter, nx, ny };
}

/** The earliest sweep hit against a list of targets, with the index of the target hit. */
export interface SweepHit {
  t: number;
  nx: number;
  ny: number;
  index: number;
}

/**
 * Sweep a moving box against many static boxes and return the first contact.
 * Skips targets for which `skip(target, index)` returns true (broken bricks,
 * dead enemies), so callers can keep one stable array.
 */
export function sweepAll<T extends Box>(
  moving: Box,
  dx: number,
  dy: number,
  targets: readonly T[],
  skip?: (target: T, index: number) => boolean,
): SweepHit | undefined {
  let best: SweepHit | undefined;
  for (let i = 0; i < targets.length; i++) {
    const target = targets[i]!;
    if (skip?.(target, i)) continue;
    const hit = sweep(moving, dx, dy, target);
    if (hit && (!best || hit.t < best.t)) best = { ...hit, index: i };
  }
  return best;
}
