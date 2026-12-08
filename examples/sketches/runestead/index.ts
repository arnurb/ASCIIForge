import {
  bannerWidth,
  type CellBuffer,
  CreditsPanel,
  type Color,
  type Cost,
  defaultTheme,
  dimBuffer,
  drawBar,
  drawCentered,
  drawFrame,
  drawWrapped,
  Menu,
  type MenuItem,
  pointerIn,
  rgb,
  type Screen,
  ScreenStack,
  type Sketch,
  type SketchSetup,
  type Theme,
} from '../../../src';
import { type Autoplayer, newAutoplayer, stepAutoplayer } from './ai';
import { BUILD_MENU, BUILDINGS, type BuildingType, DEFAULT_MAP, type Res, TECHS, type TechId, TRAIN_KEYS, UNITS, type UnitType } from './data';
import { drawWorld, PAL } from './draw';
import {
  type Building,
  buildBlock,
  buildingAt,
  buildingName,
  buildings,
  cancelJob,
  canPlace,
  hallOf,
  newRts,
  placeBuilding,
  popCap,
  popUsed,
  research,
  type RtsEvent,
  type RtsState,
  smartOrder,
  stepRts,
  techBlock,
  train,
  trainBlock,
  type Thing,
  type Unit,
  unitAt,
  units,
} from './rules';

export { newRts, stepRts } from './rules';

/**
 * Runestead: a small real-time strategy game. Gather wood and ore, raise a
 * stead, research up a two-tier tech tree and burn the raiders' warcamp
 * before their raids burn your hall.
 *
 * Screens: title (with the autoplayer running behind it), game, pause, tech
 * tree, help and the end screen, all on one ScreenStack.
 */

/** Map position on screen: row 0 is the top bar. */
const MX = 0;
const MY = 1;
const SIDE_X = 60;
const SIDE_W = 20;
/** First row of the sidebar's command list. */
const MENU_Y = 12;
const keyName = (code: string | undefined) => (code ? code.replace('Key', '') : '');

const theme: Theme = { ...defaultTheme, accent: rgb(120, 200, 255), hoverBg: rgb(22, 48, 66), box: 'single' };
const ABBR: Record<Res, string> = { wood: 'w', ore: 'o' };
const costText = (c: Cost<Res>) =>
  (Object.entries(c) as [Res, number][])
    .filter(([, v]) => v)
    .map(([k, v]) => `${v}${ABBR[k]}`)
    .join(' ');

export interface RunesteadOptions {
  /** A map in the Runestead text format (see data.ts). Default: the built-in map. */
  map?: string[];
  /** Building art to use instead of the defaults (each row as wide as the building). */
  art?: Partial<Record<BuildingType, string[]>>;
  /** Start straight in a game instead of the title screen. */
  skipTitle?: boolean;
  onState?: (s: RtsState) => void;
}

export function makeRunestead(options: RunesteadOptions = {}): SketchSetup {
  return (g) => setupRunestead(g, options);
}

export const runestead: SketchSetup = makeRunestead();

function setupRunestead(g: Sketch, options: RunesteadOptions): void {
  const mapRows = options.map ?? DEFAULT_MAP;
  const screens = new ScreenStack(g.buffer);
  const buf = g.buffer;
  // Bound keys get their browser default (focus moving on Tab) suppressed.
  g.input.bind('tech', ['Tab']);
  g.input.bind('idle', ['Period']);
  g.input.bind('mute', ['KeyM']);

  // -------------------------------------------------------------------------
  // Shared sound
  let muted = false;
  const sfx = (events: readonly RtsEvent[]) => {
    if (muted) return;
    if (events.includes('won')) g.jingle([523, 659, 784, 1047], { step: 0.12, wave: 'square', volume: 0.15 });
    else if (events.includes('lost')) g.jingle([392, 330, 262, 196], { step: 0.18, wave: 'triangle', volume: 0.18 });
    else if (events.includes('wave')) g.jingle([196, 0, 196, 233], { step: 0.14, wave: 'sawtooth', volume: 0.1 });
    else if (events.includes('built') || events.includes('researched')) g.jingle([523, 784], { step: 0.08, wave: 'square', volume: 0.1 });
    else if (events.includes('trained')) g.beep({ freq: 660, duration: 0.05, wave: 'square', volume: 0.06 });
    else if (events.includes('kill')) g.beep({ freq: 110, duration: 0.08, wave: 'noise', volume: 0.08 });
  };

  // -------------------------------------------------------------------------
  // Game screen
  let s = newRts(mapRows);
  s.art = { ...options.art };
  const selected = new Set<number>();
  let placing: BuildingType | undefined;
  let marker: { x: number; y: number; t: number; ch: string } | undefined;
  let drag: { x: number; y: number } | undefined;
  let command: Menu<string> | undefined;
  let commandKey = '';
  let commandTitle = '';
  let tip = '';

  const sel = (): Thing[] => [...selected].map((id) => s.world.get(id)).filter((e): e is Thing => !!e && !e.removed);
  const selUnits = (): Unit[] => sel().filter((e): e is Unit => e.kind === 'unit');
  const selBuilding = (): Building | undefined => {
    const t = sel();
    return t.length === 1 && t[0]!.kind === 'building' ? t[0] : undefined;
  };

  const fresh = (seed?: number) => {
    const st = newRts(mapRows, seed);
    st.art = { ...options.art };
    return st;
  };
  const newGame = () => {
    s = fresh();
    selected.clear();
    placing = undefined;
    command = undefined;
    commandKey = '';
    const hall = hallOf(s);
    if (hall) for (const u of units(s, 'player')) selected.add(u.id);
    options.onState?.(s);
  };

  /** The sidebar menu for the current selection. */
  const commandMenu = (): Menu<string> | undefined => {
    const b = selBuilding();
    const us = selUnits().filter((u) => u.team === 'player');
    const key = b ? `b${b.id}:${b.progress >= 1}:${b.team}` : us.some((u) => u.type === 'worker') ? 'workers' : '';
    if (key === commandKey) return command;
    commandKey = key;
    const items: MenuItem<string>[] = [];
    let title = '';
    if (key === 'workers') {
      title = 'Build';
      for (const type of BUILD_MENU) {
        const spec = BUILDINGS[type];
        items.push({
          label: `${spec.name}`,
          action: `build:${type}`,
          hotkey: spec.key,
          enabled: () => buildBlock(s, type) === undefined,
          hint: keyName(spec.key),
        });
      }
    } else if (b && b.team === 'player' && b.progress >= 1) {
      const spec = BUILDINGS[b.type];
      title = spec.trains || spec.researches ? 'Orders' : '';
      for (const u of spec.trains ?? []) {
        items.push({
          label: UNITS[u].name,
          action: `train:${u}`,
          hotkey: TRAIN_KEYS[u],
          enabled: () => trainBlock(s, b, u) === undefined,
          hint: keyName(TRAIN_KEYS[u]),
        });
      }
      for (const t of spec.researches ?? []) {
        items.push({
          label: TECHS[t].name,
          action: `tech:${t}`,
          hotkey: TECHS[t].key,
          enabled: () => techBlock(s, t) === undefined,
          hint: () => (techBlock(s, t) === 'done' ? '✓' : keyName(TECHS[t].key)),
        });
      }
    }
    commandTitle = title;
    command = items.length ? new Menu({ x: SIDE_X + 1, y: MENU_Y, w: SIDE_W - 2, items, frame: false, keyboard: false, theme, cursor: '›' }) : undefined;
    return command;
  };

  const runCommand = (action: string) => {
    const [verb, what] = action.split(':') as [string, string];
    const b = selBuilding();
    if (verb === 'build') {
      placing = what as BuildingType;
      return;
    }
    if (verb === 'train' && b) {
      if (!train(s, b, what as UnitType)) bump();
    }
    if (verb === 'tech' && b) {
      if (!research(s, b, what as TechId)) bump();
    }
  };

  const bump = () => {
    if (!muted) g.beep({ freq: 140, duration: 0.06, wave: 'square', volume: 0.05 });
  };

  const tileAt = (): { x: number; y: number } | undefined => {
    const p = g.pointer;
    if (!p.inside) return undefined;
    const x = Math.floor(p.x - MX);
    const y = Math.floor(p.y - MY);
    return x >= 0 && y >= 0 && x < s.w && y < s.h ? { x, y } : undefined;
  };

  const ghostAt = (t: { x: number; y: number }, type: BuildingType) => ({
    x: t.x - Math.floor(BUILDINGS[type].w / 2),
    y: t.y - Math.floor(BUILDINGS[type].h / 2),
  });

  const game: Screen = {
    name: 'game',
    update(dt) {
      tip = '';
      const p = g.pointer;
      if (g.pressed('pause') && !placing) {
        screens.push(pause);
        return;
      }
      if (g.pressed('tech')) {
        screens.push(techTree);
        return;
      }
      if (g.pressed('mute') && !selBuilding()) muted = !muted;

      // Sidebar commands.
      const menu = commandMenu();
      let overUi = p.inside && p.x >= SIDE_X;
      if (menu) {
        const action = menu.update(g);
        if (action) runCommand(action);
        const row = menu.rowAt(p);
        if (row !== undefined) {
          const a = menu.items[row]!.action.split(':');
          tip = a[0] === 'build' ? BUILDINGS[a[1] as BuildingType].blurb : a[0] === 'train' ? UNITS[a[1] as UnitType].blurb : TECHS[a[1] as TechId].blurb;
        }
      }
      // Click a queued job to cancel it.
      const b = selBuilding();
      if (b && p.pressed && overUi) {
        const qy = queueTop();
        const i = Math.floor(p.y) - qy;
        if (i >= 0 && i < b.queue.length) cancelJob(s, b, i);
      }
      if (b && overUi) {
        const i = Math.floor(p.y) - queueTop();
        if (i >= 0 && i < b.queue.length) tip = 'Click to cancel and get the cost back.';
      }
      if (g.pressed('idle')) {
        const idle = units(s, 'player').filter((u) => u.type === 'worker' && u.order.k === 'idle');
        if (idle.length) {
          const cur = selUnits()[0];
          const next = idle[(idle.findIndex((u) => u === cur) + 1) % idle.length]!;
          selected.clear();
          selected.add(next.id);
        }
      }

      const t = tileAt();
      if (placing) {
        overUi = false;
        if (g.pressed('pause') || p.rightPressed) placing = undefined;
        else if (p.pressed && t) {
          const at = ghostAt(t, placing);
          const workers = selUnits().filter((u) => u.type === 'worker' && u.team === 'player');
          if (placeBuilding(s, placing, at.x, at.y, workers)) {
            if (!g.key('ShiftLeft') && !g.key('ShiftRight')) placing = undefined;
          } else bump();
        }
      } else if (t && !overUi) {
        if (p.pressed) drag = { x: p.x, y: p.y };
        if (p.rightPressed) {
          const r = smartOrder(s, selUnits(), t.x, t.y);
          if (r !== 'none') marker = { x: t.x, y: t.y, t: 0.5, ch: r === 'attack' ? '!' : r === 'move' ? 'x' : '+' };
        }
      }
      if (drag && p.released) {
        const add = g.key('ShiftLeft') || g.key('ShiftRight');
        if (!add) selected.clear();
        const x0 = Math.min(drag.x, p.x) - MX;
        const x1 = Math.max(drag.x, p.x) - MX;
        const y0 = Math.min(drag.y, p.y) - MY;
        const y1 = Math.max(drag.y, p.y) - MY;
        if (x1 - x0 < 0.9 && y1 - y0 < 0.9) {
          const hit = unitAt(s, p.x - MX, p.y - MY) ?? buildingAt(s, Math.floor(p.x - MX), Math.floor(p.y - MY));
          if (hit) selected.add(hit.id);
        } else {
          for (const u of units(s, 'player')) if (u.x >= x0 && u.x <= x1 + 1 && u.y >= y0 && u.y <= y1 + 1) selected.add(u.id);
        }
        drag = undefined;
      }
      if (!p.down) drag = undefined;
      if (!tip && t) tip = describe(t.x, t.y);
      if (marker && (marker.t -= dt) <= 0) marker = undefined;

      sfx(stepRts(s, dt));
      for (const id of selected) if (!s.world.get(id)) selected.delete(id);
      if (s.phase !== 'play') screens.push(ending);
    },
    draw() {
      drawGame(true);
    },
  };

  const detailTop = () => MENU_Y + (command ? command.height : 0) + 1;
  const queueTop = () => detailTop() + 6;

  const describe = (x: number, y: number): string => {
    const u = unitAt(s, x + 0.5, y + 0.5);
    if (u) return `${u.team === 'enemy' ? 'Enemy ' : ''}${UNITS[u.type].name}  ${Math.ceil(u.hp)}/${u.maxHp} hp`;
    const b = buildingAt(s, x, y);
    if (b) return `${b.team === 'enemy' ? 'Enemy ' : ''}${buildingName(s, b)}  ${Math.ceil(b.hp)}/${b.maxHp} hp${b.progress < 1 ? `  (${Math.floor(b.progress * 100)}% built)` : ''}`;
    const k = y * s.w + x;
    switch (s.ground[k]) {
      case 1:
        return `Trees: ${s.amount[k]} wood. Right-click with workers to cut.`;
      case 2:
        return `Ore: ${s.amount[k]} left. Right-click with workers to mine.`;
      case 3:
        return 'Rock';
      case 4:
        return 'River';
      case 5:
        return 'Bridge';
    }
    return '';
  };

  const topBar = (live: boolean) => {
    buf.rect(0, 0, g.cols, 1, ' ', PAL.fg, rgb(18, 24, 32));
    const bg = rgb(18, 24, 32);
    let x = 1;
    const put = (str: string, fg: Color) => {
      buf.text(x, 0, str, fg, bg);
      x += str.length;
    };
    put('RUNESTEAD  ', theme.accent);
    put('♣ ', PAL.tree);
    put(`${s.bank.count('wood')} wood  `, PAL.fg);
    put('* ', PAL.ore);
    put(`${s.bank.count('ore')} ore  `, PAL.fg);
    const full = popUsed(s) >= popCap(s);
    put('☺ ', PAL.team.player);
    put(`${popUsed(s)}/${popCap(s)}  `, full ? PAL.hpBad : PAL.fg);
    const left = Math.max(0, s.nextWave - s.time);
    put(`raid ${s.wave + 1} in ${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`, left < 15 ? PAL.hpBad : PAL.dim);
    if (live) {
      const right = `${muted ? 'muted ' : ''}Tab tech  Esc menu`;
      buf.text(g.cols - right.length - 1, 0, right, PAL.dim, bg);
    }
  };

  const sidebar = () => {
    const bg = rgb(12, 15, 20);
    drawFrame(buf, SIDE_X, 1, SIDE_W, g.rows - 2, { style: 'single', fg: theme.border, fill: bg });
    const x = SIDE_X + 2;
    const w = SIDE_W - 4;
    const t = sel();
    if (!t.length) {
      buf.text(x, 2, 'Nothing selected', PAL.dim, bg);
      drawWrapped(buf, x, 4, w, 'Drag a box around your workers (w), or click a building.', PAL.dim);
    } else if (t.length === 1) {
      const e = t[0]!;
      const name = e.kind === 'unit' ? UNITS[e.type].name : buildingName(s, e);
      buf.text(x, 2, name, e.team === 'player' ? theme.accent : PAL.team.enemy, bg);
      buf.text(x, 3, `${Math.ceil(e.hp)}/${e.maxHp} hp`, PAL.dim, bg);
      drawBar(buf, x, 4, w, e.hp / e.maxHp, { fill: '=', empty: '-', fg: e.hp / e.maxHp > 0.4 ? PAL.hpGood : PAL.hpBad, emptyFg: rgb(50, 56, 64) });
      let status = '';
      if (e.kind === 'unit') {
        const o = e.order;
        status = o.k === 'gather' ? `${o.phase === 'return' ? 'hauling' : o.phase === 'work' ? 'cutting' : 'off to'} ${o.res}` : o.k === 'build' ? 'building' : o.k === 'attack' ? 'fighting' : o.k === 'move' ? 'moving' : 'idle';
        if (e.carry > 0) status += `  ${e.carry} ${e.carryRes}`;
        if (o.k === 'gather' && o.res === 'ore' && o.phase === 'work') status = `mining ore  ${e.carry}`;
      } else if (e.progress < 1) status = `building ${Math.floor(e.progress * 100)}%`;
      else if (e.team === 'player' && BUILDINGS[e.type].pop) status = `houses ${BUILDINGS[e.type].pop}`;
      buf.text(x, 5, status.slice(0, w), PAL.fg, bg);
      drawWrapped(buf, x, 6, w, e.kind === 'unit' ? UNITS[e.type].blurb : BUILDINGS[e.type].blurb, PAL.dim, 4);
    } else {
      const counts = new Map<string, number>();
      for (const e of t) {
        const n = e.kind === 'unit' ? UNITS[e.type].name : BUILDINGS[e.type].name;
        counts.set(n, (counts.get(n) ?? 0) + 1);
      }
      buf.text(x, 2, `${t.length} selected`, theme.accent, bg);
      let y = 3;
      for (const [n, c] of counts) if (y < 8) buf.text(x, y++, `${c} x ${n}`, PAL.fg, bg);
    }
    const menu = commandMenu();
    if (menu) {
      buf.text(x - 1, MENU_Y - 1, `${commandTitle} ${'─'.repeat(SIDE_W - 4 - commandTitle.length)}`, theme.accent, bg);
      menu.draw(buf);
      // Details of the highlighted choice: cost (red where short), needs, blurb.
      const [verb, what] = (menu.selected?.action ?? '').split(':') as [string, string];
      let cost: Cost<Res> = {};
      let why: string | undefined;
      let blurb = '';
      const b = selBuilding();
      if (verb === 'build') {
        cost = BUILDINGS[what as BuildingType].cost;
        why = buildBlock(s, what as BuildingType);
        blurb = BUILDINGS[what as BuildingType].blurb;
      } else if (verb === 'train' && b) {
        cost = UNITS[what as UnitType].cost;
        why = trainBlock(s, b, what as UnitType);
        blurb = UNITS[what as UnitType].blurb;
      } else if (verb === 'tech') {
        cost = TECHS[what as TechId].cost;
        why = techBlock(s, what as TechId);
        blurb = TECHS[what as TechId].blurb;
      }
      let y = detailTop();
      let cx = x;
      if (why === 'done') cost = {};
      for (const [k, v] of Object.entries(cost) as [Res, number][]) {
        const str = `${v} ${k}  `;
        buf.text(cx, y, str, s.bank.count(k) >= v ? PAL.fg : PAL.hpBad, bg);
        cx += str.length;
      }
      if (why && why !== 'not enough') buf.text(x, y + (why === 'done' ? 0 : 1), why === 'done' ? 'researched' : why, why === 'done' ? theme.accent : PAL.hpBad, bg);
      drawWrapped(buf, x, y + (why && why !== 'not enough' ? 2 : 1), w, blurb, PAL.dim, 3);
      y++;
    }
    const b = selBuilding();
    if (b && b.queue.length) {
      let y = queueTop();
      buf.text(x, y - 1, 'Queue', PAL.dim, bg);
      for (const j of b.queue) {
        const label = j.kind === 'unit' ? UNITS[j.unit].name : TECHS[j.tech].name;
        const hover = pointerIn(g.pointer, SIDE_X + 1, y, SIDE_W - 2, 1);
        buf.text(x, y, label.slice(0, 9), hover ? PAL.hpBad : PAL.fg, bg);
        drawBar(buf, x + 10, y, w - 10, j.t, { fill: '#', empty: '.', fg: theme.accent, emptyFg: rgb(50, 56, 64) });
        y++;
      }
    }
    // Message log.
    const logTop = g.rows - 10;
    buf.text(x, logTop, 'Log', PAL.dim, bg);
    s.log.slice(-6).forEach((l, i, arr) => {
      const age = s.time - l.time;
      buf.text(x, logTop + 1 + i, l.text.slice(0, w), age < 6 && i === arr.length - 1 ? PAL.fg : PAL.dim, bg);
    });
    buf.text(x, g.rows - 3, `${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')}  raids ${s.wave}`, PAL.dim, bg);
  };

  const drawGame = (live: boolean) => {
    g.clear(' ', PAL.fg, rgb(0, 0, 0));
    drawWorld(buf, s, { ox: MX, oy: MY, selected });
    topBar(live);
    sidebar();
    if (!live) return;
    // Placement ghost.
    const t = tileAt();
    if (placing && t) {
      const at = ghostAt(t, placing);
      const ok = canPlace(s, placing, at.x, at.y) && !buildBlock(s, placing);
      const art = s.art[placing] ?? BUILDINGS[placing].art;
      for (let j = 0; j < art.length; j++) for (let i = 0; i < art[j]!.length; i++) {
        buf.set(MX + at.x + i, MY + at.y + j, art[j]![i]!, ok ? rgb(140, 255, 160) : rgb(255, 110, 100), ok ? rgb(20, 60, 30) : rgb(70, 20, 20));
      }
    }
    if (drag && g.pointer.down && g.pointer.dragDistance > 0.9) {
      const x0 = Math.floor(Math.min(drag.x, g.pointer.x));
      const x1 = Math.floor(Math.max(drag.x, g.pointer.x));
      const y0 = Math.floor(Math.min(drag.y, g.pointer.y));
      const y1 = Math.floor(Math.max(drag.y, g.pointer.y));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if (x >= SIDE_X || y < MY) continue;
        const edge = x === x0 || x === x1 || y === y0 || y === y1;
        const i = buf.index(x, y);
        if (i >= 0) buf.bg[i] = edge ? rgb(60, 120, 150) : rgb(24, 52, 66);
      }
    }
    if (marker) buf.set(MX + marker.x, MY + marker.y, marker.ch, marker.ch === '!' ? PAL.hpBad : PAL.white);
    // Bottom line: tooltip or controls.
    const bottom = g.rows - 1;
    buf.rect(0, bottom, g.cols, 1, ' ', PAL.dim, rgb(18, 24, 32));
    const help = placing
      ? `Place ${BUILDINGS[placing].name}: click a spot (Shift keeps placing), right-click to cancel`
      : tip || 'drag/click: select   right-click: move, gather, build, attack   . : idle worker';
    buf.text(1, bottom, help.slice(0, g.cols - 2), tip ? PAL.fg : PAL.dim, rgb(18, 24, 32));
  };

  // -------------------------------------------------------------------------
  // Title screen, with the autoplayer running a game behind it.
  let demo = fresh(5);
  let pilot: Autoplayer = newAutoplayer();
  const titleMenu = new Menu({
    x: 0,
    y: 0,
    items: [
      { label: 'New game', action: 'new' },
      { label: 'How to play', action: 'help' },
      { label: 'Tech tree', action: 'tech' },
    ],
    w: 22,
    theme,
  }).centerOn(g.cols / 2, 26);

  const title: Screen = {
    name: 'title',
    update(dt) {
      // The attract game runs at double speed.
      for (let i = 0; i < 2; i++) {
        stepAutoplayer(demo, pilot, dt);
        stepRts(demo, dt);
      }
      if (demo.phase !== 'play' || demo.time > 600) {
        demo = fresh(5 + Math.floor(demo.time));
        pilot = newAutoplayer();
      }
      const pick = titleMenu.update(g);
      if (pick === 'new') {
        newGame();
        screens.replace(game, undefined, { wipe: 0.5 });
      } else if (pick === 'help') screens.push(help);
      else if (pick === 'tech') screens.push(techTree);
    },
    draw() {
      g.clear(' ', PAL.fg, rgb(0, 0, 0));
      drawWorld(buf, demo, { ox: 10, oy: 1 });
      dimBuffer(buf, 0.42);
      const word = 'RUNESTEAD';
      const bw = bannerWidth(word, { scaleX: 2 });
      const bx = Math.floor((g.cols - bw) / 2);
      buf.rect(0, 4, g.cols, 11, ' ', PAL.fg, rgb(0, 0, 0));
      g.banner(bx, 6, word, theme.accent, { scaleX: 2, ink: '#' });
      drawCentered(buf, g.cols / 2, 13, 'gather  .  build  .  research  .  raid', PAL.fg, rgb(0, 0, 0));
      titleMenu.draw(buf);
      drawCentered(buf, g.cols / 2, 31, 'arrows + Enter, or click', PAL.dim);
      drawCentered(buf, g.cols / 2, g.rows - 2, `the autoplayer is playing: ${demo.wave} raids, ${Math.floor(demo.time / 60)}:${String(Math.floor(demo.time % 60)).padStart(2, '0')}`, PAL.dim);
    },
  };

  // -------------------------------------------------------------------------
  // Pause menu
  const pauseMenu = new Menu({
    x: 0,
    y: 0,
    title: 'Paused',
    items: [
      { label: 'Resume', action: 'resume' },
      { label: 'Tech tree', action: 'tech', hint: 'Tab' },
      { label: 'How to play', action: 'help' },
      { label: 'Sound', action: 'mute', hint: () => (muted ? 'off' : 'on') },
      { label: 'Restart', action: 'restart' },
      ...(g.credits.length ? [{ label: 'Credits', action: 'credits' }] : []),
      { label: 'Main menu', action: 'title' },
      { label: 'Exit game', action: 'exit' },
    ],
    w: 24,
    theme,
  }).centerOn(SIDE_X / 2, g.rows / 2);
  const creditsPanel = new CreditsPanel(g.credits, { theme, footer: 'Made with ASCIIForge' });
  const credits: Screen = {
    name: 'credits',
    overlay: true,
    update() {
      if (g.pressed('pause') || g.input.pressed('Enter') || g.pointer.pressed) screens.pop();
    },
    draw() {
      creditsPanel.draw(buf, SIDE_X / 2, g.rows / 2);
    },
  };

  const pause: Screen = {
    name: 'pause',
    overlay: true,
    enter() {
      pauseMenu.index = 0;
    },
    update() {
      const pick = pauseMenu.update(g);
      if (g.pressed('pause') || pick === 'resume') screens.pop();
      else if (pick === 'tech') screens.push(techTree);
      else if (pick === 'help') screens.push(help);
      else if (pick === 'credits') screens.push(credits);
      else if (pick === 'mute') muted = !muted;
      else if (pick === 'restart') {
        newGame();
        screens.reset(game, undefined, { wipe: 0.4 });
      } else if (pick === 'title') screens.reset(title, undefined, { wipe: 0.5 });
      else if (pick === 'exit') g.exit();
    },
    draw() {
      dimBuffer(buf, 0.35);
      pauseMenu.draw(buf);
    },
  };

  // -------------------------------------------------------------------------
  // Help
  const help: Screen = {
    name: 'help',
    overlay: true,
    update() {
      if (g.pressed('pause') || g.pressed('fire') || g.input.pressed('Enter') || g.pointer.pressed) screens.pop();
    },
    draw() {
      dimBuffer(buf, 0.25);
      const x = 8;
      const y = 4;
      const w = 64;
      drawFrame(buf, x, y, w, 36, { style: 'double', fg: theme.accent, fill: theme.bg, title: 'How to play', titleFg: theme.accent });
      const lines = [
        'Raise a stead, then burn the raiders\' Warcamp (top right) before',
        'their raids burn your Hall.',
        '',
        'MOUSE',
        '  click / drag a box ..... select units or a building',
        '  shift + click/drag ..... add to the selection',
        '  right-click ............ move, gather, build or attack,',
        '                           depending on what is under the cursor',
        '',
        'ECONOMY',
        '  ♣ trees give wood, * veins give ore. Right-click them with',
        '  workers; they carry loads back to the Hall on their own.',
        '  Huts house 5 more. Workers cost ore, buildings mostly wood.',
        '',
        'BUILDING',
        '  select workers, pick a building in the sidebar (or its key),',
        '  click a spot. Right-click a foundation to help build it.',
        '',
        'TECH',
        '  tier 1: Hut, Barracks (soldiers), Forge (axes, picks).',
        '  Forge + Hall -> Raise Keep -> tier 2: Watchtower, Archery',
        '  (archers), Steel Blades and Chain Mail. Tab shows the tree.',
        '',
        'KEYS',
        '  . next idle worker   Tab tech tree   M mute   Esc menu',
        '  sidebar keys: H B F T A build, W S A train, X I K L M research',
        '',
        'Raids come from the camp every minute, bigger each time.',
        '',
        '                     click or press Esc to close',
      ];
      lines.forEach((l, i) => buf.text(x + 3, y + 2 + i, l, l === l.toUpperCase() && l.trim() ? theme.accent : PAL.fg, theme.bg));
    },
  };

  // -------------------------------------------------------------------------
  // Tech tree
  const techTree: Screen = {
    name: 'tech',
    overlay: true,
    update() {
      if (g.pressed('pause') || g.pressed('tech') || g.pointer.pressed || g.input.pressed('Enter')) screens.pop();
    },
    draw() {
      dimBuffer(buf, 0.2);
      drawTechTree(buf, screens.has(game) ? s : demo, g.rows);
    },
  };

  // -------------------------------------------------------------------------
  // End screen
  const endMenu = new Menu({ x: 0, y: 0, items: [{ label: 'Play again', action: 'again' }, { label: 'Title screen', action: 'title' }], w: 22, theme });
  const ending: Screen = {
    name: 'ending',
    overlay: true,
    enter() {
      endMenu.index = 0;
      endMenu.centerOn(SIDE_X / 2, 30);
    },
    update(dt) {
      stepRts(s, dt);
      const pick = endMenu.update(g);
      if (pick === 'again') {
        newGame();
        screens.reset(game, undefined, { wipe: 0.4 });
      } else if (pick === 'title') screens.reset(title, undefined, { wipe: 0.5 });
      else if (pick === 'exit') g.exit();
    },
    draw() {
      dimBuffer(buf, 0.4, 0, 1, SIDE_X, g.rows - 2);
      const won = s.phase === 'won';
      const word = won ? 'VICTORY' : 'DEFEAT';
      const bw = bannerWidth(word, { scaleX: 2 });
      g.banner(Math.floor((SIDE_X - bw) / 2), 9, word, won ? rgb(255, 220, 120) : PAL.hpBad, { scaleX: 2 });
      const msg = won ? 'The warcamp burns. The stead stands.' : 'The hall has fallen.';
      drawCentered(buf, SIDE_X / 2, 16, msg, PAL.fg, rgb(0, 0, 0));
      const st = s.stats;
      const time = `${Math.floor(s.time / 60)}:${String(Math.floor(s.time % 60)).padStart(2, '0')}`;
      drawCentered(buf, SIDE_X / 2, 19, `time ${time}   raids ${s.wave}   wood ${st.wood}   ore ${st.ore}`, PAL.dim, rgb(0, 0, 0));
      drawCentered(buf, SIDE_X / 2, 20, `trained ${st.trained}   lost ${st.lost}   slain ${st.killed}`, PAL.dim, rgb(0, 0, 0));
      endMenu.draw(buf);
    },
  };

  if (options.skipTitle) {
    newGame();
    screens.reset(game);
  } else screens.reset(title);
  options.onState?.(s);

  g.update = (dt) => screens.update(dt);
  g.draw = () => screens.draw();
}

// ---------------------------------------------------------------------------
// The tech tree diagram

interface Node {
  x: number;
  y: number;
  label: string;
  state: 'done' | 'ready' | 'locked';
  sub: string;
}

const NODE_W = 17;

function drawTechTree(buf: CellBuffer, s: RtsState, rows: number): void {
  const x0 = 2;
  const y0 = 2;
  drawFrame(buf, x0, y0, 76, rows - 4, { style: 'double', fg: theme.accent, fill: theme.bg, title: 'Tech tree', titleFg: theme.accent });
  buf.text(x0 + 4, y0 + 2, 'TIER 1', theme.accent, theme.bg);
  buf.text(x0 + 52, y0 + 2, 'TIER 2: after Keep', theme.accent, theme.bg);

  const built = (t: BuildingType) => buildings(s, 'player').some((b) => b.type === t && b.progress >= 1);
  const bNode = (t: BuildingType, x: number, y: number): Node => {
    const spec = BUILDINGS[t];
    const locked = (spec.needs ?? []).some((n) => !s.techs.has(n));
    const n = buildings(s, 'player').filter((b) => b.type === t && b.progress >= 1).length;
    return { x, y, label: t === 'hall' ? 'Hall' : spec.name, state: n ? 'done' : locked ? 'locked' : 'ready', sub: n ? `built x${n}` : costText(spec.cost) || 'start' };
  };
  const uNode = (u: UnitType, at: BuildingType, x: number, y: number): Node => {
    const ok = built(at) && (u !== 'archer' || s.techs.has('keep'));
    return { x, y, label: UNITS[u].name, state: ok ? 'ready' : 'locked', sub: costText(UNITS[u].cost) };
  };
  const tNode = (t: TechId, x: number, y: number): Node => {
    const why = techBlock(s, t);
    const state = why === 'done' ? 'done' : why === undefined || why === 'not enough' || why === 'researching' ? 'ready' : 'locked';
    return { x, y, label: TECHS[t].name, state, sub: why === 'done' ? 'researched' : why === 'researching' ? 'researching' : costText(TECHS[t].cost) };
  };

  const c1 = x0 + 3;
  const c2 = x0 + 26;
  const c3 = x0 + 51;
  const r = (i: number) => y0 + 4 + i * 6;
  const hall = bNode('hall', c1, r(0));
  const hut = bNode('hut', c1, r(1));
  const barracks = bNode('barracks', c1, r(2));
  const forge = bNode('forge', c1, r(3));
  const worker = uNode('worker', 'hall', c2, r(0));
  const keep = tNode('keep', c2, r(1));
  const soldier = uNode('soldier', 'barracks', c2, r(2));
  const axes = tNode('axes', c2, r(3));
  const picks = tNode('picks', c2, r(4));
  const tower = bNode('tower', c3, r(0));
  const archery = bNode('archery', c3, r(1));
  const archer = uNode('archer', 'archery', c3, r(2));
  const blades = tNode('blades', c3, r(3));
  const mail = tNode('mail', c3, r(4));

  const line = (a: Node, b: Node) => link(buf, a, b);
  line(hall, worker);
  line(hall, keep);
  line(forge, keep);
  line(barracks, soldier);
  line(forge, axes);
  line(forge, picks);
  for (const n of [tower, archery, blades, mail]) line(keep, n);
  link(buf, archery, archer, true);
  for (const n of [hall, hut, barracks, forge, worker, keep, soldier, axes, picks, tower, archery, archer, blades, mail]) drawNode(buf, n);

  const legend = y0 + rows - 8;
  buf.text(c1, legend, '■ done', theme.accent, theme.bg);
  buf.text(c1 + 9, legend, '■ available', PAL.fg, theme.bg);
  buf.text(c1 + 23, legend, '■ locked', theme.disabled, theme.bg);
  buf.text(c1 + 34, legend, 'w = wood, o = ore      click to close', PAL.dim, theme.bg);
}

function nodeColor(n: Node): Color {
  return n.state === 'done' ? theme.accent : n.state === 'ready' ? PAL.fg : theme.disabled;
}

function drawNode(buf: CellBuffer, n: Node): void {
  const c = nodeColor(n);
  drawFrame(buf, n.x, n.y, NODE_W, 4, { style: n.state === 'done' ? 'heavy' : 'single', fg: c, fill: theme.bg });
  buf.text(n.x + 2, n.y + 1, n.label, c, theme.bg);
  buf.text(n.x + 2, n.y + 2, n.sub.slice(0, NODE_W - 3), n.state === 'locked' ? theme.disabled : PAL.dim, theme.bg);
}

/** An elbow line from the right side of a to the left side of b, or straight down when `down`. */
function link(buf: CellBuffer, a: Node, b: Node, down = false): void {
  const c = b.state === 'locked' ? theme.disabled : PAL.dim;
  if (down) {
    const x = a.x + Math.floor(NODE_W / 2);
    for (let y = a.y + 4; y < b.y; y++) buf.set(x, y, '│', c, theme.bg);
    buf.set(x, b.y - 1, '▼', c, theme.bg);
    return;
  }
  const ax = a.x + NODE_W;
  const ay = a.y + 1;
  const bx = b.x - 1;
  const by = b.y + 1;
  const mx = ax + 2;
  for (let x = ax; x < mx; x++) buf.set(x, ay, '─', c, theme.bg);
  const [ya, yb] = ay < by ? [ay, by] : [by, ay];
  for (let y = ya; y <= yb; y++) buf.set(mx, y, '│', c, theme.bg);
  if (ay !== by) {
    buf.set(mx, ay, ay < by ? '┐' : '┘', c, theme.bg);
    buf.set(mx, by, ay < by ? '└' : '┌', c, theme.bg);
  } else buf.set(mx, ay, '─', c, theme.bg);
  for (let x = mx + 1; x < bx; x++) buf.set(x, by, '─', c, theme.bg);
  buf.set(bx, by, '►', c, theme.bg);
}


