import { defaultTheme, drawCentered, parseStory, PauseMenu, rgb, type Sketch, type SketchSetup, type Song, StoryRunner, StoryView } from '../../../src';
import { ART, CAST } from './art';
import { SCRIPT } from './script';

/**
 * Liar's Compass: a short visual novel built on the story kit, about the
 * ideas in Harry G. Frankfurt's "On Bullshit". A night-shift fact-checker,
 * Vera City, learns with her copy chief, Ernestine Proof, why a liar has to track the truth and a
 * bullshitter doesn't care about it, and sorts the town's claims into
 * TRUE, LIE and the third bin.
 */

export interface CompassOptions {
  /** Called with the runner every step, for staging screenshots and tests. */
  onRunner?: (run: StoryRunner) => void;
}

export const STORY = parseStory(SCRIPT);

const bar = (...s: string[]) => s.join(' ');
export const SONG: Song = {
  bpm: 76,
  stems: [
    { name: 'bass', wave: 'triangle', volume: 0.7, level: 0.6, pattern: bar('A1 . . . . . E2 . F1 . . . . . C2 .', 'D2 . . . . . A1 . E2 . . . B1 . E2 .') },
    { name: 'keys', wave: 'triangle', volume: 0.22, level: 0, envelope: 'pluck', pattern: bar('A3 C4 E4 . A3 C4 E4 . F3 A3 C4 . F3 A3 C4 .', 'D4 F4 A4 . D4 F4 A4 . E4 G#4 B4 . E4 G#4 B4 .') },
    { name: 'tick', wave: 'square', volume: 0.08, level: 0, envelope: 'pluck', gate: 0.2, pattern: bar('C6 . C6 . C6 . C6 . C6 . C6 . C6 . C6 .', 'C6 . C6 . C6 . C6 . C6 . C6 . C6 . C6 .') },
    { name: 'sax', wave: 'square', volume: 0.14, level: 0, envelope: 'pluck', pattern: bar('E5 - D5 C5 A4 - - . C5 D5 E5 - G5 - E5 .', 'F5 - E5 D5 A4 - - . B4 - C5 D5 E5 - - .') },
    { name: 'bell', wave: 'triangle', volume: 0.25, level: 0, envelope: 'pluck', pattern: bar('A5 - - - E5 - - - C6 - - - A5 - - -', 'D6 - - - A5 - - - B5 - - - G#5 - - -') },
  ],
};

/** Which stems each music cue brings in. */
const MOODS: Record<string, Record<string, number>> = {
  intro: { bass: 0.5, keys: 0, tick: 0, sax: 0, bell: 0.6 },
  desk: { bass: 0.6, keys: 0.6, tick: 0.5, sax: 0, bell: 0 },
  compass: { bass: 0.6, keys: 0.6, tick: 0.3, sax: 0, bell: 0.6 },
  blather: { bass: 0.8, keys: 0.3, tick: 0.6, sax: 0.8, bell: 0 },
  end: { bass: 0.5, keys: 0.6, tick: 0, sax: 0, bell: 0.7 },
};

export const compass: SketchSetup = makeCompass();

export function makeCompass(options: CompassOptions = {}): SketchSetup {
  return (g) => setup(g, options);
}

function setup(g: Sketch, options: CompassOptions): void {
  g.input.bind('next', ['Enter', 'Space']);
  g.input.bind('back', ['Backspace', 'KeyZ']);
  g.input.bind('log', ['KeyL']);
  g.input.bind('pause', ['Escape', 'KeyP']);
  const theme = { ...defaultTheme, accent: rgb(255, 200, 110), hoverBg: rgb(60, 44, 20), border: rgb(110, 96, 80), bg: rgb(14, 12, 12) };
  const view = new StoryView({ cols: g.cols, rows: g.rows, cast: CAST, art: ART, theme, boxRows: 11, keys: { next: ['next'] } });
  const pause = new PauseMenu({ credits: g.credits, cols: g.cols, rows: g.rows, theme, titleLabel: 'Back to the start' });
  let run = new StoryRunner(STORY);
  let started = false;

  const restart = () => {
    run = new StoryRunner(STORY);
    view.reset();
  };

  const cues = () => {
    for (const c of run.cues) {
      if (c.name === 'music') {
        if (!started) {
          g.music.play(SONG);
          started = true;
        }
        const mood = MOODS[c.args[0] ?? ''] ?? {};
        for (const [stem, level] of Object.entries(mood)) g.music.setLevel(stem, level, 1.2);
      } else if (c.name === 'ring') g.jingle([1320, 1100, 1320, 1100, 1320, 1100], { step: 0.05, wave: 'square', volume: 0.15 });
      else if (c.name === 'hangup') g.beep({ freq: 220, duration: 0.08, volume: 0.2, wave: 'square' });
    }
    run.cues.length = 0;
  };

  g.update = (dt) => {
    if (pause.open) {
      const a = pause.update(g);
      if (a === 'restart' || a === 'title') restart();
      return;
    }
    if (g.pressed('pause')) return pause.show();
    if (run.ended) {
      if (g.pressed('next') || g.pointer.pressed) restart();
      return;
    }
    const ev = view.update(g, run, dt);
    if (ev === 'type') g.beep({ freq: 520 + (g.frame % 3) * 40, duration: 0.012, volume: 0.04, wave: 'triangle' });
    else if (ev === 'next') g.beep({ freq: 660, duration: 0.03, volume: 0.08, wave: 'triangle' });
    else if (ev === 'choose') g.jingle([660, 880], { step: 0.05, wave: 'triangle', volume: 0.15 });
    else if (ev === 'back') g.beep({ freq: 330, duration: 0.04, volume: 0.08, wave: 'triangle' });
    cues();
    options.onRunner?.(run);
  };

  g.draw = () => {
    g.clear(' ', theme.fg, rgb(8, 8, 10));
    if (run.ended) {
      drawCentered(g.buffer, g.cols / 2, 20, 'T H E   E N D', theme.accent);
      drawCentered(g.buffer, g.cols / 2, 23, `Claims sorted right on the first try: ${run.vars.score ?? 0} of 8`, theme.fg);
      drawCentered(g.buffer, g.cols / 2, 26, 'Enter or click to read again', theme.dim);
    } else view.draw(g.buffer, run);
    pause.draw(g.buffer);
  };
}
