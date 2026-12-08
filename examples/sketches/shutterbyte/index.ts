import {
  CellBuffer,
  defaultTheme,
  dimBuffer,
  drawFrame,
  drawSnapshot,
  Menu,
  PauseMenu,
  platform,
  Random,
  renderImage,
  rgb,
  type Sketch,
  type SketchSetup,
  type Song,
  TextField,
  wrapText,
} from '../../../src';
import { config } from '../../site/config';
import { PhotoGallery, snapOf, voterId } from '../../site/photos';
import { Album, type Photo, Records } from './album';
import { Darkroom, fieldPhoto } from './darkroom';
import { type Cam, distOf, lensMm } from './lens';
import { type Score, stars } from './metrics';
import { composePrint } from './print';
import { type Built, METRIC_LABEL, METRICS, type SceneDef } from './scene';
import { SCENES } from './scenes';
import { practice } from './scenes/practice';
import { Taste } from './taste';
import { LESSONS, type LessonState, lessonsDone, meterStops, saveLessons } from './tutorial';

/**
 * ShutterByte: a photography game in generative ASCII landscapes. Move the
 * camera in 3D (walk, step sideways, rise like a crane), look around, zoom,
 * focus and expose, steady your breath and press the shutter; each photo is scored on plain photographic measures (framing,
 * thirds, horizon, focus, exposure, contrast, balance, depth, moment).
 * Photos stay in this browser, can be shared as a PNG with the ASCIIForge
 * mark, and can be sent to a reviewed shared gallery. A taste test asks which
 * of two photos you prefer and learns your eye from your picks.
 */

export const COLS = 160;
export const ROWS = 64;
/** The viewfinder: rows 0..PH-1, full width. */
export const PH = 54;

export interface ShutterByteOptions {
  /** Start in a mode (for screenshots and tests). */
  start?: { scene: number; task?: number; cam?: Partial<Cam>; t?: number; mode?: 'shoot' | 'taste' | 'album' | 'tutorial'; lesson?: number };
  /** Store for album, records and taste (tests pass a MemoryStore). */
  store?: platform.KeyValueStore;
}

export const shutterbyte: SketchSetup = makeShutterByte();

export function makeShutterByte(options: ShutterByteOptions = {}): SketchSetup {
  return (g) => setup(g, options);
}

const bar = (...s: string[]) => s.join(' ');
export const SONG: Song = {
  bpm: 66,
  stems: [
    { name: 'pad', wave: 'triangle', volume: 0.5, level: 0.5, pattern: bar('D3 - - - - - - - A2 - - - - - - -', 'B2 - - - - - - - G2 - - - - - - -') },
    { name: 'keys', wave: 'triangle', volume: 0.18, level: 0.45, envelope: 'pluck', pattern: bar('. . F#4 . A4 . . . E4 . . . C#5 . . .', '. . D4 . F#4 . B4 . . . G4 . D5 . . .') },
    { name: 'bell', wave: 'sine', volume: 0.2, level: 0, envelope: 'pluck', pattern: bar('A5 . . . . . . . E5 . . . . . . .', 'F#5 . . . . . . . D5 . . . . . . .') },
  ],
};

const C = {
  hud: rgb(214, 210, 198),
  hudBg: rgb(16, 15, 18),
  dim: rgb(120, 116, 126),
  gold: rgb(255, 204, 110),
  good: rgb(150, 230, 150),
  bad: rgb(255, 130, 110),
  frame: rgb(240, 236, 226),
  grid: rgb(255, 255, 255),
  accent: rgb(140, 210, 255),
};

type Mode = 'title' | 'scenes' | 'tasks' | 'shoot' | 'review' | 'album' | 'taste' | 'name';

const NAME_KEY = 'asciiforge.shutterbyte.name';
const GALLERY_URL = 'gallery.html';

function setup(g: Sketch, o: ShutterByteOptions): void {
  const W = g.cols;
  const H = g.rows;
  const store = o.store ?? platform.defaultStore();
  const album = new Album(store);
  const records = new Records(store);
  const taste = new Taste(store);
  const gallery = new PhotoGallery(config);
  const room = new Darkroom(W, PH);
  const rand = new Random(Date.now() % 100000);

  g.input.bind('aimL', ['ArrowLeft']);
  g.input.bind('aimR', ['ArrowRight']);
  g.input.bind('aimU', ['ArrowUp']);
  g.input.bind('aimD', ['ArrowDown']);
  g.input.bind('walkL', ['KeyA']);
  g.input.bind('walkR', ['KeyD']);
  g.input.bind('walkF', ['KeyW']);
  g.input.bind('walkB', ['KeyS']);
  g.input.bind('rise', ['KeyE', 'PageUp']);
  g.input.bind('sink', ['KeyQ', 'PageDown']);
  g.input.bind('zoomIn', ['Equal', 'NumpadAdd']);
  g.input.bind('zoomOut', ['Minus', 'NumpadSubtract']);
  g.input.bind('focusNear', ['BracketLeft']);
  g.input.bind('focusFar', ['BracketRight']);
  g.input.bind('help', ['KeyH']);
  g.input.bind('autofocus', ['KeyF']);
  g.input.bind('evDown', ['KeyZ']);
  g.input.bind('evUp', ['KeyX']);
  g.input.bind('steady', ['ShiftLeft', 'ShiftRight']);
  g.input.bind('shutter', ['Space']);
  g.input.bind('grid', ['KeyG']);
  g.input.bind('task', ['Tab']);
  g.input.bind('mute', ['KeyM']);
  g.input.bind('pause', ['Escape']);
  g.input.bind('enter', ['Enter', 'NumpadEnter']);
  g.input.bind('back', ['Backspace', 'Escape']);
  g.input.bind('share', ['KeyS']);
  g.input.bind('upload', ['KeyU']);
  g.input.bind('del', ['Delete', 'KeyX']);
  g.input.bind('left', ['ArrowLeft', 'KeyA']);
  g.input.bind('right', ['ArrowRight', 'KeyD']);
  g.input.bind('skip', ['ArrowDown', 'KeyS']);

  const theme = { ...defaultTheme, accent: C.gold, hoverBg: rgb(60, 48, 30), border: rgb(160, 140, 110) };
  const pause = new PauseMenu({
    credits: g.credits,
    cols: W,
    rows: H,
    theme,
    titleLabel: 'Title screen',
    extra: [
      { label: 'Scenes', action: 'scenes' },
      { label: 'Tutorial', action: 'tutorial' },
      { label: 'Album', action: 'album' },
      { label: 'Which photo? (taste test)', action: 'taste' },
      { label: 'Shared gallery (web page)', action: 'gallery' },
    ],
  });

  // ---- scene state
  let sceneIx = o.start?.scene ?? 0;
  let def: SceneDef = o.start?.mode === 'tutorial' ? practice : SCENES[sceneIx]!;
  let seed = def.seed;
  let built: Built = def.build(seed, W, PH);
  let task = o.start?.task ?? 0;
  let cam: Cam = { ...built.cam, ...o.start?.cam };
  let t = o.start?.t ?? 12;
  let mode: Mode = o.start?.mode === 'tutorial' ? 'shoot' : (o.start?.mode ?? (o.start ? 'shoot' : 'title'));
  /** Tutorial lesson in progress, or -1 outside the tutorial. */
  let lesson = o.start?.mode === 'tutorial' ? (o.start.lesson ?? 0) : -1;
  let lessonPassed = 0;
  let lessonShot: Score | undefined;
  let steadyTime = 0;
  let help = false;
  let modeTime = 0;
  let grid = true;
  let breath = 1;
  let sway = 1;
  let shaking = false;
  let message = '';
  let messageTime = 0;
  const say = (m: string) => {
    message = m;
    messageTime = 3.5;
  };

  /** The camera as it really points this instant: hand shake added. */
  const handheld = (): Cam => {
    const k = sway;
    return {
      ...cam,
      roll: k * (Math.sin(t * 0.83) * 0.03 + Math.sin(t * 2.1 + 1) * 0.011),
      yaw: cam.yaw + k * (Math.sin(t * 1.31) * 0.0022 + Math.sin(t * 3.7) * 0.0008),
      pitch: cam.pitch + k * Math.sin(t * 1.07 + 2) * 0.0016,
    };
  };

  const load = (ix: number, s?: number) => {
    lesson = -1;
    sceneIx = ix;
    loadDef(SCENES[ix]!, s);
  };
  const loadDef = (d: SceneDef, s?: number) => {
    def = d;
    seed = s ?? def.seed;
    built = def.build(seed, W, PH);
    cam = { ...built.cam };
    t = 12;
  };

  // ---- tutorial
  const startLesson = (k: number) => {
    lesson = k;
    lessonPassed = 0;
    lessonShot = undefined;
    steadyTime = 0;
    const l = LESSONS[k];
    if (l?.setup) Object.assign(cam, l.setup);
  };
  const startTutorial = (k = 0) => {
    loadDef(practice);
    task = 0;
    grid = k >= LESSONS.length - 1;
    startLesson(Math.min(k, LESSONS.length - 1));
    goto('shoot');
  };
  const leaveTutorial = () => {
    lesson = -1;
    load(Math.min(sceneIx, SCENES.length - 1));
    goto('scenes');
  };
  if (lesson >= 0) startLesson(lesson);

  // ---- review
  let shot: { photo: Photo; score: Score; best: boolean; kept: boolean } | undefined;
  const photoBuf = new CellBuffer(W, PH);

  // ---- album
  let albumIx = 0;
  let confirmDelete = false;

  // ---- taste
  let pool: Photo[] = [];
  let pair: [Photo, Photo] | undefined;
  let lastPick: { side: 0 | 1; p: number; time: number; scores: [number, number] } | undefined;
  const thumbs: [CellBuffer, CellBuffer] = [new CellBuffer(79, 27), new CellBuffer(79, 27)];
  let galleryPool: Photo[] = [];
  let galleryLoaded = false;

  // ---- menus
  const titleMenu = new Menu<string>({
    x: 0,
    y: 0,
    w: 46,
    theme,
    items: [
      { label: 'Go shooting', action: 'scenes' },
      { label: 'Tutorial: learn the camera', action: 'tutorial', hint: () => (lessonsDone(store) >= LESSONS.length ? 'done' : lessonsDone(store) ? `${lessonsDone(store)}/${LESSONS.length}` : 'start here') },
      { label: 'Album', action: 'album', hint: () => `${album.photos.length}` },
      { label: 'Which photo? (taste test)', action: 'taste' },
      { label: 'Shared gallery (web page)', action: 'gallery' },
    ],
  }).centerOn(W / 2, 39);

  const sceneMenu = () =>
    new Menu<number>({
      x: 0,
      y: 0,
      w: 60,
      title: 'Where to?',
      theme,
      items: SCENES.map((s, i) => ({
        label: `${s.name}  -  ${s.mood}`,
        action: i,
        hint: () => s.assignments.map((_, k) => '*'.repeat(stars(records.get(s.id, k))).padEnd(3, '.')).join(' '),
      })),
    }).centerOn(W / 2, 34);
  let scenes = sceneMenu();

  const taskMenu = () =>
    new Menu<number>({
      x: 0,
      y: 0,
      w: 64,
      title: `${def.name}: pick a brief`,
      theme,
      items: [
        ...def.assignments.map((a, k) => ({
          label: a.title,
          action: k,
          hint: () => {
            const b = records.get(def.id, k);
            return b ? `best ${b} ${'*'.repeat(stars(b)).padEnd(3, '.')}` : 'not shot yet';
          },
        })),
        { label: 'Free shoot (anything you like)', action: -1 },
        { label: 'New variation of this place', action: -2, hint: 'random seed' },
        { label: 'Back', action: -3 },
      ],
    }).centerOn(W / 2, 34);
  let tasks = taskMenu();

  const nameField = new TextField({ x: W / 2 - 15, y: 30, w: 30, maxLength: 24, placeholder: 'your name (optional)', theme, value: store.getItem(NAME_KEY) ?? '' });

  const openGallery = () => {
    if (typeof location !== 'undefined') location.href = new URL(GALLERY_URL, location.href).href;
  };

  const goto = (m: Mode) => {
    mode = m;
    modeTime = 0;
    confirmDelete = false;
    if (m === 'album') {
      albumIx = Math.min(albumIx, Math.max(0, album.photos.length - 1));
      void refreshStatus();
    }
    if (m === 'taste') startTaste();
    if (m === 'scenes') scenes = sceneMenu();
    if (m === 'tasks') tasks = taskMenu();
    g.music.setLevel('bell', m === 'review' ? 1 : 0, 0.6);
  };

  // ---- gallery status for photos this browser sent
  const refreshStatus = async () => {
    const sent = album.photos.filter((p) => p.remote);
    if (!gallery.enabled || sent.length === 0) return;
    try {
      const rows = await gallery.status(sent.map((p) => p.remote!.id));
      for (const r of rows) {
        const p = sent.find((x) => x.remote!.id === r.id);
        if (p && (r.status === 'pending' || r.status === 'approved' || r.status === 'rejected')) p.remote!.status = r.status;
      }
      album.touch();
    } catch {
      /* offline: keep old states */
    }
  };

  const upload = async (p: Photo, name: string) => {
    if (!gallery.enabled) return say('The shared gallery is not set up on this build.');
    if (p.remote) return say('Already sent to the gallery.');
    say('Sending...');
    try {
      const id = await gallery.submit({ author: name, scene: p.scene, title: p.title, score: p.score, parts: p.parts as Record<string, number>, snap: p.snap });
      p.remote = { id, status: 'pending' };
      p.author = name;
      album.touch();
      say('Sent. It appears in the gallery once it is reviewed.');
    } catch (e) {
      say(`Could not send: ${(e as Error).message}`.slice(0, 120));
    }
  };

  const share = async (p: Photo) => {
    if (typeof document === 'undefined') return;
    const def2 = SCENES.find((s) => s.id === p.scene);
    const print = composePrint(p.snap, { title: p.title, scene: def2?.name ?? p.scene, score: p.score, parts: p.parts, author: p.author });
    try {
      const blob = await platform.canvasToBlob(renderImage(print, { fontSize: 14, clearColor: rgb(11, 13, 16) }));
      const how = await platform.shareFile(blob, `shutterbyte-${p.scene}-${p.score}.png`, `${p.title}: ${p.score} points in ShutterByte, made with ASCIIForge`);
      say(how === 'shared' ? 'Shared.' : how === 'downloaded' ? 'Saved the image to your downloads.' : 'Share cancelled.');
    } catch (e) {
      say(`Could not make the image: ${(e as Error).message}`);
    }
  };

  // ---- taste test
  function startTaste() {
    pool = [...album.photos, ...galleryPool];
    // Pad with field photos so there is always something to choose between.
    const field = Math.max(6, 14 - pool.length);
    for (let k = 0; k < field; k++) pool.push(fieldPhoto(room, SCENES, rand));
    pair = taste.pair(pool, rand);
    lastPick = undefined;
    if (pair) drawThumbs();
    if (gallery.enabled && !galleryLoaded) {
      galleryLoaded = true;
      gallery
        .list('rating', 48)
        .then((rows) => {
          galleryPool = rows.map((r) => ({
            id: r.id,
            scene: r.scene,
            seed: 0,
            task: -1,
            title: r.title,
            t: 0,
            cam: built.cam,
            score: r.score,
            parts: r.parts,
            taken: Date.parse(r.created_at),
            snap: snapOf(r),
            remote: { id: r.id, status: 'approved' },
            author: r.author,
          }));
          pool.push(...galleryPool);
        })
        .catch(() => undefined);
    }
  }

  function drawThumbs() {
    if (!pair) return;
    const full = new CellBuffer(W, PH);
    pair.forEach((p, k) => {
      full.clear();
      try {
        drawSnapshot(full, p.snap);
      } catch {
        /* corrupt: leave blank */
      }
      shrink(full, thumbs[k]!);
    });
  }

  const vote = (side: 0 | 1) => {
    if (!pair) return;
    const win = pair[side];
    const lose = pair[1 - side]!;
    const p = taste.pick(win, lose);
    if (win.remote?.status === 'approved' && lose.remote?.status === 'approved' && gallery.enabled && win.remote.id && lose.remote.id && win.author !== undefined && galleryPool.includes(win) && galleryPool.includes(lose)) {
      void gallery.vote(win.remote.id, lose.remote.id, voterId(store)).catch(() => undefined);
    }
    lastPick = { side, p, time: 0, scores: [pair[0].score, pair[1].score] };
    g.beep({ freq: 660, to: 880, duration: 0.08, volume: 0.15, wave: 'triangle' });
  };

  const nextPair = () => {
    const before = pair ? ([pair[0].id, pair[1].id] as [string, string]) : undefined;
    // Keep the pool fresh with a new field photo now and then.
    if (rand.next() < 0.35) pool.push(fieldPhoto(room, SCENES, rand));
    pair = taste.pair(pool, rand, before);
    lastPick = undefined;
    drawThumbs();
  };

  // ---- shutter
  const takeShot = () => {
    const shotCam = handheld();
    room.render(built, shotCam, t);
    const { photo, score } = room.capture(def, built, seed, task, t);
    const best = lesson >= 0 ? false : records.offer(def.id, task, score.total);
    if (lesson >= 0) lessonShot = score;
    shot = { photo, score, best, kept: false };
    photoBuf.clear();
    drawSnapshot(photoBuf, photo.snap);
    g.beep({ freq: 1800, to: 900, duration: 0.05, volume: 0.25, wave: 'noise' });
    g.beep({ freq: 300, to: 200, duration: 0.06, volume: 0.15, wave: 'square' });
    goto('review');
  };

  const keep = () => {
    if (!shot || shot.kept) return true;
    if (!album.add(shot.photo)) {
      say(album.error);
      return false;
    }
    shot.kept = true;
    albumIx = 0;
    return true;
  };

  if (mode === 'taste') startTaste();
  g.music.play(SONG);

  // ===========================================================================
  g.update = (dt) => {
    modeTime += dt;
    messageTime = Math.max(0, messageTime - dt);
    if (g.pressed('mute')) g.sound.muted = !g.sound.muted;
    if (mode === 'title' || mode === 'scenes' || mode === 'tasks' || mode === 'shoot') t += dt;

    if (pause.open) {
      const a = pause.update(g);
      if (a === 'restart') {
        cam = { ...built.cam };
        if (lesson >= 0) startLesson(lesson);
      } else if (a === 'title') {
        if (lesson >= 0) leaveTutorial();
        goto('title');
      } else if (a === 'scenes') {
        if (lesson >= 0) leaveTutorial();
        goto('scenes');
      } else if (a === 'tutorial') startTutorial(lessonsDone(store) >= LESSONS.length ? 0 : lessonsDone(store));
      else if (a === 'album') goto('album');
      else if (a === 'taste') goto('taste');
      else if (a === 'gallery') openGallery();
      return;
    }

    switch (mode) {
      case 'title': {
        // A slow drift across the first scene behind the menu.
        cam.yaw = Math.sin(t * 0.05) * 0.35;
        const a = titleMenu.update(g);
        if (a === 'scenes') {
          if (!lessonsDone(store)) say('New to the camera? The tutorial teaches it in a few minutes.');
          goto('scenes');
        } else if (a === 'tutorial') startTutorial(lessonsDone(store) >= LESSONS.length ? 0 : lessonsDone(store));
        else if (a === 'album') goto('album');
        else if (a === 'taste') goto('taste');
        else if (a === 'gallery') openGallery();
        return;
      }
      case 'scenes': {
        const pick = scenes.update(g);
        if (pick !== undefined) {
          if (pick !== sceneIx) load(pick);
          goto('tasks');
        } else if (g.pressed('back')) goto('title');
        if (scenes.index !== sceneIx && scenes.index >= 0 && scenes.index < SCENES.length) load(scenes.index);
        return;
      }
      case 'tasks': {
        const pick = tasks.update(g);
        if (pick === -3 || (pick === undefined && g.pressed('back'))) return goto('scenes');
        if (pick === -2) {
          load(sceneIx, rand.int(1, 99999));
          say(`New variation: seed ${seed}. Briefs still score here, but records are for the original.`);
          task = -1;
          return goto('shoot');
        }
        if (pick !== undefined) {
          task = pick;
          if (seed !== def.seed) load(sceneIx);
          goto('shoot');
        }
        return;
      }
      case 'shoot':
        return updateShoot(dt);
      case 'review': {
        if (modeTime < 0.6) return;
        if (g.pressed('enter')) {
          if (keep()) {
            say('Kept in your album.');
            goto('shoot');
          }
        } else if (g.pressed('back') || g.pressed('del')) goto('shoot');
        else if (g.pressed('share') && shot) {
          keep();
          void share(shot.photo);
        }
        return;
      }
      case 'album': {
        const n = album.photos.length;
        if (g.pressed('pause')) return goto('title');
        if (n === 0) {
          if (g.pressed('enter')) goto('scenes');
          return;
        }
        if (g.pressed('left')) {
          albumIx = (albumIx + n - 1) % n;
          confirmDelete = false;
        }
        if (g.pressed('right')) {
          albumIx = (albumIx + 1) % n;
          confirmDelete = false;
        }
        const p = album.photos[albumIx]!;
        if (g.pressed('share')) void share(p);
        if (g.pressed('upload')) {
          if (p.remote) say(`Already sent: ${p.remote.status}.`);
          else if (!gallery.enabled) say('The shared gallery is not set up on this build.');
          else goto('name');
        }
        if (g.pressed('del')) {
          if (confirmDelete) {
            album.remove(p.id);
            albumIx = Math.min(albumIx, Math.max(0, album.photos.length - 1));
            confirmDelete = false;
            say('Deleted.');
          } else {
            confirmDelete = true;
            say('Press Delete again to delete this photo.');
          }
        }
        return;
      }
      case 'name': {
        const r = nameField.update(g, dt);
        if (r === 'cancel') return goto('album');
        if (r === 'submit') {
          const name = nameField.value.trim();
          try {
            store.setItem(NAME_KEY, name);
          } catch {
            /* fine */
          }
          const p = album.photos[albumIx];
          goto('album');
          if (p) void upload(p, name);
        }
        return;
      }
      case 'taste': {
        if (g.pressed('pause')) return goto('title');
        if (lastPick) {
          lastPick.time += dt;
          if (lastPick.time > 1.6 || (lastPick.time > 0.3 && g.input.anyPressed())) nextPair();
          return;
        }
        if (!pair) return;
        if (g.pressed('left')) vote(0);
        else if (g.pressed('right')) vote(1);
        else if (g.pressed('skip')) nextPair();
        else if (g.pointer.pressed && g.pointer.y < 30) vote(g.pointer.x < W / 2 ? 0 : 1);
        return;
      }
    }
  };

  function updateLesson(dt: number) {
    const l = LESSONS[lesson];
    if (!l) return;
    if (lessonPassed > 0) {
      lessonPassed += dt;
      if (lessonPassed > 1.6) {
        saveLessons(store, lesson + 1);
        if (lesson + 1 >= LESSONS.length) {
          say('Tutorial done. Pick a place and a brief: everything you learned scores points now.');
          leaveTutorial();
        } else startLesson(lesson + 1);
      }
      return;
    }
    if (g.pressed('enter')) {
      lessonPassed = 1.6;
      return;
    }
    const s: LessonState = {
      cam,
      frame: room.frame,
      built,
      steady: steadyTime,
      // The frame on hand may predate an exposure change this step: shift by the difference.
      meter: meterStops(room.frame, built.key) + (cam.ev - (room.frame.cam?.ev ?? cam.ev)),
      shot: lessonShot,
    };
    if (l.done(s)) {
      lessonPassed = 0.001;
      g.beep({ freq: 880, to: 1320, duration: 0.12, volume: 0.18, wave: 'triangle' });
    }
  }

  function updateShoot(dt: number) {
    if (g.pressed('pause')) return pause.show();
    const L = built.limits;
    const z = cam.zoom;
    cam.yaw = clamp(cam.yaw + g.input.axis('aimL', 'aimR') * dt * (0.6 / z), L.yaw[0], L.yaw[1]);
    cam.pitch = clamp(cam.pitch + g.input.axis('aimD', 'aimU') * dt * (0.4 / z), L.pitch[0], L.pitch[1]);
    // Drag with the mouse to aim.
    if (g.pointer.down && Number.isFinite(g.pointer.x)) {
      if (dragFrom) {
        cam.yaw = clamp(cam.yaw - ((g.pointer.x - dragFrom[0]) * 0.5) / (64 * z), L.yaw[0], L.yaw[1]);
        cam.pitch = clamp(cam.pitch + (g.pointer.y - dragFrom[1]) / (64 * z), L.pitch[0], L.pitch[1]);
      }
      dragFrom = [g.pointer.x, g.pointer.y];
    } else dragFrom = undefined;
    // Walk in the direction the camera faces; E and Q lift and lower it.
    const speed = (L.speed ?? 6) * dt;
    const fwd = g.input.axis('walkB', 'walkF') * speed;
    const side = g.input.axis('walkL', 'walkR') * speed;
    const cy = Math.cos(cam.yaw);
    const sy = Math.sin(cam.yaw);
    const Z = L.z ?? [-10, 30];
    const Hh = L.h ?? [0.5, 12];
    cam.x = clamp(cam.x + side * cy + fwd * sy, L.x[0], L.x[1]);
    cam.z = clamp((cam.z ?? 0) + fwd * cy - side * sy, Z[0], Z[1]);
    cam.h = clamp(cam.h + g.input.axis('sink', 'rise') * dt * (L.speed ?? 6) * 0.6, Hh[0], Hh[1]);
    if (g.pressed('help')) help = !help;
    const wheel = g.pointer.wheel;
    cam.zoom = clamp(cam.zoom * Math.exp(g.input.axis('zoomOut', 'zoomIn') * dt * 1.1 - wheel * 0.0015), L.zoom[0], L.zoom[1]);
    cam.focus = clamp(cam.focus * Math.exp(g.input.axis('focusNear', 'focusFar') * dt * 1.4), L.focus[0], L.focus[1]);
    cam.ev = clamp(cam.ev + g.input.axis('evDown', 'evUp') * dt * 1.5, -3, 3);
    if (g.pressed('autofocus')) {
      const f = room.frame;
      const mid = Math.floor(PH / 2) * W + Math.floor(W / 2);
      // Nearest thing in a small patch around the centre.
      let d = Infinity;
      for (let y = -2; y <= 2; y++) for (let x = -4; x <= 4; x++) d = Math.min(d, f.depth[mid + y * W + x] ?? Infinity);
      cam.focus = clamp(d === Infinity ? L.focus[1] : d, L.focus[0], L.focus[1]);
      g.beep({ freq: 1400, duration: 0.03, volume: 0.1, wave: 'square' });
      g.beep({ freq: 1400, duration: 0.03, volume: 0.1, wave: 'square' });
    }
    // Breath: Shift steadies the camera until you run out of air.
    const holding = g.down('steady') && !shaking;
    if (holding) breath = Math.max(0, breath - dt / 4.5);
    else breath = Math.min(1, breath + dt / 3);
    if (breath <= 0) shaking = true;
    if (shaking && !g.down('steady') && breath > 0.35) shaking = false;
    const target = shaking ? 1.8 : holding ? 0.1 : 1;
    sway += (target - sway) * Math.min(1, dt * 3);
    if (g.pressed('grid')) grid = !grid;
    if (g.pressed('task')) {
      task = task + 1 >= def.assignments.length ? -1 : task + 1;
      say(task >= 0 ? `Brief: ${def.assignments[task]!.title}` : 'Free shoot');
    }
    steadyTime = holding && sway < 0.35 ? steadyTime + dt : 0;
    if (lesson >= 0) updateLesson(dt);
    if (g.pressed('shutter')) takeShot();
  }
  let dragFrom: [number, number] | undefined;

  // ===========================================================================
  const hud = (y: number, h = 1) => g.rect(0, y, W, h, ' ', C.hud, C.hudBg);
  const center = (y: number, text: string, fg = C.hud, bg?: number) => g.text(Math.floor((W - text.length) / 2), y, text, fg, bg);

  g.draw = () => {
    g.clear(' ', C.hud, C.hudBg);
    switch (mode) {
      case 'title':
      case 'scenes':
      case 'tasks': {
        room.render(built, handheld(), t);
        room.develop(g.buffer);
        dimBuffer(g.buffer, mode === 'title' ? 0.75 : 0.55, 0, 0, W, PH);
        const title = 'SHUTTERBYTE';
        const bw = title.length * 4 - 1;
        g.banner(Math.floor((W - bw) / 2), 6, title, C.gold);
        center(12, 'a photography game in generative ASCII worlds', C.hud);
        hud(PH, H - PH);
        if (mode === 'title') {
          titleMenu.draw(g.buffer);
          center(PH + 2, 'move the camera in 3D, zoom, focus and expose; hold your breath; press the shutter', C.dim);
          center(PH + 4, 'photos are scored on framing, thirds, horizon, focus, exposure, contrast, balance, depth and the moment', C.dim);
          center(PH + 6, 'inspired by the research game Panorama (Escoffery, Swanson, Jhala)', C.dim);
        } else if (mode === 'scenes') {
          scenes.draw(g.buffer);
          center(PH + 3, 'each place is generated from a seed: every view, every time of day, all made of characters', C.dim);
        } else {
          tasks.draw(g.buffer);
          const a = def.assignments[tasks.index];
          if (a) center(PH + 3, a.brief, C.hud);
        }
        break;
      }
      case 'shoot':
        drawShoot();
        break;
      case 'review':
        drawReview();
        break;
      case 'album':
      case 'name':
        drawAlbum();
        break;
      case 'taste':
        drawTaste();
        break;
    }
    if (messageTime > 0) {
      const m = message.slice(0, W - 4);
      g.rect(0, PH - 2, W, 1, ' ', C.hud, rgb(30, 26, 20));
      center(PH - 2, m, C.gold, rgb(30, 26, 20));
    }
    pause.draw(g.buffer);
  };

  function drawShoot() {
    room.render(built, handheld(), t);
    room.develop(g.buffer);
    const f = room.frame;
    // Viewfinder: thirds grid, corner brackets, focus point.
    if (grid) {
      for (const k of [1, 2]) {
        const x = Math.round((W * k) / 3);
        const y = Math.round((PH * k) / 3);
        for (let yy = 0; yy < PH; yy += 2) g.char(x, yy, ':', mixCell(x, yy));
        for (let xx = 0; xx < W; xx += 2) g.char(xx, y, '.', mixCell(xx, y));
      }
    }
    const br = (x: number, y: number, a: string, b: string, c: string) => {
      g.text(x, y, a, C.frame);
      g.char(x, y + (y === 0 ? 1 : -1), b, C.frame);
      void c;
    };
    br(1, 0, '+--', '|', '');
    br(W - 4, 0, '--+', ' ', '');
    g.char(W - 2, 1, '|', C.frame);
    g.text(1, PH - 1, '+--', C.frame);
    g.char(1, PH - 2, '|', C.frame);
    g.text(W - 4, PH - 1, '--+', C.frame);
    g.char(W - 2, PH - 2, '|', C.frame);
    const cx = Math.floor(W / 2);
    const cy = Math.floor(PH / 2);
    g.text(cx - 3, cy, '[ ', C.frame);
    g.text(cx + 2, cy, ' ]', C.frame);

    hud(PH, H - PH);
    const a = task >= 0 ? def.assignments[task] : undefined;
    g.text(1, PH, `${def.name.toUpperCase()}`, C.gold, C.hudBg);
    g.text(2 + def.name.length, PH, ` ${def.mood}${seed !== def.seed ? `  (variation ${seed})` : ''}`, C.dim, C.hudBg);
    const brief = a ? `brief: ${a.title} - ${a.brief}` : 'free shoot: frame anything you like';
    g.text(1, PH + 1, brief.slice(0, W - 2), C.hud, C.hudBg);
    const best = records.get(def.id, task);
    const rec = `best ${best} ${'*'.repeat(stars(best)).padEnd(3, '.')}`;
    g.text(W - 1 - rec.length, PH, rec, C.gold, C.hudBg);

    // Camera readouts.
    const c = handheld();
    const deg = (c.roll * 180) / Math.PI;
    const subjDepth = a ? built.subjects.find((s) => s.id === a.subject)?.depth : undefined;
    const subjD = subjDepth === undefined ? undefined : distOf(cam, subjDepth);
    const centreD = f.depth[cy * W + cx] ?? Infinity;
    const readouts = [
      `lens ${lensMm(cam.zoom)}mm`,
      `focus ${fmtDist(cam.focus, built.unit)}`,
      `centre ${fmtDist(centreD, built.unit)}`,
      `exposure ${cam.ev >= 0 ? '+' : ''}${cam.ev.toFixed(1)} EV`,
      `position ${fmtPos(cam.x, built.unit)} ${fmtPos(cam.z ?? 0, built.unit)}  height ${fmtDist(cam.h, built.unit)}`,
    ];
    g.text(1, PH + 3, readouts.join('   '), C.accent, C.hudBg);
    // Level bubble: the roll right now.
    const lx = W - 34;
    g.text(lx, PH + 3, 'level', C.dim, C.hudBg);
    const bubble = clamp(Math.round(deg * 3), -9, 9);
    g.text(lx + 6, PH + 3, `[${' '.repeat(9)}|${' '.repeat(9)}]`, C.dim, C.hudBg);
    g.char(lx + 16 + bubble, PH + 3, 'o', Math.abs(deg) < 0.7 ? C.good : Math.abs(deg) < 2 ? C.gold : C.bad, C.hudBg);
    g.text(lx + 28, PH + 3, `${deg >= 0 ? '+' : ''}${deg.toFixed(1)}`, C.dim, C.hudBg);
    // Breath meter.
    g.text(lx, PH + 4, 'breath', C.dim, C.hudBg);
    const bw = 19;
    const fill = Math.round(breath * bw);
    g.text(lx + 7, PH + 4, `[${'='.repeat(fill)}${' '.repeat(bw - fill)}]`, shaking ? C.bad : sway < 0.3 ? C.good : C.dim, C.hudBg);
    if (subjD !== undefined) {
      const sharp = Math.abs(1 / (subjD === Infinity ? 1e9 : subjD) - 1 / cam.focus) * 12 * cam.zoom * cam.zoom < 1;
      g.text(1, PH + 4, `subject ${fmtDist(subjD, built.unit)}  ${sharp ? 'in focus' : 'soft'}`, sharp ? C.good : C.dim, C.hudBg);
    }
    // Exposure meter: how far the picture is from a good brightness.
    const m = meterStops(f, built.key);
    const mx = W - 34;
    const mk = clamp(Math.round(m * 4), -9, 9);
    g.text(mx, PH + 5, 'meter', C.dim, C.hudBg);
    g.text(mx + 6, PH + 5, `[${'-'.repeat(9)}+${'-'.repeat(9)}]`, C.dim, C.hudBg);
    const okM = Math.abs(m) < 0.35;
    g.char(mx + 16 + mk, PH + 5, '^', okM ? C.good : Math.abs(m) < 0.8 ? C.gold : C.bad, C.hudBg);
    g.text(mx + 28, PH + 5, okM ? 'OK' : m < 0 ? 'dark' : 'bright', okM ? C.good : C.dim, C.hudBg);

    if (lesson >= 0) {
      drawLesson();
      const learned = LESSONS.slice(0, lesson + 1).map((l) => l.keys).join('   ');
      g.text(1, H - 2, learned.slice(0, W - 2), C.dim, C.hudBg);
      g.text(1, H - 1, '[Enter] skip this lesson   [H] all controls   [Esc] menu', C.dim, C.hudBg);
    } else {
      g.text(1, H - 2, '[arrows/drag] look  [W A S D] walk  [E/Q] up/down  [wheel +/-] zoom  [F] focus  [Z/X] exposure', C.dim, C.hudBg);
      g.text(1, H - 1, '[Shift] hold breath  [Space] shutter  [G] grid  [Tab] brief  [H] all controls  [Esc] menu', C.dim, C.hudBg);
    }
    if (help) drawHelp();
  }

  function drawLesson() {
    const l = LESSONS[lesson];
    if (!l) return;
    const w = 78;
    const x = 4;
    const y = 2;
    const h = 7 + l.text.length;
    dimBuffer(g.buffer, 0.3, x, y, w, h);
    drawFrame(g.buffer, x, y, w, h, { fg: theme.border });
    g.text(x + 2, y + 1, `LESSON ${lesson + 1}/${LESSONS.length}`, C.dim);
    g.text(x + 16, y + 1, l.title.toUpperCase(), C.gold);
    l.text.forEach((line, k) => g.text(x + 2, y + 3 + k, line.slice(0, w - 4), C.hud));
    g.text(x + 2, y + 4 + l.text.length, l.keys, C.accent);
    if (lessonPassed > 0) g.text(x + w - 10, y + 1, 'done!', C.good);
    const dots = LESSONS.map((_, k) => (k < lesson || (k === lesson && lessonPassed > 0) ? '#' : k === lesson ? 'o' : '.')).join(' ');
    g.text(x + w - 3 - dots.length, y + h - 2, dots, C.dim);
  }

  function drawHelp() {
    const rows: [string, string][] = [
      ['look', 'arrow keys, or drag with the mouse'],
      ['walk', 'W forward, S back, A and D sideways'],
      ['up / down', 'E rises, Q sinks (also Page Up / Page Down)'],
      ['zoom', 'mouse wheel, or + and -'],
      ['focus', 'F focuses on what is in the [ ]; [ and ] by hand'],
      ['exposure', 'Z darker, X brighter: watch the meter'],
      ['steady', 'hold Shift to hold your breath'],
      ['shoot', 'Space takes the photo'],
      ['grid', 'G shows the thirds lines'],
      ['brief', 'Tab switches the brief you are shooting'],
      ['menu', 'Esc: tutorial, scenes, album, credits'],
    ];
    const w = 66;
    const h = rows.length + 5;
    const x = Math.floor((W - w) / 2);
    const y = Math.floor((PH - h) / 2);
    dimBuffer(g.buffer, 0.2, x, y, w, h);
    drawFrame(g.buffer, x, y, w, h, { fg: theme.border });
    g.text(x + 2, y + 1, 'CONTROLS', C.gold);
    rows.forEach(([k, v], j) => {
      g.text(x + 2, y + 3 + j, k, C.accent);
      g.text(x + 14, y + 3 + j, v, C.hud);
    });
    g.text(x + w - 12, y + h - 2, '[H] close', C.dim);
  }

  function mixCell(x: number, y: number): number {
    const i = y * W + x;
    const fg = g.buffer.fg[i]!;
    // Grid marks a little brighter than what is under them.
    const r = Math.min(255, ((fg >>> 24) & 255) + 70);
    const gg = Math.min(255, ((fg >>> 16) & 255) + 70);
    const b = Math.min(255, ((fg >>> 8) & 255) + 70);
    return rgb(r, gg, b);
  }

  function drawReview() {
    if (!shot) return;
    // Develop: the print fades up out of the paper.
    const k = Math.min(1, modeTime / 0.8);
    for (let i = 0; i < photoBuf.size; i++) {
      g.buffer.glyph[i] = photoBuf.glyph[i]!;
      g.buffer.fg[i] = fadeColor(photoBuf.fg[i]!, k);
      g.buffer.bg[i] = fadeColor(photoBuf.bg[i]!, k);
    }
    if (modeTime < 0.6) {
      hud(PH, H - PH);
      center(PH + 4, 'developing...', C.dim);
      return;
    }
    const s = shot.score;
    // Score card on the right.
    const pw = 46;
    const px = W - pw - 2;
    const lines = METRICS.filter((m) => s.parts[m] !== undefined);
    const notes = s.notes.slice(0, 3).flatMap((n) => wrapText(`- ${n}`, pw - 4));
    const ph = 9 + lines.length + notes.length;
    dimBuffer(g.buffer, 0.35, px, 2, pw, ph);
    drawFrame(g.buffer, px, 2, pw, ph, { fg: theme.border });
    g.text(px + 2, 3, shot.photo.title.slice(0, pw - 4), C.gold);
    g.text(px + 2, 5, `SCORE ${s.total}`, C.hud);
    g.text(px + 12, 5, `[${'*'.repeat(stars(s.total)).padEnd(3, '.')}]`, C.gold);
    if (shot.best) g.text(px + pw - 12, 5, 'NEW BEST!', C.good);
    lines.forEach((m, k) => {
      const v = s.parts[m]!;
      const y = 7 + k;
      g.text(px + 2, y, METRIC_LABEL[m].padEnd(9), C.dim);
      const n = Math.round(v / 5);
      g.text(px + 12, y, `${'#'.repeat(n)}${'.'.repeat(20 - n)}`, v >= 75 ? C.good : v >= 45 ? C.gold : C.bad);
      g.text(px + 34, y, String(v).padStart(3), C.hud);
    });
    notes.forEach((n, k) => g.text(px + 2, 8 + lines.length + k, n, C.hud));
    hud(PH, H - PH);
    center(PH + 2, shot.kept ? 'kept in your album' : 'keep it?', C.gold);
    center(PH + 4, '[Enter] keep in album   [S] share image (keeps it)   [Backspace] discard', C.hud);
  }

  function drawAlbum() {
    const n = album.photos.length;
    hud(PH, H - PH);
    if (n === 0) {
      center(PH / 2 - 1, 'No photos yet.', C.hud);
      center(PH / 2 + 1, 'Press Enter to go shooting.', C.dim);
      center(H - 1, '[Esc] back', C.dim);
      return;
    }
    const p = album.photos[albumIx]!;
    try {
      drawSnapshot(g.buffer, p.snap);
    } catch {
      center(PH / 2, 'this photo is damaged', C.bad);
    }
    const def2 = SCENES.find((s) => s.id === p.scene);
    g.text(1, PH, `${albumIx + 1}/${n}`, C.dim, C.hudBg);
    g.text(8, PH, `${p.title}`, C.gold, C.hudBg);
    g.text(10 + p.title.length, PH, ` ${def2?.name ?? p.scene}  ${new Date(p.taken).toLocaleDateString()}`, C.dim, C.hudBg);
    const sc = `score ${p.score} [${'*'.repeat(stars(p.score)).padEnd(3, '.')}]`;
    g.text(W - 1 - sc.length, PH, sc, C.gold, C.hudBg);
    const parts = METRICS.filter((m) => p.parts[m] !== undefined).map((m) => `${METRIC_LABEL[m]} ${p.parts[m]}`);
    g.text(1, PH + 2, parts.join('   ').slice(0, W - 2), C.dim, C.hudBg);
    const eye = taste.model.seen >= 5 ? `your eye: ${taste.eye(p)}%` : 'your eye: play the taste test to learn it';
    g.text(1, PH + 3, eye, C.accent, C.hudBg);
    const st = p.remote ? `gallery: ${p.remote.status === 'pending' ? 'waiting for review' : p.remote.status}` : gallery.enabled ? 'gallery: not sent' : '';
    g.text(W - 1 - st.length, PH + 3, st, p.remote?.status === 'approved' ? C.good : C.dim, C.hudBg);
    center(H - 2, `[Left/Right] browse   [S] share image   ${gallery.enabled ? '[U] send to shared gallery   ' : ''}[Delete] delete   [Esc] back`, C.hud);
    if (mode === 'name') {
      dimBuffer(g.buffer, 0.4);
      drawFrame(g.buffer, W / 2 - 24, 24, 48, 12, { fg: theme.border });
      center(26, 'Send to the shared gallery', C.gold);
      center(28, 'Name shown with the photo (letters, digits, _ . -):', C.hud);
      nameField.draw(g.buffer);
      center(32, 'Photos appear after a quick review.', C.dim);
      center(34, '[Enter] send   [Esc] cancel', C.dim);
    }
  }

  function drawTaste() {
    g.clear(' ', C.hud, C.hudBg);
    center(0, 'WHICH PHOTO DO YOU PREFER?', C.gold);
    center(1, `${taste.votes} picks so far. Trust your eye: there are no wrong answers.`, C.dim);
    if (!pair) {
      center(15, 'Need at least two photos.', C.hud);
      return;
    }
    thumbs.forEach((tb, k) => {
      const x0 = k === 0 ? 0 : 81;
      for (let y = 0; y < tb.rows; y++) {
        for (let x = 0; x < tb.cols; x++) {
          const i = y * tb.cols + x;
          g.buffer.set(x0 + x, 3 + y, tb.glyph[i]!, tb.fg[i], tb.bg[i]);
        }
      }
      const picked = lastPick && lastPick.side === k;
      if (lastPick) {
        if (!picked) dimBuffer(g.buffer, 0.45, x0, 3, 79, 27);
        else drawFrame(g.buffer, x0, 2, 79, 29, { fg: C.gold });
      }
      const p = pair![k]!;
      const label = k === 0 ? '[<-] this one' : 'this one [->]';
      g.text(k === 0 ? x0 + 1 : x0 + 78 - label.length, 31, label, C.hud);
      if (lastPick) {
        const s = `${p.title.slice(0, 30)}  score ${p.score}`;
        g.text(k === 0 ? x0 + 1 : x0 + 78 - s.length, 32, s, picked ? C.gold : C.dim);
      }
    });
    center(31, '[Down] skip', C.dim);
    if (lastPick) {
      const agree = lastPick.p > 0.5 ? 'your eye model saw that coming' : lastPick.p < 0.5 ? 'your eye model guessed the other one' : '';
      const metricWin = lastPick.scores[lastPick.side] >= lastPick.scores[1 - lastPick.side]! ? 'the metrics agree with you' : 'the metrics preferred the other one';
      center(34, `${metricWin}; ${agree}`, C.hud);
    }
    // Your eye: what the model has learned you value.
    drawFrame(g.buffer, 20, 37, W - 40, 25, { fg: theme.border, title: ' your eye ' });
    if (taste.model.seen < 5) {
      center(44, `After ${5 - taste.model.seen} more picks this panel shows what you value in a photo.`, C.dim);
      return;
    }
    const ws = taste.weights();
    const max = Math.max(0.01, ...ws.map((w) => Math.abs(w.w)));
    ws.forEach(({ metric, w }, k) => {
      const y = 39 + k * 2;
      g.text(26, y, METRIC_LABEL[metric].padStart(9), C.hud);
      const n = Math.round((Math.abs(w) / max) * 30);
      const mid = 70;
      if (w >= 0) g.text(mid, y, '#'.repeat(n), C.good);
      else g.text(mid - n, y, '#'.repeat(n), C.bad);
      g.char(mid - 1, y, '|', C.dim);
    });
    g.text(104, 40, 'left: you mind it', C.bad);
    g.text(104, 41, 'right: you like it', C.good);
    g.text(104, 44, `predicts your picks ${Math.round(taste.model.accuracy * 100)}%`, C.hud);
    g.text(104, 45, `of the time (${taste.model.seen} picks)`, C.hud);
    const top = taste.weights()[0];
    if (top) g.text(104, 48, `you care most about ${METRIC_LABEL[top.metric].toLowerCase()}`, C.gold);
  }
}

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

const fmtDist = (d: number, unit: 'm' | 'cm' = 'm') =>
  d === Infinity || d > 5000 ? 'inf' : d >= 100 ? `${Math.round(d)}${unit}` : `${d.toFixed(1)}${unit}`;
const fmtPos = (v: number, unit: 'm' | 'cm' = 'm') => `${v >= 0 ? '+' : ''}${v.toFixed(0)}${unit}`;

/** A color faded toward warm paper white (k = 0) or full (k = 1). */
function fadeColor(c: number, k: number): number {
  const paper = [236, 228, 210];
  const ch = (v: number, p: number) => Math.round(p + (v - p) * k);
  return rgb(ch((c >>> 24) & 255, paper[0]!), ch((c >>> 16) & 255, paper[1]!), ch((c >>> 8) & 255, paper[2]!));
}

/** Shrink a picture into a smaller buffer: per target cell, the source cell with the most ink, and the average background. */
export function shrink(src: CellBuffer, dst: CellBuffer): void {
  const sx = src.cols / dst.cols;
  const sy = src.rows / dst.rows;
  for (let y = 0; y < dst.rows; y++) {
    for (let x = 0; x < dst.cols; x++) {
      const x0 = Math.floor(x * sx);
      const y0 = Math.floor(y * sy);
      const x1 = Math.max(x0 + 1, Math.floor((x + 1) * sx));
      const y1 = Math.max(y0 + 1, Math.floor((y + 1) * sy));
      let r = 0;
      let gg = 0;
      let b = 0;
      let n = 0;
      let pick = y0 * src.cols + x0;
      let bestInk = -1;
      for (let yy = y0; yy < y1; yy++) {
        for (let xx = x0; xx < x1; xx++) {
          const i = yy * src.cols + xx;
          const c = src.bg[i]!;
          r += (c >>> 24) & 255;
          gg += (c >>> 16) & 255;
          b += (c >>> 8) & 255;
          n++;
          const glyph = src.glyph[i]!;
          const ink = glyph === 32 ? 0 : 1 + ((xx * 7 + yy * 3) % 3) * 0.01 + (glyph === 46 || glyph === 39 ? 0 : 0.5);
          if (ink > bestInk) {
            bestInk = ink;
            pick = i;
          }
        }
      }
      dst.set(x, y, src.glyph[pick]!, src.fg[pick], rgb(Math.round(r / n), Math.round(gg / n), Math.round(b / n)));
    }
  }
}
