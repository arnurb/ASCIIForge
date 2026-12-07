import { bannerWidth, Debris, PauseMenu, type SketchSetup } from '../../../src';
import {
  ARC,
  BUILD_TIME,
  type BuildOrder,
  CORE_HP,
  CORE_R,
  costOf,
  type Foe,
  newRingward,
  PADDLE_MAX,
  type RingControls,
  type RingEvent,
  type RingState,
  SLOTS,
  slotPos,
  slotUnderPaddle,
  stepRingward,
  TAU,
  type TowerKind,
  towerRange,
  WAVES,
} from './rules';

export * from './rules';

/**
 * Ringward, a radial tower defense drawn in characters. A glyph-shaded core
 * sits in the middle; foes walk in from every edge. You fly a curved paddle
 * around the core (Left/Right to orbit, Up/Down to slide in and out, or just
 * point with the mouse), bat foes back out, and smash them into each other.
 * Shards from kills buy towers on the eight slots around the core.
 */

const TOWER_GLYPH: Record<TowerKind, string> = { bolt: '[+]', pulse: '(o)', frost: '{*}' };
const FOE_GLYPH: Record<Foe['kind'], string> = { mite: 'o', dart: '>', brute: '@', splitter: '%', spitter: '&', spit: '*' };
/** Core shading from the middle out. */
const CORE_RAMP = '@@%%##**++==-:';

export interface RingwardOptions {
  /** Called each step with the state, for staging screenshots and tests. */
  onState?: (s: RingState) => void;
}

export function makeRingward(opts: RingwardOptions = {}): SketchSetup {
  return (g) => {
    g.input.bind('start', ['Digit1', 'Space', 'Enter']);
    g.input.bind('strike', ['Space', 'KeyJ']);
    g.input.bind('call', ['Enter']);
    g.input.bind('mute', ['KeyM']);
    g.input.bind('b1', ['Digit1']);
    g.input.bind('b2', ['Digit2']);
    g.input.bind('b3', ['Digit3']);
    g.input.bind('b4', ['Digit4']);
    g.input.bind('b5', ['Digit5']);

    const W = g.cols;
    const H = g.rows * 2;
    let s = newRingward(W, H, 'attract');
    const pause = new PauseMenu({ credits: g.credits, cols: g.cols, rows: g.rows });
    const debris = new Debris();
    debris.gravity = 0;
    let shake = 0;
    let mouseAt = { x: Number.NaN, y: Number.NaN };
    let useMouse = false;
    let note = { text: '', t: 0 };

    const white = g.color('white');
    const dim = g.rgb(95, 100, 115);
    const faint = g.rgb(45, 48, 58);
    const paddleFg = g.rgb(120, 230, 255);
    const shardFg = g.rgb(255, 210, 90);
    const foeFg: Record<Foe['kind'], number> = {
      mite: g.rgb(140, 220, 110),
      dart: g.rgb(255, 160, 70),
      brute: g.rgb(235, 80, 70),
      splitter: g.rgb(240, 220, 90),
      spitter: g.rgb(220, 110, 230),
      spit: g.rgb(255, 130, 200),
    };
    const towerFg: Record<TowerKind, number> = { bolt: g.rgb(255, 220, 120), pulse: g.rgb(140, 200, 255), frost: g.rgb(170, 240, 255) };
    const burstFade = [g.rgb(255, 240, 180), g.rgb(240, 160, 80), g.rgb(160, 80, 60), g.rgb(70, 40, 40)];

    const sounds: Partial<Record<RingEvent, () => void>> = {
      deflect: () => g.beep({ freq: 380, duration: 0.05 }),
      strike: () => g.beep({ freq: 620, to: 900, duration: 0.07 }),
      smash: () => g.beep({ freq: 180 + g.random.int(0, 4) * 40, duration: 0.05, wave: 'square', volume: 0.5 }),
      kill: () => g.beep({ freq: 760 + g.random.int(0, 3) * 90, duration: 0.04, volume: 0.4 }),
      out: () => g.beep({ freq: 1100, to: 1500, duration: 0.05, volume: 0.35 }),
      core: () => g.beep({ freq: 140, to: 60, duration: 0.25 }),
      build: () => g.jingle([523, 784], { step: 0.06 }),
      upgrade: () => g.jingle([523, 659, 988], { step: 0.05 }),
      deny: () => g.beep({ freq: 120, duration: 0.08, wave: 'triangle' }),
      bolt: () => g.beep({ freq: 1400, duration: 0.02, volume: 0.2 }),
      pulse: () => g.beep({ freq: 200, to: 420, duration: 0.15, wave: 'triangle', volume: 0.4 }),
      spit: () => g.beep({ freq: 300, to: 240, duration: 0.06, volume: 0.3 }),
      wave: () => g.jingle([262, 330, 392], { step: 0.08, wave: 'triangle' }),
      cleared: () => g.jingle([523, 659, 784, 1047], { step: 0.08 }),
      over: () => g.jingle([392, 330, 262, 196], { step: 0.2, wave: 'triangle', delay: 0.3 }),
      won: () => g.jingle([523, 659, 784, 1047, 784, 1047, 1319], { step: 0.11 }),
    };

    const orders: [string, BuildOrder][] = [
      ['b1', 'bolt'],
      ['b2', 'pulse'],
      ['b3', 'frost'],
      ['b4', 'widen'],
      ['b5', 'repair'],
    ];

    function restart(mode: 'attract' | 'play'): void {
      s = newRingward(W, H, mode);
      debris.clear();
      shake = 0;
    }

    g.update = (dt) => {
      if (g.pressed('mute')) g.sound.muted = !g.sound.muted;
      if (pause.open) {
        const a = pause.update(g);
        if (a === 'restart') restart('play');
        else if (a === 'title') restart('attract');
        return;
      }
      const idle = s.mode === 'attract' || s.phase === 'over' || s.phase === 'won';
      if (idle && (g.pressed('start') || (s.mode === 'attract' && g.pointer.pressed))) {
        restart('play');
        g.input.endStep();
        return;
      }
      if (!idle && g.pressed('pause')) return pause.show();

      let controls: RingControls;
      if (s.mode === 'attract') {
        controls = { turn: undefined, push: 0, strike: false, build: null, call: true };
      } else {
        const turn = g.input.axis('left', 'right');
        const push = g.input.axis('down', 'up');
        if (turn || push) useMouse = false;
        const px = g.pointer.x;
        const py = g.pointer.y;
        if (g.pointer.inside && (px !== mouseAt.x || py !== mouseAt.y)) {
          if (!Number.isNaN(mouseAt.x)) useMouse = true;
          mouseAt = { x: px, y: py };
        }
        let build: BuildOrder | null = null;
        for (const [action, order] of orders) if (g.pressed(action)) build = order;
        controls = { turn, push, strike: g.pressed('strike') || g.pointer.pressed, build, call: g.pressed('call') };
        if (useMouse && g.pointer.inside) {
          const dx = px - s.cx;
          const dy = py * 2 - s.cy;
          controls.target = { a: Math.atan2(dy, dx), r: Math.hypot(dx, dy) };
        }
      }
      const events = stepRingward(s, controls, dt, g.random);
      opts.onState?.(s);
      if (s.mode === 'play') for (const e of new Set(events)) sounds[e]?.();
      if (events.includes('core')) shake = 0.3;
      if (events.includes('deny') && s.mode === 'play') note = { text: 'not enough shards / slot taken', t: 1.2 };
      if (events.includes('build') || events.includes('upgrade')) note = { text: '', t: 0 };
      // Bursts where foes died: look for foes that vanished this step.
      for (const id of lastIds) if (!s.foes.some((f) => f.id === id)) {
        const at = lastPos.get(id)!;
        debris.burst(at.x, at.y, g.random, { count: at.big ? 10 : 5, speed: 14, life: 0.45, glyphs: at.big ? "@%#*+.'" : ".'`,*" });
      }
      lastIds = s.foes.map((f) => f.id);
      lastPos = new Map(s.foes.map((f) => [f.id, { x: f.x, y: f.y, big: f.kind === 'brute' }]));
      debris.step(dt);
      shake = Math.max(0, shake - dt);
      note.t = Math.max(0, note.t - dt);
    };
    let lastIds: number[] = [];
    let lastPos = new Map<number, { x: number; y: number; big: boolean }>();

    const row = (y: number) => Math.floor(y / 2);
    const col = (x: number) => Math.floor(x);
    const centerText = (r: number, str: string, fg = white) => g.text(Math.floor((W - str.length) / 2), r, str, fg);

    /** Glyph for a line running at this angle (square units, y down). */
    function slopeGlyph(angle: number): string {
      let a = angle % Math.PI;
      if (a < 0) a += Math.PI;
      if (a < Math.PI / 8 || a >= (7 * Math.PI) / 8) return '=';
      if (a < (3 * Math.PI) / 8) return '\\';
      if (a < (5 * Math.PI) / 8) return '|';
      return '/';
    }

    function ring(r: number, ch: string, fg: number, step = 0.12): void {
      for (let a = 0; a < TAU; a += step / Math.max(1, r / 10)) {
        g.char(col(s.cx + Math.cos(a) * r), row(s.cy + Math.sin(a) * r), ch, fg);
      }
    }

    g.draw = () => {
      g.clear();
      const attract = s.mode === 'attract';
      const p = s.paddle;
      const sx = shake > 0 ? (Math.floor(shake * 40) % 2 === 0 ? 1 : -1) : 0;

      // Guides: the paddle's orbit, faint, and the outer limit.
      ring(p.r, '.', faint, 0.2);
      ring(PADDLE_MAX + 2, '.', g.rgb(30, 30, 38), 0.35);

      // Pulses.
      for (const pu of s.pulses) {
        for (let a = 0; a < TAU; a += 0.6 / pu.r) {
          g.char(col(pu.x + Math.cos(a) * pu.r), row(pu.y + Math.sin(a) * pu.r), '~', g.rgb(80, 140, 210));
        }
      }

      // Core: a shaded disc that dims and reddens with damage and flares when hit.
      const health = s.core.hp / CORE_HP;
      const beat = 0.5 + 0.5 * Math.sin(g.frame * 0.08);
      for (let r = row(s.cy - CORE_R - 1); r <= row(s.cy + CORE_R + 1); r++) {
        for (let c = col(s.cx - CORE_R - 1); c <= col(s.cx + CORE_R + 1); c++) {
          const d = Math.hypot(c + 0.5 - s.cx, r * 2 + 1 - s.cy) / CORE_R;
          if (d > 1) continue;
          const ch = CORE_RAMP[Math.min(CORE_RAMP.length - 1, Math.floor(d * CORE_RAMP.length))]!;
          const lift = 0.45 + 0.25 * (1 - d) + 0.1 * beat;
          const fg = s.core.flash > 0 ? g.rgb(255, 120, 90) : g.hsl(0.52 * health, 0.8, lift * (0.5 + 0.5 * health));
          g.char(c + sx, r, ch, fg);
        }
      }

      // Tower slots: the slot under the paddle is lit, so you can see where a build goes.
      const here = slotUnderPaddle(s);
      for (let i = 0; i < SLOTS; i++) {
        const at = slotPos(s, i);
        const t = s.towers[i];
        const x = col(at.x) - 1;
        const y = row(at.y);
        if (t) {
          const fg = t.flash > 0 ? white : towerFg[t.kind];
          g.text(x, y, TOWER_GLYPH[t.kind], fg);
          g.text(x, y + 1, '.'.repeat(t.level).padEnd(3, ' '), dim);
          if (i === here && !attract) {
            for (let a = 0; a < TAU; a += 0.5 / towerRange(t)) {
              g.char(col(at.x + Math.cos(a) * towerRange(t)), row(at.y + Math.sin(a) * towerRange(t)), "'", faint);
            }
          }
        } else {
          g.text(x, y, i === here && !attract ? '[ ]' : ' . ', i === here && !attract ? dim : faint);
        }
      }

      // Bolts.
      for (const b of s.bolts) g.char(col(b.x), row(b.y), '+', towerFg.bolt);

      // Foes: flung ones turn white and leave a streak.
      for (const f of s.foes) {
        const fg = f.flash > 0 ? white : f.flung > 0 ? g.rgb(230, 230, 240) : f.slow < 1 ? g.rgb(150, 210, 235) : foeFg[f.kind];
        if (f.flung > 0) {
          const sp = Math.hypot(f.vx, f.vy) || 1;
          for (let k = 1; k <= 2; k++) {
            g.char(col(f.x - (f.vx / sp) * k * 1.4), row(f.y - (f.vy / sp) * k * 1.4), k === 1 ? '.' : "'", faint);
          }
        }
        let ch = FOE_GLYPH[f.kind];
        if (f.kind === 'dart') {
          const a = Math.atan2(f.vy, f.vx);
          ch = Math.abs(Math.cos(a)) > 0.7 ? (Math.cos(a) > 0 ? '>' : '<') : Math.sin(a) > 0 ? 'v' : '^';
        }
        if (f.kind === 'brute') g.text(col(f.x) - 1 + sx, row(f.y), `{${ch}}`, fg);
        else g.char(col(f.x) + sx, row(f.y), ch, fg);
      }

      debris.draw(g.buffer, burstFade, 0.5);

      // Paddle: an arc of slope glyphs, bright while striking.
      const hw = ARC[p.level]!;
      const pfg = p.strike > 0 ? white : p.flash > 0 ? g.rgb(200, 255, 255) : paddleFg;
      const steps = Math.ceil((hw * 2 * p.r) / 0.5);
      for (let k = 0; k <= steps; k++) {
        const a = p.a - hw + (2 * hw * k) / steps;
        const ch = slopeGlyph(a + Math.PI / 2);
        g.char(col(s.cx + Math.cos(a) * p.r), row(s.cy + Math.sin(a) * p.r), ch, pfg);
        // A second, inner rim gives the arc some weight.
        if (k % 2 === 0) g.char(col(s.cx + Math.cos(a) * (p.r - 1)), row(s.cy + Math.sin(a) * (p.r - 1)), ch, g.rgb(50, 110, 140));
      }
      if (p.strike > 0) {
        for (let k = 0; k <= steps; k += 2) {
          const a = p.a - hw + (2 * hw * k) / steps;
          g.char(col(s.cx + Math.cos(a) * (p.r + 1.6)), row(s.cy + Math.sin(a) * (p.r + 1.6)), "'", dim);
        }
      }

      // HUD.
      const bar = '#'.repeat(Math.ceil(s.core.hp / 2)).padEnd(CORE_HP / 2, '.');
      g.text(1, 0, `CORE ${bar}`, attract ? faint : health > 0.35 ? g.rgb(120, 220, 200) : g.color('red'));
      const label = `WAVE ${Math.min(s.wave, WAVES)}/${WAVES}`;
      g.text(Math.floor((W - label.length) / 2), 0, label, attract ? faint : white);
      g.text(W - 30, 0, `SHARDS ${String(s.shards).padStart(3)}`, attract ? faint : shardFg);
      g.text(W - 15, 0, `SCORE ${String(s.score).padStart(7, '0')}`, attract ? faint : white);
      if (s.combo >= 2 && !attract) centerText(2, `SMASH x${s.combo}`, g.color('yellow'));

      if (attract) {
        const title = 'RINGWARD';
        const big = { ink: 'self', scaleX: 2 };
        const tw = bannerWidth(title, big);
        g.rect(Math.floor((W - tw) / 2) - 2, 4, tw + 4, 7, ' ', white, g.rgb(0, 0, 0));
        g.banner(Math.floor((W - tw) / 2), 5, title, g.color('cyan'), big);
        g.rect(14, 34, W - 28, 6, ' ', white, g.rgb(0, 0, 0));
        centerText(35, '[1] [Space] or click  start', white);
        centerText(36, 'Orbit Left/Right  Slide Up/Down  or point the mouse', dim);
        centerText(37, 'Bat foes back out; flung foes smash the crowd', dim);
        centerText(38, 'Space/click: strike   1-3 towers  4 widen  5 repair', dim);
      } else {
        if (s.phase === 'build') {
          const left = Math.ceil(s.timer);
          centerText(6, `WAVE ${s.wave} IN ${left}`, g.color('yellow'));
          centerText(7, '[Enter] send it now', dim);
          if (s.wave === 1 && s.timer > BUILD_TIME - 6) {
            centerText(36, 'Fly to a lit slot [ ] and press 1-3 to build there', dim);
          }
        } else if (s.phase === 'over' || s.phase === 'won') {
          const msg = s.phase === 'won' ? 'HELD!' : 'CORE LOST';
          const big = { ink: 'self', scaleX: 1 };
          const bw = bannerWidth(msg, big);
          g.rect(Math.floor((W - bw) / 2) - 2, 5, bw + 4, 11, ' ', white, g.rgb(0, 0, 0));
          g.banner(Math.floor((W - bw) / 2), 6, msg, s.phase === 'won' ? g.color('yellow') : g.color('red'), big);
          centerText(12, `SCORE ${s.score}   WAVE ${s.wave}`, white);
          centerText(14, '[1] or [Space]  play again', dim);
        }
        if (note.t > 0) centerText(41, note.text, g.color('red'));
      }

      // Footer: build menu with live prices for the slot under the paddle.
      if (!attract) {
        let x = 1;
        const items: [string, BuildOrder, string][] = [
          ['1', 'bolt', 'bolt'],
          ['2', 'pulse', 'pulse'],
          ['3', 'frost', 'frost'],
          ['4', 'widen', 'widen'],
          ['5', 'repair', 'fix'],
        ];
        for (const [key, order, name] of items) {
          const cost = costOf(s, order);
          const t = s.towers[here];
          const verb = order !== 'widen' && order !== 'repair' && t?.kind === order ? `${name}+` : name;
          const str = `${key} ${verb} ${cost === undefined ? '--' : cost}`;
          g.text(x, g.rows - 1, str, cost !== undefined && cost <= s.shards ? white : faint);
          x += str.length + 2;
        }
        g.text(W - 18, g.rows - 1, `${g.sound.muted ? 'M sound off' : 'M sound on '} Esc`, faint);
      }
      pause.draw(g.buffer);
    };
  };
}

export const ringward: SketchSetup = makeRingward();
