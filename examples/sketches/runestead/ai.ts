import type { Point } from '../../../src';
import { BUILDINGS, type BuildingType, type Res, TECHS, type TechId } from './data';
import {
  type Building,
  buildings,
  buildBlock,
  campOf,
  canPlace,
  distRect,
  hallOf,
  orderBuild,
  orderGather,
  orderMove,
  placeBuilding,
  popCap,
  research,
  resourceTilesNear,
  type RtsState,
  train,
  type Unit,
  units,
} from './rules';

/**
 * The autoplayer: a scripted opponent-in-reverse that plays your side. It runs
 * the attract mode behind the title screen, and the tests use it to check that
 * a full game can be won with the tech tree as tuned.
 */
export interface Autoplayer {
  think: number;
  attacking: boolean;
  /** Military size that triggers an attack. */
  attackSize: number;
}

export function newAutoplayer(): Autoplayer {
  return { think: 0, attacking: false, attackSize: 12 };
}

const PLAN: (BuildingType | TechId)[] = ['barracks', 'forge', 'axes', 'picks', 'keep', 'archery', 'blades', 'tower', 'mail'];

export function stepAutoplayer(s: RtsState, ai: Autoplayer, dt: number): void {
  ai.think -= dt;
  if (ai.think > 0 || s.phase !== 'play') return;
  ai.think = 0.5;
  const hall = hallOf(s);
  if (!hall) return;
  const mine = units(s, 'player');
  const workers = mine.filter((u) => u.type === 'worker');
  const army = mine.filter((u) => u.type !== 'worker');

  // 1. Keep workers busy, splitting them about evenly between wood and ore.
  const on = { wood: 0, ore: 0 };
  for (const w of workers) if (w.order.k === 'gather') on[w.order.res]++;
  for (const w of workers) {
    if (w.order.k !== 'idle') continue;
    const res: Res = on.ore < on.wood * 1.2 ? 'ore' : 'wood';
    const t = resourceTilesNear(s, hall.x + 2, hall.y + 1, res, 1, 0, 40)[0] ?? resourceTilesNear(s, hall.x + 2, hall.y + 1, res === 'ore' ? 'wood' : 'ore', 1, 0, 40)[0];
    if (t) {
      orderGather(s, [w], t.x, t.y);
      on[res]++;
    }
  }

  // Shift a worker when one resource piles up while the other runs dry.
  const wood = s.bank.count('wood');
  const ore = s.bank.count('ore');
  const shift: Res | undefined = ore > wood * 2 + 120 ? 'wood' : wood > ore * 2 + 120 ? 'ore' : undefined;
  if (shift) {
    const from = workers.find((w) => w.order.k === 'gather' && w.order.res !== shift && w.carry === 0);
    const t = from && resourceTilesNear(s, hall.x + 2, hall.y + 1, shift, 1, 0, 40)[0];
    if (from && t) orderGather(s, [from], t.x, t.y);
  }

  // 2. Finish foundations that lost their builders.
  const unfinished = buildings(s, 'player').filter((b) => b.progress < 1);
  for (const b of unfinished) {
    const builders = workers.filter((w) => w.order.k === 'build' && w.order.id === b.id);
    if (builders.length < 2) {
      const w = pickWorker(workers, b);
      if (w) orderBuild(s, [w], b);
    }
  }

  // 3. Houses before we run out of room.
  let saving = false;
  const cap = popCap(s);
  const huts = unfinished.some((b) => b.type === 'hut');
  if (!huts && cap < 60 && cap - mine.length <= 3) {
    if (!build(s, 'hut', hall, workers)) saving = true;
  }

  // 4. The build and research plan, one step at a time.
  if (!saving && workers.length >= 6) {
    for (const step of PLAN) {
      if (step in BUILDINGS) {
        const type = step as BuildingType;
        if (buildings(s, 'player').some((b) => b.type === type)) continue;
        if (BUILDINGS[type].needs?.some((t) => !s.techs.has(t))) break;
        if (unfinished.some((b) => b.type !== 'hut')) break;
        if (!build(s, type, hall, workers)) saving = true;
        break;
      }
      const tech = step as TechId;
      if (s.techs.has(tech)) continue;
      const at = buildings(s, 'player').find((b) => b.type === TECHS[tech].at && b.progress >= 1);
      if (!at) break;
      if (at.queue.some((j) => j.kind === 'tech')) {
        if (tech === 'keep') break;
        continue;
      }
      if (tech === 'keep' && army.length < 3) break;
      if (!research(s, at, tech)) saving = true;
      break;
    }
  }

  // 5. Train: workers first, then fighters if nothing bigger is being saved for.
  const queued = (type: string) => buildings(s, 'player').reduce((n, b) => n + b.queue.filter((j) => j.kind === 'unit' && j.unit === type).length, 0);
  if (workers.length + queued('worker') < 16 && hall.queue.length < 2) train(s, hall, 'worker');
  if (!saving || army.length < 4) {
    for (const b of buildings(s, 'player')) {
      if (b.progress < 1 || b.queue.length >= 2) continue;
      if (b.type === 'barracks') train(s, b, 'soldier');
      if (b.type === 'archery') train(s, b, 'archer');
    }
  }

  // 6. Army: defend the base, gather at a rally point, attack the camp when strong.
  const threat = units(s, 'enemy').find((e) => buildings(s, 'player').some((b) => distRect(e.x, e.y, b) < 9));
  const camp = campOf(s);
  const rally: Point = { x: hall.x + hall.w + 4, y: hall.y - 3 };
  if (ai.attacking && army.length < 5) {
    ai.attacking = false;
    const out = army.filter((u) => Math.hypot(u.x - rally.x, u.y - rally.y) > 12);
    if (out.length) orderMove(s, out, rally.x, rally.y);
  }
  if (!ai.attacking && army.length >= ai.attackSize + (s.techs.has('blades') ? -2 : 0)) ai.attacking = true;
  const free = army.filter((u) => u.order.k === 'idle' || (u.order.k === 'move' && u.order.attack));
  if (threat) {
    const near = army.filter((u) => u.order.k !== 'attack' && Math.hypot(u.x - threat.x, u.y - threat.y) < 25);
    if (near.length) orderMove(s, near, threat.x, threat.y, true);
  } else if (ai.attacking && camp) {
    const idle = free.filter((u) => u.order.k === 'idle');
    if (idle.length) orderMove(s, idle, camp.x + camp.w / 2, camp.y + camp.h + 0.5, true);
  } else {
    const idle = free.filter((u) => u.order.k === 'idle' && Math.hypot(u.x - rally.x, u.y - rally.y) > 4);
    if (idle.length) orderMove(s, idle, rally.x, rally.y, true);
  }
}

function pickWorker(workers: Unit[], near: Building): Unit | undefined {
  let best: Unit | undefined;
  let bd = Infinity;
  for (const w of workers) {
    if (w.order.k === 'build') continue;
    // Prefer workers not carrying a load.
    const d = distRect(w.x, w.y, near) + w.carry * 0.5;
    if (d < bd) [bd, best] = [d, w];
  }
  return best;
}

function build(s: RtsState, type: BuildingType, hall: Building, workers: Unit[]): boolean {
  if (buildBlock(s, type)) return false;
  const spot = findSpot(s, type, hall);
  if (!spot) return false;
  const footprint = { x: spot.x, y: spot.y, w: BUILDINGS[type].w, h: BUILDINGS[type].h };
  const w1 = pickWorker(workers, footprint as Building);
  if (!w1) return false;
  const w2 = pickWorker(workers.filter((w) => w !== w1), footprint as Building);
  return !!placeBuilding(s, type, spot.x, spot.y, w2 ? [w1, w2] : [w1]);
}

/** A spot near the hall with a free ring around it, so paths stay open. */
export function findSpot(s: RtsState, type: BuildingType, hall: Building): Point | undefined {
  const spec = BUILDINGS[type];
  const cx = hall.x + Math.floor(hall.w / 2);
  const cy = hall.y + Math.floor(hall.h / 2);
  for (let r = 3; r < 18; r++) {
    const ring: (Point & { d: number })[] = [];
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r * 2; x <= cx + r * 2; x++) {
      if (Math.max(Math.abs(x - cx) / 2, Math.abs(y - cy)) < r - 1) continue;
      ring.push({ x, y, d: Math.hypot((x - cx) / 2, y - cy) });
    }
    ring.sort((a, b) => a.d - b.d);
    for (const p of ring) {
      const x = p.x - Math.floor(spec.w / 2);
      const y = p.y - Math.floor(spec.h / 2);
      if (!canPlace(s, type, x, y) || !clearRing(s, x, y, spec.w, spec.h)) continue;
      return { x, y };
    }
  }
  return undefined;
}

function clearRing(s: RtsState, x: number, y: number, w: number, h: number): boolean {
  for (let j = y - 1; j <= y + h; j++) for (let i = x - 1; i <= x + w; i++) {
    if (i < 0 || j < 0 || i >= s.w || j >= s.h) return false;
    if (s.map.cells[j * s.w + i] === 2) return false;
  }
  return true;
}

