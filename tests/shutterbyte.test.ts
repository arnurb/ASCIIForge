import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CellBuffer,
  decodeColors,
  drawSnapshot,
  EloRatings,
  encodeColors,
  headless,
  isSnapshot,
  MemoryStore,
  newShapeCell,
  PairwiseModel,
  Random,
  rgb,
  sdBox,
  sdCapsule,
  shapeCell,
  takeSnapshot,
} from '../src';
import { Album } from '../examples/sketches/shutterbyte/album';
import { Darkroom, fieldPhoto } from '../examples/sketches/shutterbyte/darkroom';
import { makeShutterByte, PH } from '../examples/sketches/shutterbyte';
import { BASE_F, type Cam, distOf } from '../examples/sketches/shutterbyte/lens';
import { features, scoreShot } from '../examples/sketches/shutterbyte/metrics';
import { composePrint } from '../examples/sketches/shutterbyte/print';
import type { Built, SceneDef } from '../examples/sketches/shutterbyte/scene';
import { SCENES } from '../examples/sketches/shutterbyte/scenes';
import { BALLOON, practice, SCARECROW, WINDMILL } from '../examples/sketches/shutterbyte/scenes/practice';
import { LESSONS, type LessonState, lessonsDone, meterStops } from '../examples/sketches/shutterbyte/tutorial';
import { Taste } from '../examples/sketches/shutterbyte/taste';
import { asciiGlyphs } from '../examples/site/photos';

const W = 160;

describe('snapshots', () => {
  it('round-trip glyphs and colors as compact text', () => {
    const buf = new CellBuffer(40, 10);
    buf.clear(32, rgb(255, 255, 255), rgb(10, 20, 30));
    buf.text(2, 3, 'hello ~ /\\', rgb(200, 100, 50), rgb(0, 0, 0));
    for (let x = 0; x < 40; x++) buf.set(x, 8, '-', rgb(x * 6, 100, 200), rgb(8, x * 6, 8));
    const s = takeSnapshot(buf);
    expect(isSnapshot(s)).toBe(true);
    const back = new CellBuffer(40, 10);
    drawSnapshot(back, s);
    expect(back.toText()).toBe(buf.toText());
    // Colors survive within 5 bits per channel.
    for (let i = 0; i < buf.size; i++) {
      for (const sh of [24, 16, 8]) expect(Math.abs(((back.fg[i]! >>> sh) & 255) - ((buf.fg[i]! >>> sh) & 255))).toBeLessThanOrEqual(5);
    }
    // Runs of one color are short.
    expect(encodeColors(new Array(500).fill(rgb(1, 2, 3))).length).toBeLessThan(10);
    expect(() => decodeColors('zz', 1)).toThrow();
  });
});

describe('preference models', () => {
  it('Elo moves the winner up and the loser down', () => {
    const e = new EloRatings();
    e.update('a', 'b');
    expect(e.get('a')).toBeGreaterThan(1500);
    expect(e.get('b')).toBeLessThan(1500);
    expect(EloRatings.fromJSON(JSON.parse(JSON.stringify(e.toJSON()))).get('a')).toBeCloseTo(e.get('a'), 0);
  });

  it('the pairwise model learns a hidden taste and predicts it', () => {
    const r = new Random(4);
    const m = new PairwiseModel(4);
    const truth = [2, -1, 0, 0.5];
    const u = (f: number[]) => f.reduce((s, x, k) => s + x * truth[k]!, 0);
    for (let n = 0; n < 300; n++) {
      const a = [r.next(), r.next(), r.next(), r.next()];
      const b = [r.next(), r.next(), r.next(), r.next()];
      m.update(a, b, u(a) > u(b));
    }
    expect(m.weights[0]).toBeGreaterThan(Math.abs(m.weights[2]!));
    expect(m.weights[1]).toBeLessThan(0);
    expect(m.accuracy).toBeGreaterThan(0.75);
  });
});

describe('sdf strokes', () => {
  it('fills inside, strokes edges, lines thin parts', () => {
    const c = newShapeCell();
    const box = (x: number, y: number) => sdBox(x, y, 5, 5);
    expect(shapeCell(box, 0, 0, 1, 2, c).coverage).toBe(1);
    expect(shapeCell(box, 20, 0, 1, 2, c).coverage).toBe(0);
    shapeCell(box, 0, 5, 1, 2, c);
    expect(String.fromCodePoint(c.glyph)).toMatch(/[_-]/);
    shapeCell(box, 5, 0, 1, 2, c);
    expect(String.fromCodePoint(c.glyph)).toBe('|');
    const mast = (x: number, y: number) => sdCapsule(x, y, 0, -10, 0, 10, 0.1);
    shapeCell(mast, 0, 0, 1, 2, c);
    expect(String.fromCodePoint(c.glyph)).toBe('|');
  });
});

/** Point the camera so a subject sits on a thirds crossing at the size its brief asks for. */
function frameSubject(built: Built, def: SceneDef, task: number, t: number, third: [number, number], x: number, h = built.cam.h): Cam {
  const a = def.assignments[task]!;
  const th = built.subjects.find((s) => s.id === a.subject)!;
  const [ox, oy] = th.at(t);
  const [b0, b1, b2, b3] = th.bounds;
  const sky = th.depth === Infinity;
  const cam: Cam = { ...built.cam, x, h };
  const d = sky ? 1 : distOf(cam, th.depth);
  const ca = sky ? ox + (b0 + b2) / 2 : (ox + (b0 + b2) / 2 - x) / d;
  const cv = sky ? oy + (b1 + b3) / 2 : (oy + (b1 + b3) / 2 - cam.h) / d;
  // Zoom so the subject's box covers the middle of the asked fill (boxes overstate area, so aim a bit high).
  const want = Math.sqrt(a.fill[0] * a.fill[1]) * 1.6;
  const area = (((b2 - b0) / d) * ((b3 - b1) / d) * BASE_F * BASE_F) / 0.5 / (W * PH);
  cam.zoom = Math.min(built.limits.zoom[1], Math.max(1, Math.sqrt(want / Math.max(area, 1e-9))));
  const f = BASE_F * cam.zoom;
  cam.yaw = ca - ((third[0] - 0.5) * W * 0.5) / f;
  cam.pitch = cv + ((third[1] - 0.5) * PH) / f;
  cam.focus = sky ? built.limits.focus[1] : d;
  cam.roll = 0;
  return cam;
}

describe('shutterbyte scenes', () => {
  const room = new Darkroom(W, PH);

  for (const def of [...SCENES, practice]) {
    it(`${def.name} renders in ASCII with finite colors`, () => {
      const built = def.build(def.seed, W, PH);
      const f = room.render(built, built.cam, 30);
      for (let i = 0; i < f.size * 3; i++) expect(Number.isFinite(f.bg[i]!) && Number.isFinite(f.fg[i]!)).toBe(true);
      const buf = new CellBuffer(W, PH);
      room.develop(buf);
      const text = buf.toText();
      expect(asciiGlyphs(text.replace(/\n/g, ''))).toBe(text.replace(/\n/g, ''));
      // Something worth looking at: many different glyphs and colors.
      expect(new Set(text).size).toBeGreaterThan(12);
      expect(new Set(buf.bg).size).toBeGreaterThan(100);
      for (const a of def.assignments) expect(built.subjects.map((s) => s.id)).toContain(a.subject);
    });

    for (let task = 0; task < def.assignments.length; task++) {
      it(`${def.name}: "${def.assignments[task]!.title}" can earn a star, and a careless shot scores less`, () => {
        const built = def.build(def.seed, W, PH);
        const a = def.assignments[task]!;
        const th = built.subjects.find((s) => s.id === a.subject)!;
        // The best moment in the first minute.
        let t = 20;
        if (th.moment) {
          let best = -1;
          for (let tt = 5; tt < 80; tt += 0.25) {
            const m = th.moment(tt);
            if (m > best + 1e-6) {
              best = m;
              t = tt;
            }
          }
        }
        // For two-subject briefs, walk until the second lines up behind the first.
        const xs = [built.cam.x];
        for (const other of a.with ?? []) {
          const o = built.subjects.find((s) => s.id === other)!;
          if (th.depth !== Infinity && o.depth === Infinity) {
            const [ox] = o.at(t);
            const [sx] = th.at(t);
            const x = sx - ox * th.depth;
            if (x >= built.limits.x[0] && x <= built.limits.x[1]) xs.push(x);
          }
        }
        let best = 0;
        // Also try from higher up (over a crowd, up to a whale).
        const Hh = built.limits.h ?? [0.5, 12];
        const hs = [built.cam.h, Math.min(Hh[1], built.cam.h * 3 + 2)];
        for (const x of xs) {
          for (const h of hs)
          for (const third of [
            [1 / 3, 1 / 3],
            [2 / 3, 1 / 3],
            [1 / 3, 2 / 3],
            [2 / 3, 2 / 3],
          ] as [number, number][]) {
            const cam = frameSubject(built, def, task, t, third, x, h);
            const f = room.render(built, cam, t);
            const sc = scoreShot(f, built, a, t);
            if (process.env.GDEBUG && sc.total > best) console.log(def.id, task, sc.total, JSON.stringify(sc.parts), sc.notes[0]);
            best = Math.max(best, sc.total);
          }
        }
        expect(best, `${def.id} task ${task}`).toBeGreaterThanOrEqual(55);
        // Pointing away with the focus wrong does much worse.
        const away: Cam = { ...built.cam, yaw: built.limits.yaw[0], pitch: built.limits.pitch[0], focus: built.limits.focus[0], roll: 0.05, ev: 2.5 };
        const bad = scoreShot(room.render(built, away, t), built, a, t).total;
        expect(bad).toBeLessThan(best - 20);
      });
    }
  }

  it('moves in 3D: walking forward brings things nearer, rising looks down on them', () => {
    const built = practice.build(practice.seed, W, PH);
    const sc = built.subjects.find((s) => s.id === SCARECROW)!;
    const aim = (cam: Cam): Cam => {
      const [x, y] = sc.at(10);
      const d = distOf(cam, sc.depth);
      return { ...cam, yaw: (x - cam.x) / d, pitch: (y + 1.1 - cam.h) / d, roll: 0 };
    };
    const box = (cam: Cam) => room.render(built, aim(cam), 10).boxes.get(SCARECROW)!;
    const start = box(built.cam);
    const near = box({ ...built.cam, z: 12 });
    expect(near.x1 - near.x0).toBeGreaterThan((start.x1 - start.x0) * 2);
    // Walked past the fence: no fence in the frame.
    const past = room.render(built, { ...built.cam, z: 10, pitch: -0.2 }, 10);
    const behind = room.render(built, { ...built.cam, z: 0, pitch: -0.2 }, 10);
    // Things store their distance from the camera: the fence is exactly 9 m away at the start, and nowhere once passed.
    const rails = (f: typeof past, d: number) => Array.from(f.depth).filter((x) => x === Math.fround(d)).length;
    expect(rails(behind, 9)).toBeGreaterThan(50);
    expect(rails(past, -1)).toBe(0);
    expect(Math.min(...Array.from(past.depth))).toBeGreaterThan(0);
    // From 15 m up the camera looks down: aiming at the scarecrow tips the pitch down.
    expect(aim({ ...built.cam, h: 15 }).pitch).toBeLessThan(aim(built.cam).pitch - 0.3);
    expect(box({ ...built.cam, h: 15 }).x1).toBeGreaterThan(0);
  });

  it('field photos fill the taste test with a spread of scores', () => {
    const r = new Random(9);
    const scores = Array.from({ length: 10 }, () => fieldPhoto(room, SCENES, r).score);
    expect(Math.max(...scores) - Math.min(...scores)).toBeGreaterThan(15);
  });
});

describe('shutterbyte game', () => {
  it('takes a photo, keeps it in the album, and the album survives a reload', () => {
    const store = new MemoryStore();
    const { g, loop } = headless({ cols: W, rows: 64, splash: false }, makeShutterByte({ start: { scene: 0, task: 0 }, store }));
    loop.step(10);
    g.input.keyDown('Space');
    loop.step(1);
    g.input.keyUp('Space');
    loop.step(60);
    g.input.keyDown('Enter');
    loop.step(1);
    g.input.keyUp('Enter');
    loop.step(2);
    const album = new Album(store);
    expect(album.photos.length).toBe(1);
    const p = album.photos[0]!;
    expect(p.scene).toBe('glasswater');
    expect(isSnapshot(p.snap)).toBe(true);
    expect(JSON.stringify(p).length).toBeLessThan(40000);
    // The share print carries the photo and the wordmark.
    const print = composePrint(p.snap, { title: p.title, scene: 'Glasswater', score: p.score, parts: p.parts });
    expect(print.cols).toBe(W + 4);
    expect(print.toText()).toContain('SHUTTERBYTE');
  });

  it('the taste test learns and saves the eye', () => {
    const store = new MemoryStore();
    const taste = new Taste(store);
    const room = new Darkroom(W, PH);
    const r = new Random(3);
    const pool = Array.from({ length: 8 }, () => fieldPhoto(room, SCENES, r));
    for (let k = 0; k < 12; k++) {
      const pair = taste.pair(pool, r)!;
      const [a, b] = pair;
      // This player loves sharp focus.
      if ((a.parts.focus ?? 0) >= (b.parts.focus ?? 0)) taste.pick(a, b);
      else taste.pick(b, a);
    }
    const again = new Taste(store);
    expect(again.votes).toBe(12);
    expect(again.weights()[0]!.metric).toBe('focus');
    expect(features({ focus: 100 })[3]).toBe(1);
  });
});

describe('shutterbyte tutorial', () => {
  const room = new Darkroom(W, PH);
  const built = practice.build(practice.seed, W, PH);
  const at = (id: number, cam: Cam, t = 20): Cam => {
    const th = built.subjects.find((s) => s.id === id)!;
    const [x, y] = th.at(t);
    const d = distOf(cam, th.depth);
    const [, b1, , b3] = th.bounds;
    const top = id === BALLOON ? y : y + (b1 + b3) / 2;
    return { ...cam, yaw: (x - cam.x) / d, pitch: (top - cam.h) / d, roll: 0 };
  };
  const state = (cam: Cam, extra: Partial<LessonState> = {}): LessonState => {
    const f = room.render(built, cam, 20);
    return { cam, frame: f, built, steady: 0, meter: meterStops(f, built.key), ...extra };
  };
  const base = { ...built.cam };

  it('each lesson passes once the player does what it asks, and not before', () => {
    const [look, walk, rise, zoom, focus, expose, steady, shoot] = LESSONS;
    expect(look!.done(state({ ...base, yaw: -0.8 }))).toBe(false);
    expect(look!.done(state(at(BALLOON, base)))).toBe(true);
    expect(walk!.done(state(base))).toBe(false);
    expect(walk!.done(state({ ...base, z: 11 }))).toBe(true);
    expect(rise!.done(state(base))).toBe(false);
    expect(rise!.done(state({ ...base, h: 6.5 }))).toBe(true);
    expect(zoom!.done(state(at(WINDMILL, base)))).toBe(false);
    expect(zoom!.done(state({ ...at(WINDMILL, base), zoom: 3 }))).toBe(true);
    const sc = at(SCARECROW, { ...base, zoom: 1.6 });
    expect(focus!.done(state({ ...sc, focus: 400 }))).toBe(false);
    expect(focus!.done(state({ ...sc, focus: distOf(sc, 20) }))).toBe(true);
    expect(expose!.done(state({ ...base, ev: -2 }))).toBe(false);
    const evs = [-1, -0.5, 0, 0.5, 1].filter((ev) => expose!.done(state({ ...base, ev })));
    expect(evs.length).toBeGreaterThan(0);
    expect(steady!.done(state(base, { steady: 0.5 }))).toBe(false);
    expect(steady!.done(state(base, { steady: 2.1 }))).toBe(true);
    expect(shoot!.done(state(base))).toBe(false);
  });

  it('starts from the title menu and can be skipped lesson by lesson, saving progress', () => {
    const store = new MemoryStore();
    const { g, loop } = headless({ cols: W, rows: 64, splash: false }, makeShutterByte({ store }));
    loop.step(5);
    const press = (k: string, after = 3) => {
      g.input.keyDown(k);
      loop.step(1);
      g.input.keyUp(k);
      loop.step(after);
    };
    press('ArrowDown');
    press('Enter', 20);
    expect(g.buffer.toText()).toContain('LESSON 1/8');
    for (let k = 0; k < LESSONS.length; k++) press('Enter', 110);
    expect(lessonsDone(store)).toBe(LESSONS.length);
    expect(g.buffer.toText()).toContain('Where to?');
  });
});

describe('gallery backend', () => {
  const sql = readFileSync(resolve(__dirname, '../supabase/schema.sql'), 'utf8');
  const body = (fn: string) => sql.slice(sql.indexOf(`function public.${fn}(`), sql.indexOf('$$;', sql.indexOf(`function public.${fn}(`)));
  it('locks photo tables and rate-limits every public write', () => {
    for (const t of ['photos', 'photo_votes']) expect(sql).toMatch(new RegExp(`alter table public\\.${t}\\s+enable row level security`));
    for (const fn of ['submit_photo', 'vote_photos']) {
      expect(body(fn)).toMatch(/perform throttle_hit\('[a-z]+', \d+,/);
      expect(body(fn)).toMatch(/perform throttle_hit\('[a-z]+-all', \d+, interval '[^']+', true\)/);
    }
  });
  it('lists and votes on approved photos only, and keeps review to admins', () => {
    expect(body('gallery_photos')).toContain("status = 'approved'");
    expect(body('vote_photos')).toContain("status = 'approved'");
    expect(sql).toMatch(/status\s+text\s+not null default 'pending'/);
    for (const fn of ['admin_photos', 'admin_review_photo']) expect(body(fn)).toContain('if not is_admin()');
    expect(sql).toMatch(/revoke all on function public\.admin_photos\(text\) from public, anon/);
    expect(sql).toMatch(/revoke all on function public\.admin_review_photo\(uuid, text\) from public, anon/);
  });
});
