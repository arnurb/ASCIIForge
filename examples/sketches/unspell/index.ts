import { bannerWidth, type Color, Debris, defaultTheme, Menu, PauseMenu, rgb, shade, type Sketch, type SketchSetup, type Song } from '../../../src';
import { LEVELS, type LevelInfo } from './levels';
import { clone, MOVE_KEYS, parseLevel, step, type Dir, type UEvent, type UState } from './rules';

/**
 * Unspell, a rule-writing puzzle game where the world is spelled out in
 * letters. W A L L is a wall; WALL IS STOP is a sentence made of the same
 * letters. Push letters to break words and spell new ones, and step on the
 * mirror pads to turn the board over so every line reads backwards.
 *
 * The title screen replays each level's proven solution.
 */

export interface UnspellOptions {
  /** Play these rows as a single level (from the editor). */
  map?: string[];
  /** Called with the state every step, for staging screenshots. */
  onState?: (s: UState) => void;
}

export const unspell: SketchSetup = makeUnspell();

export function makeUnspell(options: UnspellOptions = {}): SketchSetup {
  return (g) => setup(g, options);
}

/** Screen cells per board tile: 3 wide and 2 tall is close to square. */
export const TILE_W = 3;
export const TILE_H = 2;

const C = {
  bg: rgb(12, 12, 18),
  floor: rgb(40, 40, 54),
  rock: rgb(92, 78, 66),
  rockBg: rgb(30, 25, 22),
  loose: rgb(196, 188, 170),
  looseBg: rgb(44, 42, 40),
  op: rgb(250, 250, 250),
  opBg: rgb(70, 70, 82),
  pad: rgb(220, 120, 255),
  padBg: rgb(46, 22, 60),
  you: rgb(255, 236, 120),
  hud: rgb(200, 198, 214),
  hudBg: rgb(20, 20, 28),
  dim: rgb(118, 116, 136),
  title: rgb(255, 214, 110),
  white: rgb(255, 255, 255),
  black: rgb(0, 0, 0),
  rule: rgb(255, 255, 255),
};

/** Ink and tile colour for each known word. */
const WORD: Record<string, [Color, Color]> = {
  WALL: [rgb(190, 196, 214), rgb(58, 62, 80)],
  ROCK: [rgb(226, 178, 120), rgb(78, 52, 32)],
  DOOR: [rgb(255, 168, 90), rgb(96, 50, 20)],
  GEM: [rgb(120, 240, 240), rgb(18, 76, 84)],
  STAR: [rgb(255, 230, 110), rgb(90, 74, 16)],
  POOL: [rgb(120, 170, 255), rgb(20, 44, 100)],
  KEY: [rgb(255, 210, 90), rgb(84, 64, 12)],
  STOP: [rgb(255, 120, 110), rgb(96, 24, 24)],
  WIN: [rgb(150, 255, 140), rgb(24, 84, 30)],
  SINK: [rgb(110, 190, 255), rgb(16, 50, 96)],
};

const bar = (...s: string[]) => s.join(' ');
export const SONG: Song = {
  bpm: 92,
  stems: [
    { name: 'bass', wave: 'triangle', volume: 0.8, level: 0.6, pattern: bar('C2 . . . G1 . . . A1 . . . E1 . . .', 'F1 . . . C2 . . . G1 . . . G1 . B1 .') },
    { name: 'keys', wave: 'square', volume: 0.22, level: 0.6, envelope: 'pluck', pattern: bar('E4 . G4 . C5 . G4 . E4 . A4 . C5 . A4 .', 'F4 . A4 . C5 . A4 . D4 . G4 . B4 . G4 .') },
    { name: 'bell', wave: 'triangle', volume: 0.3, level: 0, envelope: 'pluck', pattern: bar('G5 - - - E5 - - - A5 - - - G5 - - -', 'A5 - - - F5 - - - G5 - - - D5 - - -') },
  ],
};

const SOLVED_KEY = 'asciiforge.unspell.solved';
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
const FLIP_TIME = 0.42;

function setup(g: Sketch, options: UnspellOptions): void {
  const levels: LevelInfo[] = options.map ? [{ name: 'Your level', hint: 'Made in the editor.', rows: cropRows(options.map) }] : LEVELS;
  g.input.bind('start', ['Enter', 'Space']);
  g.input.bind('undo', ['KeyZ', 'Backspace', 'KeyU']);
  g.input.bind('restart', ['KeyR']);
  g.input.bind('mute', ['KeyM']);
  g.input.bind('pause', ['Escape', 'KeyP']);

  const W = g.cols;
  const H = g.rows;
  const theme = { ...defaultTheme, accent: C.title, hoverBg: rgb(60, 50, 20), border: rgb(120, 100, 60) };
  const pause = new PauseMenu({ cols: W, rows: H, theme, extra: options.map ? [] : [{ label: 'Levels', action: 'levels' }] });
  const solved = loadSolved();
  const bits = new Debris();
  bits.gravity = 14;

  let mode: Mode = options.map ? 'play' : 'attract';
  let level = 0;
  let s = parseLevel(levels[0]!.rows);
  let history: UState[] = [];
  let modeTime = 0;
  /** Board flip in progress: the state before, and which way. */
  let flipAnim: { before: UState; axis: 'h' | 'v'; t: number } | undefined;
  /** Cells of sentences that just formed, glowing for a moment. */
  let glow = new Map<number, number>();
  let shake = 0;
  // Attract: replay each level's solution.
  let demoLevel = 0;
  let demoMove = 0;
  let demoClock = 0;

  const levelMenu = new Menu<number>({
    x: 0,
    y: 0,
    w: 36,
    title: 'Levels',
    theme,
    items: levels.map((l, i) => ({ label: `${i + 1}  ${l.name}`, action: i, hint: () => (solved.has(i) ? 'solved' : '') })),
  }).centerOn(W / 2, H / 2 + 4);

  const load = (i: number) => {
    level = i;
    s = parseLevel(levels[i]!.rows);
    history = [];
    flipAnim = undefined;
    glow = new Map();
    bits.clear();
    modeTime = 0;
  };

  const startDemo = () => {
    mode = 'attract';
    demoLevel = 0;
    demoMove = 0;
    demoClock = -1;
    load(0);
  };

  const play = (i: number) => {
    mode = 'play';
    load(i);
    g.music.play(SONG);
    g.music.setLevel('bell', 0, 0);
  };

  const firstUnsolved = () => {
    const i = levels.findIndex((_, k) => !solved.has(k));
    return i < 0 ? 0 : i;
  };

  const markRules = (before: UState) => {
    const old = new Set(before.reading.rules.map((r) => r.cells.join(',')));
    for (const r of s.reading.rules) if (!old.has(r.cells.join(','))) for (const c of r.cells) glow.set(c, 0.8);
  };

  const sounds = (ev: UEvent[]) => {
    if (mode === 'attract') return;
    if (ev.includes('win')) g.jingle([523, 659, 784, 1047, 784, 1047, 1319], { step: 0.09, wave: 'triangle', volume: 0.4 });
    else if (ev.includes('mirror') || ev.includes('flip')) g.beep({ freq: 220, to: 880, duration: 0.3, volume: 0.3, wave: 'triangle' });
    if (ev.includes('rule')) g.jingle([659, 988], { step: 0.07, wave: 'square', volume: 0.22 });
    else if (ev.includes('unrule')) g.jingle([494, 330], { step: 0.07, wave: 'square', volume: 0.2 });
    if (ev.includes('sink')) g.beep({ freq: 300, to: 70, duration: 0.25, volume: 0.35, wave: 'triangle' });
    else if (ev.includes('push')) g.beep({ freq: 130, duration: 0.05, volume: 0.3, wave: 'square' });
    else if (ev[0] === 'bump') g.beep({ freq: 70, duration: 0.05, volume: 0.25, wave: 'triangle' });
    else if (ev.includes('move')) g.beep({ freq: 440, duration: 0.02, volume: 0.08, wave: 'triangle' });
  };

  const doMove = (dir: Dir) => {
    const before = clone(s);
    const ev = step(s, dir);
    sounds(ev);
    if (ev[0] === 'bump') {
      shake = 0.12;
      return;
    }
    history.push(before);
    if (ev.includes('mirror') || ev.includes('flip')) flipAnim = { before, axis: ev.includes('mirror') ? 'h' : 'v', t: 0 };
    if (ev.includes('rule')) markRules(before);
    if (ev.includes('sink')) {
      const { x, y } = boardOrigin();
      bits.burst(x + (s.px + 0.5) * TILE_W, y + s.py * TILE_H + 1, g.random, { count: 10, speed: 8, life: 0.5, glyphs: "o.°'" });
    }
    if (s.won) {
      mode = mode === 'attract' ? 'attract' : 'won';
      modeTime = 0;
      if (!options.map && mode === 'won') {
        solved.add(level);
        saveSolved(solved);
        g.music.setLevel('bell', 1, 0.5);
      }
    }
  };

  const undo = () => {
    const prev = history.pop();
    if (!prev) return;
    s = prev;
    flipAnim = undefined;
    g.beep({ freq: 520, to: 360, duration: 0.06, volume: 0.15, wave: 'triangle' });
  };

  const restart = () => {
    history.push(clone(s));
    s = parseLevel(levels[level]!.rows);
    flipAnim = undefined;
    glow = new Map();
  };

  if (mode === 'attract') startDemo();
  else play(0);
  g.music.play(SONG);

  g.update = (dt) => {
    modeTime += dt;
    if (g.pressed('mute')) g.sound.muted = !g.sound.muted;
    if (pause.open) {
      const a = pause.update(g);
      if (a === 'restart') restart();
      else if (a === 'title') startDemo();
      else if (a === 'levels') mode = 'levels';
      return;
    }
    if (flipAnim) {
      flipAnim.t += dt / FLIP_TIME;
      if (flipAnim.t >= 1) flipAnim = undefined;
    }
    for (const [c, t] of glow) t - dt <= 0 ? glow.delete(c) : glow.set(c, t - dt);
    shake = Math.max(0, shake - dt);
    bits.step(dt);

    if (mode === 'attract') {
      if (g.pressed('start')) {
        mode = 'levels';
        levelMenu.index = firstUnsolved();
        return;
      }
      demoClock += dt;
      const sol = levels[demoLevel]!.solution ?? '';
      if (demoClock >= 0.16 && !flipAnim) {
        demoClock = 0;
        if (s.won || demoMove >= sol.length) {
          if (demoClock === 0 && modeTime > 1.6) {
            do demoLevel = (demoLevel + 1) % levels.length;
            while (levels[demoLevel]!.rows.length * TILE_H > H - 15 && demoLevel !== 0);
            demoMove = 0;
            load(demoLevel);
          }
        } else {
          doMove(MOVE_KEYS[sol[demoMove]!]!);
          demoMove++;
          modeTime = 0;
        }
      }
      options.onState?.(s);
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
      if (modeTime > 0.6 && g.pressed('start')) {
        if (level + 1 < levels.length) play(level + 1);
        else {
          mode = 'levels';
          levelMenu.index = 0;
        }
      } else if (g.pressed('undo')) {
        undo();
        s.won = false;
        mode = 'play';
      }
      options.onState?.(s);
      return;
    }
    if (g.pressed('undo')) undo();
    else if (g.pressed('restart')) restart();
    else if (!flipAnim)
      for (const d of ['left', 'right', 'up', 'down'] as Dir[])
        if (g.pressed(d)) {
          doMove(d);
          break;
        }
    options.onState?.(s);
  };

  // ---------------------------------------------------------------------------
  // Drawing

  /** The title sits above the board in attract mode, so the board goes lower. */
  const boardOrigin = () => {
    const top = mode === 'attract' ? 12 : 2;
    return { x: Math.floor((W - s.w * TILE_W) / 2), y: top + Math.max(0, Math.floor((H - 3 - top - s.h * TILE_H) / 2)) };
  };

  /** Draw one board cell's tile at a screen position. */
  const drawCell = (st: UState, i: number, sx: number, sy: number) => {
    const put = (dx: number, dy: number, ch: string, fg: Color, bg: Color) => {
      const x = sx + dx;
      const y = sy + dy;
      if (x >= 0 && y >= 1 && x < W && y < H - 2) g.buffer.set(x, y, ch, fg, bg);
    };
    const x = i % st.w;
    const y = Math.floor(i / st.w);
    const letter = st.letters[i];
    const floor = st.floor[i];
    if (st.px === x && st.py === y) {
      const blink = mode === 'won' && Math.floor(modeTime * 6) % 2 === 0;
      const ink = blink ? C.white : C.you;
      put(0, 0, ' ', ink, C.bg);
      put(1, 0, '@', ink, C.bg);
      put(2, 0, ' ', ink, C.bg);
      put(0, 1, ' ', ink, C.bg);
      put(1, 1, floor === '|' ? '↔' : floor === '-' ? '↕' : 'ʌ', floor === '.' ? shade(C.you, 0.6) : C.pad, C.bg);
      put(2, 1, ' ', ink, C.bg);
      return;
    }
    if (letter) {
      const r = st.reading;
      const kind = r.kind.get(i);
      const word = r.noun.get(i) ?? (kind ? r.words.find((w) => w.cells.includes(i))?.text : undefined);
      let [ink, tile] = kind === 'op' ? [C.op, C.opBg] : word && WORD[word] ? WORD[word]! : [C.loose, C.looseBg];
      const props = r.props.get(i);
      const inRule = r.inRule.has(i);
      if (props?.has('WIN')) ink = shade(ink, 0.85 + 0.3 * Math.sin(g.time * 6 + i));
      const gl = glow.get(i) ?? 0;
      if (gl > 0) tile = shade(tile, 1 + gl * 1.5);
      if (!kind) {
        ink = shade(ink, 0.8);
      }
      const edge = props?.has('STOP') ? '=' : inRule ? '─' : ' ';
      const under = shade(tile, 0.7);
      put(0, 0, ' ', ink, tile);
      put(1, 0, letter, ink, tile);
      put(2, 0, ' ', ink, tile);
      for (let k = 0; k < 3; k++) put(k, 1, edge, inRule ? shade(ink, 0.8) : shade(ink, 0.45), under);
      return;
    }
    if (floor === '#') {
      for (let dy = 0; dy < 2; dy++)
        for (let k = 0; k < 3; k++) {
          const h = ((x * 3 + k) * 374761393 + (y * 2 + dy) * 668265263) >>> 0;
          const r = (h ^ (h >>> 13)) % 9;
          put(k, dy, r === 0 ? ':' : r === 1 ? '.' : r === 2 ? "'" : ' ', C.rock, C.rockBg);
        }
      return;
    }
    if (floor === '|' || floor === '-') {
      const pulse = 0.7 + 0.3 * Math.sin(g.time * 4);
      for (let dy = 0; dy < 2; dy++) for (let k = 0; k < 3; k++) put(k, dy, ' ', C.pad, C.padBg);
      put(1, 0, floor === '|' ? '↔' : '↕', shade(C.pad, pulse), C.padBg);
      put(0, 1, floor === '|' ? '<' : ' ', shade(C.pad, 0.6), C.padBg);
      put(2, 1, floor === '|' ? '>' : ' ', shade(C.pad, 0.6), C.padBg);
      if (floor === '-') put(1, 1, '^', shade(C.pad, 0.6), C.padBg);
      return;
    }
    put(1, 0, '·', C.floor, C.bg);
  };

  const drawBoard = () => {
    const o = boardOrigin();
    const ox = o.x + (shake > 0 ? (Math.floor(g.time * 60) % 2 ? 1 : -1) : 0);
    if (flipAnim) {
      // A card flip: squash the old board to a line, then open the new one.
      const t = flipAnim.t;
      const st = t < 0.5 ? flipAnim.before : s;
      const k = Math.abs(Math.cos(t * Math.PI));
      const cx = ox + (st.w * TILE_W) / 2;
      const cy = o.y + (st.h * TILE_H) / 2;
      for (let i = 0; i < st.w * st.h; i++) {
        const x = i % st.w;
        const y = Math.floor(i / st.w);
        let sx = ox + x * TILE_W;
        let sy = o.y + y * TILE_H;
        if (flipAnim.axis === 'h') sx = Math.round(cx + (x * TILE_W + 1.5 - st.w * TILE_W / 2) * k - 1.5);
        else sy = Math.round(cy + (y * TILE_H + 1 - st.h * TILE_H / 2) * k - 1);
        drawCell(st, i, sx, sy);
      }
      return;
    }
    for (let i = 0; i < s.w * s.h; i++) drawCell(s, i, ox + (i % s.w) * TILE_W, o.y + Math.floor(i / s.w) * TILE_H);
    for (const b of bits.bits) {
      const x = Math.floor(b.x);
      const y = Math.floor(b.y);
      if (x >= 0 && y >= 1 && x < W && y < H - 2) g.buffer.set(x, y, b.ch, WORD.POOL![0]);
    }
  };

  const centre = (y: number, text: string, fg: Color, bg = C.black) => g.text(Math.floor((W - text.length) / 2), y, text, fg, bg);

  const drawHud = () => {
    g.rect(0, 0, W, 1, ' ', C.hud, C.hudBg);
    g.text(1, 0, 'UNSPELL', C.title, C.hudBg);
    const name = `${level + 1} ${levels[level]!.name}`;
    g.text(10, 0, name.slice(0, 28), C.hud, C.hudBg);
    g.text(40, 0, `moves ${s.moves}`, C.dim, C.hudBg);
    const mir = s.mirrored ? '↔ mirrored' : '';
    const flp = s.flipped ? '↕ flipped' : '';
    const turn = [mir, flp].filter(Boolean).join('  ');
    if (turn) g.text(W - 1 - turn.length, 0, turn, C.pad, C.hudBg);
    // The laws in force, at the bottom.
    g.rect(0, H - 2, W, 2, ' ', C.hud, C.hudBg);
    const laws = [...new Set(s.reading.rules.map((r) => `${r.noun} IS ${r.prop}`))];
    let x = 1;
    g.text(x, H - 2, 'rules:', C.dim, C.hudBg);
    x += 7;
    if (!laws.length) g.text(x, H - 2, 'none', C.dim, C.hudBg);
    for (const l of laws) {
      const [noun, , prop] = l.split(' ');
      if (x + l.length > W - 1) break;
      g.text(x, H - 2, noun!, WORD[noun!]?.[0] ?? C.hud, C.hudBg);
      g.text(x + noun!.length + 1, H - 2, 'IS', C.op, C.hudBg);
      g.text(x + noun!.length + 4, H - 2, prop!, WORD[prop!]?.[0] ?? C.hud, C.hudBg);
      x += l.length + 3;
    }
    const help = mode === 'play' ? levels[level]!.hint : '';
    g.text(1, H - 1, help.slice(0, 50), C.dim, C.hudBg);
    const keys = 'Z undo  R restart  Esc menu';
    g.text(W - 1 - keys.length, H - 1, keys, shade(C.dim, 0.8), C.hudBg);
  };

  const box = (x: number, y: number, w: number, h: number) => {
    g.rect(x, y, w, h, ' ', C.white, C.black);
    for (let i = 0; i < w; i++) {
      g.char(x + i, y, '─', C.dim, C.black);
      g.char(x + i, y + h - 1, '─', C.dim, C.black);
    }
  };

  g.draw = () => {
    g.clear(' ', C.white, C.bg);
    drawBoard();
    drawHud();
    if (mode === 'attract') {
      const big = { ink: 'self', scaleX: 2 };
      g.banner(Math.floor((W - bannerWidth('UNSPELL', big)) / 2), 2, 'UNSPELL', C.title, big);
      centre(8, 'The world is spelled out. Rewrite it.', C.hud, C.bg);
      centre(10, '[Enter] play   arrows move   Z undo   ↔ ↕ turn the board', C.white, C.bg);
    } else if (mode === 'levels') {
      g.rect(0, 1, W, H - 3, ' ', C.white, C.bg);
      const big = { ink: 'self', scaleX: 2 };
      g.banner(Math.floor((W - bannerWidth('UNSPELL', big)) / 2), 3, 'UNSPELL', C.title, big);
      centre(10, 'Pick a level. Enter to play, Esc for the title.', C.dim, C.bg);
      levelMenu.draw(g.buffer);
    } else if (mode === 'won') {
      box(20, 17, 40, 9);
      centre(19, `${levels[level]!.name.toUpperCase()}: SOLVED`, WORD.WIN![0]);
      centre(21, `in ${s.moves} moves`, C.hud);
      centre(23, level + 1 < levels.length ? '[Enter] next level   Z undo' : '[Enter] all levels solved!', C.dim);
    }
    pause.draw(g.buffer);
  };
}

/** Trim floor-only rows and columns from the edges of an editor map. */
export function cropRows(rows: readonly string[]): string[] {
  const blank = (c: string | undefined) => c === undefined || c === '.' || c === ' ';
  let top = 0;
  let bottom = rows.length - 1;
  while (top < bottom && [...rows[top]!].every(blank)) top++;
  while (bottom > top && [...rows[bottom]!].every(blank)) bottom--;
  const kept = rows.slice(top, bottom + 1);
  const w = Math.max(...kept.map((r) => r.length));
  let left = 0;
  let right = w - 1;
  while (left < right && kept.every((r) => blank(r[left]))) left++;
  while (right > left && kept.every((r) => blank(r[right]))) right--;
  return kept.map((r) => r.slice(left, right + 1).padEnd(right - left + 1, '.'));
}
