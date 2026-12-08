import { type CellBuffer, rgb, Random, takeSnapshot, CellBuffer as Buffer } from '../../../src';
import { type Photo, newId } from './album';
import { applyFocus, type Cam, developCell, distOf, Frame, type Pixel, renderScene } from './lens';
import { scoreShot, type Score } from './metrics';
import type { Built, SceneDef } from './scene';

/**
 * Renders scenes through the lens and turns shots into photos: the frame,
 * its score and a text snapshot. Holds the working buffers so a frame costs
 * no allocations.
 */
export class Darkroom {
  readonly frame: Frame;
  private readonly scratch: Frame;
  private readonly px: Pixel = { glyph: 32, fg: [0, 0, 0], bg: [0, 0, 0] };

  constructor(
    readonly w: number,
    readonly h: number,
  ) {
    this.frame = new Frame(w, h);
    this.scratch = new Frame(w, h);
  }

  /** Render a scene at time t through a camera, with depth of field. */
  render(built: Built, cam: Cam, t: number): Frame {
    renderScene(built.scene, this.frame, cam, t);
    applyFocus(this.frame, this.scratch);
    return this.frame;
  }

  /** Copy the last frame (after exposure) into a buffer at row y0. */
  develop(buf: CellBuffer, x0 = 0, y0 = 0): void {
    const f = this.frame;
    const px = this.px;
    for (let i = 0; i < f.size; i++) {
      developCell(f, i, px);
      const x = i % f.w;
      const y = (i - x) / f.w;
      buf.set(x0 + x, y0 + y, px.glyph, rgb(px.fg[0], px.fg[1], px.fg[2]), rgb(px.bg[0], px.bg[1], px.bg[2]));
    }
  }

  /** Score the last frame and make a photo of it. */
  capture(def: SceneDef, built: Built, seed: number, task: number, t: number): { photo: Photo; score: Score } {
    const a = task >= 0 ? def.assignments[task] : undefined;
    const score = scoreShot(this.frame, built, a, t);
    const buf = new Buffer(this.w, this.h);
    this.develop(buf);
    const subject = built.subjects.find((s) => s.id === score.subject);
    const photo: Photo = {
      id: newId(),
      scene: def.id,
      seed,
      task,
      title: a ? a.title : subject ? `${def.name} ${subject.name}` : def.name,
      t: Math.round(t * 100) / 100,
      cam: { ...this.frame.cam },
      score: score.total,
      parts: score.parts,
      taken: Date.now(),
      snap: takeSnapshot(buf),
    };
    return { photo, score };
  }
}

/**
 * A photo taken by a pretend photographer at a random spot, for the taste
 * test when the player has few photos of their own. Some are good, some are
 * not; that spread is what makes the choices informative.
 */
export function fieldPhoto(room: Darkroom, defs: SceneDef[], r: Random): Photo {
  const def = r.pick(defs);
  const seed = r.next() < 0.5 ? def.seed : r.int(1, 99999);
  const built = def.build(seed, room.w, room.h);
  const L = built.limits;
  const subj = r.pick(built.subjects);
  const t = r.range(5, 200);
  const cam: Cam = { ...built.cam };
  cam.x = r.range(L.x[0], L.x[1]);
  if (L.z) cam.z = r.range(L.z[0], Math.min(L.z[1], L.z[0] + (L.z[1] - L.z[0]) * 0.5));
  cam.zoom = Math.exp(r.range(Math.log(L.zoom[0]), Math.log(Math.min(L.zoom[1], 4))));
  // Point roughly at a subject most of the time, so most frames have one.
  if (r.next() < 0.8) {
    const [ox, oy] = subj.at(t);
    const d = distOf(cam, subj.depth);
    const aim = d === Infinity ? [ox, oy] : [(ox - cam.x) / d, (oy + (subj.bounds[1] + subj.bounds[3]) / 2 - cam.h) / d];
    cam.yaw = aim[0]! + r.range(-0.25, 0.25) / cam.zoom;
    cam.pitch = aim[1]! + r.range(-0.2, 0.2) / cam.zoom;
    cam.focus = r.next() < 0.7 && d !== Infinity ? d * r.range(0.85, 1.15) : r.range(L.focus[0], 400);
  } else {
    cam.yaw = r.range(L.yaw[0], L.yaw[1]);
    cam.pitch = r.range(L.pitch[0], L.pitch[1]);
    cam.focus = r.range(5, 600);
  }
  cam.roll = r.range(-0.04, 0.04);
  cam.ev = r.range(-0.8, 0.8);
  room.render(built, cam, t);
  const { photo } = room.capture(def, built, seed, -1, t);
  photo.id = `f${r.int(0, 1e9).toString(36)}`;
  photo.author = 'field camera';
  return photo;
}
