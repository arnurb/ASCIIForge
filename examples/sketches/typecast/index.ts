import {
  Button,
  type Color,
  defaultTheme,
  dimBuffer,
  drawCentered,
  drawFrame,
  formatJoinCode,
  makeJoinCode,
  makePeerId,
  Menu,
  type MenuItem,
  NetSession,
  parseJoinCode,
  PauseMenu,
  pointerIn,
  Random,
  rgb,
  SharedLog,
  type Sketch,
  type SketchSetup,
  TextField,
  wrapText,
} from '../../../src';
import { botAction } from './bot';
import { cleanName, forgetMatch, inviteLink, joinFromUrl, loadMatch, loadName, pickHub, type SavedMatch, saveMatch, saveName } from './online';
import { buildRecap, type RecapInfo, SHIP, shareText } from './recap';
import { applyAction, CARDS, KEYWORD_NAMES, type CardId, type Duel, type DuelAction, type DuelEvent, LANES, MAX_HAND, newDuel, type Player, replay, START_HP, type Unit, whyNot } from './rules';

export * from './bot';
export * from './recap';
export * from './rules';

/**
 * Typecast, a two-player starship card duel, played online
 * (host gets a join code, a friend joins with it) or against a practice bot.
 * At the end, the match prints as a souvenir: a recap in dots on fanfold
 * paper, for a regular printer, an image to share, or a real dot-matrix
 * printer.
 */

export interface TypecastOptions {
  /** Called every step with the duel on screen, for staging screenshots and tests. */
  onState?: (d: Duel, screen: string) => void;
  /** Start straight into a practice match with this seed (screenshots and tests). */
  practiceSeed?: number;
}

export const typecast: SketchSetup = makeTypecast();

const C = {
  bg: rgb(16, 18, 24),
  paper: rgb(226, 222, 206),
  ink: rgb(215, 221, 228),
  dim: rgb(110, 118, 132),
  faint: rgb(52, 58, 70),
  cost: rgb(110, 200, 255),
  atk: rgb(255, 170, 80),
  hp: rgb(120, 225, 120),
  hurt: rgb(255, 95, 85),
  spell: rgb(200, 150, 255),
  gold: rgb(255, 214, 102),
  sel: rgb(255, 230, 120),
  green: rgb(126, 231, 135),
  you: rgb(120, 210, 255),
  foe: rgb(255, 140, 120),
};

const theme = { ...defaultTheme, box: 'ascii' as const, accent: C.gold, hoverBg: rgb(52, 44, 20), bg: rgb(14, 15, 20), border: rgb(110, 104, 90) };

const CARD_W = 10;
/** Hand cards sit one column apart. */
const CARD_STEP = 11;
const CARD_H = 10;
const UNIT_W = 16;
const UNIT_H = 9;
const laneX = (l: number) => 7 + l * 25;
const FOE_LANE_Y = 5;
const MY_LANE_Y = 18;
const HAND_Y = 31;

type Screen = 'title' | 'name' | 'join' | 'lobby' | 'duel' | 'help';
type Mode = 'attract' | 'practice' | 'online';

interface Pop {
  x: number;
  y: number;
  text: string;
  fg: Color;
  t: number;
}

interface Online {
  session: NetSession;
  log: SharedLog<DuelAction>;
  saved: SavedMatch;
  hubKind: string;
}

export function makeTypecast(opts: TypecastOptions = {}): SketchSetup {
  return (g) => setup(g, opts);
}

function setup(g: Sketch, opts: TypecastOptions): void {
  g.input.bind('pause', ['Escape']);
  g.input.bind('end', ['KeyT']);
  g.input.bind('cast', ['Enter', 'Space']);
  for (let i = 1; i <= MAX_HAND; i++) g.input.bind(`h${i}`, [`Digit${i}`]);
  const myKeys = ['KeyA', 'KeyS', 'KeyD'];
  const foeKeys = ['KeyQ', 'KeyW', 'KeyE'];

  let screen: Screen = 'title';
  let mode: Mode = 'attract';
  let duel = newDuel(7, ['Vega', 'Rigel']);
  let me: Player = 0;
  let selected = -1;
  let seen = 0;
  let pops: Pop[] = [];
  let fxQueue: { at: number; fn: () => void }[] = [];
  let botClock = 0;
  let overAt = -1;
  let message = { text: '', t: 0, bad: false };
  let net: Online | undefined;
  let pendingSince = -1;
  let name = cleanName(loadName());
  let afterName: (() => void) | undefined;
  let souvenirOpen = false;
  let copied = 0;
  let endedAt = new Date();

  const pause = new PauseMenu({ credits: g.credits, cols: g.cols, rows: g.rows, theme, restart: false, titleLabel: 'Main menu', extra: [{ label: 'Concede', action: 'concede' }] });
  const nameField = new TextField({ x: 28, y: 24, w: 24, maxLength: 10, placeholder: 'your name', theme });
  const codeField = new TextField({ x: 30, y: 24, w: 20, maxLength: 9, placeholder: 'K7Q-X2M', theme });
  const endButton = new Button({ x: 58, y: 43, label: 'End turn  T', w: 17, theme });

  // A field of stars behind everything: fixed positions, slow twinkle.
  const starRand = new Random(41);
  const stars = Array.from({ length: 90 }, () => ({ x: starRand.int(0, g.cols - 1), y: starRand.int(0, g.rows - 1), ch: starRand.pick(['.', '.', '.', '*', '+']), phase: starRand.next() * 6.28 }));
  function drawStars(): void {
    for (const st of stars) {
      const k = 0.5 + 0.5 * Math.sin(g.time * 0.9 + st.phase);
      g.char(st.x, st.y, st.ch, rgb(60 + 70 * k, 66 + 70 * k, 92 + 80 * k));
    }
  }

  const say = (text: string, bad = false): void => {
    message = { text, t: g.time, bad };
  };

  // ---------- menus ----------
  let titleMenu = makeTitleMenu();
  function makeTitleMenu(): Menu<string> {
    const saved = loadMatch();
    const items: MenuItem<string>[] = [];
    if (saved) items.push({ label: `Resume match ${formatJoinCode(saved.code)}`, action: 'resume' });
    items.push(
      { label: 'Host a duel online', action: 'host', hint: 'H', hotkey: 'KeyH' },
      { label: 'Answer a hail code', action: 'join', hint: 'J', hotkey: 'KeyJ' },
      { label: 'Practice vs drone', action: 'practice', hint: 'P', hotkey: 'KeyP' },
      { label: 'How to play', action: 'help', hint: '?', hotkey: 'Slash' },
      { label: 'Captain name', action: 'name', hint: 'N', hotkey: 'KeyN' },
    );
    return new Menu({ x: 0, y: 0, w: 34, items, theme, title: 'Typecast' }).centerOn(40, 27);
  }
  let overMenu = makeOverMenu();
  function makeOverMenu(): Menu<string> {
    const items: MenuItem<string>[] = [
      { label: "Print captain's log", action: 'souvenir', hint: 'P', hotkey: 'KeyP' },
      { label: 'Copy result to share', action: 'copy', hint: 'C', hotkey: 'KeyC' },
      ...(mode === 'practice' ? [{ label: 'Play again', action: 'again', hint: 'R', hotkey: 'KeyR' }] : []),
      { label: 'Main menu', action: 'title', hint: 'M', hotkey: 'KeyM' },
    ];
    return new Menu({ x: 0, y: 0, w: 30, items, theme }).centerOn(40, 25);
  }

  // ---------- match control ----------
  function resetFx(): void {
    seen = duel.events.length;
    pops = [];
    fxQueue = [];
    selected = -1;
    overAt = -1;
  }

  function startAttract(): void {
    mode = 'attract';
    duel = newDuel(7 + Math.floor(g.time), ['Vega', 'Rigel']);
    resetFx();
  }

  function startPractice(seed = Math.floor(g.random.next() * 1e9)): void {
    leaveNet();
    mode = 'practice';
    me = 0;
    duel = newDuel(seed, [name || 'You', 'Drone']);
    resetFx();
    screen = 'duel';
    overMenu = makeOverMenu();
    say(duel.active === me ? 'You have the first move. Pick a card (1-7), then a sector (A S D).' : 'The enemy ship moves first.');
  }

  function leaveNet(): void {
    net?.session.close();
    net = undefined;
  }

  function needName(then: () => void): void {
    if (name) return then();
    afterName = then;
    nameField.value = '';
    screen = 'name';
  }

  function host(): void {
    const saved: SavedMatch = {
      code: makeJoinCode(Math.random),
      role: 'host',
      peerId: makePeerId(Math.random),
      name,
      seed: Math.floor(Math.random() * 1e9),
      entries: [],
      over: false,
      at: Date.now(),
    };
    connect(saved);
  }

  function join(code: string): void {
    connect({ code, role: 'guest', peerId: makePeerId(Math.random), name, entries: [], over: false, at: Date.now() });
  }

  function connect(saved: SavedMatch): void {
    leaveNet();
    mode = 'online';
    me = saved.role === 'host' ? 0 : 1;
    saveMatch(saved);
    const hub = pickHub();
    const session = new NetSession({ hub, game: 'typecast', code: saved.code, role: saved.role, name: saved.name, peerId: saved.peerId, meta: saved.role === 'host' ? { seed: saved.seed } : undefined });
    let ready = false;
    const begin = (oppName: string) => {
      saved.oppName = oppName;
      const names: [string, string] = saved.role === 'host' ? [saved.name, oppName] : [oppName, saved.name];
      duel = replay(saved.seed!, names, log.entries);
      resetFx();
      ready = true;
      screen = 'duel';
      overMenu = makeOverMenu();
      saveMatch({ ...saved, entries: log.entries });
    };
    session.onPeer = (peer, fresh) => {
      if (saved.role === 'guest') {
        const seed = (session.meta as { seed?: number } | undefined)?.seed;
        if (typeof seed === 'number') saved.seed = seed;
      }
      if (!ready && saved.seed !== undefined) begin(peer.name);
      say(fresh ? `Captain ${peer.name} answered the hail.` : `Contact with ${peer.name} restored.`);
      g.jingle([523, 784], { step: 0.08, duration: 0.07 });
    };
    session.onStatus = (s) => {
      if (s === 'peer-away') say('Lost contact with the other ship. Their seat is kept: play resumes when they return.', true);
      if (s === 'full') say('That duel already has two captains.', true);
    };
    const log = new SharedLog<DuelAction>(session, {
      entries: saved.entries,
      validate: (a) => a.p === 1 && !whyNot(duel, a),
    });
    log.onCommit = (a) => {
      pendingSince = -1;
      if (!ready) return;
      applyAction(duel, a);
      saveMatch({ ...saved, entries: log.entries, over: duel.winner !== -1 });
    };
    net = { session, log, saved, hubKind: hub.kind };
    // A resumed match shows the board at once, waiting for the other player.
    if (saved.seed !== undefined && saved.oppName) begin(saved.oppName);
    else screen = 'lobby';
  }

  function submit(a: DuelAction): void {
    const why = whyNot(duel, a);
    if (why) {
      say(why[0]!.toUpperCase() + why.slice(1) + '.', true);
      g.beep({ freq: 140, duration: 0.08, wave: 'square' });
      return;
    }
    selected = -1;
    if (mode === 'online' && net) {
      if (net.session.role === 'guest') pendingSince = g.time;
      net.log.submit(a);
    } else {
      applyAction(duel, a);
    }
  }

  // ---------- effects from events ----------
  const laneCenter = (p: Player, lane: number) => ({ x: laneX(lane) + UNIT_W / 2, y: (p === me ? MY_LANE_Y : FOE_LANE_Y) + 4 });
  const faceAt = (p: Player) => ({ x: 14, y: p === me ? 29 : 3 });

  function pop(x: number, y: number, text: string, fg: Color): void {
    pops.push({ x: x - Math.floor(text.length / 2), y, text, fg, t: 0 });
  }

  function eventFx(e: DuelEvent, delay: number): void {
    const at = g.time + delay;
    const fx = (fn: () => void) => fxQueue.push({ at, fn });
    switch (e.k) {
      case 'hit': {
        const from = laneCenter(e.p, e.lane);
        fx(() => {
          pop(from.x, from.y - 5 + (e.p === me ? 0 : 10), e.target === 'face' ? '>>>' : '><', C.atk);
          g.beep({ freq: 220, to: 110, duration: 0.07, wave: 'square' });
        });
        if (e.target !== 'face') {
          const to = laneCenter(e.target.p, e.target.lane);
          fx(() => pop(to.x, to.y, `-${e.amount}`, C.hurt));
        }
        break;
      }
      case 'face': {
        const f = faceAt(e.p);
        fx(() => pop(f.x + 16, f.y, `-${e.amount} hull`, C.hurt));
        break;
      }
      case 'heal': {
        const f = faceAt(e.p);
        if (e.amount > 0) fx(() => pop(f.x + 16, f.y, `+${e.amount} hull`, C.hp));
        break;
      }
      case 'die': {
        const c = laneCenter(e.p, e.lane);
        fx(() => {
          pop(c.x, c.y + 1, '* x *', C.dim);
          g.beep({ freq: 330, to: 80, duration: 0.15, wave: 'noise' });
        });
        break;
      }
      case 'play':
        fx(() => g.beep({ freq: CARDS[e.card].kind === 'spell' ? 880 : 520, duration: 0.05, wave: 'triangle' }));
        if (e.p !== me && mode !== 'attract') fx(() => say(`${duel.sides[e.p].name} played ${CARDS[e.card].name}.`));
        break;
      case 'turn':
        if (mode !== 'attract') fx(() => {
          if (e.p === me) {
            say('Your turn.');
            g.jingle([392, 523], { step: 0.07, duration: 0.06 });
          }
        });
        break;
      case 'win':
        fx(() => {
          endedAt = new Date();
          if (mode !== 'attract') g.jingle(e.p === me ? [523, 659, 784, 1047] : [392, 330, 262, 196], { step: 0.14, duration: 0.12 });
        });
        break;
    }
  }

  function pumpEvents(): void {
    // After a catch-up (a resync, a fast bot), only animate the latest events.
    seen = Math.max(seen, duel.events.length - 24);
    let delay = 0;
    while (seen < duel.events.length) {
      const e = duel.events[seen++]!;
      eventFx(e, delay);
      if (e.k === 'hit' || e.k === 'die') delay += 0.22;
    }
  }

  // ---------- update ----------
  g.update = (dt) => {
    opts.onState?.(duel, screen);
    if (souvenirOpen) return;
    for (const p of pops) p.t += dt;
    pops = pops.filter((p) => p.t < 1.1);
    const due = fxQueue.filter((f) => f.at <= g.time);
    fxQueue = fxQueue.filter((f) => f.at > g.time);
    for (const f of due) f.fn();
    pumpEvents();
    if (copied > 0) copied -= dt;

    if (screen === 'title') return updateTitle(dt);
    if (screen === 'name') return updateName(dt);
    if (screen === 'join') return updateJoin(dt);
    if (screen === 'lobby') return updateLobby();
    if (screen === 'help') {
      if (g.pressed('pause') || g.pressed('cast') || g.pointer.pressed) screen = 'title';
      return;
    }
    updateDuel(dt);
  };

  function updateTitle(dt: number): void {
    runBot(dt, 0.45, [0, 1]);
    if (duel.winner !== -1 && fxQueue.length === 0) {
      botClock -= dt;
      if (botClock < -2) startAttract();
    }
    if (opts.practiceSeed !== undefined && g.frame === 0) return startPractice(opts.practiceSeed);
    const code = g.frame === 1 ? parseJoinCode(joinFromUrl() ?? '') : undefined;
    if (code) return needName(() => join(code));
    switch (titleMenu.update(g)) {
      case 'resume': {
        const saved = loadMatch();
        if (saved) connect(saved);
        break;
      }
      case 'host':
        needName(host);
        break;
      case 'join':
        needName(() => {
          codeField.value = '';
          screen = 'join';
        });
        break;
      case 'practice':
        startPractice();
        break;
      case 'help':
        screen = 'help';
        break;
      case 'name':
        afterName = undefined;
        nameField.value = name;
        screen = 'name';
        break;
    }
  }

  function updateName(dt: number): void {
    const r = nameField.update(g, dt);
    if (r === 'cancel') screen = 'title';
    if (r === 'submit') {
      const n = cleanName(nameField.value);
      if (!n) return say('Type a captain name first.', true);
      name = n;
      saveName(n);
      screen = 'title';
      const then = afterName;
      afterName = undefined;
      then?.();
    }
  }

  function updateJoin(dt: number): void {
    const r = codeField.update(g, dt);
    if (r === 'cancel') screen = 'title';
    if (r === 'submit') {
      const code = parseJoinCode(codeField.value);
      if (!code) return say('A code is 6 letters and digits, like K7Q-X2M.', true);
      join(code);
    }
  }

  function updateLobby(): void {
    if (g.pressed('pause')) {
      leaveNet();
      forgetMatch();
      titleMenu = makeTitleMenu();
      screen = 'title';
      startAttract();
      return;
    }
    if (net && g.input.pressed('KeyC')) copy(inviteLink(net.saved.code), 'Invite link copied.');
  }

  function copy(text: string, done: string): void {
    const clip = typeof navigator !== 'undefined' ? navigator.clipboard : undefined;
    if (!clip) return say('Copying is not available here.', true);
    clip.writeText(text).then(
      () => {
        copied = 2;
        say(done);
      },
      () => say('The browser blocked copying.', true),
    );
  }

  /** Bot turns: in attract mode both seats, in practice seat 1. */
  function runBot(dt: number, every: number, seats: Player[]): void {
    if (duel.winner !== -1 || !seats.includes(duel.active) || fxQueue.length > 0) return;
    botClock += dt;
    if (botClock < every) return;
    botClock = 0;
    applyAction(duel, botAction(duel, duel.active));
  }

  function updateDuel(dt: number): void {
    if (pause.open) {
      const a = pause.update(g);
      if (a === 'concede') submit({ k: 'concede', p: me });
      if (a === 'title') toTitle();
      return;
    }
    if (mode === 'practice') runBot(dt, 0.7, [1]);
    if (pendingSince >= 0 && g.time - pendingSince > 6) pendingSince = -1;

    if (duel.winner !== -1) {
      if (overAt < 0) overAt = g.time;
      if (g.time - overAt < 1.2 || fxQueue.length > 0) return;
      if (net) saveMatch({ ...net.saved, entries: net.log.entries, over: true });
      switch (overMenu.update(g)) {
        case 'souvenir':
          souvenir();
          break;
        case 'copy':
          copy(shareText(duel, recapInfo()), 'Result copied. Paste it anywhere.');
          break;
        case 'again':
          startPractice();
          break;
        case 'title':
          toTitle();
          break;
      }
      return;
    }

    if (g.pressed('pause')) {
      if (selected >= 0) selected = -1;
      else pause.show();
      return;
    }
    if (g.pointer.rightPressed) selected = -1;
    const myTurn = duel.active === me && pendingSince < 0 && (mode !== 'online' || net?.session.status === 'connected');
    if (endButton.update(g) || g.pressed('end')) {
      if (myTurn) submit({ k: 'end', p: me });
      return;
    }
    if (!myTurn) return;

    const hand = duel.sides[me].hand;
    for (let i = 0; i < hand.length; i++) {
      if (g.pressed(`h${i + 1}`)) selected = selected === i ? -1 : i;
    }
    // Clicks on hand cards.
    const hx = handX(hand.length);
    if (g.pointer.pressed) {
      for (let i = hand.length - 1; i >= 0; i--) {
        const y = i === selected ? HAND_Y - 1 : HAND_Y;
        if (pointerIn(g.pointer, hx + i * CARD_STEP, y, CARD_W, CARD_H)) {
          const c = CARDS[hand[i]!];
          if (i === selected && c.kind === 'spell' && !c.target) submit({ k: 'play', p: me, hand: i });
          else selected = i === selected ? -1 : i;
          return;
        }
      }
    }
    if (selected < 0 || selected >= hand.length) return;
    const c = CARDS[hand[selected]!];
    const foe: Player = me === 0 ? 1 : 0;
    for (let l = 0; l < LANES; l++) {
      const clickMine = g.pointer.pressed && pointerIn(g.pointer, laneX(l), MY_LANE_Y, UNIT_W, UNIT_H);
      const clickFoe = g.pointer.pressed && pointerIn(g.pointer, laneX(l), FOE_LANE_Y, UNIT_W, UNIT_H);
      if (g.input.pressed(myKeys[l]!) || clickMine) {
        if (c.kind === 'unit') return submit({ k: 'play', p: me, hand: selected, lane: l });
        if (c.target) return submit({ k: 'play', p: me, hand: selected, target: { p: me, lane: l } });
      }
      if ((g.input.pressed(foeKeys[l]!) || clickFoe) && c.target) return submit({ k: 'play', p: me, hand: selected, target: { p: foe, lane: l } });
    }
    if (g.pressed('cast') && c.kind === 'spell' && !c.target) submit({ k: 'play', p: me, hand: selected });
  }

  function toTitle(): void {
    if (net && duel.winner !== -1) forgetMatch();
    leaveNet();
    titleMenu = makeTitleMenu();
    screen = 'title';
    startAttract();
  }

  function recapInfo(): RecapInfo {
    const url = typeof location !== 'undefined' ? `${location.host}${location.pathname.replace(/examples\/play\.html$/, '').replace(/\/$/, '')}` : 'natyalipi';
    return { mode: mode === 'online' ? 'online' : 'practice', code: net?.saved.code, date: endedAt, url };
  }

  function souvenir(): void {
    souvenirOpen = true;
    const lines = buildRecap(duel, recapInfo());
    void import('./souvenir').then(({ openSouvenir }) =>
      openSouvenir(lines, `typecast-${duel.sides[0].name}-vs-${duel.sides[1].name}`.toLowerCase().replace(/[^a-z0-9-]+/g, '-'), duel.seed, () => {
        souvenirOpen = false;
        g.input.endStep();
      }),
    );
  }

  // ---------- drawing ----------
  const handX = (n: number) => Math.floor((g.cols - n * CARD_STEP + 1) / 2);

  function drawHandCard(x: number, y: number, id: CardId, o: { dim?: boolean; sel?: boolean; key?: number }): void {
    const c = CARDS[id];
    const border = o.sel ? C.sel : o.dim ? C.faint : c.kind === 'spell' ? C.spell : C.paper;
    const text = o.dim ? C.dim : C.ink;
    drawFrame(g.buffer, x, y, CARD_W, CARD_H, { style: 'ascii', fg: border, fill: C.bg });
    g.text(x + 1, y, `(${c.cost})`, o.dim ? C.dim : C.cost);
    if (o.key) g.text(x + CARD_W - 3, y, `${o.key}`, o.sel ? C.sel : C.dim);
    const nameLines = wrapText(c.name, CARD_W - 2).slice(0, 2);
    nameLines.forEach((l, i) => g.text(x + 1, y + 1 + i, l, o.dim ? C.dim : C.ink));
    c.art.forEach((row, i) => g.text(x + 1, y + 3 + i, row.slice(0, CARD_W - 2), o.dim ? C.faint : c.kind === 'spell' ? C.spell : C.paper));
    const rules = wrapText(c.text, CARD_W - 2).slice(0, 2);
    rules.forEach((l, i) => g.text(x + 1, y + 6 + i, l, text));
    if (c.kind === 'unit') {
      g.text(x + 1, y + 8, `A${c.atk}`, o.dim ? C.dim : C.atk);
      g.text(x + CARD_W - 4, y + 8, `H${c.hp}`, o.dim ? C.dim : C.hp);
    } else if (rules.length < 2) {
      g.text(x + 1, y + 8, 'spell', o.dim ? C.faint : C.spell);
    }
  }

  function drawUnit(x: number, y: number, u: Unit, hl: Color | undefined, mine: boolean): void {
    const c = CARDS[u.card];
    drawFrame(g.buffer, x, y, UNIT_W, UNIT_H, { style: 'ascii', fg: hl ?? (mine ? C.you : C.foe), fill: C.bg });
    g.text(x + 1, y + 1, c.name.slice(0, UNIT_W - 2), C.ink);
    c.art.forEach((row, i) => g.text(x + 4, y + 3 + i, row, C.paper));
    const tag = u.fresh && !c.keywords?.includes('swift') && !c.keywords?.includes('wall') ? 'docking' : (c.keywords ?? []).map((k) => KEYWORD_NAMES[k]).join(' ');
    if (tag) g.text(x + 2, y + 6, tag, C.dim);
    g.text(x + 2, y + 7, `ATK ${u.atk}`, C.atk);
    g.text(x + 9, y + 7, `HP ${Math.max(0, u.hp)}`, u.hp < u.maxHp ? C.hurt : C.hp);
  }

  function drawEmpty(x: number, y: number, label: string, hl: Color | undefined): void {
    const fg = hl ?? C.faint;
    for (let i = 0; i < UNIT_W; i += 2) {
      g.char(x + i, y, '-', fg);
      g.char(x + i, y + UNIT_H - 1, '-', fg);
    }
    for (let j = 1; j < UNIT_H - 1; j += 2) {
      g.char(x, y + j, ':', fg);
      g.char(x + UNIT_W - 1, y + j, ':', fg);
    }
    drawCentered(g.buffer, x + UNIT_W / 2, y + 4, label, hl ?? C.faint);
  }

  function drawSide(p: Player, y: number, showHand: boolean): void {
    const s = duel.sides[p];
    const active = duel.active === p && duel.winner === -1;
    const who = p === me && mode !== 'attract' && s.name !== 'You' ? `${s.name} (you)` : s.name;
    g.text(2, y, `${active ? '>' : ' '} ${who}`, active ? C.gold : p === me ? C.you : C.foe);
    const filled = Math.round((Math.max(0, s.hp) / START_HP) * 20);
    g.text(20, y, `HULL [${'#'.repeat(filled)}${'.'.repeat(20 - filled)}] ${String(s.hp).padStart(2)}`, s.hp <= 6 ? C.hurt : C.hp);
    g.text(54, y, `pwr ${'*'.repeat(s.ink)}${'.'.repeat(s.maxInk - s.ink)}`, C.cost);
    g.text(67, y, `deck ${String(s.deck.length).padStart(2)}`, C.dim);
    if (!showHand) g.text(4, y + 1, s.hand.map(() => '[#]').join(''), C.dim);
  }

  function drawBoard(): void {
    const foe: Player = me === 0 ? 1 : 0;
    const fs = duel.sides[foe];
    const ms = duel.sides[me];
    drawSide(foe, 2, false);
    const hand = ms.hand;
    const sel = selected >= 0 ? CARDS[hand[selected]!] : undefined;
    const myTurn = duel.active === me && duel.winner === -1 && mode !== 'attract';
    for (let l = 0; l < LANES; l++) {
      const fu = fs.lanes[l];
      const mu = ms.lanes[l];
      const aimFoe = myTurn && sel?.target && fu ? C.sel : undefined;
      const aimMine = myTurn && ((sel?.kind === 'unit' && !mu) || (sel?.target && mu)) ? C.sel : undefined;
      if (fu) drawUnit(laneX(l), FOE_LANE_Y, fu, aimFoe, false);
      else drawEmpty(laneX(l), FOE_LANE_Y, '', undefined);
      if (mu) drawUnit(laneX(l), MY_LANE_Y, mu, aimMine, true);
      else drawEmpty(laneX(l), MY_LANE_Y, aimMine ? `deploy: ${'ASD'[l]}` : '', aimMine);
      if (myTurn && sel?.target && fu) g.text(laneX(l) + UNIT_W - 3, FOE_LANE_Y, `[${'QWE'[l]}]`, C.sel);
      if (myTurn && sel?.target && mu) g.text(laneX(l) + UNIT_W - 3, MY_LANE_Y, `[${'ASD'[l]}]`, C.sel);
    }
    // The middle line: whose turn, and the latest news.
    const mid = 15;
    for (let x = 2; x < g.cols - 2; x += 2) g.char(x, mid, '-', C.faint);
    const turnText = duel.winner !== -1 ? ' match over ' : mode === 'attract' ? ` ${duel.sides[duel.active].name}'s turn ` : duel.active === me ? ' your turn ' : ` ${fs.name}'s turn `;
    drawCentered(g.buffer, 40, mid, turnText, duel.active === me ? C.gold : C.foe);
    if (message.text && g.time - message.t < 6 && mode !== 'attract') drawCentered(g.buffer, 40, mid + 1, message.text.slice(0, 76), message.bad ? C.hurt : C.ink);

    drawSide(me, 28, mode !== 'attract');
    if (mode === 'attract') {
      g.text(4, 29, hand.map(() => '[#]').join(''), C.dim);
      return;
    }
    const hx = handX(hand.length);
    const ink = ms.ink;
    hand.forEach((id, i) => {
      const y = i === selected ? HAND_Y - 1 : HAND_Y;
      drawHandCard(hx + i * CARD_STEP, y, id, { dim: !myTurn || CARDS[id].cost > ink, sel: i === selected, key: i + 1 });
    });
    // Hint for the hovered or selected card.
    const hov = hand.findIndex((_, i) => pointerIn(g.pointer, hx + i * CARD_STEP, HAND_Y, CARD_W, CARD_H));
    const show = hov >= 0 ? hand[hov] : sel ? hand[selected] : undefined;
    let hint = '';
    if (show) {
      const c = CARDS[show];
      hint = `${c.name}: ${c.kind === 'unit' ? `${c.atk} ATK ${c.hp} HP. ` : ''}${KEYWORD_HELP[show] ?? c.text}`;
    } else if (myTurn) {
      hint = 'Pick a card (click or 1-7), then a sector (click or A S D). T ends the turn.';
    }
    g.text(2, 41, hint.slice(0, 76), C.dim);
    if (sel && myTurn) {
      const how = sel.kind === 'unit' ? 'deploy it to one of your empty sectors' : sel.target ? 'pick a target' : 'click the card again or press Enter to cast';
      g.text(2, 42, `> ${how}   (Esc / right-click: put back)`, C.sel);
    }
    endButton.enabled = myTurn;
    endButton.draw(g.buffer);
    if (mode === 'online' && net) {
      const s = net.session;
      const status = s.status === 'connected' ? (pendingSince >= 0 ? 'sending...' : 'connected') : s.status === 'peer-away' ? 'contact lost' : s.status;
      g.text(2, 44, `online ${formatJoinCode(net.saved.code)}  ${status}  via ${s.transport === 'p2p' ? 'direct link' : net.hubKind}`, s.status === 'connected' ? C.dim : C.hurt);
    } else {
      g.text(2, 44, 'Esc: menu   T: end turn', C.faint);
    }
  }

  function drawHeader(): void {
    g.text(1, 0, 'TYPECAST', C.gold);
    g.text(10, 0, '- a starship card duel', C.dim);
  }

  function drawPops(): void {
    for (const p of pops) {
      const y = Math.round(p.y - p.t * 1.5);
      g.text(p.x, y, p.text, p.fg);
    }
  }

  function drawOver(): void {
    if (duel.winner === -1 || mode === 'attract' || overAt < 0 || g.time - overAt < 1.2 || fxQueue.length > 0) return;
    const won = duel.winner === me;
    const word = won ? 'YOU WIN' : 'YOU LOSE';
    const w = 64;
    const x = 8;
    drawFrame(g.buffer, x, 11, w, 22, { style: 'ascii', fg: won ? C.gold : C.foe, fill: rgb(12, 13, 18) });
    g.banner(40 - Math.floor((word.length * 4 - 1)), 13, word, won ? C.gold : C.foe, { scaleX: 2 });
    const turns = duel.hpHistory.length - 1;
    drawCentered(g.buffer, 40, 19, `${duel.sides[0].name} hull ${duel.sides[0].hp}  -  ${duel.sides[1].name} hull ${duel.sides[1].hp}  -  ${turns} turns`, C.ink);
    overMenu.draw(g.buffer);
    drawCentered(g.buffer, 40, 31, copied > 0 ? 'copied!' : 'print the captain\'s log of this battle on dot-matrix paper', copied > 0 ? C.green : C.dim);
  }

  function drawTitle(): void {
    drawBoard();
    // Dim the attract match behind the menu.
    dimBuffer(g.buffer, 0.22);
    g.rect(4, 2, 72, 11, ' ', C.ink, C.bg);
    g.banner(40 - 31, 3, 'TYPECAST', C.gold, { scaleX: 2 });
    drawCentered(g.buffer, 40, 10, 'a starship card duel for two captains', C.ink);
    drawCentered(g.buffer, 40, 11, 'host a duel, send the hail code, print the captain\'s log', C.dim);
    titleMenu.draw(g.buffer);
    const drift = Math.round(Math.sin(g.time * 0.4) * 3);
    SHIP.forEach((l, i) => g.text(12 + drift, 35 + i, l, i === 1 ? C.cost : C.dim));
    drawCentered(g.buffer, 40, 40, name ? `Captain ${name}` : 'tip: set your captain name, it is signed on the log', C.dim);
  }

  function drawPanel(title: string, lines: string[]): void {
    drawFrame(g.buffer, 14, 14, 52, 16, { style: 'ascii', fg: theme.border, fill: theme.bg, title });
    lines.forEach((l, i) => drawCentered(g.buffer, 40, 16 + i, l, i === 0 ? C.ink : C.dim));
  }

  g.draw = () => {
    g.clear(' ', C.ink, C.bg);
    drawStars();
    drawScreen();
  };

  function drawScreen(): void {
    if (screen === 'title') {
      drawTitle();
      return;
    }
    if (screen === 'name') {
      drawPanel(' Captain ', ["Signed on the captain's log and shown", 'to the other captain. Up to 10 letters.', '', '', '', '', '', '', '', '', '', 'Enter: OK   Esc: back']);
      nameField.draw(g.buffer);
      drawMessage(31);
      return;
    }
    if (screen === 'join') {
      drawPanel(' Answer a hail ', ['Type the hail code the other captain', 'sees on their screen, then press Enter.', '', '', '', '', '', '', '', '', '', 'Enter: join   Esc: back']);
      codeField.draw(g.buffer);
      drawMessage(31);
      return;
    }
    if (screen === 'lobby') return drawLobby();
    if (screen === 'help') return drawHelp();
    drawHeader();
    drawBoard();
    drawPops();
    drawOver();
    pause.draw(g.buffer);
  }

  function drawMessage(y: number): void {
    if (message.text && g.time - message.t < 5) drawCentered(g.buffer, 40, y, message.text, message.bad ? C.hurt : C.ink);
  }

  function drawLobby(): void {
    drawHeader();
    const code = net?.saved.code ?? '';
    const role = net?.saved.role;
    drawFrame(g.buffer, 6, 6, 68, 30, { style: 'ascii', fg: theme.border, fill: theme.bg, title: role === 'host' ? ' Hosting ' : ' Joining ' });
    drawCentered(g.buffer, 40, 9, role === 'host' ? 'Send this hail code to the other captain:' : 'Hailing duel', C.ink);
    // The code in big letters, in two halves like K7Q-X2M.
    g.banner(15, 12, code.slice(0, 3), C.gold, { scaleX: 2 });
    g.text(39, 14, '--', C.gold);
    g.banner(43, 12, code.slice(3), C.gold, { scaleX: 2 });
    const s = net?.session;
    const status = !s ? '' : s.status === 'waiting' || s.status === 'connecting' ? (role === 'host' ? 'waiting for them to join' : 'waiting for the host') : s.status === 'full' ? 'that match is full' : s.status;
    const dots = '.'.repeat(1 + (Math.floor(g.time * 2) % 3));
    drawCentered(g.buffer, 40, 19, `${status}${s?.status === 'full' ? '' : dots}`, s?.status === 'full' ? C.hurt : C.dim);
    if (role === 'host') {
      drawCentered(g.buffer, 40, 22, 'or send the invite link (it joins straight away):', C.dim);
      drawCentered(g.buffer, 40, 23, inviteLink(code).slice(0, 66), C.cost);
      drawCentered(g.buffer, 40, 25, copied > 0 ? 'copied!' : '[ C ] copy invite link', copied > 0 ? C.green : C.ink);
    }
    drawCentered(g.buffer, 40, 29, `meeting point: ${net?.hubKind === 'local' ? 'this browser only (tabs on this machine)' : (net?.hubKind ?? '')}`, C.faint);
    drawCentered(g.buffer, 40, 33, 'Esc: cancel', C.dim);
    drawMessage(38);
  }

  function drawHelp(): void {
    drawHeader();
    drawFrame(g.buffer, 3, 2, 74, 41, { style: 'ascii', fg: theme.border, fill: theme.bg, title: ' How to play ' });
    HELP.forEach((l, i) => g.text(6, 4 + i, l, l.startsWith('  ') ? C.dim : C.ink));
  }
}

const KEYWORD_HELP: Partial<Record<CardId, string>> = {
  rat: 'Warp: strikes the turn it arrives.',
  dropcap: 'Warp: strikes the turn it arrives.',
  wall: 'Shield: never fires, but holds its sector.',
  archer: 'Torpedo: always strikes the enemy hull, over whatever is in front.',
  thief: 'On arrival: siphons 2 hull from the enemy ship into yours.',
  twins: 'On arrival: a 1/1 Crewhand beams into each empty sector beside it.',
  smudge: 'Fires for 3 damage at any crew or ship, yours or theirs.',
  redraft: 'Draw two cards.',
  blot: 'Deals 2 damage to everything in the enemy sectors.',
  bookmark: 'Repair 5 hull (up to 20).',
};

const HELP = [
  "Two captains, one contested sector of space. Bring the",
  "enemy ship's hull from 20 to 0.",
  '',
  'Each turn you draw a card and your reactor refills. Power',
  'grows by one every turn, up to 7. Spend it on cards:',
  '  crew and ships deploy to one of your three sectors',
  '  (port, fore, starboard); ship systems fire at once.',
  '',
  'End your turn (T) and everything you deployed strikes,',
  'port to starboard: it hits whatever faces it, which hits',
  '  back, or the enemy hull if that sector is clear.',
  '  New arrivals spend a turn docking unless they Warp.',
  '',
  'Keywords',
  '  Warp     strikes the turn it arrives',
  '  Shield   never fires, holds its sector',
  '  Torpedo  always strikes the enemy hull',
  '',
  'Controls',
  '  1-7 or click       pick a card',
  '  A S D or click     your sectors: port, fore, starboard',
  '  Q W E or click     aim at enemy sectors',
  '  Enter              fire a system with no target',
  '  T                  end turn       Esc  menu',
  '',
  'Online',
  '  Host a duel to get a 6-letter hail code. The other',
  '  captain answers it, or opens your invite link. If',
  '  contact drops, the duel waits and picks up again.',
  '',
  "The captain's log",
  '  When the battle ends, print its log: turn by turn, a',
  '  hull chart and the final positions, struck in dots on',
  '  green-bar fanfold paper. Print it, save it as an image',
  '  to share, or as a .prn for a real dot-matrix printer.',
  '',
  'Press any key to go back.',
];
