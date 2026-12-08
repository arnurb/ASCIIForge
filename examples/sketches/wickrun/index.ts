import { bannerWidth, type Color, Debris, FollowCamera, PauseMenu, rgb, shade, type Sketch, type SketchSetup, type Song, Tile, defaultTheme } from '../../../src';
import { WickBot, routeField } from './bot';
import { LEVELS, type LevelInfo } from './levels';
import { embersTaken, newWickrun, respawn, stepWickrun, type WickEvent, type WickState } from './rules';

/**
 * Wickrun, a side-scrolling platformer drawn in characters, built on the
 * engine's platformer kit. You are a lamplighter in a dark quarry: run, jump
 * and ride lifts, relight the braziers (checkpoints), gather embers, stomp
 * the mites and find the way out. Your lamp lights the rock around you.
 *
 * The title screen is played by WickBot, which plans with look-ahead runs
 * of the real rules, so it also proves each level can be finished.
 */

export const VIEW_Y = 1;
const AMBIENT = 0.22;

export interface WickrunOptions {
  /** Play these rows as a single level (from the editor). */
  map?: string[];
  /** Called with the state every step, for staging screenshots. */
  onState?: (s: WickState) => void;
}

export const wickrun: SketchSetup = makeWickrun();

export function makeWickrun(options: WickrunOptions = {}): SketchSetup {
  return (g) => setup(g, options);
}

// Colors.
const C = {
  rock: rgb(170, 150, 128),
  rockTop: rgb(196, 176, 120),
  rockInside: rgb(84, 72, 62),
  brick: rgb(200, 104, 76),
  brickJoint: rgb(120, 60, 44),
  plank: rgb(214, 168, 96),
  spike: rgb(210, 214, 226),
  lavaA: rgb(255, 120, 30),
  lavaB: rgb(255, 210, 80),
  lavaBg: rgb(70, 16, 4),
  rail: rgb(70, 78, 96),
  lift: rgb(150, 176, 214),
  ember: rgb(255, 196, 70),
  emberB: rgb(255, 120, 40),
  brazierOff: rgb(120, 112, 104),
  flameA: rgb(255, 230, 120),
  flameB: rgb(255, 130, 40),
  mite: rgb(236, 84, 70),
  spring: rgb(120, 230, 120),
  door: rgb(240, 200, 110),
  head: rgb(250, 228, 196),
  cloak: rgb(110, 170, 255),
  lamp: rgb(255, 236, 150),
  backdrop: rgb(46, 42, 58),
  hudBg: rgb(18, 16, 22),
  hud: rgb(200, 196, 210),
  dim: rgb(120, 116, 132),
  white: rgb(255, 255, 255),
  red: rgb(240, 80, 70),
  black: rgb(0, 0, 0),
};

const bar = (...s: string[]) => s.join(' ');
export const SONG: Song = {
  bpm: 108,
  stems: [
    { name: 'bass', wave: 'triangle', volume: 0.9, level: 0.7, pattern: bar('D2 . . D2 . . A1 . C2 . . C2 . . G1 .', 'Bb1 . . Bb1 . . F1 . A1 . . A1 . . E2 .') },
    { name: 'drums', volume: 0.6, level: 0.5, pattern: 'k . h . s . h . k k h . s . h h' },
    { name: 'arp', wave: 'square', volume: 0.32, level: 0, envelope: 'pluck', pattern: bar('D4 F4 A4 D5 A4 F4 C4 E4 G4 C5 G4 E4 A3 C4 E4 A4', 'Bb3 D4 F4 Bb4 F4 D4 F3 A3 C4 F4 C4 A3 A3 C#4 E4 A4') },
    { name: 'lead', wave: 'square', volume: 0.28, level: 0, envelope: 'pluck', pattern: bar('D5 - - - A4 - C5 - - - G4 - E4 - F4 -', 'D5 - - - F5 - E5 - - - C5 - A4 - - -') },
  ],
};

function hash(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function setup(g: Sketch, options: WickrunOptions): void {
  const levels: LevelInfo[] = options.map ? [{ name: 'Your level', rows: options.map }] : LEVELS;
  g.input.bind('jump', ['Space', 'ArrowUp', 'KeyW', 'KeyZ', 'KeyK']);
  g.input.bind('start', ['Enter', 'Space']);
  g.input.bind('mute', ['KeyM']);
  g.input.bind('pause', ['KeyP', 'Escape']);

  const VIEW_H = g.rows - VIEW_Y;
  const W = g.cols;
  let s = newWickrun(levels);
  let attract = true;
  const pause = new PauseMenu({ credits: g.credits, cols: g.cols, rows: g.rows, theme: { ...defaultTheme, accent: C.ember, hoverBg: rgb(70, 40, 12), border: rgb(120, 90, 50) } });
  let bot = new WickBot(routeField(s, levels[0]!.rows));
  let botLevel = s.level;
  let cam = new FollowCamera(W, VIEW_H, s.map.w, s.map.h);
  let camLevel = -1;
  const bits = new Debris();
  bits.gravity = 30;
  const light = new Float32Array(W * VIEW_H);
  let flash = 0;
  /** Cells along lift paths, drawn as faint rails. */
  let rails = new Set<number>();

  const resetCamera = () => {
    cam = new FollowCamera(W, VIEW_H, s.map.w, s.map.h);
    cam.snapTo(s.player.x, s.player.y + 1);
    camLevel = s.level;
    rails = new Set();
    // Sideways lifts leave a dotted line along their row; up-and-down ones two dotted posts.
    for (const l of s.lifts) {
      const vertical = l.x0 === l.x1;
      for (let y = Math.min(l.y0, l.y1); y <= Math.max(l.y0, l.y1); y++)
        for (let x = Math.min(l.x0, l.x1); x < Math.max(l.x0, l.x1) + l.w; x++)
          if (!vertical || x === l.x0 || x === l.x0 + l.w - 1) rails.add(Math.round(y) * s.map.w + Math.round(x));
    }
  };
  resetCamera();

  const start = (demo: boolean) => {
    s = newWickrun(levels);
    attract = demo;
    pause.hide();
    bot = new WickBot(routeField(s, levels[0]!.rows));
    botLevel = 0;
    bits.clear();
    resetCamera();
    if (!demo) g.music.play(SONG);
  };
  g.music.play(SONG);

  const sounds = (ev: WickEvent[]) => {
    if (attract) return;
    for (const e of ev) {
      if (e === 'jump') g.beep({ freq: 330, to: 660, duration: 0.09, volume: 0.35 });
      else if (e === 'spring') g.beep({ freq: 260, to: 1040, duration: 0.22, volume: 0.4 });
      else if (e === 'ember') g.beep({ freq: 1320, to: 1760, duration: 0.05, volume: 0.25, wave: 'triangle' });
      else if (e === 'stomp') g.beep({ freq: 220, to: 110, duration: 0.1, volume: 0.45 });
      else if (e === 'land') g.beep({ freq: 90, duration: 0.03, volume: 0.2, wave: 'triangle' });
      else if (e === 'die') g.jingle([392, 330, 262, 196], { step: 0.09, wave: 'square', volume: 0.35 });
      else if (e === 'checkpoint') g.jingle([523, 659, 784, 1047], { step: 0.07, wave: 'triangle', volume: 0.4 });
      else if (e === 'exit' || e === 'won') g.jingle([523, 659, 784, 1047, 784, 1047], { step: 0.1, wave: 'triangle', volume: 0.4 });
    }
  };

  const effects = (ev: WickEvent[]) => {
    const p = s.player;
    const cx = p.x + p.w / 2;
    for (const e of ev) {
      if (e === 'die') {
        bits.burst(cx, p.y + 1, g.random, { count: 18, speed: 16, life: 0.9, glyphs: "*'.,`o" });
        flash = 0.25;
      } else if (e === 'stomp') bits.burst(cx, p.y + p.h, g.random, { count: 8, speed: 9, life: 0.4, glyphs: '.,*' });
      else if (e === 'ember') bits.burst(cx, p.y + 0.5, g.random, { count: 5, speed: 7, life: 0.35, glyphs: "'*." });
      else if (e === 'checkpoint') bits.burst(cx, p.y, g.random, { count: 12, speed: 10, life: 0.7, vy: -8, glyphs: "^'*" });
    }
  };

  g.update = (dt) => {
    if (g.pressed('mute')) g.sound.muted = !g.sound.muted;
    if (pause.open) {
      const a = pause.update(g);
      if (a === 'restart') start(false);
      else if (a === 'title') start(true);
      return;
    }
    if (attract) {
      if (g.pressed('start')) return start(false);
    } else if (s.phase === 'won') {
      if (s.phaseTime > 1.2 && g.pressed('start')) return start(false);
    } else if (g.pressed('pause')) return pause.show();

    const input = attract
      ? s.phase === 'play'
        ? bot.input(s)
        : { x: 0, jump: false, jumpHeld: false }
      : { x: g.input.axis('left', 'right'), jump: g.pressed('jump'), jumpHeld: g.down('jump'), down: g.down('down') };
    const ev = stepWickrun(s, input, dt);
    sounds(ev);
    effects(ev);
    if (ev.includes('die') || s.level !== botLevel) {
      if (s.level !== botLevel) bot = new WickBot(routeField(s, levels[s.level]!.rows));
      bot.reset();
      botLevel = s.level;
    }
    if (ev.includes('checkpoint') && !attract) {
      const lit = s.braziers.filter((b) => b.lit).length;
      g.music.setLevel(lit >= 2 ? 'lead' : 'arp', 1, 1.5);
    }
    // Attract: never let the demo stall; restart the run after a win.
    if (attract) {
      if (s.phase === 'play' && bot.stuck > 8) {
        respawn(s);
        bot.reset();
      }
      if (s.phase === 'won' && s.phaseTime > 3) start(true);
    }
    if (s.level !== camLevel) resetCamera();
    if (s.phase === 'play') cam.follow(s.player.x + s.player.w / 2, s.player.y + s.player.h, dt, s.ctl.facing, s.player.onGround || s.player.platform !== undefined);
    else if (s.phase === 'dying' && s.phaseTime > 0.9) cam.snapTo(s.checkpoints.spawn.x, s.checkpoints.spawn.y + 1);
    bits.step(dt);
    flash = Math.max(0, flash - dt);
    options.onState?.(s);
  };

  // ---------------------------------------------------------------------------
  // Drawing

  const addLight = (wx: number, wy: number, radius: number, strength: number) => {
    const ox = cam.ix;
    const oy = cam.iy;
    const r2 = radius * radius;
    const sx0 = Math.max(0, Math.floor(wx - radius) - ox);
    const sx1 = Math.min(W - 1, Math.ceil(wx + radius) - ox);
    const sy0 = Math.max(0, Math.floor(wy - radius / 2) - oy);
    const sy1 = Math.min(VIEW_H - 1, Math.ceil(wy + radius / 2) - oy);
    for (let sy = sy0; sy <= sy1; sy++) {
      const dy = (oy + sy + 0.5 - wy) * 2;
      for (let sx = sx0; sx <= sx1; sx++) {
        const dx = ox + sx + 0.5 - wx;
        const d2 = dx * dx + dy * dy;
        if (d2 >= r2) continue;
        const k = 1 - Math.sqrt(d2) / radius;
        light[sy * W + sx]! += strength * k * k * (3 - 2 * k);
      }
    }
  };

  const lightAt = (sx: number, sy: number) => Math.min(1.15, light[sy * W + sx] ?? AMBIENT);

  const computeLight = () => {
    light.fill(AMBIENT);
    const p = s.player;
    if (s.phase !== 'dying') addLight(p.x + p.w / 2, p.y + 0.6, 19 + Math.sin(g.time * 9) * 0.4 + Math.sin(g.time * 23) * 0.25, 1.05);
    for (const b of s.braziers) if (b.lit && cam.sees(b.x - 12, b.y - 6, 24, 12)) addLight(b.x + 0.5, b.y - 0.5, 11 + Math.sin(g.time * 7 + b.x) * 0.4, 0.95);
    // Lava glows, every third cell to keep it cheap.
    const { map } = s;
    const x0 = Math.max(0, cam.ix - 4);
    const x1 = Math.min(map.w - 1, cam.ix + W + 4);
    const y0 = Math.max(0, cam.iy - 3);
    const y1 = Math.min(map.h - 1, cam.iy + VIEW_H + 3);
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++)
        if (x % 3 === 0 && map.get(x, y) === Tile.Hazard && map.glyph(x, y) === '~') addLight(x + 0.5, y, 7, 0.45);
    for (const e of s.embers) if (!e.taken && cam.sees(e.x - 3, e.y - 2, 6, 4)) addLight(e.x + 0.35, e.y + 0.35, 3.5, 0.35);
  };

  /** Draw a world cell, dimmed by the dark but never below `min`, so hazards stay readable. */
  const put = (wx: number, wy: number, ch: string, fg: Color, min = 0) => {
    const sx = wx - cam.ix;
    const sy = wy - cam.iy;
    if (sx < 0 || sy < 0 || sx >= W || sy >= VIEW_H) return;
    g.buffer.set(sx, sy + VIEW_Y, ch, shade(fg, Math.max(min, lightAt(sx, sy))));
  };
  /** Like put, but self-lit: not dimmed by the dark. */
  const glow = (wx: number, wy: number, ch: string, fg: Color, bg?: Color) => {
    const sx = wx - cam.ix;
    const sy = wy - cam.iy;
    if (sx < 0 || sy < 0 || sx >= W || sy >= VIEW_H) return;
    g.buffer.set(sx, sy + VIEW_Y, ch, fg, bg);
  };

  const drawTiles = () => {
    const { map } = s;
    const rows = s.levels[s.level]!.rows;
    const ox = cam.ix;
    const oy = cam.iy;
    const t = g.time;
    for (let sy = 0; sy < VIEW_H; sy++) {
      const ty = oy + sy;
      for (let sx = 0; sx < W; sx++) {
        const tx = ox + sx;
        const L = lightAt(sx, sy);
        const tile = map.get(tx, ty);
        const ch = map.glyph(tx, ty);
        const y = sy + VIEW_Y;
        if (tile === Tile.Empty) {
          if (rows[ty]?.[tx] === ':') g.buffer.set(sx, y, ':', shade(C.lift, Math.max(0.35, L)));
          else if (rails.has(ty * map.w + tx)) g.buffer.set(sx, y, '.', shade(C.rail, Math.max(0.5, L)));
          else {
            // Far wall: sparse marks that scroll at half speed.
            const bx = sx + (ox >> 1);
            const by = sy + (oy >> 1);
            const h = hash(bx, by);
            if (h < 0.05) g.buffer.set(sx, y, h < 0.012 ? ':' : '.', shade(C.backdrop, 0.6 + L * 0.8));
          }
          continue;
        }
        if (tile === Tile.Solid) {
          const open = (dx: number, dy: number) => map.get(tx + dx, ty + dy) !== Tile.Solid;
          const top = ty > 0 && open(0, -1);
          const edge = top || open(-1, 0) || open(1, 0) || open(0, 1);
          if (ch === '=') {
            const joint = (tx + (ty % 2) * 2) % 4 === 0;
            g.buffer.set(sx, y, joint ? '|' : '=', shade(joint ? C.brickJoint : C.brick, L), shade(rgb(44, 18, 12), L));
          } else if (edge) g.buffer.set(sx, y, '#', shade(top ? C.rockTop : C.rock, L), shade(rgb(30, 26, 22), L));
          else {
            const h = hash(tx, ty);
            g.buffer.set(sx, y, h < 0.3 ? ':' : h < 0.6 ? '.' : ' ', shade(C.rockInside, L), shade(rgb(20, 17, 15), L));
          }
        } else if (tile === Tile.OneWay) g.buffer.set(sx, y, '-', shade(C.plank, Math.max(0.3, L)));
        else if (tile === Tile.SlopeUp || tile === Tile.SlopeDown) g.buffer.set(sx, y, ch, shade(C.rockTop, L), shade(rgb(30, 26, 22), L));
        else if (tile === Tile.Hazard) {
          if (ch === '~') {
            const w = Math.sin(t * 3 + tx * 0.7) + Math.sin(t * 1.7 - tx * 0.3);
            const surface = map.get(tx, ty - 1) !== Tile.Hazard;
            g.buffer.set(sx, y, surface ? (w > 0.6 ? '^' : w > -0.4 ? '~' : '-') : '~', w > 0.8 ? C.lavaB : C.lavaA, C.lavaBg);
          } else g.buffer.set(sx, y, ch, shade(C.spike, Math.max(0.35, L)));
        }
      }
    }
  };

  const drawThings = () => {
    const t = g.time;
    // Exit door.
    const ex = Math.round(s.exit.x + 0.5);
    const ey = Math.round(s.exit.y);
    const pulse = 0.65 + 0.35 * Math.sin(t * 4);
    ['/^\\', '|:|', '|:|'].forEach((row, j) =>
      [...row].forEach((c, i) => (c === ':' ? glow(ex - 1 + i, ey + j, ':', shade(C.door, pulse), rgb(50, 36, 10)) : put(ex - 1 + i, ey + j, c, C.door, 0.5))),
    );
    // Lifts.
    for (const l of s.lifts) {
      const lx = Math.round(l.x);
      const ly = Math.round(l.y);
      for (let i = 0; i < l.w; i++) put(lx + i, ly, i === 0 ? '[' : i === l.w - 1 ? ']' : '=', C.lift, 0.55);
    }
    // Braziers.
    for (const b of s.braziers) {
      put(b.x, b.y, 'Y', b.lit ? C.flameB : C.brazierOff, 0.5);
      if (b.lit) {
        const f = Math.floor(t * 10 + b.x) % 3;
        glow(b.x, b.y - 1, ["^", "'", '*'][f]!, f === 1 ? C.flameA : C.flameB);
        if (hash(Math.floor(t * 6), b.x) < 0.4) glow(b.x + (hash(b.x, Math.floor(t * 6)) < 0.5 ? -1 : 1), b.y - 2, "'", C.flameA);
      }
    }
    // Springs.
    for (const sp of s.springs) put(Math.floor(sp.x), Math.floor(sp.y), sp.t > 0 ? '=' : 'Z', C.spring, 0.55);
    // Embers.
    for (const e of s.embers) {
      if (e.taken) continue;
      const tw = Math.sin(t * 6 + e.x * 1.3);
      glow(Math.floor(e.x), Math.floor(e.y), tw > 0.6 ? '+' : '*', tw > 0 ? C.ember : C.emberB);
    }
    // Mites.
    for (const m of s.mites) {
      const b = m.body;
      if (m.squash > 0.5) continue;
      const mx = Math.round(b.x);
      const my = Math.round(b.y + b.h) - 1;
      if (m.squash > 0) put(mx, my, '_', C.mite, 0.6);
      else put(mx, my, Math.floor(m.walk * 6) % 2 ? 'Ж' : 'ж', C.mite, 0.6);
    }
    // Player.
    const p = s.player;
    const blink = s.grace > 0 && Math.floor(s.grace * 12) % 2 === 0;
    if (s.phase !== 'dying' && !blink) {
      const px = Math.round(p.x + p.w / 2 - 0.5);
      const feet = Math.round(p.y + p.h);
      const run = p.onGround && Math.abs(p.vx) > 1;
      const body = !p.onGround && !p.platform ? (p.vy < 0 ? 'Y' : 'A') : run ? (Math.floor(s.stride / 1.6) % 2 ? 'λ' : 'A') : 'A';
      glow(px, feet - 2, 'o', C.head);
      glow(px, feet - 1, body, C.cloak);
      glow(px + s.ctl.facing, feet - 1, '¤', C.lamp);
    }
    // Debris, in world units.
    for (const b of bits.bits) {
      const age = 1 - b.life / b.max;
      glow(Math.floor(b.x), Math.floor(b.y), b.ch, age < 0.4 ? C.flameA : age < 0.75 ? C.flameB : rgb(120, 50, 20));
    }
  };

  const centre = (y: number, text: string, fg: Color, bg = C.black) => g.text(Math.floor((W - text.length) / 2), y, text, fg, bg);
  const clock = (secs: number) => `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(Math.floor(secs) % 60).padStart(2, '0')}`;

  const drawHud = () => {
    g.rect(0, 0, W, 1, ' ', C.hud, C.hudBg);
    g.text(1, 0, 'WICKRUN', C.ember, C.hudBg);
    const name = `${s.level + 1} ${s.levels[s.level]!.name}`;
    g.text(10, 0, name.slice(0, 26), C.hud, C.hudBg);
    const total = s.banked + embersTaken(s);
    g.text(38, 0, `* ${String(total).padStart(2)}`, C.ember, C.hudBg);
    g.text(45, 0, `DEATHS ${s.deaths}`, C.dim, C.hudBg);
    g.text(56, 0, `TIME ${clock(s.time)}`, C.dim, C.hudBg);
    const lit = s.braziers.filter((b) => b.lit).length;
    const marks = s.braziers.map((b) => (b.lit ? 'Y' : 'y')).join('');
    g.text(W - 2 - marks.length, 0, marks, lit ? C.flameB : C.dim, C.hudBg);
  };

  g.draw = () => {
    g.clear(' ', C.white, C.black);
    computeLight();
    drawTiles();
    drawThings();
    drawHud();
    if (flash > 0) for (let x = 0; x < W; x++) g.char(x, VIEW_Y, '!', C.red, rgb(90, 10, 10));
    if (attract) {
      g.rect(14, 8, 52, 13, ' ', C.white, C.black);
      const title = 'WICKRUN';
      const big = { ink: 'self', scaleX: 2 };
      g.banner(Math.floor((W - bannerWidth(title, big)) / 2), 9, title, C.ember, big);
      centre(15, 'Relight the braziers. Find the way out.', C.hud);
      centre(17, '[Enter] start   arrows run   Space jump', C.white);
      centre(19, 'down + jump drops through planks', C.dim);
    } else if (s.phase === 'cleared') {
      g.rect(18, 10, 44, 9, ' ', C.white, C.black);
      centre(12, `${s.levels[s.level]!.name.toUpperCase()}: CLEARED`, C.ember);
      centre(14, `${embersTaken(s)} of ${s.embers.length} embers`, C.hud);
      centre(16, `next: ${s.levels[s.level + 1]?.name ?? ''}`, C.dim);
    } else if (s.phase === 'won') {
      g.rect(14, 8, 52, 14, ' ', C.white, C.black);
      const title = 'OUT';
      const big = { ink: 'self', scaleX: 2 };
      g.banner(Math.floor((W - bannerWidth(title, big)) / 2), 9, title, C.ember, big);
      centre(15, `Out of the dark in ${clock(s.time)}`, C.white);
      centre(17, `${s.banked + embersTaken(s)} embers   ${s.deaths} deaths`, C.hud);
      if (s.phaseTime > 1.2) centre(19, '[Enter] run again', C.dim);
    } else if (s.time < 4 && s.level === 0) centre(VIEW_Y + 2, ' arrows run  Space jump  down+Space drop  Esc menu  M mute ', C.dim);
    pause.draw(g.buffer);
  };
}
