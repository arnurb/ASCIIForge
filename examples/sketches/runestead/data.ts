import type { Cost } from '../../../src';

/**
 * Runestead's data: resources, units, buildings, the tech tree and the default
 * map. Everything a designer would tune lives here, as plain tables.
 */

export type Res = 'wood' | 'ore';
export const RESOURCES: readonly Res[] = ['wood', 'ore'];
export type Team = 'player' | 'enemy';

export type UnitType = 'worker' | 'soldier' | 'archer' | 'raider' | 'brute';
export type BuildingType = 'hall' | 'hut' | 'barracks' | 'forge' | 'tower' | 'archery' | 'warcamp';
export type TechId = 'keep' | 'axes' | 'picks' | 'blades' | 'mail';

export interface UnitSpec {
  name: string;
  glyph: string;
  hp: number;
  speed: number;
  dmg: number;
  /** Reach in tiles; above 1.5 the unit fires arrows. */
  range: number;
  /** Seconds between hits. */
  rate: number;
  cost: Cost<Res>;
  /** Seconds to train. */
  time: number;
  /** Tiles at which idle units notice enemies. */
  sight: number;
  blurb: string;
}

export const UNITS: Record<UnitType, UnitSpec> = {
  worker: { name: 'Worker', glyph: 'w', hp: 30, speed: 4, dmg: 3, range: 1.2, rate: 1.2, cost: { ore: 40 }, time: 10, sight: 0, blurb: 'Gathers wood and ore, raises buildings.' },
  soldier: { name: 'Soldier', glyph: 'S', hp: 85, speed: 3.4, dmg: 9, range: 1.2, rate: 1, cost: { wood: 50, ore: 40 }, time: 14, sight: 7, blurb: 'Sturdy melee fighter.' },
  archer: { name: 'Archer', glyph: 'A', hp: 50, speed: 3.6, dmg: 7, range: 6, rate: 1.1, cost: { wood: 70, ore: 40 }, time: 14, sight: 8, blurb: 'Shoots from six tiles away.' },
  raider: { name: 'Raider', glyph: 'r', hp: 60, speed: 3.2, dmg: 8, range: 1.2, rate: 1, cost: {}, time: 0, sight: 7, blurb: 'Fast marauder from the warcamp.' },
  brute: { name: 'Brute', glyph: 'B', hp: 200, speed: 2.4, dmg: 16, range: 1.3, rate: 1.4, cost: {}, time: 0, sight: 6, blurb: 'Slow, heavy, hits like a falling tree.' },
};

export interface BuildingSpec {
  name: string;
  w: number;
  h: number;
  hp: number;
  cost: Cost<Res>;
  /** Seconds of one worker's labour. */
  time: number;
  /** Population this building houses. */
  pop: number;
  /** Workers can drop resources here. */
  dropoff?: boolean;
  trains?: UnitType[];
  researches?: TechId[];
  /** Techs needed before it can be built. */
  needs?: TechId[];
  /** Tower-style attack. */
  attack?: { dmg: number; range: number; rate: number };
  /** Tier in the tech tree: 1 or 2. */
  tier: 1 | 2;
  art: string[];
  /** Hotkey for the build menu (KeyboardEvent.code). */
  key?: string;
  blurb: string;
}

export const BUILDINGS: Record<BuildingType, BuildingSpec> = {
  hall: {
    name: 'Hall', w: 5, h: 3, hp: 900, cost: {}, time: 0, pop: 6, dropoff: true, trains: ['worker'], researches: ['keep'], tier: 1,
    art: ['/^^^\\', '|[H]|', '|_n_|'], blurb: 'Trains workers and takes in loads. Lose it, lose the game.',
  },
  hut: { name: 'Hut', w: 3, h: 2, hp: 200, cost: { wood: 50 }, time: 9, pop: 5, tier: 1, art: ['/^\\', '|n|'], key: 'KeyH', blurb: 'Houses five more.' },
  barracks: {
    name: 'Barracks', w: 5, h: 3, hp: 450, cost: { wood: 100, ore: 20 }, time: 16, pop: 0, trains: ['soldier'], tier: 1,
    art: ['/===\\', '|>S<|', '|_n_|'], key: 'KeyB', blurb: 'Trains soldiers.',
  },
  forge: {
    name: 'Forge', w: 4, h: 3, hp: 380, cost: { wood: 80, ore: 60 }, time: 16, pop: 0, researches: ['axes', 'picks', 'blades', 'mail'], tier: 1,
    art: ['/%%\\', '|<>|', '|_n|'], key: 'KeyF', blurb: 'Researches better tools and arms. Needed for the Keep.',
  },
  tower: {
    name: 'Watchtower', w: 3, h: 3, hp: 420, cost: { wood: 60, ore: 90 }, time: 14, pop: 0, needs: ['keep'], attack: { dmg: 8, range: 7, rate: 1 }, tier: 2,
    art: ['[^]', '|o|', '|_|'], key: 'KeyT', blurb: 'Shoots raiders within seven tiles.',
  },
  archery: {
    name: 'Archery', w: 5, h: 3, hp: 400, cost: { wood: 120, ore: 50 }, time: 16, pop: 0, trains: ['archer'], needs: ['keep'], tier: 2,
    art: ['/---\\', '|}->|', '|_n_|'], key: 'KeyA', blurb: 'Trains archers.',
  },
  warcamp: {
    name: 'Warcamp', w: 5, h: 3, hp: 4000, cost: {}, time: 0, pop: 0, attack: { dmg: 10, range: 6, rate: 1.2 }, tier: 1,
    art: ['X^^^X', '|>%<|', '/_n_\\'], blurb: 'The raiders\' camp. Burn it to win.',
  },
};

/** Building types a worker can raise, in menu order. */
export const BUILD_MENU: BuildingType[] = ['hut', 'barracks', 'forge', 'tower', 'archery'];

export interface TechSpec {
  name: string;
  at: BuildingType;
  cost: Cost<Res>;
  time: number;
  needs: TechId[];
  /** Buildings that must stand (finished) first. */
  needsBuilding?: BuildingType[];
  tier: 1 | 2;
  key: string;
  blurb: string;
}

export const TECHS: Record<TechId, TechSpec> = {
  keep: { name: 'Raise Keep', at: 'hall', cost: { wood: 150, ore: 150 }, time: 25, needs: [], needsBuilding: ['forge'], tier: 1, key: 'KeyK', blurb: 'Hall becomes a Keep: tier 2. Unlocks Watchtower, Archery and forge arms.' },
  axes: { name: 'Bronze Axes', at: 'forge', cost: { wood: 50, ore: 50 }, time: 15, needs: [], tier: 1, key: 'KeyX', blurb: 'Workers cut wood 50% faster.' },
  picks: { name: 'Iron Picks', at: 'forge', cost: { wood: 60, ore: 40 }, time: 15, needs: [], tier: 1, key: 'KeyI', blurb: 'Workers mine ore 50% faster.' },
  blades: { name: 'Steel Blades', at: 'forge', cost: { wood: 60, ore: 120 }, time: 20, needs: ['keep'], tier: 2, key: 'KeyL', blurb: 'Soldiers, archers and towers hit 3 harder.' },
  mail: { name: 'Chain Mail', at: 'forge', cost: { wood: 80, ore: 100 }, time: 20, needs: ['keep'], tier: 2, key: 'KeyM', blurb: 'Soldiers and archers get 40% more health.' },
};

export const TECH_ORDER: TechId[] = ['axes', 'picks', 'keep', 'blades', 'mail'];

/** Train hotkeys per unit. */
export const TRAIN_KEYS: Partial<Record<UnitType, string>> = { worker: 'KeyW', soldier: 'KeyS', archer: 'KeyA' };

export const START: Record<Res, number> = { wood: 150, ore: 120 };
/** Resource held by one tile. */
export const TILE_AMOUNT: Record<Res, number> = { wood: 60, ore: 250 };
/** What a worker carries per trip, and gathers per second. */
export const CARRY = 8;
export const GATHER_RATE: Record<Res, number> = { wood: 1.25, ore: 1.15 };

/** Enemy waves: first at FIRST_WAVE seconds, then every WAVE_GAP. */
export const FIRST_WAVE = 180;
export const WAVE_GAP = 60;
export function waveUnits(n: number): UnitType[] {
  const out: UnitType[] = [];
  for (let i = 0; i < 1 + n; i++) out.push('raider');
  for (let i = 0; i < Math.floor(n / 3); i++) out.push('brute');
  return out;
}
/** Guards that wait at the warcamp. */
export const CAMP_GUARDS: UnitType[] = ['raider', 'raider', 'raider', 'raider', 'brute', 'brute'];

/**
 * Map legend: '.' grass, 'T' tree (wood), '*' ore, '^' rock, '~' water,
 * '=' bridge, 'H' your Hall's top-left corner, 'C' the Warcamp's.
 */
export const MAP_LEGEND = { grass: '.', tree: 'T', ore: '*', rock: '^', water: '~', bridge: '=', hall: 'H', camp: 'C' } as const;

export const DEFAULT_MAP: string[] = [
    '........................~~~.................................',
    '.........................~~~................................',
    '.......................*.~~~........T.......................',
    '......................****~~~.....T.TTTT....................',
    '.TTTT.T.........^^^^....*..~~~...TTTT.T.....................',
    'TTTTTTTTTT..................~~~..TTTTTTTT........C..........',
    '.TTTTTTTTT..........TTTTTTT.~~~.....TT......................',
    'TTTTTT.TTT.......TT.TTT.T..T.~~~............................',
    'TTTTTTTT........TTTTTT.TTTT..~~~............................',
    '...TTT.....^.....TTTTTTTT..T.~~~............................',
    '...........^.^......TTTTT.T...~~~...........................',
    '...........^........TTTT......===...........................',
    '..............................===...........................',
    '.............................~~~...^^^.............*........',
    '.............................~~~....^.............**........',
    '.........TT..................~~~............................',
    '......T.TTTTTTT.............~~~.............T..T............',
    '.....TTT.TTTT.T....TT.......~~~............T.TT..TT.........',
    '.....TTTTTTTTTTT...TTTT.....~~~............TTTT.TTT.........',
    '.....TTTTTTTTTT....TT......~~~..............T.TTT...........',
    '......TTTTTT...............~~~..............................',
    '..........................~~~.........*.....................',
    '.****.....................~~~......****.....................',
    '..*.*....................~~~........*.*..............T......',
    '............T.TTT........~~~.....................TTTT.T.T...',
    '..........T.TTTTTT.......~~~...................TTTTTTTTTTT..',
    '....TT..TT.TTTTTT........~~~....................TTTT.TTT....',
    'TTTT.TTTT...TTT..........~~~..................T.TTTTTT.TTT..',
    'TTT.TT.TTTT..............~~~.....................TTTTTTTT...',
    'TTT................**....~~~...............^.......T.TT.....',
    '.TT...............***....===.............^^^^...............',
    '................*..*......===............^.^................',
    '......H.........**........~~~...............................',
    '................**..T.T.T..~~~.................^............',
    '....................TTTT.T..~~~...............^^^...........',
    '...................TTT..TTT.~~~.........T...................',
    '...................TTTTTT....~~~.....TTTTTTT................',
    '..TTTT........................~~~..TTTTTTT.TT...............',
    '.T.TTT.........................~~~.TTT.TTTT.TT.........TTT..',
    'TTTTTT..........................~~~.TTTTTT.T.........TTTTTT.',
    '..TTTTT..........T..............~~~..T.TTT.TT........TTTT.TT',
    'TTTT.TT........T.TTTT.T..........~~~...TT............TT.TTTT',
    '..............TT.TTTTTT...........~~~.................T.....',
];
