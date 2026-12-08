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
import { Album } from '../examples/sketches/glyphotype/album';
import { Darkroom, fieldPhoto } from '../examples/sketches/glyphotype/darkroom';
import { makeGlyphotype, PH } from '../examples/sketches/glyphotype';
import { BASE_F, type Cam } from '../examples/sketches/glyphotype/lens';
import { features, scoreShot } from '../examples/sketches/glyphotype/metrics';
import { composePrint } from '../examples/sketches/glyphotype/print';
import type { Built, SceneDef } from '../examples/sketches/glyphotype/scene';
import { SCENES } from '../examples/sketches/glyphotype/scenes';
import { Taste } from '../examples/sketches/glyphotype/taste';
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
function frameSubject(built: Built, def: SceneDef, task: number, t: number, third: [number, number], x: number): Cam {
  const a = def.assignments[task]!;
  const th = built.subjects.find((s) => s.id === a.subject)!;
  const [ox, oy] = th.at(t);
  const [b0, b1, b2, b3] = th.bounds;
  const sky = th.depth === Infinity;
  const d = sky ? 1 : th.depth;
  const cam: Cam = { ...built.cam, x };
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

describe('glyphotype scenes', () => {
  const room = new Darkroom(W, PH);

  for (const def of SCENES) {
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
        for (const x of xs) {
          for (const third of [
            [1 / 3, 1 / 3],
            [2 / 3, 1 / 3],
            [1 / 3, 2 / 3],
            [2 / 3, 2 / 3],
          ] as [number, number][]) {
            const cam = frameSubject(built, def, task, t, third, x);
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

  it('field photos fill the taste test with a spread of scores', () => {
    const r = new Random(9);
    const scores = Array.from({ length: 10 }, () => fieldPhoto(room, SCENES, r).score);
    expect(Math.max(...scores) - Math.min(...scores)).toBeGreaterThan(15);
  });
});

describe('glyphotype game', () => {
  it('takes a photo, keeps it in the album, and the album survives a reload', () => {
    const store = new MemoryStore();
    const { g, loop } = headless({ cols: W, rows: 64, splash: false }, makeGlyphotype({ start: { scene: 0, task: 0 }, store }));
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
    expect(print.toText()).toContain('GLYPHOTYPE');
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
