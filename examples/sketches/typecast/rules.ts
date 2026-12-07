import { Random } from '../../../src';

/**
 * Typecast rules: a two-player card duel with a typography theme. Pure and
 * deterministic: the same seed and the same actions give the same match on
 * both players' machines, so only actions travel over the network.
 *
 * - Each player has 20 HP, a 20-card deck (the same list, shuffled from the
 *   seed), three lanes, and ink to spend: 1 on their first turn, one more
 *   each turn, up to 7.
 * - On your turn, draw a card, then play cards: units go into one of your
 *   empty lanes; spells take effect at once.
 * - End your turn and your units strike, lane by lane: each hits the unit
 *   facing it (which strikes back), or the opponent if the lane is empty.
 *   A unit cannot strike the turn it is played unless it is Swift.
 * - Bring the opponent to 0 HP to win. An empty deck costs 1, 2, 3... HP per draw.
 */

export type CardId =
  | 'imp' | 'rat' | 'knight' | 'wall' | 'thief' | 'archer' | 'twins' | 'twin' | 'brute' | 'dropcap'
  | 'smudge' | 'redraft' | 'blot' | 'bookmark';

export type Keyword = 'swift' | 'wall' | 'volley';

export interface CardDef {
  id: CardId;
  name: string;
  cost: number;
  kind: 'unit' | 'spell';
  atk?: number;
  hp?: number;
  keywords?: Keyword[];
  /** Rules text, short enough for a card face (2 lines of 8). */
  text: string;
  /** Unit art: 3 rows of up to 8 characters. */
  art: [string, string, string];
  /** Spells that need a unit to aim at. */
  target?: 'unit';
}

export const CARDS: Record<CardId, CardDef> = {
  imp: { id: 'imp', name: 'Quill Imp', cost: 1, kind: 'unit', atk: 1, hp: 2, text: '', art: ['  ,/   ', ' (oo)  ', ' /||\\ '] },
  rat: { id: 'rat', name: 'Gutter Rat', cost: 1, kind: 'unit', atk: 2, hp: 1, keywords: ['swift'], text: 'Swift', art: ['        ', " ()_()~ ", "  '-'  "] },
  knight: { id: 'knight', name: 'Serif Knight', cost: 2, kind: 'unit', atk: 2, hp: 3, text: '', art: ['  _T_   ', ' [o_o]+ ', ' _/ \\_ '] },
  wall: { id: 'wall', name: 'Margin Wall', cost: 2, kind: 'unit', atk: 0, hp: 6, keywords: ['wall'], text: 'Wall', art: [' |=|=|= ', ' |=|=|= ', ' |=|=|= '] },
  thief: { id: 'thief', name: 'Kern Thief', cost: 2, kind: 'unit', atk: 1, hp: 2, text: 'Drain 2', art: ['  .-.   ', ' (-.-)> ', '  /^\\  '] },
  archer: { id: 'archer', name: 'Italic Archer', cost: 3, kind: 'unit', atk: 2, hp: 2, keywords: ['volley'], text: 'Volley', art: ['  o  ) ', ' /|--}->', ' / \\ ) '] },
  twins: { id: 'twins', name: 'Ligature Twins', cost: 3, kind: 'unit', atk: 2, hp: 2, text: 'Add 1/1 twins', art: ['        ', ' (o)(o) ', ' /||||\\ '] },
  twin: { id: 'twin', name: 'Twin', cost: 0, kind: 'unit', atk: 1, hp: 1, text: '', art: ['        ', '  (o)   ', '  /|\\  '] },
  brute: { id: 'brute', name: 'Bold Brute', cost: 5, kind: 'unit', atk: 5, hp: 6, text: '', art: [' _[##]_ ', '[##][##]', ' /#  #\\ '] },
  dropcap: { id: 'dropcap', name: 'Drop Cap', cost: 6, kind: 'unit', atk: 5, hp: 5, keywords: ['swift'], text: 'Swift', art: ['  /\\_/\\', ' <[ A ]>', '  \\/ \\/'] },
  smudge: { id: 'smudge', name: 'Smudge', cost: 2, kind: 'spell', text: '3 dmg to a unit', art: ['  .:%@  ', ' :%@@@: ', '  .:%:  '], target: 'unit' },
  redraft: { id: 'redraft', name: 'Redraft', cost: 1, kind: 'spell', text: 'Draw 2', art: ['  ____  ', ' |~~~~| ', ' |____|>'] },
  blot: { id: 'blot', name: 'Ink Blot', cost: 4, kind: 'spell', text: '2 dmg to all foes', art: [' .@@%.  ', '@@@@@@%.', " '%@@%' "] },
  bookmark: { id: 'bookmark', name: 'Bookmark', cost: 2, kind: 'spell', text: 'Heal 5', art: ['  |\\  ', '  | |   ', '  |/   '] },
};

/** Every player's 20 cards, before the shuffle. */
export const DECK_LIST: CardId[] = [
  'imp', 'imp', 'rat', 'rat', 'knight', 'knight', 'wall', 'thief', 'thief', 'archer',
  'archer', 'twins', 'brute', 'brute', 'dropcap', 'smudge', 'smudge', 'redraft', 'blot', 'bookmark',
];

export const START_HP = 20;
export const MAX_INK = 7;
export const MAX_HAND = 7;
export const LANES = 3;
export const LANE_NAMES = ['left', 'middle', 'right'] as const;

export interface Unit {
  uid: number;
  card: CardId;
  atk: number;
  hp: number;
  maxHp: number;
  /** Played this turn (cannot strike unless Swift). */
  fresh: boolean;
  /** Damage this unit has dealt this match, for the recap's MVP. */
  dealt: number;
}

export interface SideStats {
  played: number;
  faceDamage: number;
  unitsLost: number;
  healed: number;
}

export interface Side {
  name: string;
  hp: number;
  ink: number;
  maxInk: number;
  deck: CardId[];
  hand: CardId[];
  lanes: (Unit | null)[];
  fatigue: number;
  stats: SideStats;
}

export type Player = 0 | 1;

export type DuelEvent =
  | { k: 'turn'; p: Player; turn: number }
  | { k: 'draw'; p: Player; card: CardId }
  | { k: 'burn'; p: Player; card: CardId }
  | { k: 'fatigue'; p: Player; amount: number }
  | { k: 'play'; p: Player; card: CardId; lane?: number; target?: { p: Player; lane: number } }
  | { k: 'summon'; p: Player; card: CardId; lane: number }
  | { k: 'hit'; p: Player; lane: number; card: CardId; target: { p: Player; lane: number } | 'face'; amount: number }
  | { k: 'face'; p: Player; amount: number; by: CardId | 'drain' | 'fatigue' }
  | { k: 'heal'; p: Player; amount: number }
  | { k: 'die'; p: Player; lane: number; card: CardId }
  | { k: 'win'; p: Player; reason: 'hp' | 'concede' };

export type DuelAction =
  | { k: 'play'; p: Player; hand: number; lane?: number; target?: { p: Player; lane: number } }
  | { k: 'end'; p: Player }
  | { k: 'concede'; p: Player };

export interface Duel {
  sides: [Side, Side];
  /** Whose turn it is. */
  active: Player;
  /** Turns started so far, counting both players (1 = first player's first turn). */
  turn: number;
  winner: Player | -1;
  /** Everything that happened, in order. */
  events: DuelEvent[];
  /** Both players' HP at the end of each turn, for the recap chart. [turn 0 = start] */
  hpHistory: [number, number][];
  nextUid: number;
  seed: number;
}

export function card(id: CardId): CardDef {
  return CARDS[id];
}

function newSide(name: string, rand: Random): Side {
  const deck = [...DECK_LIST];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = rand.int(0, i);
    [deck[i], deck[j]] = [deck[j]!, deck[i]!];
  }
  return { name, hp: START_HP, ink: 0, maxInk: 0, deck, hand: [], lanes: [null, null, null], fatigue: 0, stats: { played: 0, faceDamage: 0, unitsLost: 0, healed: 0 } };
}

/** A new match. names[0] is the host (or the human in practice). The seed picks who starts. */
export function newDuel(seed: number, names: [string, string]): Duel {
  const rand = new Random(seed);
  const sides: [Side, Side] = [newSide(names[0], rand), newSide(names[1], rand)];
  const first: Player = rand.next() < 0.5 ? 0 : 1;
  const d: Duel = { sides, active: first, turn: 0, winner: -1, events: [], hpHistory: [[START_HP, START_HP]], nextUid: 1, seed };
  for (let i = 0; i < 3; i++) {
    drawCard(d, 0);
    drawCard(d, 1);
  }
  drawCard(d, (1 - first) as Player); // the second player gets one more card
  startTurn(d, first, false);
  return d;
}

const other = (p: Player): Player => (p === 0 ? 1 : 0);

function drawCard(d: Duel, p: Player): void {
  const s = d.sides[p];
  const c = s.deck.shift();
  if (!c) {
    s.fatigue++;
    d.events.push({ k: 'fatigue', p, amount: s.fatigue });
    damageFace(d, p, s.fatigue, 'fatigue');
    return;
  }
  if (s.hand.length >= MAX_HAND) {
    d.events.push({ k: 'burn', p, card: c });
    return;
  }
  s.hand.push(c);
  d.events.push({ k: 'draw', p, card: c });
}

function startTurn(d: Duel, p: Player, draw = true): void {
  d.active = p;
  d.turn++;
  const s = d.sides[p];
  s.maxInk = Math.min(MAX_INK, s.maxInk + 1);
  s.ink = s.maxInk;
  d.events.push({ k: 'turn', p, turn: d.turn });
  if (draw) drawCard(d, p);
}

function damageFace(d: Duel, p: Player, amount: number, by: CardId | 'drain' | 'fatigue'): void {
  if (amount <= 0 || d.winner !== -1) return;
  const s = d.sides[p];
  s.hp = Math.max(0, s.hp - amount);
  if (by !== 'fatigue') d.sides[other(p)].stats.faceDamage += amount;
  d.events.push({ k: 'face', p, amount, by });
  if (s.hp <= 0) {
    d.winner = other(p);
    d.events.push({ k: 'win', p: other(p), reason: 'hp' });
  }
}

function heal(d: Duel, p: Player, amount: number): void {
  const s = d.sides[p];
  const got = Math.min(amount, START_HP - s.hp);
  s.hp += got;
  s.stats.healed += got;
  d.events.push({ k: 'heal', p, amount: got });
}

function damageUnit(d: Duel, p: Player, lane: number, amount: number): void {
  const u = d.sides[p].lanes[lane];
  if (u) u.hp -= amount;
}

function removeDead(d: Duel): void {
  for (const p of [0, 1] as Player[]) {
    const s = d.sides[p];
    s.lanes.forEach((u, lane) => {
      if (u && u.hp <= 0) {
        s.lanes[lane] = null;
        s.stats.unitsLost++;
        d.events.push({ k: 'die', p, lane, card: u.card });
      }
    });
  }
}

function summon(d: Duel, p: Player, id: CardId, lane: number): void {
  const c = CARDS[id];
  d.sides[p].lanes[lane] = { uid: d.nextUid++, card: id, atk: c.atk ?? 0, hp: c.hp ?? 1, maxHp: c.hp ?? 1, fresh: true, dealt: 0 };
}

/** Why an action cannot be played now, or undefined when it can. */
export function whyNot(d: Duel, a: DuelAction): string | undefined {
  if (d.winner !== -1) return 'the match is over';
  if (a.k === 'concede') return undefined;
  if (a.p !== d.active) return 'not your turn';
  if (a.k === 'end') return undefined;
  const s = d.sides[a.p];
  const id = s.hand[a.hand];
  if (!id) return 'no such card';
  const c = CARDS[id];
  if (c.cost > s.ink) return `needs ${c.cost} ink`;
  if (c.kind === 'unit') {
    if (a.lane === undefined || a.lane < 0 || a.lane >= LANES) return 'pick a lane';
    if (s.lanes[a.lane]) return 'that lane is taken';
  }
  if (c.target === 'unit') {
    const t = a.target;
    if (!t || !d.sides[t.p]?.lanes[t.lane]) return 'pick a unit';
  }
  return undefined;
}

/** Apply an action. Returns false (and changes nothing) if it is not legal. */
export function applyAction(d: Duel, a: DuelAction): boolean {
  if (whyNot(d, a)) return false;
  if (a.k === 'concede') {
    d.winner = other(a.p);
    d.events.push({ k: 'win', p: d.winner, reason: 'concede' });
    return true;
  }
  if (a.k === 'end') {
    endTurn(d, a.p);
    return true;
  }
  const p = a.p;
  const s = d.sides[p];
  const id = s.hand.splice(a.hand, 1)[0]!;
  const c = CARDS[id];
  s.ink -= c.cost;
  s.stats.played++;
  d.events.push({ k: 'play', p, card: id, lane: a.lane, target: a.target });
  const foe = other(p);
  switch (id) {
    case 'smudge':
      damageUnit(d, a.target!.p, a.target!.lane, 3);
      break;
    case 'redraft':
      drawCard(d, p);
      drawCard(d, p);
      break;
    case 'blot':
      for (let l = 0; l < LANES; l++) damageUnit(d, foe, l, 2);
      break;
    case 'bookmark':
      heal(d, p, 5);
      break;
    default:
      summon(d, p, id, a.lane!);
      if (id === 'thief') {
        damageFace(d, foe, 2, 'drain');
        heal(d, p, 2);
      }
      if (id === 'twins') {
        for (const l of [a.lane! - 1, a.lane! + 1]) {
          if (l >= 0 && l < LANES && !s.lanes[l]) {
            summon(d, p, 'twin', l);
            d.events.push({ k: 'summon', p, card: 'twin', lane: l });
          }
        }
      }
  }
  removeDead(d);
  return true;
}

function endTurn(d: Duel, p: Player): void {
  const s = d.sides[p];
  const foe = other(p);
  const f = d.sides[foe];
  for (let lane = 0; lane < LANES && d.winner === -1; lane++) {
    const u = s.lanes[lane];
    if (!u || u.atk <= 0 || (u.fresh && !has(u.card, 'swift')) || has(u.card, 'wall')) continue;
    const facing = f.lanes[lane];
    if (facing && !has(u.card, 'volley')) {
      d.events.push({ k: 'hit', p, lane, card: u.card, target: { p: foe, lane }, amount: u.atk });
      facing.hp -= u.atk;
      u.dealt += u.atk;
      if (facing.atk > 0) {
        u.hp -= facing.atk;
        facing.dealt += facing.atk;
      }
      removeDead(d);
    } else {
      d.events.push({ k: 'hit', p, lane, card: u.card, target: 'face', amount: u.atk });
      u.dealt += u.atk;
      damageFace(d, foe, u.atk, u.card);
    }
  }
  for (const u of s.lanes) if (u) u.fresh = false;
  d.hpHistory.push([d.sides[0].hp, d.sides[1].hp]);
  if (d.winner === -1) startTurn(d, foe);
}

export function has(id: CardId, k: Keyword): boolean {
  return CARDS[id].keywords?.includes(k) ?? false;
}

/** Replay a match from its seed, names and actions. */
export function replay(seed: number, names: [string, string], actions: readonly DuelAction[]): Duel {
  const d = newDuel(seed, names);
  for (const a of actions) applyAction(d, a);
  return d;
}
