import { bannerWidth, type Color, Debris, defaultTheme, Menu, PauseMenu, rgb, shade, type Sketch, type SketchSetup, type Song } from '../../../src';
import { LEVELS, type LevelInfo } from './levels';
import { type AEvent, type AState, clone, type Dir, kindOf, MOVE_KEYS, parseKey, parseLevel, PROP_TILE, propsOf, readRules, ruleKey, ruleStatus, step, TILE_NAME } from './rules';

/**
 * Afterglyph, a rule-pushing puzzle where rules name characters and every
 * rule arrives late. [#] IS PUSH makes everything drawn with # pushable;
 * IS 3 means the world obeys it three moves from now, and keeps obeying it
 * for three moves after you break it.
 *
 * The title screen replays each level's proven solution.
 */

export interface AfterglyphOptions {
  /** Play these rows as a single level (from the editor). */
  map?: string[];
  /** Called with the state every step, for staging screenshots. */
  onState?: (s: AState) => void;
}

export const afterglyph: SketchSetup = makeAfterglyph();

export function makeAfterglyph(options: AfterglyphOptions = {}): SketchSetup {
  return (g) => setup(g, options);
}

/** Screen cells per board tile: 4 wide fits PUSH, and 4x2 is close to square. */
export const TILE_W = 4;
export const TILE_H = 2;

const C = {
  bg: rgb(10, 11, 16),
  floor: rgb(38, 40, 54),
  hud: rgb(200, 198, 214),
  hudBg: rgb(18, 19, 27),
  dim: rgb(116, 116, 138),
  title: rgb(140, 220, 255),
  white: rgb(255, 255, 255),
  black: rgb(0, 0, 0),
  is: rgb(250, 250, 250),
  isBg: rgb(66, 66, 80),
  pending: rgb(255, 196, 90),
  ending: rgb(255, 120, 150),
  on: rgb(140, 255, 170),
};

/** How each symbol looks: ink, background, and its 4x2 art made only of itself. */
const GLYPH: Record<string, { ink: Color; bg: Color; art: [string, string] }> = {
  '@': { ink: rgb(255, 236, 120), bg: rgb(10, 11, 16), art: [' @@ ', ' @@ '] },
  '#': { ink: rgb(176, 182, 204), bg: rgb(44, 47, 62), art: ['####', '####'] },
  '~': { ink: rgb(110, 170, 255), bg: rgb(14, 34, 78), art: ['~ ~ ', ' ~ ~'] },
  '+': { ink: rgb(226, 170, 110), bg: rgb(62, 40, 22), art: ['+  +', ' ++ '] },
  '*': { ink: rgb(255, 226, 100), bg: rgb(10, 11, 16), art: [' ** ', '*  *'] },
  '%': { ink: rgb(110, 210, 120), bg: rgb(18, 46, 26), art: ['%%%%', '%%%%'] },
};

/** Property tiles: ink and tile colour. */
const PROP: Record<string, [Color, Color]> = {
  YOU: [rgb(255, 236, 120), rgb(84, 70, 16)],
  PUSH: [rgb(226, 170, 110), rgb(80, 48, 20)],
  STOP: [rgb(255, 120, 110), rgb(92, 24, 24)],
  WIN: [rgb(150, 255, 140), rgb(22, 80, 30)],
  SINK: [rgb(110, 190, 255), rgb(16, 46, 96)],
};

const bar = (...s: string[]) => s.join(' ');
export const SONG: Song = {
  bpm: 84,
  stems: [
    { name: 'bass', wave: 'triangle', volume: 0.8, level: 0.6, pattern: bar('D2 . . . . . A1 . F1 . . . . . C2 .', 'G1 . . . . . D2 . A1 . . . C2 . A1 .') },
    { name: 'keys', wave: 'square', volume: 0.2, level: 0.6, envelope: 'pluck', pattern: bar('D4 . F4 . A4 . . . F4 . A4 . C5 . . .', 'G4 . B4 . D5 . . . E4 . A4 . C#5 . . .') },
    // The echo: the keys line again, late and quiet.
    { name: 'echo', wave: 'triangle', volume: 0.16, level: 0.5, envelope: 'pluck', pattern: bar('. . . D5 . F5 . A5 . . . F5 . A5 . C6', '. . . G5 . B5 . D6 . . . E5 . A5 . C#6') },
    { name: 'bell', wave: 'triangle', volume: 0.3, level: 0, envelope: 'pluck', pattern: bar('A5 - - - F5 - - - D6 - - - A5 - - -', 'B5 - - - G5 - - - A5 - - - E5 - - -') },
  ],
};

const SOLVED_KEY = 'asciiforge.afterglyph.solved';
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

/** Rule text pieces with colours, for the HUD. */
function ruleParts(key: string): [string, Color][] {
  const r = parseKey(key);
  const name = (gl: string): [string, Color] => [`[${gl}]`, GLYPH[gl]?.ink ?? C.hud];
  return [name(r.glyph), [r.delay ? `IS ${r.delay}` : 'IS', C.is], r.then.length === 1 ? name(r.then) : [r.then, PROP[r.then]?.[0] ?? C.hud]];
}

type Mode = 'attract' | 'levels' | 'play' | 'won';

function setup(g: Sketch, options: AfterglyphOptions): void {
  const levels: LevelInfo[] = options.map ? [{ name: 'Your level', hint: 'Made in the editor.', rows: cropRows(options.map) }] : LEVELS;
  g.input.bind('start', ['Enter']);
  g.input.bind('wait', ['Space', 'Period', 'KeyX']);
  g.input.bind('undo', ['KeyZ', 'Backspace', 'KeyU']);
  g.input.bind('restart', ['KeyR']);
  g.input.bind('mute', ['KeyM']);
  g.input.bind('pause', ['Escape', 'KeyP']);

  const W = g.cols;
  const H = g.rows;
  const theme = { ...defaultTheme, accent: C.title, hoverBg: rgb(20, 50, 70), border: rgb(70, 120, 150) };
  const pause = new PauseMenu({ cols: W, rows: H, theme, extra: options.map ? [] : [{ label: 'Levels', action: 'levels' }] });
  const solved = loadSolved();
  const bits = new Debris();
  bits.gravity = 14;

  let mode: Mode = options.map ? 'play' : 'attract';
  let level = 0;
  let s = parseLevel(levels[0]!.rows);
  let history: AState[] = [];
  let modeTime = 0;
  /** Cells whose things just changed under a rule arriving, glowing for a moment. */
  let glow = new Map<number, number>();
  let shake = 0;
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

  const sounds = (ev: AEvent[]) => {
    if (mode === 'attract') return;
    if (ev.includes('win')) g.jingle([587, 698, 880, 1175, 880, 1175, 1397], { step: 0.09, wave: 'triangle', volume: 0.4 });
    if (ev.includes('arrive')) g.jingle([880, 1319, 1760], { step: 0.05, wave: 'triangle', volume: 0.22 });
    else if (ev.includes('fade')) g.jingle([660, 440, 330], { step: 0.06, wave: 'triangle', volume: 0.2 });
    if (ev.includes('rule')) g.jingle([659, 988], { step: 0.07, wave: 'square', volume: 0.18 });
    else if (ev.includes('unrule')) g.jingle([494, 330], { step: 0.07, wave: 'square', volume: 0.16 });
    if (ev.includes('rewrite')) g.beep({ freq: 200, to: 900, duration: 0.3, volume: 0.25, wave: 'triangle' });
    if (ev.includes('sink')) g.beep({ freq: 300, to: 70, duration: 0.25, volume: 0.35, wave: 'triangle' });
    else if (ev.includes('push')) g.beep({ freq: 130, duration: 0.05, volume: 0.3, wave: 'square' });
    else if (ev[0] === 'bump') g.beep({ freq: 70, duration: 0.05, volume: 0.25, wave: 'triangle' });
    else if (ev.includes('wait')) g.beep({ freq: 330, duration: 0.03, volume: 0.08, wave: 'triangle' });
    else if (ev.includes('move')) g.beep({ freq: 440, duration: 0.02, volume: 0.08, wave: 'triangle' });
  };

  const doMove = (dir: Dir | 'wait') => {
    const before = clone(s);
    const ev = step(s, dir);
    sounds(ev);
    if (ev[0] === 'bump') {
      shake = 0.12;
      return;
    }
    history.push(before);
    const o = boardOrigin();
    // Glow what changed symbol; splash what sank.
    const was = new Map(before.things.filter((t) => kindOf(t.ch) === 'glyph').map((t) => [t.y * s.w + t.x, t.ch]));
    if (ev.includes('rewrite')) for (const t of s.things) if (kindOf(t.ch) === 'glyph' && was.get(t.y * s.w + t.x) !== t.ch) glow.set(t.y * s.w + t.x, 0.9);
    if (ev.includes('sink')) {
      const now = new Set(s.things.map((t) => t.y * s.w + t.x));
      for (const t of before.things)
        if (kindOf(t.ch) === 'glyph' && !now.has(t.y * s.w + t.x))
          bits.burst(o.x + t.x * TILE_W + 2, o.y + t.y * TILE_H + 1, g.random, { count: 8, speed: 8, life: 0.5, glyphs: "~o.'" });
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
    g.beep({ freq: 520, to: 360, duration: 0.06, volume: 0.15, wave: 'triangle' });
  };

  const restart = () => {
    history.push(clone(s));
    s = parseLevel(levels[level]!.rows);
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
    for (const [c, t] of glow) t - dt <= 0 ? glow.delete(c) : glow.set(c, t - dt);
    shake = Math.max(0, shake - dt);
    bits.step(dt);

    if (mode === 'attract') {
      if (g.pressed('start') || g.pressed('wait')) {
        mode = 'levels';
        levelMenu.index = firstUnsolved();
        return;
      }
      demoClock += dt;
      const sol = levels[demoLevel]!.solution ?? '';
      if (demoClock >= 0.2) {
        demoClock = 0;
        if (s.won || demoMove >= sol.length) {
          if (modeTime > 1.6) {
            demoLevel = (demoLevel + 1) % levels.length;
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
      if (modeTime > 0.6 && (g.pressed('start') || g.pressed('wait'))) {
        if (level + 1 < levels.length) play(level + 1);
        else {
          mode = 'levels';
          levelMenu.index = 0;
        }
      } else if (g.pressed('undo')) {
        undo();
        mode = 'play';
      }
      options.onState?.(s);
      return;
    }
    if (g.pressed('undo')) undo();
    else if (g.pressed('restart')) restart();
    else if (g.pressed('wait')) doMove('wait');
    else
      for (const d of ['left', 'right', 'up', 'down'] as Dir[])
        if (g.pressed(d)) {
          doMove(d);
          break;
        }
    options.onState?.(s);
  };

  // ---------------------------------------------------------------------------
  // Drawing

  const PANEL = 4;
  const boardOrigin = () => {
    const top = mode === 'attract' ? 11 : 2;
    return { x: Math.floor((W - s.w * TILE_W) / 2), y: top + Math.max(0, Math.floor((H - PANEL - 1 - top - s.h * TILE_H) / 2)) };
  };

  const put = (x: number, y: number, ch: string, fg: Color, bg: Color) => {
    if (x >= 0 && y >= 1 && x < W && y < H - PANEL) g.buffer.set(x, y, ch, fg, bg);
  };
  const putText = (x: number, y: number, text: string, fg: Color, bg: Color) => {
    for (let k = 0; k < text.length; k++) put(x + k, y, text[k]!, fg, bg);
  };

  /** Status of each rule tile on the board: on, or arriving in k. */
  const tileStatus = () => {
    const status = new Map(ruleStatus(s).map((r) => [r.key, r]));
    const out = new Map<number, { on: boolean; k?: number }>();
    for (const r of readRules(s)) {
      const st = status.get(ruleKey(r));
      const v = st?.on ? { on: true } : { on: false, k: st?.change };
      for (const i of r.tiles!) {
        const prev = out.get(i);
        if (!prev || (prev.on && !v.on)) out.set(i, v);
      }
    }
    return out;
  };

  const drawBoard = () => {
    const o = boardOrigin();
    const ox = o.x + (shake > 0 ? (Math.floor(g.time * 60) % 2 ? 1 : -1) : 0);
    const oy = o.y;
    // Floor.
    for (let y = 0; y < s.h; y++)
      for (let x = 0; x < s.w; x++) {
        for (let dy = 0; dy < TILE_H; dy++) for (let dx = 0; dx < TILE_W; dx++) put(ox + x * TILE_W + dx, oy + y * TILE_H + dy, ' ', C.floor, C.bg);
        put(ox + x * TILE_W + 1, oy + y * TILE_H, '·', C.floor, C.bg);
      }
    // A thin frame round the board, so its edge reads as a wall.
    for (let x = -1; x <= s.w * TILE_W; x++) {
      put(ox + x, oy - 1, '─', C.dim, C.bg);
      put(ox + x, oy + s.h * TILE_H, '─', C.dim, C.bg);
    }
    for (let y = -1; y <= s.h * TILE_H; y++) {
      put(ox - 1, oy + y, y === -1 ? '┌' : y === s.h * TILE_H ? '└' : '│', C.dim, C.bg);
      put(ox + s.w * TILE_W, oy + y, y === -1 ? '┐' : y === s.h * TILE_H ? '┘' : '│', C.dim, C.bg);
    }
    const tiles = tileStatus();
    // Symbols first (you on top), then rule tiles, which float.
    const order = s.things.map((t, i) => ({ t, i })).sort((a, b) => layer(a.t) - layer(b.t));
    for (const { t, i } of order) {
      const sx = ox + t.x * TILE_W;
      const sy = oy + t.y * TILE_H;
      const gl = glow.get(t.y * s.w + t.x) ?? 0;
      const kind = kindOf(t.ch);
      if (kind === 'glyph') {
        const look = GLYPH[t.ch]!;
        const props = propsOf(s, t);
        let ink = look.ink;
        if (props.has('WIN')) ink = shade(ink, 0.85 + 0.3 * Math.sin(g.time * 6 + t.x + t.y));
        if (props.has('YOU') && mode === 'won' && Math.floor(modeTime * 6) % 2 === 0) ink = C.white;
        const bg = gl > 0 ? shade(look.bg, 1 + gl * 2) : look.bg;
        const wave = t.ch === '~' ? Math.floor(g.time * 2 + t.x) % 2 : 0;
        for (let dy = 0; dy < TILE_H; dy++) {
          const row = look.art[(dy + wave) % 2]!;
          for (let dx = 0; dx < TILE_W; dx++) {
            const ch = row[dx]!;
            // Transparent art lets the floor (or water under you) show.
            if (ch === ' ' && look.bg === C.bg) continue;
            put(sx + dx, sy + dy, ch, ink, bg);
          }
        }
        continue;
      }
      // Rule tiles.
      let ink: Color;
      let bg: Color;
      let text: string;
      if (kind === 'name') {
        const gch = TILE_NAME[t.ch]!;
        ink = GLYPH[gch]!.ink;
        bg = shade(GLYPH[gch]!.bg === C.bg ? rgb(50, 50, 60) : GLYPH[gch]!.bg, 1.2);
        text = `[${gch}]`;
      } else if (kind === 'is') {
        ink = C.is;
        bg = C.isBg;
        text = t.ch === '0' ? 'IS' : `IS ${t.ch}`;
      } else {
        const p = PROP_TILE[t.ch]!;
        [ink, bg] = PROP[p]!;
        text = p;
      }
      const st = tiles.get(i);
      if (st && !st.on) bg = shade(bg, 0.75 + 0.15 * Math.sin(g.time * 8));
      const pad = Math.floor((TILE_W - text.length) / 2);
      for (let dx = 0; dx < TILE_W; dx++) put(sx + dx, sy, text[dx - pad] ?? ' ', ink, bg);
      const under = shade(bg, 0.6);
      const foot = st ? (st.on ? '════' : st.k ? `in ${st.k}`.padStart(4) : '····') : '    ';
      const footInk = st ? (st.on ? C.on : C.pending) : ink;
      for (let dx = 0; dx < TILE_W; dx++) put(sx + dx, sy + 1, foot[dx]!, footInk, under);
    }
    for (const b of bits.bits) {
      const x = Math.floor(b.x);
      const y = Math.floor(b.y);
      put(x, y, b.ch, GLYPH['~']!.ink, C.bg);
    }
  };

  const centre = (y: number, text: string, fg: Color, bg = C.black) => g.text(Math.floor((W - text.length) / 2), y, text, fg, bg);

  const drawHud = () => {
    g.rect(0, 0, W, 1, ' ', C.hud, C.hudBg);
    g.text(1, 0, 'AFTERGLYPH', C.title, C.hudBg);
    const name = `${level + 1} ${levels[level]!.name}`;
    g.text(13, 0, name.slice(0, 26), C.hud, C.hudBg);
    const clock = `move ${s.t}`;
    g.text(W - 1 - clock.length, 0, clock, C.dim, C.hudBg);
    if (!s.won && !s.things.some((t) => propsOf(s, t).has('YOU'))) {
      const msg = 'nothing is YOU: Space waits, Z undoes';
      g.text(Math.floor((W - msg.length) / 2), 0, msg, C.ending, C.hudBg);
    }
    // The rules: on, arriving, or fading.
    const top = H - PANEL;
    g.rect(0, top, W, PANEL, ' ', C.hud, C.hudBg);
    g.text(1, top, 'rules', C.dim, C.hudBg);
    let x = 7;
    let y = top;
    const st = ruleStatus(s).sort((a, b) => Number(b.on) - Number(a.on));
    for (const r of st) {
      const parts = ruleParts(r.key);
      const tail = r.on ? (r.change ? ` ends in ${r.change}` : '') : ` in ${r.change}`;
      const len = parts.reduce((n, [t]) => n + t.length + 1, 0) + tail.length;
      if (x + len > W - 1) {
        x = 7;
        y++;
        if (y >= H - 2) break;
      }
      const tint = r.on ? 1 : 0.55;
      for (const [t, c] of parts) {
        g.text(x, y, t, shade(c, tint), C.hudBg);
        x += t.length + 1;
      }
      if (tail) g.text(x - 1, y, tail, r.on ? C.ending : C.pending, C.hudBg);
      x += tail.length + 2;
    }
    if (!st.length) g.text(x, y, 'none', C.dim, C.hudBg);
    const help = mode === 'play' ? levels[level]!.hint : '';
    g.text(1, H - 1, help.slice(0, W - 30), C.dim, C.hudBg);
    const keys = 'Space wait  Z undo  Esc';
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
    // The title is drawn with a symbol that rewrites itself every few seconds.
    const inkGlyph = '#~+*%@'[Math.floor(g.time / 2.5) % 6]!;
    const inkColor = GLYPH[inkGlyph]!.ink;
    if (mode === 'attract') {
      const big = { ink: inkGlyph, scaleX: 1 };
      g.banner(Math.floor((W - bannerWidth('AFTERGLYPH', big)) / 2), 2, 'AFTERGLYPH', inkColor, big);
      centre(8, 'Rules name symbols. Every rule arrives late.', C.hud, C.bg);
      centre(9, '[Enter] play   arrows move   Space waits   Z undo', C.white, C.bg);
    } else if (mode === 'levels') {
      g.rect(0, 1, W, H - 1 - PANEL, ' ', C.white, C.bg);
      const big = { ink: inkGlyph, scaleX: 1 };
      g.banner(Math.floor((W - bannerWidth('AFTERGLYPH', big)) / 2), 3, 'AFTERGLYPH', inkColor, big);
      centre(10, 'Pick a level. Enter to play, Esc for the title.', C.dim, C.bg);
      levelMenu.draw(g.buffer);
    } else if (mode === 'won') {
      // Under the board when there is room, so the winning move stays in view.
      const y = Math.min(H - PANEL - 7, boardOrigin().y + s.h * TILE_H + 1);
      box(20, y, 40, 7);
      centre(y + 1, `${levels[level]!.name.toUpperCase()}: SOLVED`, PROP.WIN![0]);
      centre(y + 3, `in ${s.t} moves`, C.hud);
      centre(y + 5, level + 1 < levels.length ? '[Enter] next level   Z undo' : '[Enter] all levels solved!', C.dim);
    }
    pause.draw(g.buffer);
  };
}

/** Draw order: water and walls low, rule tiles above, YOU on top. */
function layer(t: { ch: string }): number {
  const k = kindOf(t.ch);
  if (k !== 'glyph') return 5;
  return { '~': 0, '#': 1, '%': 1, '+': 2, '*': 3, '@': 6 }[t.ch] ?? 2;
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
