import { CellBuffer, type PrintLine, banner, bannerWidth, formatJoinCode, named, wrapText } from '../../../src';
import { CARDS, type CardId, type Duel, type DuelEvent, LANE_NAMES, type Player, START_HP, type Unit } from './rules';

/**
 * The souvenir: the captain's log of a battle, laid out for an 80-column
 * dot-matrix printer.
 * Pure text, so the same lines become dots on green-bar paper (print view,
 * shareable image), a plain .txt, or ESC/P bytes for a real printer.
 */

export interface RecapInfo {
  mode: 'online' | 'practice';
  /** Join code of an online match. */
  code?: string;
  /** When the match ended. */
  date: Date;
  /** Where to play, printed at the foot. */
  url: string;
}

const W = 80;
/** A ship for the log's masthead. */
export const SHIP = [
  '            .            __/^\\__            .         ',
  '   *   ======<=========[  [###]  ]=========>======    ',
  "                    .    '--\\v/--'     *             ",
];
const rule = (ch = '-') => ch.repeat(W);
const center = (s: string) => ' '.repeat(Math.max(0, Math.floor((W - s.length) / 2))) + s;
const pad = (s: string, n: number) => (s.length >= n ? s.slice(0, n) : s + ' '.repeat(n - s.length));
const padL = (s: string, n: number) => (s.length >= n ? s.slice(0, n) : ' '.repeat(n - s.length) + s);
const up = (s: string) => s.toUpperCase();

function stamp(d: Date): string {
  // Year and day of the year, ship's-log style: 2026.341 02:56
  const z = (n: number, w = 2) => String(n).padStart(w, '0');
  const day = Math.floor((Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(d.getFullYear(), 0, 0)) / 86400000);
  return `${d.getFullYear()}.${z(day, 3)} ${z(d.getHours())}:${z(d.getMinutes())}`;
}

/** The word banner, from the engine's 3x5 font, as text rows. */
function bannerRows(word: string): string[] {
  const w = bannerWidth(word, { scaleX: 2 });
  const buf = new CellBuffer(w, 5);
  banner(buf, 0, 0, word, named.white, { scaleX: 2 });
  return buf.toText().split('\n').map((r) => center(r.trimEnd()));
}

/** Who did what, one entry per turn. */
export function turnSummaries(d: Duel): { turn: number; p: Player; text: string }[] {
  const out: { turn: number; p: Player; text: string }[] = [];
  let cur: { turn: number; p: Player; parts: string[]; face: number; kills: string[]; healed: number } | undefined;
  const flush = () => {
    if (!cur) return;
    const parts = [...cur.parts];
    if (cur.face > 0) parts.push(`hit ${up(d.sides[cur.p === 0 ? 1 : 0].name)}'s hull for ${cur.face}`);
    if (cur.kills.length) parts.push(`destroyed ${cur.kills.join(', ')}`);
    out.push({ turn: cur.turn, p: cur.p, text: parts.length ? `${parts.join('; ')}.` : 'held position.' });
  };
  for (const e of d.events) {
    if (e.k === 'turn') {
      flush();
      cur = { turn: e.turn, p: e.p, parts: [], face: 0, kills: [], healed: 0 };
      continue;
    }
    if (!cur) continue;
    if (e.k === 'play') cur.parts.push(playText(d, e));
    else if (e.k === 'face' && e.p !== cur.p) cur.face += e.amount;
    else if (e.k === 'die' && e.p !== cur.p) cur.kills.push(CARDS[e.card].name);
    else if (e.k === 'fatigue') cur.parts.push(`out of reserves (-${e.amount})`);
    else if (e.k === 'win' && e.reason === 'concede') cur.parts.push(`${up(d.sides[e.p === 0 ? 1 : 0].name)} surrendered`);
  }
  flush();
  return out;
}

function playText(d: Duel, e: Extract<DuelEvent, { k: 'play' }>): string {
  const c = CARDS[e.card];
  if (c.kind === 'unit') return `deployed ${c.name} (${LANE_NAMES[e.lane ?? 0]})`;
  if (e.target) {
    // The target was on the board just before; find its name from earlier events.
    const name = unitNameAt(d, e);
    return `fired ${c.name} at ${name}`;
  }
  return `used ${c.name}`;
}

/** Name of the unit a targeted spell hit, from the summons before it. */
function unitNameAt(d: Duel, e: Extract<DuelEvent, { k: 'play' }>): string {
  const t = e.target!;
  let name = 'a target';
  for (const ev of d.events) {
    if (ev === e) break;
    if (ev.k === 'play' && ev.p === t.p && ev.lane === t.lane && CARDS[ev.card].kind === 'unit') name = CARDS[ev.card].name;
    if (ev.k === 'summon' && ev.p === t.p && ev.lane === t.lane) name = CARDS[ev.card].name;
  }
  return name;
}

/** Damage dealt per card, both players: the match's most valuable card. */
export function mvp(d: Duel): { p: Player; card: CardId; dealt: number } | undefined {
  const dealt = new Map<string, number>();
  for (const e of d.events) if (e.k === 'hit') dealt.set(`${e.p}:${e.card}`, (dealt.get(`${e.p}:${e.card}`) ?? 0) + e.amount);
  let best: { p: Player; card: CardId; dealt: number } | undefined;
  for (const [k, v] of dealt) {
    const [p, card] = k.split(':') as [string, CardId];
    if (!best || v > best.dealt) best = { p: Number(p) as Player, card, dealt: v };
  }
  return best;
}

/** Hull over the battle as an ASCII chart: o for player 1, x for player 2, * where they meet. */
export function hpChart(d: Duel): string[] {
  const hist = d.hpHistory;
  const step = Math.max(1, Math.ceil(hist.length / 30));
  const cols = hist.filter((_, i) => i % step === 0 || i === hist.length - 1);
  const rows: string[] = [];
  for (let hp = START_HP; hp >= 0; hp -= 2) {
    let line = `  ${padL(String(hp), 2)} |`;
    for (const [a, b] of cols) {
      const ia = Math.round(a / 2) * 2 === hp;
      const ib = Math.round(b / 2) * 2 === hp;
      line += ` ${ia && ib ? '*' : ia ? 'o' : ib ? 'x' : ' '}`;
    }
    rows.push(line);
  }
  rows.push(`     +${'--'.repeat(cols.length)}`);
  let axis = '      ';
  cols.forEach((_, i) => (axis += i % 5 === 0 ? pad(String(i * step), 10) : ''));
  rows.push(axis.trimEnd());
  rows.push(`      turns ->   o = ${up(d.sides[0].name)}   x = ${up(d.sides[1].name)}`);
  return rows;
}

/** One side's three lanes as small boxed cards, 5 rows. */
export function laneRows(lanes: readonly (Unit | null)[]): string[] {
  const rows = ['', '', '', '', ''];
  lanes.forEach((u, i) => {
    const gap = i === 0 ? '    ' : '      ';
    if (!u) {
      const blank = ['.- - - - - - - .', '               ', '    (clear)    ', '               ', "'- - - - - - - '"];
      blank.forEach((b, r) => (rows[r] += gap + pad(b, 16)));
      return;
    }
    const c = CARDS[u.card];
    const box = [
      `.${'-'.repeat(14)}.`,
      `|${pad(` ${c.name}`, 14)}|`,
      `|${pad(` ${c.art[1].trim()}`, 14)}|`,
      `|${pad(` ${u.atk} ATK  ${Math.max(0, u.hp)} HP`, 14)}|`,
      `'${'-'.repeat(14)}'`,
    ];
    box.forEach((b, r) => (rows[r] += gap + b));
  });
  return rows;
}

/** The whole recap, ready for paginate(). */
export function buildRecap(d: Duel, info: RecapInfo): PrintLine[] {
  const [a, b] = d.sides;
  const winner = d.winner === -1 ? undefined : d.sides[d.winner];
  const loser = d.winner === -1 ? undefined : d.sides[d.winner === 0 ? 1 : 0];
  const turns = d.hpHistory.length - 1;
  const lines: PrintLine[] = [];
  const push = (...l: PrintLine[]) => lines.push(...l);

  push(rule('='));
  push(...bannerRows('TYPECAST').map((t) => ({ text: t, bold: true })));
  push('', ...SHIP.map((l) => center(l.padEnd(56)).trimEnd()));
  push(center("a starship card duel  -  captain's log"));
  push(rule('='));
  const where = info.mode === 'online' ? `ONLINE  HAIL ${formatJoinCode(info.code ?? '------')}` : 'DRILL VS DRONE';
  push(`  ${pad(where, 30)}${pad(`LOG DATE ${stamp(info.date)}`, 26)}${padL(`${turns} TURNS`, 20)}`);
  push('');
  const vs = `CAPTAIN ${up(a.name)}   vs   CAPTAIN ${up(b.name)}`;
  push({ text: center(vs), bold: true });
  push('');
  if (winner && loser) {
    const how = d.events.some((e) => e.k === 'win' && e.reason === 'concede') ? `${up(loser.name)} surrendered` : `${winner.hp} hull left`;
    push({ text: center(`* * *  VICTORY: ${up(winner.name)}  * * *`).trimEnd(), bold: true });
    push(center(`(${how})`));
  } else {
    push(center('battle unfinished'));
  }
  push(rule());
  push({ text: '  HULL INTEGRITY', bold: true });
  push(...hpChart(d));
  push(rule());
  push({ text: '  LOG ENTRIES', bold: true });
  for (const t of turnSummaries(d)) {
    const head = `  T${String(t.turn).padStart(2, '0')} ${pad(up(d.sides[t.p].name), 10)} `;
    const body = wrapText(t.text, W - head.length - 1);
    body.forEach((l, i) => push((i === 0 ? head : ' '.repeat(head.length)) + l));
  }
  push(rule());
  push({ text: '  FINAL POSITIONS', bold: true });
  push(`  ${up(b.name)}`);
  push(...laneRows(b.lanes));
  push(`  ${'- '.repeat(38)}`);
  push(...laneRows(a.lanes));
  push(`  ${up(a.name)}`);
  push(rule());
  push({ text: `  ${pad('DAMAGE REPORT', 28)}${padL(up(a.name), 12)}${padL(up(b.name), 12)}`, bold: true });
  const stat = (label: string, x: number | string, y: number | string) => push(`  ${pad(label, 28)}${padL(String(x), 12)}${padL(String(y), 12)}`);
  stat('hull left', a.hp, b.hp);
  stat('cards played', a.stats.played, b.stats.played);
  stat('damage to enemy hull', a.stats.faceDamage, b.stats.faceDamage);
  stat('crew and ships lost', a.stats.unitsLost, b.stats.unitsLost);
  stat('hull repaired', a.stats.healed, b.stats.healed);
  const best = mvp(d);
  if (best) push('', `  COMMENDATION  ${CARDS[best.card].name} (${up(d.sides[best.p].name)}), ${best.dealt} damage dealt`);
  push(rule());
  push('', '', `     ${'_'.repeat(26)}            ${'_'.repeat(26)}`);
  push(`     ${pad(`CAPTAIN ${up(a.name)}`, 26)}            CAPTAIN ${up(b.name)}`);
  push('');
  push(center(`log no. ${String(d.seed % 100000).padStart(5, '0')}  -  printed by ASCIIForge`));
  push(center(info.url));
  return lines;
}

/** A few lines to paste into a post: who won, how fast, and the hull bars. */
export function shareText(d: Duel, info: RecapInfo): string {
  const bar = (hp: number) => `${'#'.repeat(hp)}${'.'.repeat(START_HP - hp)}`;
  const [a, b] = d.sides;
  const turns = d.hpHistory.length - 1;
  const head = d.winner === -1 ? `${a.name} vs ${b.name}` : `Captain ${d.sides[d.winner].name} beat Captain ${d.sides[d.winner === 0 ? 1 : 0].name} in ${turns} turns`;
  const n = Math.max(a.name.length, b.name.length);
  return [
    `TYPECAST captain's log ${info.mode === 'online' ? formatJoinCode(info.code ?? '') : '(practice)'}`,
    head,
    `${pad(a.name, n)} [${bar(a.hp)}] ${a.hp}`,
    `${pad(b.name, n)} [${bar(b.hp)}] ${b.hp}`,
    info.url,
  ].join('\n');
}
