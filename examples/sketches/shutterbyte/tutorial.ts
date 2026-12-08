import type { platform } from '../../../src';
import { blurAt, type Cam, distOf, type Frame } from './lens';
import type { Score } from './metrics';
import type { Built } from './scene';
import { BALLOON, SCARECROW, WINDMILL } from './scenes/practice';

/**
 * The tutorial: one control per lesson on the practice field. Each lesson
 * says what to press, shows only the keys learned so far, and moves on by
 * itself once the player has done it, so the camera is learned by playing.
 */

/** What a lesson can look at to see if it is done. */
export interface LessonState {
  cam: Cam;
  frame: Frame;
  built: Built;
  /** Seconds the camera has been held steady in a row. */
  steady: number;
  /** Exposure off the scene's key, in stops (0 = right). */
  meter: number;
  /** The last photo taken during this lesson, if any. */
  shot?: Score;
}

export interface Lesson {
  title: string;
  /** What to do, one or two short lines. */
  text: string[];
  /** Keys this lesson teaches, shown on the card. */
  keys: string;
  /** Changes to the camera when the lesson starts (e.g. a bad exposure to fix). */
  setup?: Partial<Cam>;
  done: (s: LessonState) => boolean;
}

const centreOn = (f: Frame, id: number, top = 0) => {
  const b = f.boxes.get(id);
  if (!b) return false;
  const cx = f.w / 2;
  const cy = f.h / 2;
  const padX = 3;
  const padY = 1.5;
  // Only the top part counts for tall things (the balloon, not its string).
  const y1 = top ? b.y0 + (b.y1 - b.y0) * top : b.y1;
  return b.x0 - padX <= cx && b.x1 + padX >= cx && b.y0 - padY <= cy && y1 + padY >= cy;
};

const seen = (f: Frame, id: number) => {
  for (let i = 0; i < f.size; i++) if (f.id[i] === id) return true;
  return false;
};

export const LESSONS: Lesson[] = [
  {
    title: 'Look around',
    text: ['Turn the camera with the arrow keys, or drag with the mouse.', 'Put the red balloon inside the [ ] in the middle.'],
    keys: '[arrows] or [drag] look',
    done: (s) => centreOn(s.frame, BALLOON, 0.25),
  },
  {
    title: 'Walk',
    text: ['W walks forward, S walks back, A and D step sideways.', 'Walk forward past the fence.'],
    keys: '[W A S D] walk',
    done: (s) => (s.cam.z ?? 0) > 10.5,
  },
  {
    title: 'Rise and sink',
    text: ['E lifts the camera up, Q brings it down: a crane, or a drone.', 'Rise to 6 m for a view from above.'],
    keys: '[E] up  [Q] down',
    done: (s) => s.cam.h >= 6,
  },
  {
    title: 'Zoom',
    text: ['Roll the mouse wheel, or press + and -, to zoom.', 'Zoom in to 100 mm or more with the windmill in view.'],
    keys: '[wheel] or [+ -] zoom',
    done: (s) => s.cam.zoom >= 100 / 35 && seen(s.frame, WINDMILL),
  },
  {
    title: 'Focus',
    text: ['Put the scarecrow in the [ ] and press F to focus on it.', '[ and ] focus by hand: nearer and farther.'],
    keys: '[F] focus on the middle  [ [ ] ] by hand',
    setup: { zoom: 1.6, focus: 400 },
    done: (s) => {
      const sc = s.built.subjects.find((t) => t.id === SCARECROW);
      return !!sc && seen(s.frame, SCARECROW) && blurAt(s.cam, distOf(s.cam, sc.depth)) < 0.8;
    },
  },
  {
    title: 'Exposure',
    text: ['This picture is too dark. X brightens it, Z darkens it.', 'Bring the meter under the picture to OK.'],
    keys: '[Z] darker  [X] brighter',
    setup: { ev: -2 },
    done: (s) => Math.abs(s.meter) < 0.35,
  },
  {
    title: 'Hold steady',
    text: ['Hands shake: the level bubble wanders and the horizon tilts.', 'Hold Shift to hold your breath for two seconds. Let go before you run out.'],
    keys: '[Shift] hold breath',
    done: (s) => s.steady >= 2,
  },
  {
    title: 'Take the photo',
    text: ['G shows the thirds grid. Put the scarecrow on a line, focus (F), hold Shift', 'and press Space. One star (55 points) passes.'],
    keys: '[G] grid  [Space] shutter',
    done: (s) => (s.shot?.total ?? 0) >= 55,
  },
];

const KEY = 'asciiforge.shutterbyte.tutorial';

/** How many lessons the player has finished (saved). */
export function lessonsDone(store: platform.KeyValueStore): number {
  try {
    return Math.min(LESSONS.length, Number(store.getItem(KEY) ?? 0) || 0);
  } catch {
    return 0;
  }
}

export function saveLessons(store: platform.KeyValueStore, n: number): void {
  try {
    if (n > lessonsDone(store)) store.setItem(KEY, String(n));
  } catch {
    /* private mode */
  }
}

/** Mean brightness against the scene's key, in stops: negative is too dark. */
export function meterStops(f: Frame, key: number): number {
  const k = Math.pow(2, f.cam.ev);
  let sum = 0;
  let n = 0;
  for (let i = 0; i < f.size; i += 7) {
    const l = f.lum(i) * k;
    sum += l < 0.75 ? l : 0.75 + 0.25 * (1 - Math.exp(-(l - 0.75) / 0.25));
    n++;
  }
  const mean = Math.max(1e-4, sum / Math.max(1, n));
  return Math.log2(mean / key);
}
