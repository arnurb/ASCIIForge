import { Debris, type Entity, findPathNear, GridMap, Inventory, type Point, Random, World } from '../../../src';
import {
  BUILDINGS,
  type BuildingType,
  CAMP_GUARDS,
  CARRY,
  DEFAULT_MAP,
  FIRST_WAVE,
  GATHER_RATE,
  type Res,
  START,
  type Team,
  TECHS,
  type TechId,
  TILE_AMOUNT,
  UNITS,
  type UnitType,
  WAVE_GAP,
  waveUnits,
} from './data';

/**
 * Runestead's rules as plain functions on a plain state, so tests and the
 * autoplayer can run whole games headless. Positions are in tiles; a unit at
 * (x, y) stands in cell (floor x, floor y). Buildings sit on whole cells.
 */

export const enum Ground {
  Grass = 0,
  Tree = 1,
  Ore = 2,
  Rock = 3,
  Water = 4,
  Bridge = 5,
  Stump = 6,
}

const GROUND_OF: Record<string, Ground> = { '.': Ground.Grass, T: Ground.Tree, '*': Ground.Ore, '^': Ground.Rock, '~': Ground.Water, '=': Ground.Bridge, ',': Ground.Stump };
const BLOCKS = [false, true, true, true, true, false, false];

export type Order =
  | { k: 'idle' }
  | { k: 'move'; x: number; y: number; attack: boolean }
  | { k: 'gather'; tx: number; ty: number; res: Res; phase: 'go' | 'work' | 'return' }
  | { k: 'build'; id: number }
  | { k: 'attack'; id: number };

export interface Unit extends Entity {
  kind: 'unit';
  type: UnitType;
  team: Team;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  order: Order;
  /** Order to go back to after a fight picked up on the way. */
  resume: Order | undefined;
  path: Point[];
  carry: number;
  carryRes: Res | undefined;
  work: number;
  cool: number;
  /** Seconds left of the hit flash. */
  flash: number;
  think: number;
  /** Seconds since the last path was computed. */
  pathAge: number;
  guard?: boolean;
}

export type Job = { kind: 'unit'; unit: UnitType; t: number } | { kind: 'tech'; tech: TechId; t: number };

export interface Building extends Entity {
  kind: 'building';
  type: BuildingType;
  team: Team;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  /** Construction 0..1; 1 is finished. */
  progress: number;
  queue: Job[];
  cool: number;
  flash: number;
}

export type Thing = Unit | Building;

export interface Shot {
  x: number;
  y: number;
  tx: number;
  ty: number;
  t: number;
  team: Team;
}

export type RtsEvent = 'built' | 'trained' | 'researched' | 'wave' | 'hit' | 'kill' | 'lost-unit' | 'deposit' | 'won' | 'lost' | 'shoot';

export interface RtsState {
  w: number;
  h: number;
  ground: Uint8Array;
  amount: Uint16Array;
  /** Pathing grid: ground that blocks plus building footprints. */
  map: GridMap;
  world: World<Thing>;
  bank: Inventory<Res>;
  techs: Set<TechId>;
  time: number;
  wave: number;
  nextWave: number;
  nextGuard: number;
  phase: 'play' | 'won' | 'lost';
  random: Random;
  shots: Shot[];
  debris: Debris;
  log: { text: string; time: number }[];
  stats: { wood: number; ore: number; trained: number; lost: number; killed: number };
  events: RtsEvent[];
  /** Building art drawn instead of the defaults, e.g. from the sprite editor. */
  art: Partial<Record<BuildingType, string[]>>;
}

// ---------------------------------------------------------------------------
// Setup

export function parseMap(rows: readonly string[]): { w: number; h: number; ground: Uint8Array; hall?: Point; camp?: Point } {
  const h = rows.length;
  const w = Math.max(...rows.map((r) => r.length));
  const ground = new Uint8Array(w * h);
  let hall: Point | undefined;
  let camp: Point | undefined;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = rows[y]![x] ?? '.';
      if (ch === 'H') hall = { x, y };
      else if (ch === 'C') camp = { x, y };
      ground[y * w + x] = GROUND_OF[ch] ?? Ground.Grass;
    }
  }
  return { w, h, ground, hall, camp };
}

export function newRts(rows: readonly string[] = DEFAULT_MAP, seed = 3): RtsState {
  const m = parseMap(rows);
  const s: RtsState = {
    w: m.w,
    h: m.h,
    ground: m.ground,
    amount: new Uint16Array(m.w * m.h),
    map: new GridMap(m.w, m.h),
    world: new World<Thing>(),
    bank: new Inventory<Res>({ ...START }, { wood: 9999, ore: 9999 }),
    techs: new Set(),
    time: 0,
    wave: 0,
    nextWave: FIRST_WAVE,
    nextGuard: 40,
    phase: 'play',
    random: new Random(seed),
    shots: [],
    debris: new Debris(),
    log: [],
    stats: { wood: 0, ore: 0, trained: 0, lost: 0, killed: 0 },
    events: [],
    art: {},
  };
  for (let i = 0; i < s.ground.length; i++) {
    const g = s.ground[i]!;
    if (g === Ground.Tree) s.amount[i] = TILE_AMOUNT.wood;
    if (g === Ground.Ore) s.amount[i] = TILE_AMOUNT.ore;
    if (BLOCKS[g]) s.map.cells[i] = 1;
  }
  const hall = m.hall ?? { x: 4, y: s.h - 6 };
  const camp = m.camp ?? { x: s.w - 8, y: 3 };
  const h = addBuilding(s, 'hall', 'player', hall.x, hall.y, 1);
  addBuilding(s, 'warcamp', 'enemy', camp.x, camp.y, 1);
  for (let i = 0; i < 4; i++) {
    const p = spawnPoint(s, h);
    addUnit(s, 'worker', 'player', p.x, p.y);
  }
  const c = campOf(s);
  if (c) for (const t of CAMP_GUARDS) spawnGuard(s, c, t);
  return s;
}

export function addBuilding(s: RtsState, type: BuildingType, team: Team, x: number, y: number, progress = 0): Building {
  const spec = BUILDINGS[type];
  const b = s.world.add<Building>({
    kind: 'building', type, team, x, y, w: spec.w, h: spec.h,
    hp: progress >= 1 ? spec.hp : Math.max(1, spec.hp * 0.1), maxHp: spec.hp,
    progress, queue: [], cool: 0, flash: 0, tags: [team, 'building', type],
  });
  for (let j = 0; j < b.h; j++) for (let i = 0; i < b.w; i++) {
    const k = (y + j) * s.w + x + i;
    s.ground[k] = s.ground[k] === Ground.Bridge ? Ground.Bridge : Ground.Grass;
    s.map.cells[k] = 2;
  }
  // Anyone standing on the new footprint steps aside.
  for (const u of units(s)) if (inRect(u.x, u.y, b)) placeNear(s, u, b);
  return b;
}

export function addUnit(s: RtsState, type: UnitType, team: Team, x: number, y: number): Unit {
  const spec = UNITS[type];
  const hp = Math.round(spec.hp * (team === 'player' && type !== 'worker' && s.techs.has('mail') ? 1.4 : 1));
  return s.world.add<Unit>({
    kind: 'unit', type, team, x, y, hp, maxHp: hp, order: { k: 'idle' }, resume: undefined, path: [],
    carry: 0, carryRes: undefined, work: 0, cool: 0, flash: 0, think: s.random.range(0, 0.5), pathAge: 0,
    tags: [team, 'unit', type],
  });
}

function spawnGuard(s: RtsState, camp: Building, type: UnitType): void {
  const p = spawnPoint(s, camp);
  const u = addUnit(s, type, 'enemy', p.x, p.y);
  u.guard = true;
}

// ---------------------------------------------------------------------------
// Queries

export const units = (s: RtsState, team?: Team): Unit[] => s.world.filter<Unit>((e) => e.kind === 'unit' && (!team || e.team === team));
export const buildings = (s: RtsState, team?: Team): Building[] =>
  s.world.filter<Building>((e) => e.kind === 'building' && (!team || e.team === team));
export const hallOf = (s: RtsState): Building | undefined => buildings(s, 'player').find((b) => b.type === 'hall');
export const campOf = (s: RtsState): Building | undefined => buildings(s, 'enemy').find((b) => b.type === 'warcamp');

export function popUsed(s: RtsState): number {
  return units(s, 'player').length;
}

export function popCap(s: RtsState): number {
  let n = 0;
  for (const b of buildings(s, 'player')) if (b.progress >= 1) n += BUILDINGS[b.type].pop;
  return Math.min(60, n);
}

export function hasBuilt(s: RtsState, type: BuildingType): boolean {
  return buildings(s, 'player').some((b) => b.type === type && b.progress >= 1);
}

export function buildingName(s: RtsState, b: Building): string {
  return b.type === 'hall' && s.techs.has('keep') ? 'Keep' : BUILDINGS[b.type].name;
}

/** Why a building cannot be started now, or undefined when it can. */
export function buildBlock(s: RtsState, type: BuildingType): string | undefined {
  const spec = BUILDINGS[type];
  for (const t of spec.needs ?? []) if (!s.techs.has(t)) return `needs ${TECHS[t].name.replace('Raise ', '')}`;
  if (!s.bank.canAfford(spec.cost)) return 'not enough';
  return undefined;
}

/** Why a tech cannot be started now, or undefined when it can. */
export function techBlock(s: RtsState, tech: TechId): string | undefined {
  const spec = TECHS[tech];
  if (s.techs.has(tech)) return 'done';
  if (researching(s, tech)) return 'researching';
  for (const t of spec.needs) if (!s.techs.has(t)) return `needs ${TECHS[t].name.replace('Raise ', '')}`;
  for (const b of spec.needsBuilding ?? []) if (!hasBuilt(s, b)) return `needs ${BUILDINGS[b].name}`;
  if (!s.bank.canAfford(spec.cost)) return 'not enough';
  return undefined;
}

export function researching(s: RtsState, tech: TechId): boolean {
  return buildings(s, 'player').some((b) => b.queue.some((j) => j.kind === 'tech' && j.tech === tech));
}

export function trainBlock(s: RtsState, b: Building, type: UnitType): string | undefined {
  if (b.progress < 1) return 'unfinished';
  if (b.queue.length >= 5) return 'queue full';
  if (type === 'archer' && !s.techs.has('keep')) return 'needs Keep';
  if (!s.bank.canAfford(UNITS[type].cost)) return 'not enough';
  return undefined;
}

export const inRect = (x: number, y: number, b: { x: number; y: number; w: number; h: number }): boolean =>
  x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;

/** Distance from a point to a building's footprint (0 inside). */
export function distRect(x: number, y: number, b: { x: number; y: number; w: number; h: number }): number {
  const dx = Math.max(b.x - x, 0, x - (b.x + b.w));
  const dy = Math.max(b.y - y, 0, y - (b.y + b.h));
  return Math.hypot(dx, dy);
}

export function distTo(u: Unit, t: Thing): number {
  return t.kind === 'unit' ? Math.hypot(t.x - u.x, t.y - u.y) : distRect(u.x, u.y, t);
}

export function groundAt(s: RtsState, x: number, y: number): Ground | -1 {
  if (x < 0 || y < 0 || x >= s.w || y >= s.h) return -1;
  return s.ground[y * s.w + x] as Ground;
}

export function buildingAt(s: RtsState, x: number, y: number): Building | undefined {
  return s.world.pick<Building>((e) => (e.kind === 'building' && inRect(x, y, e) ? 0 : undefined), 'building');
}

export function unitAt(s: RtsState, x: number, y: number, team?: Team): Unit | undefined {
  return s.world.pick<Unit>((e) => {
    if (e.kind !== 'unit' || (team && e.team !== team)) return undefined;
    const d = Math.hypot(e.x - x, e.y - y);
    return d < 0.8 ? d : undefined;
  }, 'unit');
}

/** Can a building of `type` go with its top-left corner at (x, y)? */
export function canPlace(s: RtsState, type: BuildingType, x: number, y: number): boolean {
  const spec = BUILDINGS[type];
  if (x < 0 || y < 0 || x + spec.w > s.w || y + spec.h > s.h) return false;
  for (let j = 0; j < spec.h; j++) for (let i = 0; i < spec.w; i++) {
    const k = (y + j) * s.w + x + i;
    const g = s.ground[k]!;
    if ((g !== Ground.Grass && g !== Ground.Stump) || s.map.cells[k] !== 0) return false;
  }
  for (const u of units(s, 'enemy')) if (inRect(u.x, u.y, { x, y, w: spec.w, h: spec.h })) return false;
  return true;
}

// ---------------------------------------------------------------------------
// Commands (the player's UI and the autoplayer both use these)

export function say(s: RtsState, text: string): void {
  s.log.push({ text, time: s.time });
  if (s.log.length > 30) s.log.shift();
}

/** The right-click command: act on whatever is at tile (tx, ty). */
export function smartOrder(s: RtsState, sel: Unit[], tx: number, ty: number): string {
  const mine = sel.filter((u) => u.team === 'player' && !u.removed);
  if (!mine.length) return 'none';
  const foe = unitAt(s, tx + 0.5, ty + 0.5, 'enemy') ?? enemyBuildingAt(s, tx, ty);
  if (foe) {
    orderAttack(s, mine, foe);
    return 'attack';
  }
  const b = buildingAt(s, tx, ty);
  const workers = mine.filter((u) => u.type === 'worker');
  if (b && b.team === 'player' && b.progress < 1 && workers.length) {
    orderBuild(s, workers, b);
    orderMove(s, mine.filter((u) => u.type !== 'worker'), tx + 0.5, ty + 0.5);
    return 'build';
  }
  if (b && b.team === 'player' && BUILDINGS[b.type].dropoff && b.progress >= 1) {
    for (const u of workers) if (u.carry > 0 && u.carryRes) u.order = { k: 'gather', tx: -1, ty: -1, res: u.carryRes, phase: 'return' };
  }
  const g = groundAt(s, tx, ty);
  if ((g === Ground.Tree || g === Ground.Ore) && workers.length) {
    orderGather(s, workers, tx, ty);
    orderMove(s, mine.filter((u) => u.type !== 'worker'), tx + 0.5, ty + 0.5);
    return 'gather';
  }
  orderMove(s, mine, tx + 0.5, ty + 0.5);
  return 'move';
}

function enemyBuildingAt(s: RtsState, x: number, y: number): Building | undefined {
  const b = buildingAt(s, x, y);
  return b?.team === 'enemy' ? b : undefined;
}

export function orderMove(s: RtsState, sel: Unit[], x: number, y: number, attack = false): void {
  // Spread a group over open cells around the target, nearest first.
  const spots = openCellsNear(s, Math.floor(x), Math.floor(y), sel.length);
  sel.forEach((u, i) => {
    const p = spots[i] ?? { x, y };
    setOrder(u, { k: 'move', x: p.x, y: p.y, attack });
  });
}

export function orderGather(s: RtsState, workers: Unit[], tx: number, ty: number): void {
  const g = groundAt(s, tx, ty);
  const res: Res = g === Ground.Ore ? 'ore' : 'wood';
  // Spread workers over neighbouring tiles of the same resource.
  const tiles = resourceTilesNear(s, tx, ty, res, workers.length, res === 'ore' ? 0 : 6);
  workers.forEach((u, i) => {
    const t = tiles[i % Math.max(1, tiles.length)] ?? { x: tx, y: ty };
    setOrder(u, { k: 'gather', tx: t.x, ty: t.y, res, phase: u.carry >= CARRY && u.carryRes === res ? 'return' : 'go' });
  });
}

export function orderBuild(s: RtsState, workers: Unit[], b: Building): void {
  for (const u of workers) setOrder(u, { k: 'build', id: b.id });
}

export function orderAttack(s: RtsState, sel: Unit[], t: Thing): void {
  for (const u of sel) setOrder(u, { k: 'attack', id: t.id });
}

function setOrder(u: Unit, o: Order): void {
  u.order = o;
  u.resume = undefined;
  u.path = [];
  u.pathAge = 99;
  u.work = 0;
}

/** Lay a foundation and send workers to raise it. Pays the cost. */
export function placeBuilding(s: RtsState, type: BuildingType, x: number, y: number, workers: Unit[]): Building | undefined {
  if (buildBlock(s, type) || !canPlace(s, type, x, y)) return undefined;
  s.bank.spend(BUILDINGS[type].cost);
  const b = addBuilding(s, type, 'player', x, y, 0);
  orderBuild(s, workers, b);
  return b;
}

export function train(s: RtsState, b: Building, type: UnitType): boolean {
  if (trainBlock(s, b, type)) return false;
  s.bank.spend(UNITS[type].cost);
  b.queue.push({ kind: 'unit', unit: type, t: 0 });
  return true;
}

export function research(s: RtsState, b: Building, tech: TechId): boolean {
  if (b.progress < 1 || b.queue.length >= 5 || TECHS[tech].at !== b.type || techBlock(s, tech)) return false;
  s.bank.spend(TECHS[tech].cost);
  b.queue.push({ kind: 'tech', tech, t: 0 });
  return true;
}

/** Cancel a queued job and refund it. */
export function cancelJob(s: RtsState, b: Building, i: number): void {
  const j = b.queue[i];
  if (!j) return;
  b.queue.splice(i, 1);
  s.bank.refund(j.kind === 'unit' ? UNITS[j.unit].cost : TECHS[j.tech].cost);
}

// ---------------------------------------------------------------------------
// Simulation

export function stepRts(s: RtsState, dt: number): RtsEvent[] {
  s.events.length = 0;
  if (s.phase !== 'play') {
    s.debris.step(dt);
    stepShots(s, dt);
    return s.events;
  }
  s.time += dt;
  for (const b of buildings(s)) stepBuilding(s, b, dt);
  for (const u of units(s)) stepUnit(s, u, dt);
  separate(s, dt);
  stepShots(s, dt);
  s.debris.step(dt);
  stepEnemy(s);
  s.world.flush();
  return s.events;
}

function stepShots(s: RtsState, dt: number): void {
  for (const sh of s.shots) sh.t += dt * 3;
  s.shots = s.shots.filter((sh) => sh.t < 1);
}

function stepBuilding(s: RtsState, b: Building, dt: number): void {
  b.flash = Math.max(0, b.flash - dt);
  if (b.progress < 1) return;
  const spec = BUILDINGS[b.type];
  if (spec.attack) {
    b.cool -= dt;
    if (b.cool <= 0) {
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      let best: Unit | undefined;
      let bd = spec.attack.range + 1.5;
      for (const u of units(s, b.team === 'player' ? 'enemy' : 'player')) {
        const d = Math.hypot(u.x - cx, u.y - cy);
        if (d < bd) [bd, best] = [d, u];
      }
      if (best) {
        b.cool = spec.attack.rate;
        s.shots.push({ x: cx, y: b.y, tx: best.x, ty: best.y, t: 0, team: b.team });
        damage(s, best, spec.attack.dmg + (b.team === 'player' && s.techs.has('blades') ? 3 : 0));
        s.events.push('shoot');
      }
    }
  }
  const job = b.queue[0];
  if (!job) return;
  const time = job.kind === 'unit' ? UNITS[job.unit].time : TECHS[job.tech].time;
  if (job.t < 1) job.t = Math.min(1, job.t + dt / time);
  if (job.t < 1) return;
  if (job.kind === 'unit') {
    if (b.team === 'player' && units(s, 'player').length >= popCap(s)) {
      if (!s.log.length || s.log[s.log.length - 1]!.text !== 'Need more huts' || s.time - s.log[s.log.length - 1]!.time > 15) say(s, 'Need more huts');
      return;
    }
    const p = spawnPoint(s, b);
    addUnit(s, job.unit, b.team, p.x, p.y);
    s.stats.trained++;
    s.events.push('trained');
  } else {
    s.techs.add(job.tech);
    if (job.tech === 'keep') {
      b.maxHp += 400;
      b.hp += 400;
    }
    if (job.tech === 'mail') for (const u of units(s, 'player')) if (u.type !== 'worker') {
      u.maxHp = Math.round(u.maxHp * 1.4);
      u.hp = Math.round(u.hp * 1.4);
    }
    say(s, `${TECHS[job.tech].name} done`);
    s.events.push('researched');
  }
  b.queue.shift();
}

function stepUnit(s: RtsState, u: Unit, dt: number): void {
  u.flash = Math.max(0, u.flash - dt);
  u.cool = Math.max(0, u.cool - dt);
  u.pathAge += dt;
  u.think -= dt;
  const spec = UNITS[u.type];
  if (u.think <= 0) {
    u.think = 0.5;
    // Fighters look around when idle or marching to fight.
    const o = u.order;
    if (spec.sight > 0 && (o.k === 'idle' || (o.k === 'move' && o.attack))) {
      const foe = nearestFoe(s, u, u.guard && o.k === 'idle' ? spec.sight + 2 : spec.sight);
      if (foe) {
        const keep = o.k === 'move' ? o : undefined;
        setOrder(u, { k: 'attack', id: foe.id });
        u.resume = keep;
      }
    }
  }
  const o = u.order;
  switch (o.k) {
    case 'idle':
      return;
    case 'move': {
      if (walk(s, u, dt, o.x, o.y, 0.3)) setOrder(u, { k: 'idle' });
      return;
    }
    case 'attack': {
      const t = s.world.get(o.id);
      if (!t || t.removed) {
        const back = u.resume;
        setOrder(u, back ?? { k: 'idle' });
        return;
      }
      const d = distTo(u, t);
      const reach = spec.range + (t.kind === 'building' ? 0.3 : 0);
      if (d > reach) {
        if (t.kind === 'unit') follow(s, u, dt, t.x, t.y, 0, 0, 0.9);
        else follow(s, u, dt, t.x, t.y, t.w, t.h, 0.9);
        return;
      }
      u.path = [];
      if (u.cool <= 0) {
        u.cool = spec.rate;
        let dmg = spec.dmg + (u.team === 'player' && u.type !== 'worker' && s.techs.has('blades') ? 3 : 0);
        if (spec.range > 1.5) {
          const tx = t.kind === 'unit' ? t.x : t.x + t.w / 2;
          const ty = t.kind === 'unit' ? t.y : t.y + t.h / 2;
          s.shots.push({ x: u.x, y: u.y, tx, ty, t: 0, team: u.team });
          s.events.push('shoot');
        } else s.events.push('hit');
        if (t.kind === 'building' && u.type === 'brute') dmg *= 1.5;
        damage(s, t, dmg, u);
      }
      return;
    }
    case 'build': {
      const b = s.world.get(o.id);
      if (!b || b.removed || b.kind !== 'building' || b.progress >= 1) {
        setOrder(u, { k: 'idle' });
        return;
      }
      if (distRect(u.x, u.y, b) > 1) {
        follow(s, u, dt, b.x, b.y, b.w, b.h, 1);
        return;
      }
      u.path = [];
      const spec = BUILDINGS[b.type];
      const step = dt / spec.time;
      b.progress = Math.min(1, b.progress + step);
      b.hp = Math.min(b.maxHp, b.hp + b.maxHp * 0.9 * step);
      if (b.progress >= 1) {
        say(s, `${spec.name} built`);
        s.events.push('built');
      }
      return;
    }
    case 'gather':
      gather(s, u, o, dt);
  }
}

function gather(s: RtsState, u: Unit, o: Extract<Order, { k: 'gather' }>, dt: number): void {
  if (u.carryRes !== o.res) {
    u.carry = 0;
    u.carryRes = o.res;
  }
  if (o.phase === 'return') {
    const drop = nearestDropoff(s, u);
    if (!drop) return setOrder(u, { k: 'idle' });
    if (distRect(u.x, u.y, drop) > 1) {
      follow(s, u, dt, drop.x, drop.y, drop.w, drop.h, 1);
      return;
    }
    if (u.carry > 0) {
      s.bank.add(o.res, u.carry);
      s.stats[o.res] += u.carry;
      s.events.push('deposit');
    }
    u.carry = 0;
    u.path = [];
    u.pathAge = 99;
    if (o.tx < 0 || s.amount[o.ty * s.w + o.tx] === 0) {
      const next = resourceTilesNear(s, o.tx < 0 ? Math.floor(u.x) : o.tx, o.tx < 0 ? Math.floor(u.y) : o.ty, o.res, 1, 0, 12)[0];
      if (!next) return setOrder(u, { k: 'idle' });
      o.tx = next.x;
      o.ty = next.y;
    }
    o.phase = 'go';
    return;
  }
  const k = o.ty * s.w + o.tx;
  if (o.tx < 0 || s.amount[k] === 0) {
    const next = resourceTilesNear(s, Math.max(0, o.tx), Math.max(0, o.ty), o.res, 1, 0, 10)[0];
    if (next) {
      o.tx = next.x;
      o.ty = next.y;
      o.phase = 'go';
      u.path = [];
      u.pathAge = 99;
    } else if (u.carry > 0) o.phase = 'return';
    else setOrder(u, { k: 'idle' });
    return;
  }
  const near = Math.max(Math.abs(Math.floor(u.x) - o.tx), Math.abs(Math.floor(u.y) - o.ty)) <= 1;
  if (o.phase === 'go') {
    if (!near) {
      if (!follow(s, u, dt, o.tx, o.ty, 1, 1, 1)) {
        // Can't reach it: try another tile.
        const alt = resourceTilesNear(s, o.tx, o.ty, o.res, 3, 0, 10).find((p) => p.x !== o.tx || p.y !== o.ty);
        if (alt) {
          o.tx = alt.x;
          o.ty = alt.y;
        } else setOrder(u, { k: 'idle' });
      }
      return;
    }
    o.phase = 'work';
    u.path = [];
  }
  const bonus = (o.res === 'wood' && s.techs.has('axes')) || (o.res === 'ore' && s.techs.has('picks')) ? 1.5 : 1;
  u.work += GATHER_RATE[o.res] * bonus * dt;
  while (u.work >= 1 && u.carry < CARRY && s.amount[k]! > 0) {
    u.work -= 1;
    u.carry++;
    s.amount[k]!--;
  }
  if (s.amount[k] === 0) {
    s.ground[k] = Ground.Stump;
    s.map.cells[k] = 0;
  }
  if (u.carry >= CARRY) {
    o.phase = 'return';
    u.path = [];
    u.pathAge = 99;
  }
}

/**
 * Move along a path toward a rectangle of cells (w = h = 0 for a point),
 * repathing now and then. Returns false when the goal can't be reached.
 */
function follow(s: RtsState, u: Unit, dt: number, x: number, y: number, w: number, h: number, every: number): boolean {
  if (u.pathAge > every || (u.path.length === 0 && u.pathAge > 0.25)) {
    u.pathAge = 0;
    const rx = w === 0 ? Math.floor(x) : x;
    const ry = h === 0 ? Math.floor(y) : y;
    const p = findPathNear(s.map, u.x, u.y, rx, ry, Math.max(1, w), Math.max(1, h));
    if (!p) {
      u.path = [];
      return false;
    }
    u.path = p;
  }
  stepAlong(s, u, dt);
  return true;
}

/** Walk to a point. Returns true on arrival. */
function walk(s: RtsState, u: Unit, dt: number, x: number, y: number, tol: number): boolean {
  if (Math.hypot(x - u.x, y - u.y) < tol) return true;
  if (u.path.length === 0 && u.pathAge > 0.25) {
    u.pathAge = 0;
    const p = findPathNear(s.map, u.x, u.y, Math.floor(x), Math.floor(y));
    if (!p) return true;
    u.path = p.length && !s.map.solid(x, y) ? [...p, { x, y }] : p;
    if (u.path.length === 0) {
      u.path = s.map.solid(x, y) ? [] : [{ x, y }];
      if (!u.path.length) return true;
    }
  }
  if (!u.path.length) return true;
  stepAlong(s, u, dt);
  return false;
}

function stepAlong(s: RtsState, u: Unit, dt: number): void {
  let budget = UNITS[u.type].speed * dt;
  while (budget > 0 && u.path.length) {
    const p = u.path[0]!;
    if (s.map.solid(p.x, p.y)) {
      u.path = [];
      u.pathAge = 99;
      return;
    }
    const dx = p.x - u.x;
    const dy = p.y - u.y;
    const d = Math.hypot(dx, dy);
    if (d <= budget) {
      u.x = p.x;
      u.y = p.y;
      budget -= d;
      u.path.shift();
    } else {
      u.x += (dx / d) * budget;
      u.y += (dy / d) * budget;
      budget = 0;
    }
  }
}

/** Push overlapping units apart a little so groups read as groups. */
function separate(s: RtsState, dt: number): void {
  const list = units(s);
  for (let i = 0; i < list.length; i++) {
    const a = list[i]!;
    for (let j = i + 1; j < list.length; j++) {
      const b = list[j]!;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 0.64 || d2 === 0) continue;
      const d = Math.sqrt(d2);
      const push = ((0.8 - d) / d) * dt * 2;
      nudge(s, a, -dx * push, -dy * push);
      nudge(s, b, dx * push, dy * push);
    }
  }
}

function nudge(s: RtsState, u: Unit, dx: number, dy: number): void {
  if (u.order.k === 'gather' && u.order.phase === 'work') return;
  if (u.order.k === 'build' && u.path.length === 0) return;
  const nx = u.x + dx;
  const ny = u.y + dy;
  if (!s.map.solid(nx, ny) && nx > 0 && ny > 0 && nx < s.w && ny < s.h) {
    u.x = nx;
    u.y = ny;
  }
}

function damage(s: RtsState, t: Thing, dmg: number, by?: Unit): void {
  t.hp -= dmg;
  t.flash = 0.12;
  if (t.kind === 'unit' && by && t.order.k !== 'attack' && UNITS[t.type].sight > 0 && t.order.k !== 'move') {
    setOrder(t, { k: 'attack', id: by.id });
  }
  if (t.hp > 0) return;
  const cx = t.kind === 'unit' ? t.x : t.x + t.w / 2;
  const cy = t.kind === 'unit' ? t.y : t.y + t.h / 2;
  s.debris.burst(cx, cy, s.random, { count: t.kind === 'unit' ? 6 : 22, speed: t.kind === 'unit' ? 4 : 7, glyphs: t.kind === 'unit' ? '.,\'`' : '#%=/\\|_.' });
  s.events.push('kill');
  if (t.kind === 'unit') {
    if (t.team === 'player') {
      s.stats.lost++;
      s.events.push('lost-unit');
    } else s.stats.killed++;
  } else {
    for (let j = 0; j < t.h; j++) for (let i = 0; i < t.w; i++) s.map.cells[(t.y + j) * s.w + t.x + i] = 0;
    if (t.team === 'player') say(s, `${buildingName(s, t)} destroyed`);
    if (t.type === 'hall') {
      s.phase = 'lost';
      s.events.push('lost');
    }
    if (t.type === 'warcamp') {
      s.phase = 'won';
      s.events.push('won');
    }
  }
  s.world.remove(t);
}

function nearestFoe(s: RtsState, u: Unit, range: number): Thing | undefined {
  let best: Thing | undefined;
  let bd = range;
  const foes = u.team === 'player' ? 'enemy' : 'player';
  for (const e of s.world.tagged(foes)) {
    if (e.removed) continue;
    const d = distTo(u, e) + (e.kind === 'building' ? 2 : 0); // prefer fighters over walls
    if (d < bd) [bd, best] = [d, e];
  }
  return best;
}

function nearestDropoff(s: RtsState, u: Unit): Building | undefined {
  let best: Building | undefined;
  let bd = Infinity;
  for (const b of buildings(s, u.team)) {
    if (!BUILDINGS[b.type].dropoff || b.progress < 1) continue;
    const d = distRect(u.x, u.y, b);
    if (d < bd) [bd, best] = [d, b];
  }
  return best;
}

/** Up to `n` resource tiles of `res` nearest (tx, ty), within maxR, at least spaced by `spread` picks. */
export function resourceTilesNear(s: RtsState, tx: number, ty: number, res: Res, n: number, _spread = 0, maxR = 8): Point[] {
  const want = res === 'wood' ? Ground.Tree : Ground.Ore;
  const found: (Point & { d: number })[] = [];
  for (let y = Math.max(0, ty - maxR); y <= Math.min(s.h - 1, ty + maxR); y++) {
    for (let x = Math.max(0, tx - maxR); x <= Math.min(s.w - 1, tx + maxR); x++) {
      const k = y * s.w + x;
      if (s.ground[k] !== want || s.amount[k] === 0) continue;
      // Only tiles a worker can stand next to.
      let open = false;
      for (let oy = -1; oy <= 1 && !open; oy++) for (let ox = -1; ox <= 1; ox++) if (!s.map.solidCell(x + ox, y + oy)) open = true;
      if (open) found.push({ x, y, d: Math.hypot(x - tx, y - ty) });
    }
  }
  found.sort((a, b) => a.d - b.d);
  return found.slice(0, n);
}

/** Open cells nearest a cell, as cell centers, nearest first. */
export function openCellsNear(s: RtsState, cx: number, cy: number, n: number): Point[] {
  const out: Point[] = [];
  for (let r = 0; r < 12 && out.length < n; r++) {
    const ring: (Point & { d: number })[] = [];
    for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) {
      if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== r || s.map.solidCell(x, y)) continue;
      ring.push({ x: x + 0.5, y: y + 0.5, d: Math.hypot(x - cx, y - cy) });
    }
    ring.sort((a, b) => a.d - b.d);
    for (const p of ring) if (out.length < n) out.push({ x: p.x, y: p.y });
  }
  return out;
}

/** A free spot just outside a building, below it first. */
function spawnPoint(s: RtsState, b: Building): Point {
  const taken = (x: number, y: number) => units(s).some((u) => Math.floor(u.x) === x && Math.floor(u.y) === y);
  for (let r = 1; r < 8; r++) {
    for (let y = b.y + b.h - 1 + r; y >= b.y - r; y--) {
      for (let x = b.x - r; x < b.x + b.w + r; x++) {
        if (inRect(x, y, { x: b.x - r + 1, y: b.y - r + 1, w: b.w + 2 * r - 2, h: b.h + 2 * r - 2 })) continue;
        if (!s.map.solidCell(x, y) && !taken(x, y)) return { x: x + 0.5, y: y + 0.5 };
      }
    }
  }
  return { x: b.x + b.w / 2, y: b.y + b.h + 0.5 };
}

function placeNear(s: RtsState, u: Unit, b: Building): void {
  const p = openCellsNear(s, Math.floor(u.x), Math.floor(u.y), 1)[0];
  if (p) {
    u.x = p.x;
    u.y = p.y;
  }
  u.path = [];
  u.pathAge = 99;
  void b;
}

function stepEnemy(s: RtsState): void {
  const camp = campOf(s);
  if (!camp) return;
  if (s.time >= s.nextWave) {
    s.wave++;
    s.nextWave += WAVE_GAP;
    const target = hallOf(s) ?? buildings(s, 'player')[0];
    for (const t of waveUnits(s.wave)) {
      const p = spawnPoint(s, camp);
      const u = addUnit(s, t, 'enemy', p.x, p.y);
      if (target) u.order = { k: 'move', x: target.x + target.w / 2, y: target.y + target.h + 0.5, attack: true };
    }
    say(s, `Raid ${s.wave} is coming!`);
    s.events.push('wave');
  }
  if (s.time >= s.nextGuard) {
    s.nextGuard = s.time + 30;
    const guards = units(s, 'enemy').filter((u) => u.guard).length;
    if (guards < CAMP_GUARDS.length) spawnGuard(s, camp, s.wave >= 4 && guards % 2 ? 'brute' : 'raider');
  }
  // Raiders who reach the target spot with nothing to hit go for the nearest building.
  for (const u of units(s, 'enemy')) {
    if (u.guard || u.order.k !== 'idle') continue;
    let best: Building | undefined;
    let bd = Infinity;
    for (const b of buildings(s, 'player')) {
      const d = distRect(u.x, u.y, b);
      if (d < bd) [bd, best] = [d, b];
    }
    if (best) setOrder(u, { k: 'attack', id: best.id });
  }
  // Guards drift back home when they wander off.
  for (const u of units(s, 'enemy')) {
    if (!u.guard || u.order.k !== 'idle') continue;
    if (distRect(u.x, u.y, camp) > 6) setOrder(u, { k: 'move', x: camp.x + camp.w / 2, y: camp.y + camp.h + 1.5, attack: true });
  }
}
