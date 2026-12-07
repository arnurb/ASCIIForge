import { defaultTheme, LightMap, Menu, PauseMenu, rgb, type Sketch, type SketchSetup, type Song } from '../../../src';
import { C, cameraFor, drawCompass, drawWorld, viewLabel, WORLD_BOTTOM } from './draw';
import { LEVELS } from './levels';
import { type LevelDef, newGame, solutionInputs, stepGame, type TEvent, type TInput, type TState } from './rules';

/**
 * Turnstone: roll a glass marble through floating block towers that you only
 * ever see flat, from one of four sides. Turn the world a quarter at a time:
 * ledges at different depths line up and join, and machines (dominoes,
 * crates, seesaws) only run while you face their plane. The title screen
 * replays each level's proven solution.
 */

export interface TurnstoneOptions {
  /** Start straight into this level (index), skipping the title. */
  level?: number;
  /** Called with the state every step, for staging screenshots. */
  onState?: (s: TState, mode: string) => void;
}

export const turnstone: SketchSetup = makeTurnstone();

export function makeTurnstone(options: TurnstoneOptions = {}): SketchSetup {
  return (g) => setup(g, options);
}

const bar = (...s: string[]) => s.join(' ');
export const SONG: Song = {
  bpm: 76,
  stems: [
    { name: 'bass', wave: 'triangle', volume: 0.7, level: 0.6, pattern: bar('E2 . . . . . B1 . C2 . . . . . G1 .', 'A1 . . . . . E2 . B1 . . . D2 . B1 .') },
    { name: 'keys', wave: 'square', volume: 0.16, level: 0.55, envelope: 'pluck', pattern: bar('E4 . G4 . B4 . . . C5 . B4 . G4 . . .', 'A4 . C5 . E5 . . . D5 . B4 . F#4 . . .') },
    { name: 'chime', wave: 'triangle', volume: 0.26, level: 0, envelope: 'pluck', pattern: bar('B5 - - - G5 - - - E6 - - - B5 - - -', 'C6 - - - A5 - - - B5 - - - F#5 - - -') },
  ],
};

const SOLVED_KEY = 'asciiforge.turnstone.solved';
function loadSolved(): Set<number> {
  try {
    if (typeof localStorage === 'undefined') return new Set();
    return new Set(JSON.parse(localStorage.getItem(SOLVED_KEY) ?? '[]') as number[]);
  } catch {
    return new Set();
  }
}
function saveSolved(s: Set<number>): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(SOLVED_KEY, JSON.stringify([...s]));
  } catch {
    /* private mode: progress just isn't kept */
  }
}

type Mode = 'attract' | 'levels' | 'play' | 'won';

function setup(g: Sketch, options: TurnstoneOptions): void {
  const levels: LevelDef[] = LEVELS;
  g.input.bind('turnL', ['KeyQ', 'ArrowDown', 'KeyS']);
  g.input.bind('turnR', ['KeyE', 'ArrowUp', 'KeyW']);
  g.input.bind('start', ['Enter', 'Space']);
  g.input.bind('restart', ['KeyR']);
  g.input.bind('hint', ['KeyH']);
  g.input.bind('mute', ['KeyM']);
  g.input.bind('pause', ['Escape', 'KeyP']);

  const W = g.cols;
  const H = g.rows;
  const theme = { ...defaultTheme, accent: C.title, hoverBg: rgb(60, 44, 20), border: rgb(150, 120, 70) };
  const pause = new PauseMenu({ cols: W, rows: H, theme, extra: [{ label: 'Hint', action: 'hint', hint: 'H' }, { label: 'Levels', action: 'levels' }] });
  const solved = loadSolved();
  const lights = new LightMap(W, H);

  let mode: Mode = options.level !== undefined ? 'play' : 'attract';
  let level = options.level ?? 0;
  let s = newGame(levels[level]!);
  let modeTime = 0;
  let flash = 0;
  let fallTime = 0;
  /** Hints revealed on the current level, time spent on it and falls: kept across restarts, reset on a new level. */
  let hintsShown = 0;
  let levelTime = 0;
  let falls = 0;
  let demo: Generator<TInput> | undefined;
  let demoLevel = 0;
  let demoWait = 0;

  const levelMenu = new Menu<number>({
    x: 0,
    y: 0,
    w: 34,
    title: 'Levels',
    theme,
    items: levels.map((l, i) => ({ label: `${i + 1}  ${l.name}`, action: i, hint: () => (solved.has(i) ? 'lit' : '') })),
  }).centerOn(W / 2, H / 2 + 6);

  const load = (i: number) => {
    if (i !== level || mode === 'attract') {
      hintsShown = 0;
      levelTime = 0;
      falls = 0;
    }
    level = i;
    s = newGame(levels[i]!);
    modeTime = 0;
    flash = 0;
    fallTime = 0;
  };

  const startDemo = () => {
    mode = 'attract';
    demoLevel = 0;
    load(0);
    demo = solutionInputs(levels[0]!.solution, g.dt);
    demoWait = 0;
    g.music.setLevel('chime', 0, 0.5);
  };

  const play = (i: number) => {
    mode = 'play';
    load(i);
    g.music.setLevel('chime', 0, 0.5);
  };

  const showHint = () => {
    const n = levels[level]!.hints.length;
    if (hintsShown < n) {
      hintsShown++;
      g.jingle([784, 988], { step: 0.07, wave: 'triangle', volume: 0.2 });
    }
  };
  /** Offer a hint after a long while on a level, or after a few falls. */
  const stuck = () => hintsShown < levels[level]!.hints.length && (levelTime > 75 + hintsShown * 45 || falls >= 3 + hintsShown * 2);

  const firstUnsolved = () => {
    const i = levels.findIndex((_, k) => !solved.has(k));
    return i < 0 ? 0 : i;
  };

  const sounds = (ev: TEvent[]) => {
    if (mode === 'attract') return;
    for (const e of ev) {
      if (e === 'turn') g.beep({ freq: 220, to: 330, duration: 0.35, volume: 0.16, wave: 'triangle' });
      else if (e === 'blocked') g.beep({ freq: 120, to: 90, duration: 0.15, volume: 0.25, wave: 'square' });
      else if (e === 'press') g.jingle([523, 784, 1047], { step: 0.06, wave: 'triangle', volume: 0.3 });
      else if (e === 'knock') g.beep({ freq: 180 + Math.random() * 40, duration: 0.03, volume: 0.2, wave: 'square' });
      else if (e === 'land') g.beep({ freq: 90, duration: 0.05, volume: 0.2, wave: 'triangle' });
      else if (e === 'fell') g.beep({ freq: 400, to: 60, duration: 0.5, volume: 0.25, wave: 'triangle' });
      else if (e === 'win') g.jingle([659, 784, 988, 1319, 988, 1319, 1568], { step: 0.09, wave: 'triangle', volume: 0.4 });
    }
  };

  if (mode === 'attract') startDemo();
  g.music.play(SONG);

  g.update = (dt) => {
    modeTime += dt;
    flash = Math.max(0, flash - dt);
    if (g.pressed('mute')) g.sound.muted = !g.sound.muted;
    if (pause.open) {
      const a = pause.update(g);
      if (a === 'restart') load(level);
      else if (a === 'hint') showHint();
      else if (a === 'title') startDemo();
      else if (a === 'levels') {
        mode = 'levels';
        levelMenu.index = level;
      }
      return;
    }

    if (mode === 'attract') {
      if (g.pressed('start')) {
        mode = 'levels';
        levelMenu.index = firstUnsolved();
        return;
      }
      const next = demo?.next();
      const scripted = next !== undefined && !next.done;
      stepGame(s, scripted ? next.value : { roll: 0, turn: 0 }, dt);
      // Linger on a lit beacon, give up on a stalled replay, then show the next level.
      if (s.won || s.fell || !scripted) demoWait += dt;
      if (demoWait > (s.won ? 2.5 : s.fell ? 0.8 : 4)) {
        demoLevel = (demoLevel + 1) % levels.length;
        load(demoLevel);
        demo = solutionInputs(levels[demoLevel]!.solution, dt);
        demoWait = 0;
      }
      options.onState?.(s, mode);
      return;
    }
    if (mode === 'levels') {
      const pick = levelMenu.update(g);
      if (pick !== undefined) play(pick);
      else if (g.pressed('pause')) startDemo();
      return;
    }
    if (g.pressed('pause')) return pause.show();
    if (mode === 'won') {
      stepGame(s, { roll: 0, turn: 0 }, dt);
      if (modeTime > 0.8 && g.pressed('start')) {
        if (level + 1 < levels.length) play(level + 1);
        else {
          mode = 'levels';
          levelMenu.index = 0;
        }
      } else if (g.pressed('restart')) play(level);
      options.onState?.(s, mode);
      return;
    }
    if (g.pressed('restart')) {
      load(level);
      return;
    }
    if (g.pressed('hint')) showHint();
    levelTime += dt;
    const input: TInput = {
      roll: g.input.axis('left', 'right'),
      turn: g.pressed('turnR') ? 1 : g.pressed('turnL') ? -1 : 0,
    };
    const ev = stepGame(s, input, dt);
    sounds(ev);
    if (ev.includes('press')) flash = 0.5;
    if (ev.includes('win')) {
      mode = 'won';
      modeTime = 0;
      solved.add(level);
      saveSolved(solved);
      g.music.setLevel('chime', 1, 0.4);
    }
    // Fell into the dusk: start the level again after a beat.
    if (ev.includes('fell')) falls++;
    if (s.fell) {
      fallTime += dt;
      if (fallTime > 1.2) load(level);
    }
    options.onState?.(s, mode);
  };

  // ---------------------------------------------------------------------------
  // Drawing

  const hud = (y: number) => g.rect(0, y, W, 1, ' ', C.hud, C.hudBg);
  const center = (y: number, text: string, fg = C.hud, bg = C.hudBg) => g.text(Math.floor((W - text.length) / 2), y, text, fg, bg);

  g.draw = () => {
    g.clear(' ', C.hud, C.sky0);
    drawWorld(g.buffer, s, lights, { glow: flash });
    const { frame } = cameraFor(s);
    const lv = levels[level]!;

    if (mode === 'attract' || mode === 'levels') {
      // Title over the live replay.
      const title = 'TURNSTONE';
      const bw = title.length * 4 - 1;
      for (let y = 2; y < 9; y++) g.rect(0, y, W, 1, ' ', C.hud, rgb(10, 10, 20));
      g.banner(Math.floor((W - bw) / 2), 3, title, C.title);
      center(8, 'a marble, four sides of the world, and machines that wait for you to look', C.dim, rgb(10, 10, 20));
      hud(0);
      g.text(1, 0, `replay: ${lv.name}`, C.dim, C.hudBg);
      drawCompass(g.buffer, W - 33, 0, s.view.turn, frame.swing);
      if (mode === 'levels') levelMenu.draw(g.buffer);
      else {
        hud(H - 2);
        hud(H - 1);
        if (Math.floor(g.time * 2) % 2 === 0) center(H - 2, 'press Enter to play', C.title);
        center(H - 1, '[Q/E] turn the world   [A/D] roll   [H] hint   [Esc] pause', C.dim);
      }
    } else {
      hud(0);
      g.text(1, 0, `TURNSTONE  ${level + 1}. ${lv.name}`, C.title, C.hudBg);
      drawCompass(g.buffer, W - 33, 0, s.view.turn, frame.swing);
      for (let y = WORLD_BOTTOM + 1; y < H; y++) hud(y);
      if (mode === 'won') {
        center(H - 3, 'The beacon is lit.', C.beaconLit);
        center(H - 2, level + 1 < levels.length ? 'Enter: next level    R: play again' : 'Every beacon is lit. Enter: levels', C.title);
      } else if (s.fell) {
        center(H - 3, 'The marble fell into the dusk...', C.dim);
      } else {
        let lines = 1;
        if (hintsShown > 0) {
          const label = `hint ${hintsShown}/${lv.hints.length}: `;
          g.text(2, H - 3, label, C.title, C.hudBg);
          const text = wrap(lv.hints[hintsShown - 1]!, W - 4 - label.length);
          text.forEach((line, i) => g.text(2 + label.length, H - 3 + i, line, C.hud, C.hudBg));
          lines = text.length;
        } else g.text(2, H - 3, lv.motto, C.dim, C.hudBg);
        if (lines < 2 && stuck() && Math.floor(g.time * 1.5) % 2 === 0) {
          const msg = 'stuck? press H for a hint';
          g.text(W - 2 - msg.length, H - 2, msg, C.title, C.hudBg);
        }
      }
      g.text(2, H - 1, `view: ${viewLabel(s.view.turn)}`, C.accent, C.hudBg);
      const keys = '[Q/E] turn  [A/D] roll  [H] hint  [R] restart  [Esc] pause';
      g.text(W - 1 - keys.length, H - 1, keys, C.dim, C.hudBg);
    }
    pause.draw(g.buffer);
  };
}

function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    if (line && line.length + 1 + word.length > width) {
      out.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) out.push(line);
  return out.slice(0, 2);
}
