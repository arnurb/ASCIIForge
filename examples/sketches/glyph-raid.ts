import { bannerWidth, clamp, Debris, type Random, type SketchSetup, PauseMenu } from '../../src';

/**
 * Glyph Raid, a fixed shooter drawn entirely with characters: a marching
 * formation of three-glyph raiders that flip between two poses each step,
 * '#' bunkers that wear down through '%', ':' and '.' as they take hits,
 * and a bonus courier that streaks across the top.
 *
 * Everything lives on the cell grid: x in columns, y in rows. Shots sweep
 * every row they pass in a step, so nothing slips through at any speed.
 * Game rules are plain functions on a plain state object for headless tests.
 */

export const FORM_COLS = 11;
export const FORM_ROWS = 5;
export const RAIDER_W = 3;
export const SPACING_X = 5;
export const SPACING_Y = 2;
export const SHIP_W = 5;
export const SHIP_ROW = 41;
/** Row the bonus courier flies along. */
export const COURIER_ROW = 3;
export const FORM_TOP = 6;
export const BUNKER_ROW = 35;
export const START_LIVES = 3;
const SHIP_SPEED = 30;
const SHOT_SPEED = 55;
const BOMB_SPEED = 16;
const COURIER_SPEED = 14;
/** Seconds between marching steps with a full formation and with one raider left. */
const SLOW_STEP = 0.55;
const FAST_STEP = 0.03;

/** Bunker shape: '#' is solid. Four of these sit above the ship. */
export const BUNKER = [' ##### ', '#######', '##   ##'];
/** A bunker cell's wear: full strength at 4, gone at 0. */
export const WEAR = ['', '.', ':', '%', '#'];

export interface RaiderKind {
  frames: [string, string];
  points: number;
}

/** Original raider designs, top rank first. */
export const RAIDERS: RaiderKind[] = [
  { frames: ['\\o/', '/o\\'], points: 30 },
  { frames: ['{@}', '}@{'], points: 20 },
  { frames: ['<#>', '>#<'], points: 10 },
];

export type Mode = 'attract' | 'play';
export type Phase = 'ready' | 'play' | 'dying' | 'cleared' | 'over';
export type RaidEvent = 'fire' | 'hit' | 'march' | 'bomb' | 'bunker' | 'courier' | 'bonus' | 'die' | 'cleared' | 'over' | 'extra';

export interface Raider {
  col: number;
  row: number;
  kind: number;
  alive: boolean;
}

export interface Shot {
  x: number;
  y: number;
}

export interface Bomb extends Shot {
  /** Which bomb style: 0 straight '!' that shots pass, 1 wobbling '(' ')' that shots can knock out. */
  style: number;
}

export interface Pop {
  x: number;
  y: number;
  text: string;
  /** Seconds left. */
  life: number;
}

export interface RaidState {
  w: number;
  mode: Mode;
  phase: Phase;
  wave: number;
  score: number;
  lives: number;
  /** Seconds left in a timed phase. */
  timer: number;
  ship: { x: number };
  shot: Shot | undefined;
  bombs: Bomb[];
  raiders: Raider[];
  /** Formation offset: column and row of the top-left raider slot. */
  fx: number;
  fy: number;
  dir: 1 | -1;
  /** Seconds until the next marching step. */
  stepTimer: number;
  /** Pose 0 or 1; flips every march step. */
  pose: number;
  /** Cell wear, keyed by `${x},${y}`. */
  bunkers: Map<string, number>;
  courier: { x: number; dir: 1 | -1; value: number } | undefined;
  courierTimer: number;
  pops: Pop[];
  /** Shots fired, for the courier's value. */
  shots: number;
  /** Extra life given at 1500 points. */
  extraGiven: boolean;
  /** Index of the raider the CPU is hunting in attract mode. */
  cpuTarget: number;
}

export interface RaidControls {
  /** -1, 0 or 1. undefined lets the CPU play. */
  move: number | undefined;
  fire: boolean;
}

export function newGlyphRaid(w: number, mode: Mode): RaidState {
  const s: RaidState = {
    w,
    mode,
    phase: 'ready',
    wave: 0,
    score: 0,
    lives: START_LIVES,
    timer: 1.5,
    ship: { x: (w - SHIP_W) / 2 },
    shot: undefined,
    bombs: [],
    raiders: [],
    fx: 0,
    fy: 0,
    dir: 1,
    stepTimer: 0,
    pose: 0,
    bunkers: new Map(),
    courier: undefined,
    courierTimer: 18,
    pops: [],
    shots: 0,
    extraGiven: false,
    cpuTarget: -1,
  };
  startWave(s, 0);
  buildBunkers(s);
  return s;
}

export function startWave(s: RaidState, wave: number): void {
  s.wave = wave;
  s.raiders = [];
  for (let row = 0; row < FORM_ROWS; row++) {
    const kind = row === 0 ? 0 : row < 3 ? 1 : 2;
    for (let col = 0; col < FORM_COLS; col++) s.raiders.push({ col, row, kind, alive: true });
  }
  const formW = (FORM_COLS - 1) * SPACING_X + RAIDER_W;
  s.fx = Math.floor((s.w - formW) / 2);
  // Each wave starts a little lower, up to four rows.
  s.fy = FORM_TOP + Math.min(wave, 4);
  s.dir = 1;
  s.stepTimer = SLOW_STEP;
  s.bombs = [];
  s.shot = undefined;
  s.phase = 'ready';
  s.timer = 1.5;
}

export function buildBunkers(s: RaidState): void {
  s.bunkers.clear();
  const n = 4;
  const bw = BUNKER[0]!.length;
  const gap = (s.w - n * bw) / (n + 1);
  for (let i = 0; i < n; i++) {
    const x0 = Math.round(gap + i * (bw + gap));
    BUNKER.forEach((line, dy) => {
      [...line].forEach((c, dx) => {
        if (c === '#') s.bunkers.set(`${x0 + dx},${BUNKER_ROW + dy}`, WEAR.length - 1);
      });
    });
  }
}

export function raiderX(s: RaidState, r: Raider): number {
  return s.fx + r.col * SPACING_X;
}

export function raiderY(s: RaidState, r: Raider): number {
  return s.fy + r.row * SPACING_Y;
}

export function aliveCount(s: RaidState): number {
  let n = 0;
  for (const r of s.raiders) if (r.alive) n++;
  return n;
}

/** Seconds per march step: slow when full, frantic with one raider left. */
export function marchInterval(s: RaidState): number {
  const frac = (aliveCount(s) - 1) / (FORM_COLS * FORM_ROWS - 1);
  // Later waves march a little faster.
  return (FAST_STEP + (SLOW_STEP - FAST_STEP) * frac * frac) * Math.pow(0.92, Math.min(s.wave, 5));
}

/** Advance one fixed step. Returns the sound-worthy events that happened. */
export function stepGlyphRaid(s: RaidState, c: RaidControls, dt: number, random: Random): RaidEvent[] {
  const events: RaidEvent[] = [];
  for (const p of s.pops) p.life -= dt;
  s.pops = s.pops.filter((p) => p.life > 0);
  if (s.phase === 'over') return events;

  if (s.phase === 'dying' || s.phase === 'cleared' || s.phase === 'ready') {
    s.timer -= dt;
    if (s.timer > 0) return events;
    if (s.phase === 'cleared') {
      startWave(s, s.wave + 1);
      buildBunkers(s);
      return events;
    }
    if (s.phase === 'dying') {
      if (s.lives <= 0) {
        if (s.mode === 'play') {
          s.phase = 'over';
          events.push('over');
          return events;
        }
        // Attract mode just starts over.
        s.lives = START_LIVES;
        s.score = 0;
        startWave(s, 0);
        buildBunkers(s);
      }
      s.ship.x = (s.w - SHIP_W) / 2;
    }
    s.phase = 'play';
    return events;
  }

  // Ship.
  const move = c.move ?? cpuMove(s, random);
  s.ship.x = clamp(s.ship.x + move * SHIP_SPEED * dt, 1, s.w - 1 - SHIP_W);
  const fire = c.move === undefined ? cpuFire(s) : c.fire;
  if (fire && !s.shot) {
    s.shot = { x: Math.round(s.ship.x) + 2, y: SHIP_ROW - 1 };
    s.shots++;
    events.push('fire');
  }

  // Formation march.
  s.stepTimer -= dt;
  if (s.stepTimer <= 0) {
    s.stepTimer += marchInterval(s);
    march(s);
    events.push('march');
  }

  // Shot: sweep every row from where it was to where it is.
  if (s.shot) moveShot(s, s.shot, dt, events);

  // Bombs.
  dropBombs(s, dt, random, events);
  for (const b of s.bombs) {
    const from = Math.floor(b.y);
    b.y += BOMB_SPEED * dt;
    const to = Math.floor(b.y);
    for (let r = from; r <= to; r++) {
      if (wearAt(s, b.x, r, 2)) {
        events.push('bunker');
        b.y = Infinity;
        break;
      }
      if (b.style === 1 && s.shot && s.shot.x === b.x && Math.floor(s.shot.y) === r) {
        // A shot knocks out a wobbling bomb; straight bombs fly through.
        s.shot = undefined;
        b.y = Infinity;
        s.pops.push({ x: b.x, y: r, text: '*', life: 0.15 });
        break;
      }
      if (r === SHIP_ROW && b.x >= Math.round(s.ship.x) && b.x < Math.round(s.ship.x) + SHIP_W) {
        b.y = Infinity;
        killShip(s, events);
        return events;
      }
    }
  }
  s.bombs = s.bombs.filter((b) => b.y < SHIP_ROW + 2);

  // Courier.
  s.courierTimer -= dt;
  if (!s.courier && s.courierTimer <= 0 && aliveCount(s) > 8) {
    const dir = random.next() < 0.5 ? 1 : -1;
    // Value follows the shot count, so careful players can learn it.
    const value = [50, 100, 150, 100, 300, 50, 100, 150][s.shots % 8]!;
    s.courier = { x: dir === 1 ? -5 : s.w, dir, value };
    events.push('courier');
  }
  if (s.courier) {
    s.courier.x += s.courier.dir * COURIER_SPEED * dt;
    if (s.courier.x < -6 || s.courier.x > s.w + 1) {
      s.courier = undefined;
      s.courierTimer = random.range(15, 25);
    }
  }

  // Extra life at 1500.
  if (!s.extraGiven && s.score >= 1500) {
    s.extraGiven = true;
    s.lives++;
    events.push('extra');
  }

  // Raiders landing ends the game; reaching bunkers flattens them.
  for (const r of s.raiders) {
    if (!r.alive) continue;
    const y = raiderY(s, r);
    if (y >= BUNKER_ROW) for (let dx = 0; dx < RAIDER_W; dx++) s.bunkers.delete(`${raiderX(s, r) + dx},${y}`);
    if (y >= SHIP_ROW) {
      s.lives = 0;
      killShip(s, events);
      return events;
    }
  }

  if (aliveCount(s) === 0) {
    s.phase = 'cleared';
    s.timer = 2;
    s.bombs = [];
    s.shot = undefined;
    s.courier = undefined;
    events.push('cleared');
  }
  return events;
}

function march(s: RaidState): void {
  s.pose ^= 1;
  let minX = Infinity;
  let maxX = -Infinity;
  for (const r of s.raiders) {
    if (!r.alive) continue;
    const x = raiderX(s, r);
    minX = Math.min(minX, x);
    maxX = Math.max(maxX, x + RAIDER_W);
  }
  const next = s.dir;
  if ((next > 0 && maxX + 1 > s.w - 1) || (next < 0 && minX - 1 < 1)) {
    s.fy++;
    s.dir = s.dir === 1 ? -1 : 1;
  } else {
    s.fx += next;
  }
}

function moveShot(s: RaidState, shot: Shot, dt: number, events: RaidEvent[]): void {
  const from = Math.floor(shot.y);
  shot.y -= SHOT_SPEED * dt;
  const to = Math.floor(shot.y);
  for (let r = from; r >= to; r--) {
    if (r < 1) {
      s.shot = undefined;
      return;
    }
    if (wearAt(s, shot.x, r, 1)) {
      s.shot = undefined;
      events.push('bunker');
      return;
    }
    for (const raider of s.raiders) {
      if (!raider.alive || raiderY(s, raider) !== r) continue;
      const x = raiderX(s, raider);
      if (shot.x >= x && shot.x < x + RAIDER_W) {
        raider.alive = false;
        const pts = RAIDERS[raider.kind]!.points;
        s.score += pts;
        s.pops.push({ x, y: r, text: '-*-', life: 0.25 });
        s.shot = undefined;
        events.push('hit');
        return;
      }
    }
    const cr = s.courier;
    if (cr && r === COURIER_ROW && shot.x >= Math.floor(cr.x) && shot.x < Math.floor(cr.x) + 5) {
      s.score += cr.value;
      s.pops.push({ x: Math.floor(cr.x), y: r, text: String(cr.value), life: 1.2 });
      s.courier = undefined;
      s.courierTimer = 20;
      s.shot = undefined;
      events.push('bonus');
      return;
    }
  }
}

/** Damage the bunker cell at (x, y) if there is one. Returns true when it was hit. */
function wearAt(s: RaidState, x: number, y: number, damage: number): boolean {
  const key = `${x},${y}`;
  const wear = s.bunkers.get(key);
  if (wear === undefined) return false;
  if (wear - damage <= 0) s.bunkers.delete(key);
  else s.bunkers.set(key, wear - damage);
  return true;
}

function dropBombs(s: RaidState, dt: number, random: Random, events: RaidEvent[]): void {
  const maxBombs = Math.min(3 + s.wave, 6);
  if (s.bombs.length >= maxBombs) return;
  // About 1.2 bombs a second, a little more each wave.
  if (random.next() > dt * (1.2 + s.wave * 0.25)) return;
  // The lowest raider in each column can drop; favor the column above the ship.
  const bottoms = new Map<number, Raider>();
  for (const r of s.raiders) {
    if (!r.alive) continue;
    const cur = bottoms.get(r.col);
    if (!cur || r.row > cur.row) bottoms.set(r.col, r);
  }
  const shooters = [...bottoms.values()];
  if (shooters.length === 0) return;
  let pick = random.pick(shooters);
  if (random.next() < 0.25) {
    const shipMid = s.ship.x + SHIP_W / 2;
    pick = shooters.reduce((a, b) =>
      Math.abs(raiderX(s, a) + 1 - shipMid) < Math.abs(raiderX(s, b) + 1 - shipMid) ? a : b,
    );
  }
  s.bombs.push({ x: raiderX(s, pick) + 1, y: raiderY(s, pick) + 1, style: random.int(0, 1) });
  events.push('bomb');
}

function killShip(s: RaidState, events: RaidEvent[]): void {
  s.lives = Math.max(0, s.lives - 1);
  s.phase = 'dying';
  s.timer = 2;
  s.bombs = [];
  s.shot = undefined;
  events.push('die');
}

/** True when a shot fired from column x would hit a bunker first. */
function bunkerAbove(s: RaidState, x: number): boolean {
  for (let dy = 0; dy < BUNKER.length; dy++) if (s.bunkers.has(`${x},${BUNKER_ROW + dy}`)) return true;
  return false;
}

function cpuMove(s: RaidState, random: Random): number {
  // Dodge bombs close overhead, otherwise hunt a raider with a clear line of fire.
  const mid = s.ship.x + SHIP_W / 2;
  for (const b of s.bombs) {
    if (b.y > SHIP_ROW - 8 && Math.abs(b.x - mid) < 4) return b.x > mid ? -1 : 1;
  }
  const target = s.raiders[s.cpuTarget];
  if (!target?.alive || bunkerAbove(s, raiderX(s, target) + 1)) {
    const open = s.raiders.map((r, i) => i).filter((i) => s.raiders[i]!.alive && !bunkerAbove(s, raiderX(s, s.raiders[i]!) + 1));
    const pool = open.length > 0 ? open : s.raiders.map((r, i) => i).filter((i) => s.raiders[i]!.alive);
    if (pool.length === 0) return 0;
    // Nearest first, with a little randomness so the demo does not look robotic.
    pool.sort((a, b) => Math.abs(raiderX(s, s.raiders[a]!) + 1 - mid) - Math.abs(raiderX(s, s.raiders[b]!) + 1 - mid));
    s.cpuTarget = pool[Math.min(pool.length - 1, random.int(0, 2))]!;
  }
  const t = s.raiders[s.cpuTarget]!;
  const diff = leadX(s, t) + 0.5 - mid;
  return Math.abs(diff) < 0.6 ? 0 : Math.sign(diff);
}

/** Where a raider's middle column will be when a shot fired now reaches its row. */
function leadX(s: RaidState, r: Raider): number {
  const t = (SHIP_ROW - 1 - raiderY(s, r)) / SHOT_SPEED;
  const steps = t > s.stepTimer ? Math.floor((t - s.stepTimer) / marchInterval(s)) + 1 : 0;
  return raiderX(s, r) + 1 + s.dir * steps;
}

function cpuFire(s: RaidState): boolean {
  const x = Math.round(s.ship.x) + 2;
  if (bunkerAbove(s, x)) return false;
  return s.raiders.some((r) => r.alive && Math.abs(leadX(s, r) - x) <= 0);
}

export const glyphRaid: SketchSetup = (g) => {
  g.input.bind('start', ['Digit1', 'Enter', 'Space']);
  g.input.bind('mute', ['KeyM']);
  g.input.bind('fire', ['Space', 'ArrowUp', 'KeyW', 'KeyJ']);

  const W = g.cols;
  let s = newGlyphRaid(W, 'attract');
  const pause = new PauseMenu({ credits: g.credits, cols: g.cols, rows: g.rows });
  let hiScore = 0;
  const debris = new Debris();
  debris.gravity = 8;

  const white = g.color('white');
  const dim = g.rgb(90, 90, 100);
  const faint = g.rgb(55, 55, 65);
  const kindColor = [g.color('magenta'), g.color('cyan'), g.color('green')];
  const shipColor = g.color('yellow');
  const bunkerColor = g.rgb(90, 200, 120);
  const fade = [white, g.rgb(250, 200, 90), g.rgb(200, 110, 60), g.rgb(90, 50, 40)];

  // A low four-step march that speeds up with the formation.
  const marchNotes = [98, 92, 87, 82];
  let marchIndex = 0;
  const sounds: Partial<Record<RaidEvent, () => void>> = {
    fire: () => g.beep({ freq: 1200, to: 300, duration: 0.08, volume: 0.5 }),
    hit: () => g.beep({ freq: 500, to: 80, duration: 0.12, wave: 'noise' }),
    march: () => g.beep({ freq: marchNotes[marchIndex++ % 4]!, duration: 0.07, wave: 'triangle', volume: 1.5 }),
    bunker: () => g.beep({ freq: 200, duration: 0.03, wave: 'noise', volume: 0.5 }),
    courier: () => g.beep({ freq: 700, to: 900, duration: 0.3, wave: 'triangle', volume: 0.5 }),
    bonus: () => g.jingle([784, 1047, 1319, 1568], { step: 0.06 }),
    die: () => g.beep({ freq: 300, to: 40, duration: 0.9, wave: 'noise' }),
    extra: () => g.jingle([1047, 0, 1047, 1319], { step: 0.07 }),
    cleared: () => g.jingle([523, 659, 784, 1047], { step: 0.1 }),
    over: () => g.jingle([392, 330, 262, 196], { step: 0.2, wave: 'triangle', delay: 0.6 }),
  };

  g.update = (dt) => {
    if (g.pressed('mute')) g.sound.muted = !g.sound.muted;
    if (pause.open) {
      const a = pause.update(g);
      if (a === 'restart') s = newGlyphRaid(W, 'play');
      else if (a === 'title') s = newGlyphRaid(W, 'attract');
      debris.clear();
      return;
    }
    const idle = s.mode === 'attract' || s.phase === 'over';
    if (idle && g.pressed('start')) {
      s = newGlyphRaid(W, 'play');
      debris.clear();
      return;
    }
    if (!idle && g.pressed('pause')) return pause.show();

    const before = new Set(s.raiders.filter((r) => r.alive));
    const fx = s.fx;
    const fy = s.fy;
    const controls: RaidControls =
      s.mode === 'attract' ? { move: undefined, fire: false } : { move: g.input.axis('left', 'right'), fire: g.down('fire') };
    const events = stepGlyphRaid(s, controls, dt, g.random);
    for (const r of before) {
      if (!r.alive) {
        const glyphs = RAIDERS[r.kind]!.frames[0].replace(/[^\w@#{}<>]/g, '') + "'.,";
        debris.burst(fx + r.col * SPACING_X + 1, fy + r.row * SPACING_Y, g.random, { count: 6, speed: 9, life: 0.5, glyphs });
      }
    }
    if (events.includes('die')) {
      debris.burst(s.ship.x + 2, SHIP_ROW, g.random, { count: 14, speed: 14, life: 1.2, glyphs: '/=^\\#%*' });
    }
    if (s.mode !== 'attract') {
      for (const e of events) sounds[e]?.();
      hiScore = Math.max(hiScore, s.score);
    }
    debris.step(dt);
  };

  const centerText = (r: number, str: string, fg = white) => g.text(Math.floor((W - str.length) / 2), r, str, fg);

  g.draw = () => {
    g.clear();
    const attract = s.mode === 'attract';

    // HUD.
    g.text(1, 0, `SCORE ${String(s.score).padStart(5, '0')}`, attract ? faint : white);
    const hi = `HI ${String(hiScore).padStart(5, '0')}`;
    g.text(Math.floor((W - hi.length) / 2), 0, hi, dim);
    g.text(W - 10, 0, `WAVE ${s.wave + 1}`, attract ? faint : dim);
    g.text(0, 1, '-'.repeat(W), faint);

    // Courier: <=o=> streaking across.
    if (s.courier) g.text(Math.floor(s.courier.x), COURIER_ROW, '<=o=>', g.color('red'));

    // Raiders, two poses that flip with each march step.
    for (const r of s.raiders) {
      if (!r.alive) continue;
      const kind = RAIDERS[r.kind]!;
      g.text(raiderX(s, r), raiderY(s, r), kind.frames[s.pose]!, attract ? dimColor(kindColor[r.kind]!) : kindColor[r.kind]);
    }

    // Bunkers wear down: # % : .
    for (const [key, wear] of s.bunkers) {
      const [x, y] = key.split(',').map(Number) as [number, number];
      g.char(x, y, WEAR[wear]!, attract ? dimColor(bunkerColor) : bunkerColor);
    }

    // Shots and bombs.
    if (s.shot) g.char(s.shot.x, Math.floor(s.shot.y), '|', white);
    for (const b of s.bombs) {
      const ch = b.style === 0 ? '!' : Math.floor(b.y * 2) % 2 === 0 ? '(' : ')';
      g.char(b.x, Math.floor(b.y), ch, g.rgb(250, 170, 90));
    }

    debris.draw(g.buffer, fade);
    for (const p of s.pops) g.text(p.x, p.y, p.text, p.text.length > 3 || /\d/.test(p.text) ? g.color('red') : white);

    // Ship: /=^=\ on the ground line.
    if (s.phase !== 'dying' && s.phase !== 'over') g.text(Math.round(s.ship.x), SHIP_ROW, '/=^=\\', shipColor);
    g.text(0, SHIP_ROW + 1, '_'.repeat(W), dim);
    const spare = Math.max(0, s.lives - 1);
    g.text(1, SHIP_ROW + 2, `${s.lives}  ${'/^\\ '.repeat(Math.min(spare, 5))}`, attract ? faint : shipColor);

    if (attract) {
      const title = 'GLYPH RAID';
      const big = { ink: 'self', scaleX: 2 };
      g.banner(Math.floor((W - bannerWidth(title, big)) / 2), 19, title, white, big);
      const table = RAIDERS.map((k) => `${k.frames[0]} = ${k.points}`).join('    ') + '    <=o=> = ???';
      centerText(26, table, dim);
      centerText(28, '[1] or [Space]  start', white);
      centerText(30, 'Move: Left / Right or A / D     Fire: Space / Up', dim);
    } else if (s.phase === 'ready') {
      centerText(26, `WAVE ${s.wave + 1}`, white);
    } else if (s.phase === 'cleared') {
      const big = { ink: 'self', scaleX: 1 };
      g.banner(Math.floor((W - bannerWidth('CLEAR', big)) / 2), 22, 'CLEAR', g.color('yellow'), big);
    } else if (s.phase === 'over') {
      const big = { ink: 'self', scaleX: 1 };
      g.banner(Math.floor((W - bannerWidth('GAME OVER', big)) / 2), 22, 'GAME OVER', g.color('red'), big);
      centerText(29, '[1] or [Space]  play again', dim);
    }
    g.text(W - 30, g.rows - 1, `${g.sound.muted ? 'sound off' : 'sound on '} [M]   menu [Esc]`, faint);
    pause.draw(g.buffer);
  };

  function dimColor(c: number): number {
    return g.rgb(Math.round((c >>> 24) * 0.5), Math.round(((c >>> 16) & 255) * 0.5), Math.round(((c >>> 8) & 255) * 0.5));
  }
};
