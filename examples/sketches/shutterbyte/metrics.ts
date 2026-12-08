import { type Cam, blurAt, distOf, type Frame } from './lens';
import { type Assignment, type Built, METRICS, type Metric } from './scene';

/**
 * Scoring a photo on plain photographic measures, each 0..100, so a player
 * can see why a shot scored what it did:
 *
 * - Framing: the subject is in the frame, whole, and fills the share the brief asks for.
 * - Thirds: the subject sits near a rule-of-thirds crossing.
 * - Horizon: level, and on a third rather than cutting the picture in half.
 * - Focus: the subject is inside the depth of field.
 * - Exposure: overall brightness near the scene's key, few blown or crushed cells.
 * - Contrast: a full tonal range, and the subject stands apart from its surround.
 * - Balance: visual weight is not piled on one side.
 * - Depth: near, middle and far planes all show (layers lead the eye in).
 * - Moment: the subject at its best instant (wings spread, head up, beam on you).
 */

export interface Score {
  total: number;
  parts: Partial<Record<Metric, number>>;
  /** Subject the shot was judged on (0 if none was in frame). */
  subject: number;
  /** Short notes on what to fix, worst first. */
  notes: string[];
}

export const stars = (total: number) => (total >= 86 ? 3 : total >= 72 ? 2 : total >= 55 ? 1 : 0);

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const tone = (x: number) => (x < 0.75 ? x : 0.75 + 0.25 * (1 - Math.exp(-(x - 0.75) / 0.25)));

function percentile(sorted: Float32Array, p: number): number {
  return sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))]!;
}

const DEFAULT_FILL: [number, number] = [0.01, 0.25];

export function scoreShot(f: Frame, built: Built, a: Assignment | undefined, t: number): Score {
  const cam: Cam = f.cam;
  const n = f.size;
  const ev = Math.pow(2, cam.ev);
  const L = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = clamp01(tone(f.lum(i) * ev));

  // Which subject: the brief's, or whichever fills the most of the frame.
  const counts = new Map<number, number>();
  for (let i = 0; i < n; i++) if (f.id[i]) counts.set(f.id[i]!, (counts.get(f.id[i]!) ?? 0) + 1);
  let subject = a?.subject ?? 0;
  if (!a) {
    let best = 0;
    for (const [id, c] of counts) {
      const box = f.boxes.get(id);
      const weight = c + (box ? 1 : 0);
      if (weight > best) {
        best = weight;
        subject = id;
      }
    }
  }
  const thing = built.subjects.find((s) => s.id === subject);
  const visible = counts.get(subject) ?? 0;
  const parts: Partial<Record<Metric, number>> = {};
  const notes: [number, string][] = [];
  const note = (score: number, text: string) => {
    if (score < 70) notes.push([score, text]);
  };

  // ---- framing
  const box = f.boxes.get(subject);
  let cx = 0.5;
  let cy = 0.5;
  let subjL = 0;
  if (visible > 0 && box) {
    const bw = box.x1 - box.x0;
    const bh = box.y1 - box.y0;
    const ix = Math.max(0, Math.min(f.w, box.x1) - Math.max(0, box.x0));
    const iy = Math.max(0, Math.min(f.h, box.y1) - Math.max(0, box.y0));
    const inside = bw * bh > 0 ? (ix * iy) / (bw * bh) : 0;
    const fill = visible / n;
    const [lo, hi] = a?.fill ?? DEFAULT_FILL;
    const ratio = fill < lo ? fill / lo : fill > hi ? hi / fill : 1;
    const size = clamp01(1 + Math.log2(ratio) / 2.5);
    parts.subject = Math.round(100 * size * inside ** 2);
    if (inside < 0.97) note(parts.subject, `the ${thing?.name ?? 'subject'} is cut off by the edge`);
    else if (fill < lo) note(parts.subject, `the ${thing?.name ?? 'subject'} is too small: zoom in or walk closer`);
    else if (fill > hi) note(parts.subject, `too tight on the ${thing?.name ?? 'subject'}: zoom out`);
    // Centroid of the visible subject cells.
    let sx = 0;
    let sy = 0;
    for (let i = 0; i < n; i++) {
      if (f.id[i] !== subject) continue;
      sx += i % f.w;
      sy += Math.floor(i / f.w);
      subjL += L[i]!;
    }
    cx = (sx / visible + 0.5) / f.w;
    cy = (sy / visible + 0.5) / f.h;
    subjL /= visible;
    const d = Math.min(...[1 / 3, 2 / 3].flatMap((px) => [1 / 3, 2 / 3].map((py) => Math.hypot((cx - px) * 1.6, cy - py))));
    parts.thirds = Math.round(100 * clamp01(1 - d / 0.2));
    note(parts.thirds, 'put the subject on a thirds line (G shows the grid)');
  } else {
    parts.subject = 0;
    parts.thirds = 0;
    notes.push([0, a ? `the ${thing?.name ?? 'subject'} is not in the picture` : 'no subject in the picture']);
  }

  // ---- horizon
  const rollDeg = Math.abs((cam.roll * 180) / Math.PI);
  const level = clamp01(1 - rollDeg / 3);
  const hy = f.horizonY / f.h;
  if (hy > 0.04 && hy < 0.96) {
    const place = clamp01(1 - Math.min(Math.abs(hy - 1 / 3), Math.abs(hy - 2 / 3)) / 0.14);
    parts.horizon = Math.round(100 * (0.55 * level + 0.45 * place));
    if (level < 0.7) note(parts.horizon, 'the horizon is tilted: hold Shift to steady the camera');
    else note(parts.horizon, 'the horizon cuts the frame in half: tilt to put it on a third');
  } else {
    parts.horizon = Math.round(100 * level);
    note(parts.horizon, 'the camera is tilted: hold Shift to steady it');
  }

  // ---- focus
  if (visible > 0 && thing) {
    const b = blurAt(cam, distOf(cam, thing.depth));
    parts.focus = Math.round(100 * clamp01(1 - (b - 0.6) / 1.6));
    note(parts.focus, `the ${thing.name} is out of focus: press F to focus on it`);
  } else parts.focus = 0;

  // ---- exposure and contrast
  const sorted = Float32Array.from(L).sort();
  let mean = 0;
  let blown = 0;
  let crushed = 0;
  for (let i = 0; i < n; i++) {
    mean += L[i]!;
    if (L[i]! > 0.97) blown++;
    if (L[i]! < 0.03) crushed++;
  }
  mean /= n;
  const key = built.key;
  const off = Math.abs(Math.log2(Math.max(0.01, mean) / key));
  const clip = Math.max(0, blown / n - 0.03) * 4 + Math.max(0, crushed / n - 0.25) * 2;
  parts.exposure = Math.round(100 * clamp01(1 - off / 1.4 - clip));
  note(parts.exposure, mean < key ? 'too dark: raise the exposure (X)' : 'too bright: lower the exposure (Z)');
  const spread = percentile(sorted, 0.92) - percentile(sorted, 0.08);
  let sep = 0.5;
  if (visible > 0 && box) {
    // Mean brightness of a ring around the subject's box.
    let sum = 0;
    let cnt = 0;
    const pad = 3;
    for (let y = Math.max(0, Math.floor(box.y0) - pad); y < Math.min(f.h, Math.ceil(box.y1) + pad); y++) {
      for (let x = Math.max(0, Math.floor(box.x0) - pad * 2); x < Math.min(f.w, Math.ceil(box.x1) + pad * 2); x++) {
        const i = y * f.w + x;
        if (f.id[i] === subject) continue;
        sum += L[i]!;
        cnt++;
      }
    }
    sep = cnt ? clamp01(Math.abs(subjL - sum / cnt) / 0.25) : 0.5;
  }
  parts.contrast = Math.round(100 * (0.55 * clamp01(spread / 0.42) + 0.45 * sep));
  note(parts.contrast, 'flat picture: find light against dark');

  // ---- balance: centroid of visual weight
  let wx = 0;
  let wsum = 0;
  for (let i = 0; i < n; i++) {
    const w = Math.abs(L[i]! - mean) + (f.id[i] === subject ? 0.35 : 0);
    wx += w * ((i % f.w) + 0.5);
    wsum += w;
  }
  const bx = wsum > 0 ? wx / wsum / f.w : 0.5;
  parts.balance = Math.round(100 * clamp01(1 - Math.abs(bx - 0.5) / 0.22));
  note(parts.balance, 'the picture leans to one side');

  // ---- depth planes
  const bands = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) {
    const d = f.depth[i]!;
    bands[d === Infinity ? 3 : d < 20 ? 0 : d < 400 ? 1 : 2]!++;
  }
  const planes = bands.slice(0, 3).filter((c) => c / n > 0.04).length + (bands[3]! / n > 0.04 ? 0.5 : 0);
  parts.depth = Math.round(100 * clamp01((planes - 0.5) / 3));
  note(parts.depth, 'add a foreground or a far plane for depth');

  // ---- moment
  if (thing?.moment && visible > 0) {
    parts.moment = Math.round(100 * clamp01(thing.moment(t)));
    note(parts.moment, `wait for the ${thing.name}'s moment`);
  }

  let sum = 0;
  let wsumAll = 0;
  for (const m of METRICS) {
    const s = parts[m];
    if (s === undefined) continue;
    const w = a?.weights?.[m] ?? (m === 'moment' && !a ? 0.5 : 1);
    if (w <= 0) {
      delete parts[m];
      continue;
    }
    sum += s * w;
    wsumAll += w;
  }
  let total = wsumAll ? sum / wsumAll : 0;
  if (visible === 0) total *= 0.3;
  for (const other of a?.with ?? []) {
    if (counts.get(other)) continue;
    total *= 0.7;
    notes.push([-1, `the brief wants the ${built.subjects.find((s) => s.id === other)?.name ?? 'other subject'} in the picture too`]);
  }
  notes.sort((p, q) => p[0] - q[0]);
  return { total: Math.round(total), parts, subject: visible > 0 ? subject : 0, notes: notes.map((x) => x[1]) };
}

/** Metric scores as a feature vector in [0, 1] (missing ones at 0.5), for the preference model. */
export function features(parts: Partial<Record<Metric, number>>): number[] {
  return METRICS.map((m) => (parts[m] ?? 50) / 100);
}
