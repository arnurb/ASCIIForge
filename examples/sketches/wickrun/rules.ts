import {
  type Body,
  Checkpoints,
  collect,
  type ControllerInput,
  MovingPlatform,
  newBody,
  overlaps,
  Patroller,
  PlatformerController,
  stomp,
  Tile,
  TileMap,
} from '../../../src';
import { LEVELS, type LevelInfo } from './levels';

/**
 * Wickrun's rules: plain functions over a plain state object, so tests and
 * the attract-mode bot can run them without a screen. Built from the
 * engine's platformer kit (TileMap, PlatformerController, MovingPlatform,
 * Patroller, Checkpoints).
 */

export const LEGEND = {
  '#': Tile.Solid,
  '=': Tile.Solid,
  '-': Tile.OneWay,
  '^': Tile.Hazard,
  '~': Tile.Hazard,
  '/': Tile.SlopeUp,
  '\\': Tile.SlopeDown,
} as const;

export const PLAYER_W = 0.8;
export const PLAYER_H = 1.8;
/** Spring launch, as a multiple of a full jump's speed. */
export const SPRING_BOOST = 1.6;
const DEATH_TIME = 1.1;
/** Seconds after a respawn during which mites can't hurt you. */
export const GRACE_TIME = 1.5;
const CLEAR_TIME = 2.4;
const MITE_SPEED = 3.2;

export type Phase = 'play' | 'dying' | 'cleared' | 'won';
export type WickEvent = 'jump' | 'land' | 'ember' | 'stomp' | 'die' | 'checkpoint' | 'spring' | 'exit' | 'drop' | 'won';

export interface Ember {
  x: number;
  y: number;
  w: number;
  h: number;
  taken: boolean;
}

export interface Mite extends Patroller {
  /** Seconds since stomped; alive mites keep 0. */
  squash: number;
}

export interface Spring {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Seconds of the bounced pose left. */
  t: number;
}

export interface Brazier {
  x: number;
  y: number;
  lit: boolean;
}

export interface World {
  map: TileMap;
  /** Seconds left of respawn grace: mites pass through you. */
  grace: number;
  player: Body;
  ctl: PlatformerController;
  lifts: MovingPlatform[];
  mites: Mite[];
  springs: Spring[];
  exit: { x: number; y: number; w: number; h: number };
}

export interface WickState extends World {
  level: number;
  /** Levels in this run: the built-in ones, or one from the editor. */
  levels: LevelInfo[];
  phase: Phase;
  /** Seconds in the current phase. */
  phaseTime: number;
  embers: Ember[];
  braziers: Brazier[];
  checkpoints: Checkpoints;
  deaths: number;
  /** Embers gathered on earlier levels. */
  banked: number;
  /** Seconds played, all levels. */
  time: number;
  /** Seconds since the player last landed or jumped, for animation. */
  airTime: number;
  /** Distance run, for the walk cycle. */
  stride: number;
  start: { x: number; y: number };
}

/** Lift stops are drawn but are not tiles. */
export function isStop(rows: readonly string[], x: number, y: number): boolean {
  return rows[y]?.[x] === ':';
}

/** Build the physical world of a level: map, player, lifts, mites, springs, exit. */
export function buildWorld(rows: readonly string[]): World & { embers: Ember[]; braziers: Brazier[]; start: { x: number; y: number } } {
  const { map, markers } = TileMap.parse(rows, LEGEND, { blank: ' .:' });
  let start = { x: 2, y: map.h - 4 };
  let exit = { x: map.w - 3, y: 0, w: 2, h: 3 };
  const lifts: MovingPlatform[] = [];
  const mites: Mite[] = [];
  const springs: Spring[] = [];
  const embers: Ember[] = [];
  const braziers: Brazier[] = [];
  const taken = new Set<string>();
  for (const m of markers) {
    const key = `${m.x},${m.y}`;
    if (taken.has(key)) continue;
    switch (m.ch) {
      case 'P':
        start = { x: m.x + (1 - PLAYER_W) / 2, y: m.y + 1 - PLAYER_H };
        break;
      case '*':
        embers.push({ x: m.x + 0.15, y: m.y + 0.15, w: 0.7, h: 0.7, taken: false });
        break;
      case 'C':
        braziers.push({ x: m.x, y: m.y, lit: false });
        break;
      case 'm': {
        const mite = new Patroller(m.x, m.y, 1, 1, { speed: MITE_SPEED, dir: -1 }) as Mite;
        mite.squash = 0;
        mites.push(mite);
        break;
      }
      case 'S':
        springs.push({ x: m.x, y: m.y + 0.5, w: 1, h: 0.5, t: 0 });
        break;
      case 'X':
        exit = { x: m.x - 0.5, y: m.y - 2, w: 2, h: 3 };
        break;
      case 'M':
      case 'V': {
        let len = 0;
        const horizontal = m.ch === 'M';
        while (rows[m.y + (horizontal ? 0 : 0)]?.[m.x + len] === m.ch) {
          taken.add(`${m.x + len},${m.y}`);
          len++;
        }
        lifts.push(
          MovingPlatform.alongRail(map, m.x, m.y, len, horizontal ? 'x' : 'y', {
            speed: horizontal ? 5 : 4,
            wait: 0.7,
            stops: (tx, ty) => isStop(rows, tx, ty) || map.get(tx, ty) === Tile.Hazard,
          }),
        );
        break;
      }
    }
  }
  const player = newBody(start.x, start.y, PLAYER_W, PLAYER_H);
  return { map, grace: 0, player, ctl: new PlatformerController(), lifts, mites, springs, exit, embers, braziers, start };
}

export function newWickrun(levels: LevelInfo[] = LEVELS, level = 0): WickState {
  const info = levels[level]!;
  const w = buildWorld(info.rows);
  const checkpoints = new Checkpoints(w.start.x, w.start.y);
  for (const b of w.braziers) checkpoints.add(b.x - 1, b.y - 2, 3, 3, b.x + (1 - PLAYER_W) / 2, b.y + 1 - PLAYER_H);
  return { ...w, level, levels, phase: 'play', phaseTime: 0, checkpoints, deaths: 0, banked: 0, time: 0, airTime: 0, stride: 0 };
}

/** Move on to the next level, keeping the run's totals. */
export function nextLevel(s: WickState): WickState {
  const next = newWickrun(s.levels, s.level + 1);
  next.deaths = s.deaths;
  next.banked = s.banked + embersTaken(s);
  next.time = s.time;
  return next;
}

export function embersTaken(s: { embers: Ember[] }): number {
  return s.embers.filter((e) => e.taken).length;
}

/** The hurtful part of the player: a little smaller than the body, to be fair. */
function hurtBox(b: Body) {
  return { x: b.x + 0.15, y: b.y + 0.3, w: b.w - 0.3, h: b.h - 0.4 };
}

export type Outcome = 'die' | 'exit' | undefined;

/**
 * Physics for one step: lifts, mites, the player. Shared by the game and
 * the bot's look-ahead. Returns what the step meant for the player, plus
 * the controller's and contacts' events into `ev`.
 */
export function stepWorld(w: World, input: ControllerInput, dt: number, ev?: WickEvent[]): Outcome {
  for (const l of w.lifts) l.step(dt);
  w.grace = Math.max(0, w.grace - dt);
  const p = w.player;
  const prevBottom = p.y + p.h;
  const r = w.ctl.step(p, w.map, input, dt, { platforms: w.lifts });
  if (ev) {
    if (r.jumped) ev.push('jump');
    if (r.landed) ev.push('land');
    if (r.dropped) ev.push('drop');
  }
  for (const s of w.springs) {
    s.t = Math.max(0, s.t - dt);
    if (p.vy >= 0 && overlaps(p, s) && prevBottom <= s.y + 0.6) {
      w.ctl.launch(p, SPRING_BOOST);
      s.t = 0.25;
      ev?.push('spring');
    }
  }
  let outcome: Outcome;
  for (const m of w.mites) {
    if (m.squash > 0) {
      m.squash += dt;
      continue;
    }
    m.step(w.map, dt, { platforms: w.lifts });
    const hit = stomp(p, prevBottom, m.body);
    if (hit === 'stomp') {
      m.squash = dt;
      m.alive = false;
      w.ctl.launch(p);
      ev?.push('stomp');
    } else if (hit === 'hit' && w.grace <= 0 && overlaps(hurtBox(p), m.body)) outcome = 'die';
  }
  if (w.map.touches(hurtBox(p), Tile.Hazard) || p.y > w.map.h + 1 || p.crushed) outcome = 'die';
  if (!outcome && overlaps(p, w.exit)) outcome = 'exit';
  return outcome;
}

/** One step of the game. Returns events for sound and effects. */
export function stepWickrun(s: WickState, input: ControllerInput, dt: number): WickEvent[] {
  const ev: WickEvent[] = [];
  s.phaseTime += dt;
  if (s.phase === 'won') return ev;
  if (s.phase === 'cleared') {
    if (s.phaseTime >= CLEAR_TIME) Object.assign(s, nextLevel(s));
    return ev;
  }
  if (s.phase === 'dying') {
    for (const l of s.lifts) l.step(dt);
    if (s.phaseTime >= DEATH_TIME) respawn(s);
    return ev;
  }
  s.time += dt;
  const out = stepWorld(s, input, dt, ev);
  const p = s.player;
  s.stride += Math.abs(p.vx) * dt;
  s.airTime = p.onGround ? 0 : s.airTime + dt;
  for (let i = 0; i < collect(p, s.embers).length; i++) ev.push('ember');
  const cp = s.checkpoints.touch(p);
  if (cp) {
    const b = s.braziers[s.checkpoints.current];
    if (b) b.lit = true;
    ev.push('checkpoint');
  }
  if (out === 'die') {
    s.phase = 'dying';
    s.phaseTime = 0;
    s.deaths++;
    ev.push('die');
  } else if (out === 'exit') {
    const last = s.level >= s.levels.length - 1;
    s.phase = last ? 'won' : 'cleared';
    s.phaseTime = 0;
    ev.push(last ? 'won' : 'exit');
  }
  return ev;
}

/** Back to the last lit brazier. Stomped mites stay down; gathered embers stay gathered. */
export function respawn(s: WickState): void {
  const at = s.checkpoints.spawn;
  const p = s.player;
  Object.assign(p, newBody(at.x, at.y, PLAYER_W, PLAYER_H));
  s.ctl.coyote = 0;
  s.ctl.buffer = 0;
  s.ctl.rising = false;
  s.ctl.facing = 1;
  s.phase = 'play';
  s.phaseTime = 0;
  s.grace = GRACE_TIME;
}
