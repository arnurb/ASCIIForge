import {
  bannerWidth,
  type Color,
  defaultTheme,
  dimBuffer,
  drawCentered,
  drawFrame,
  floodFill,
  GlyphGrid,
  History,
  Library,
  lineCells,
  Menu,
  type MenuItem,
  pointerIn,
  rectCells,
  rgb,
  type Screen,
  ScreenStack,
  type Sketch,
  type SketchSetup,
  TextField,
  type Theme,
} from '../../src';
import { BUILDINGS, type BuildingType } from '../sketches/runestead/data';
import { cellHash } from '../sketches/runestead/draw';
import { afterglyphKind, MAP_KINDS, type MapKind, runesteadKind, unspellKind, wickrunKind } from './kinds';

/**
 * The ASCIIForge editor: a map editor for Runestead and Orbkeep levels and a
 * glyph/sprite painter, built on the engine's Menu, TextField and
 * ScreenStack. Work is saved in a Library (localStorage), which the games
 * read when opened with ?map=<name> (and Runestead with ?art=1 for building
 * art painted here).
 */

export const EDITOR_COLS = 100;
export const EDITOR_ROWS = 48;

const theme: Theme = { ...defaultTheme, accent: rgb(255, 196, 90), hoverBg: rgb(58, 42, 18), border: rgb(90, 80, 64) };
const C = {
  fg: rgb(215, 221, 228),
  dim: rgb(125, 135, 148),
  faint: rgb(60, 66, 76),
  bar: rgb(24, 22, 18),
  bad: rgb(240, 100, 80),
  good: rgb(120, 220, 130),
  canvasBg: rgb(8, 9, 12),
};

type Tool = 'pencil' | 'line' | 'rect' | 'box' | 'fill' | 'pick';
const TOOLS: { id: Tool; label: string; key: string }[] = [
  { id: 'pencil', label: 'Pencil', key: 'KeyP' },
  { id: 'line', label: 'Line', key: 'KeyL' },
  { id: 'rect', label: 'Rectangle', key: 'KeyR' },
  { id: 'box', label: 'Filled box', key: 'KeyB' },
  { id: 'fill', label: 'Flood fill', key: 'KeyF' },
  { id: 'pick', label: 'Eyedropper', key: 'KeyI' },
];

/** Glyphs offered by the sprite painter. */
export const GLYPHS = [
  ...'!"#$%&\'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~',
  ...'░▒▓█▀▄▌▐■□▪●○◆◇♣♠♥♦★☆☺☻♪♫←↑→↓►◄▲▼─│┌┐└┘├┤┬┴┼═║╔╗╚╝╠╣╦╩╬╭╮╯╰·•°×÷≈∞',
];

/** Sprite colors; 0 means "no color", which games tint (team color for building art). */
export const COLORS: Color[] = [
  0,
  rgb(255, 255, 255),
  rgb(170, 175, 185),
  rgb(100, 105, 115),
  rgb(240, 90, 72),
  rgb(250, 150, 40),
  rgb(250, 220, 60),
  rgb(120, 220, 100),
  rgb(44, 140, 60),
  rgb(80, 220, 230),
  rgb(120, 200, 255),
  rgb(70, 120, 255),
  rgb(180, 110, 255),
  rgb(240, 110, 200),
  rgb(190, 130, 70),
  rgb(110, 84, 50),
];
const NONE_SHOWN = rgb(120, 200, 255);

export interface EditorOptions {
  library?: Library;
  /** Browser hooks; omitted headless. */
  host?: EditorHost;
}

export interface EditorHost {
  open(url: string): void;
  download(filename: string, text: string): void;
  copy(text: string): void;
  /** Ask for a text file; resolves with its contents. */
  pickFile(): Promise<{ name: string; text: string } | undefined>;
}

/** A painting surface: a grid shown at (ox, oy), sx screen cells per cell. */
interface Canvas {
  grid: GlyphGrid;
  history: History<GlyphGrid>;
  ox: number;
  oy: number;
  sx: number;
  /** Scrolled view for maps bigger than the screen: first cell shown and cells shown. */
  vx?: number;
  vy?: number;
  vw?: number;
  vh?: number;
  tool: Tool;
  /** The drag in progress; tool and ink are fixed when it starts. */
  stroke?: { button: 'left' | 'right'; tool: Tool; ch: string; color: Color; x0: number; y0: number; lx: number; ly: number };
}

export const editor: SketchSetup = makeEditor();

export function makeEditor(options: EditorOptions = {}): SketchSetup {
  return (g) => setupEditor(g, options);
}

function setupEditor(g: Sketch, options: EditorOptions): void {
  const lib = options.library ?? new Library();
  const host = options.host;
  const buf = g.buffer;
  const screens = new ScreenStack(buf);
  for (const [a, k] of [
    ['help', ['F1']],
    ['del', ['Delete']],
    ['tab', ['Tab']],
  ] as const)
    g.input.bind(a, k);

  let toast = { text: '', time: 0 };
  const say = (text: string) => (toast = { text, time: 3.5 });

  // -------------------------------------------------------------------------
  // Shared painting

  const cellAt = (cv: Canvas): { x: number; y: number } | undefined => {
    const p = g.pointer;
    if (!p.inside) return undefined;
    const lx = Math.floor((p.x - cv.ox) / cv.sx);
    const ly = Math.floor(p.y - cv.oy);
    if (cv.vw !== undefined && (lx < 0 || ly < 0 || lx >= cv.vw || ly >= (cv.vh ?? 0))) return undefined;
    const x = lx + (cv.vx ?? 0);
    const y = ly + (cv.vy ?? 0);
    return cv.grid.inside(x, y) ? { x, y } : undefined;
  };

  /** Cells the current drag would paint, for line, rectangle and box. */
  const shapeCells = (cv: Canvas, to: { x: number; y: number }) => {
    const st = cv.stroke!;
    if (st.tool === 'line') return lineCells(st.x0, st.y0, to.x, to.y);
    if (st.tool === 'rect') return rectCells(st.x0, st.y0, to.x, to.y, false);
    if (st.tool === 'box') return rectCells(st.x0, st.y0, to.x, to.y, true);
    return [];
  };

  /**
   * Run the tool for this step. `ink(button)` says what a button paints;
   * `put` writes one cell (so maps can keep unique tiles unique); `pick`
   * takes a cell into the current ink.
   */
  const paint = (
    cv: Canvas,
    ink: (b: 'left' | 'right') => { ch: string; color: Color },
    put: (x: number, y: number, ch: string, color: Color) => void,
    pick: (x: number, y: number) => void,
  ): boolean => {
    const p = g.pointer;
    const at = cellAt(cv);
    let changed = false;
    const begin = p.pressed ? 'left' : p.rightPressed ? 'right' : undefined;
    if (begin && at && !cv.stroke) {
      if (cv.tool === 'pick') {
        pick(at.x, at.y);
        return false;
      }
      cv.history.push(cv.grid.clone());
      const k = ink(begin);
      cv.stroke = { button: begin, tool: cv.tool, ch: k.ch, color: k.color, x0: at.x, y0: at.y, lx: at.x, ly: at.y };
      if (cv.tool === 'fill') {
        floodFill(cv.grid, at.x, at.y, k.ch, k.color);
        cv.stroke = undefined;
        return true;
      }
      if (cv.tool === 'pencil') {
        put(at.x, at.y, k.ch, k.color);
        changed = true;
      }
    }
    const st = cv.stroke;
    if (!st) return changed;
    const held = st.button === 'left' ? p.down : p.rightDown;
    const k = { ch: st.ch, color: st.color };
    if (st.tool === 'pencil' && at && held) {
      for (const c of lineCells(st.lx, st.ly, at.x, at.y)) put(c.x, c.y, k.ch, k.color);
      st.lx = at.x;
      st.ly = at.y;
      changed = true;
    }
    if (!held) {
      const end = at ?? { x: st.lx, y: st.ly };
      for (const c of shapeCells(cv, end)) put(c.x, c.y, k.ch, k.color);
      cv.stroke = undefined;
      changed = true;
    } else if (at) {
      st.lx = at.x;
      st.ly = at.y;
    }
    return changed;
  };

  const undo = (cv: Canvas, redo = false) => {
    const next = redo ? cv.history.redo(cv.grid.clone()) : cv.history.undo(cv.grid.clone());
    if (next) cv.grid = next;
    else say(redo ? 'Nothing to redo' : 'Nothing to undo');
    return !!next;
  };

  const toolMenu = (cv: () => Canvas, y: number) =>
    new Menu<Tool>({
      x: 0,
      y,
      w: 24,
      items: TOOLS.map((t) => ({ label: t.label, action: t.id, hotkey: t.key, hint: () => (cv().tool === t.id ? '◄' : t.key.slice(3)) })),
      title: 'Tools',
      keyboard: false,
      theme,
    });

  // -------------------------------------------------------------------------
  // Map editor

  let kind: MapKind = runesteadKind;
  const mapCv: Canvas = { grid: GlyphGrid.fromRows(runesteadKind.builtin), history: new History(), ox: 1, oy: 2, sx: 1, tool: 'pencil' };
  let mapName: string | undefined;
  let mapDirty = false;
  let tile = 'T';
  let tilesMenu: Menu<string>;
  const mapTools = toolMenu(() => mapCv, 0);
  const PX = 64;

  const fileItems = (sprite: boolean): MenuItem<string>[] => [
    { label: 'Undo', action: 'undo', hotkey: 'KeyZ', hint: 'Z' },
    { label: 'Redo', action: 'redo', hotkey: 'KeyY', hint: 'Y' },
    { label: 'Save', action: 'save', hotkey: 'KeyS', hint: 'S' },
    { label: 'Save as...', action: 'saveas', hotkey: 'KeyA', hint: 'A' },
    { label: 'Open...', action: 'open', hotkey: 'KeyO', hint: 'O' },
    { label: 'Export file', action: 'export', hotkey: 'KeyX', hint: 'X' },
    { label: 'Import file', action: 'import', hotkey: 'KeyM', hint: 'M' },
    sprite
      ? { label: 'Building art...', action: 'art', hotkey: 'KeyU', hint: 'U' }
      : { label: 'Play test', action: 'play', hotkey: 'KeyT', hint: 'T' },
    { label: 'Help', action: 'help', hotkey: 'F1', hint: 'F1' },
    { label: 'Back to start', action: 'home', hint: 'Esc' },
  ];
  const mapFile = new Menu({ x: PX, y: 0, w: 24, items: fileItems(false), title: 'File', keyboard: false, theme });

  const openMap = (k: MapKind, rows: string[], name: string | undefined) => {
    kind = k;
    mapCv.grid = fitRows(rows, k);
    mapCv.history.clear();
    mapCv.sx = k.scaleX;
    mapCv.ox = 1;
    mapCv.oy = 2;
    mapCv.vx = 0;
    mapCv.vy = 0;
    mapCv.vw = Math.min(k.w, Math.floor((PX - 2) / k.scaleX));
    mapCv.vh = Math.min(k.h, EDITOR_ROWS - 4);
    mapName = name;
    mapDirty = false;
    tile = k.tiles[1]!.ch;
    tilesMenu = new Menu({
      x: PX,
      y: 2,
      w: 24,
      title: 'Tiles',
      keyboard: false,
      theme,
      items: k.tiles.map((t, i) => ({ label: `   ${t.name}`, action: t.ch, hotkey: i < 9 ? `Digit${i + 1}` : undefined, hint: () => (tile === t.ch ? '◄' : i < 9 ? String(i + 1) : '') })),
    });
    // Kinds with many tiles pack the panel tighter.
    const gap = k.tiles.length > 9 ? 0 : 1;
    mapTools.x = PX;
    mapTools.y = tilesMenu.y + tilesMenu.height + gap;
    mapFile.y = mapTools.y + mapTools.height + gap;
    if (screens.top !== mapScreen) screens.reset(mapScreen, undefined, { wipe: 0.35 });
  };

  const fitRows = (rows: readonly string[], k: MapKind) => {
    const g0 = GlyphGrid.fromRows(rows, k.blank);
    return g0.w === k.w && g0.h === k.h ? g0 : g0.resized(k.w, k.h, k.blank);
  };

  const putTile = (x: number, y: number, ch: string) => {
    const t = kind.tiles.find((tt) => tt.ch === ch);
    if (t?.unique) for (const p of mapCv.grid.find(ch)) if (p.x !== x || p.y !== y) mapCv.grid.set(p.x, p.y, kind.blank);
    mapCv.grid.set(x, y, ch);
  };

  const saveMap = (name: string) => {
    lib.save(kind.id, name, { rows: mapCv.grid.toRows() });
    mapName = name;
    mapDirty = false;
    say(`Saved "${name}"`);
  };

  const runMapAction = (a: string) => {
    if (a === 'undo' || a === 'redo') {
      if (undo(mapCv, a === 'redo')) mapDirty = true;
    } else if (a === 'save') {
      if (mapName) saveMap(mapName);
      else screens.push(saveDialog, { kind: 'map' });
    } else if (a === 'saveas') screens.push(saveDialog, { kind: 'map' });
    else if (a === 'open') screens.push(openDialog);
    else if (a === 'export') {
      const text = mapCv.grid.toRows().join('\n') + '\n';
      host?.download(`${mapName ?? kind.demo}.txt`, text);
      host?.copy(text);
      say('Exported: downloaded and copied to the clipboard');
    } else if (a === 'import') {
      void host?.pickFile().then((f) => {
        if (!f) return;
        const rows = f.text.replace(/\r/g, '').split('\n').filter((r) => r.length);
        mapCv.history.push(mapCv.grid.clone());
        mapCv.grid = fitRows(rows, kind);
        mapDirty = true;
        say(`Imported ${f.name}`);
      });
    } else if (a === 'play') {
      const problems = kind.check(mapCv.grid.toRows());
      if (problems.length) {
        say(`Can't play yet: ${problems[0]}`);
        return;
      }
      saveMap(mapName ?? 'untitled');
      host?.open(`./play.html?demo=${kind.demo}&map=${encodeURIComponent(mapName!)}&art=1`);
    } else if (a === 'help') screens.push(help);
    else if (a === 'home') leave(mapDirty);
  };

  /** Back to the start screen; with unsaved work, only on a second Esc. */
  let leaveArmed = 0;
  const leave = (dirty: boolean) => {
    if (dirty && leaveArmed <= 0) {
      leaveArmed = 2.5;
      say('Unsaved changes: press Esc again to leave without saving');
      return;
    }
    leaveArmed = 0;
    screens.reset(home, undefined, { wipe: 0.35 });
  };

  /** Scroll big maps: arrow keys, or the wheel (along the longer way; Shift for the other). */
  let scrollCarry = 0;
  const scrollMap = () => {
    const vw = mapCv.vw ?? kind.w;
    const vh = mapCv.vh ?? kind.h;
    if (vw >= kind.w && vh >= kind.h) return;
    const dt = 1 / 60;
    scrollCarry += dt * 40;
    const n = Math.floor(scrollCarry);
    scrollCarry -= n;
    let dx = (g.key('ArrowRight') ? n : 0) - (g.key('ArrowLeft') ? n : 0);
    let dy = (g.key('ArrowDown') ? n : 0) - (g.key('ArrowUp') ? n : 0);
    const wheel = g.pointer.wheel;
    if (wheel) {
      const wide = kind.w - vw >= kind.h - vh;
      const shift = g.key('ShiftLeft') || g.key('ShiftRight');
      if (wide !== shift) dx += wheel * 6;
      else dy += wheel * 3;
    }
    mapCv.vx = Math.max(0, Math.min(kind.w - vw, (mapCv.vx ?? 0) + dx));
    mapCv.vy = Math.max(0, Math.min(kind.h - vh, (mapCv.vy ?? 0) + dy));
  };

  const mapScreen: Screen = {
    name: 'map',
    update() {
      if (g.input.pressed('Escape')) return runMapAction('home');
      const t = tilesMenu.update(g);
      if (t) tile = t;
      const tool = mapTools.update(g);
      if (tool) mapCv.tool = tool;
      const a = mapFile.update(g);
      if (a) runMapAction(a);
      if (screens.top !== mapScreen) return;
      scrollMap();
      const changed = paint(
        mapCv,
        (b) => ({ ch: b === 'left' ? tile : kind.blank, color: 0 }),
        (x, y, ch) => putTile(x, y, ch),
        (x, y) => {
          tile = mapCv.grid.get(x, y);
          say(`Picked ${kind.tiles.find((tt) => tt.ch === tile)?.name ?? tile}`);
        },
      );
      if (changed) mapDirty = true;
    },
    draw() {
      g.clear(' ', C.fg, rgb(0, 0, 0));
      const scrolls = (mapCv.vw ?? kind.w) < kind.w || (mapCv.vh ?? kind.h) < kind.h;
      topBar(`${kind.title}: ${mapName ?? 'untitled'}${mapDirty ? ' *' : ''}`, scrolls ? `${kind.w}x${kind.h}  view ${mapCv.vx},${mapCv.vy}  arrows/wheel scroll` : `${kind.w}x${kind.h}`);
      const gr = mapCv.grid;
      const vx = mapCv.vx ?? 0;
      const vy = mapCv.vy ?? 0;
      const vw = mapCv.vw ?? gr.w;
      const vh = mapCv.vh ?? gr.h;
      drawFrame(buf, mapCv.ox - 1, mapCv.oy - 1, vw * mapCv.sx + 2, vh + 2, { style: 'single', fg: theme.border });
      for (let y = 0; y < vh; y++) for (let x = 0; x < vw; x++) kind.drawTile(buf, mapCv.ox + x * mapCv.sx, mapCv.oy + y, gr.get(vx + x, vy + y), vx + x, vy + y, g.time);
      kind.overlay?.(buf, gr, mapCv.ox - vx * mapCv.sx, mapCv.oy - vy);
      // Scroll bars on the frame for maps bigger than the view.
      if (vw < gr.w) {
        const len = Math.max(2, Math.round((vw / gr.w) * vw));
        const at0 = Math.round((vx / (gr.w - vw)) * (vw - len));
        for (let i = 0; i < len; i++) buf.set(mapCv.ox + at0 + i, mapCv.oy + vh, '━', theme.accent);
      }
      if (vh < gr.h) {
        const len = Math.max(2, Math.round((vh / gr.h) * vh));
        const at0 = Math.round((vy / (gr.h - vh)) * (vh - len));
        for (let i = 0; i < len; i++) buf.set(mapCv.ox + vw * mapCv.sx, mapCv.oy + at0 + i, '┃', theme.accent);
      }
      // Shape preview and cursor.
      const at = cellAt(mapCv);
      const inView = (c: { x: number; y: number }) => c.x >= vx && c.y >= vy && c.x < vx + vw && c.y < vy + vh;
      if (mapCv.stroke && at) {
        const ch = mapCv.stroke.ch;
        for (const c of shapeCells(mapCv, at)) if (inView(c)) kind.drawTile(buf, mapCv.ox + (c.x - vx) * mapCv.sx, mapCv.oy + c.y - vy, ch, c.x, c.y, g.time);
      }
      if (at) for (let i = 0; i < mapCv.sx; i++) { const k = buf.index(mapCv.ox + (at.x - vx) * mapCv.sx + i, mapCv.oy + at.y - vy); if (k >= 0) buf.bg[k] = rgb(120, 90, 30); }
      // Panel.
      tilesMenu.draw(buf);
      kind.tiles.forEach((t, i) => kind.drawTile(buf, tilesMenu.x + 5, tilesMenu.y + 1 + i, t.ch, 3, 1, 0));
      mapTools.draw(buf);
      mapFile.draw(buf);
      const problems = kind.check(gr.toRows());
      const py = mapFile.y + mapFile.height + 1;
      if (problems.length) {
        buf.text(PX, py, 'Before it plays:', C.bad);
        problems.slice(0, Math.max(1, EDITOR_ROWS - 3 - py)).forEach((p, i) => buf.text(PX + 1, py + 1 + i, `- ${p}`.slice(0, 34), C.fg));
      } else buf.text(PX, py, 'Ready to play test (T)', C.good);
      bottomBar(at ? `${at.x},${at.y}  ${kind.tiles.find((t) => t.ch === gr.get(at.x, at.y))?.name ?? gr.get(at.x, at.y)}` : 'left: paint   right: erase   1-9 tiles   P L R B F I tools', 'map');
    },
  };

  // -------------------------------------------------------------------------
  // Sprite painter

  const spriteCv: Canvas = { grid: new GlyphGrid(8, 4), history: new History(), ox: 3, oy: 4, sx: 1, tool: 'pencil' };
  let spriteName: string | undefined;
  let spriteDirty = false;
  let glyph = '#';
  let color: Color = 0;
  const spriteTools = toolMenu(() => spriteCv, 0);
  const spriteFile = new Menu({ x: PX, y: 0, w: 24, items: fileItems(true), title: 'File', keyboard: false, theme });
  const SP = { glyphX: PX, glyphY: 2, perRow: 18, colorY: 0 };
  const glyphRows = Math.ceil(GLYPHS.length / SP.perRow);
  SP.colorY = SP.glyphY + glyphRows + 2;
  spriteTools.x = PX;
  spriteTools.y = SP.colorY + 3;
  spriteFile.y = spriteTools.y + spriteTools.height + 1;
  const MAX_W = 56;
  const MAX_H = 30;

  const openSprite = (gr: GlyphGrid, name: string | undefined) => {
    spriteCv.grid = gr;
    spriteCv.history.clear();
    spriteName = name;
    spriteDirty = false;
    if (screens.top !== spriteScreen) screens.reset(spriteScreen, undefined, { wipe: 0.35 });
  };

  const saveSprite = (name: string) => {
    lib.save('sprite', name, { rows: spriteCv.grid.toRows(), colors: [...spriteCv.grid.colors] });
    spriteName = name;
    spriteDirty = false;
    say(`Saved "${name}"`);
  };

  const resize = (dw: number, dh: number) => {
    const gr = spriteCv.grid;
    const w = Math.max(1, Math.min(MAX_W, gr.w + dw));
    const h = Math.max(1, Math.min(MAX_H, gr.h + dh));
    if (w === gr.w && h === gr.h) return;
    spriteCv.history.push(gr.clone());
    spriteCv.grid = gr.resized(w, h);
    spriteDirty = true;
  };

  const runSpriteAction = (a: string) => {
    if (a === 'undo' || a === 'redo') {
      if (undo(spriteCv, a === 'redo')) spriteDirty = true;
    } else if (a === 'save') {
      if (spriteName) saveSprite(spriteName);
      else screens.push(saveDialog, { kind: 'sprite' });
    } else if (a === 'saveas') screens.push(saveDialog, { kind: 'sprite' });
    else if (a === 'open') screens.push(openDialog);
    else if (a === 'export') {
      const rows = spriteCv.grid.toRows();
      const ts = `[\n${rows.map((r) => `  ${JSON.stringify(r)},`).join('\n')}\n]\n`;
      host?.download(`${spriteName ?? 'sprite'}.json`, JSON.stringify({ rows, colors: [...spriteCv.grid.colors] }, null, 1));
      host?.copy(ts);
      say('Exported: .json downloaded, rows copied as a TS array');
    } else if (a === 'import') {
      void host?.pickFile().then((f) => {
        if (!f) return;
        let gr: GlyphGrid;
        try {
          const d = JSON.parse(f.text) as { rows: string[]; colors?: number[] };
          gr = GlyphGrid.fromRows(d.rows, ' ', d.colors);
        } catch {
          gr = GlyphGrid.fromRows(f.text.replace(/\r/g, '').split('\n').filter((r) => r.length));
        }
        spriteCv.history.push(spriteCv.grid.clone());
        spriteCv.grid = gr.resized(Math.min(MAX_W, gr.w), Math.min(MAX_H, gr.h));
        spriteDirty = true;
        say(`Imported ${f.name}`);
      });
    } else if (a === 'art') screens.push(artDialog);
    else if (a === 'help') screens.push(help);
    else if (a === 'home') leave(spriteDirty);
  };

  const sizeKeys: [string, number, number][] = [
    ['BracketLeft', -1, 0],
    ['BracketRight', 1, 0],
    ['Minus', 0, -1],
    ['Equal', 0, 1],
  ];

  const spriteScreen: Screen = {
    name: 'sprite',
    update() {
      if (g.input.pressed('Escape')) return runSpriteAction('home');
      const tool = spriteTools.update(g);
      if (tool) spriteCv.tool = tool;
      const a = spriteFile.update(g);
      if (a) runSpriteAction(a);
      if (screens.top !== spriteScreen) return;
      for (const [k, dw, dh] of sizeKeys) if (g.input.pressed(k)) resize(dw, dh);
      const p = g.pointer;
      if (p.pressed) {
        // Glyph palette.
        // Glyphs sit every other column so wide ones don't touch.
        const gx = Math.floor((Math.floor(p.x) - SP.glyphX) / 2);
        const gy = Math.floor(p.y) - SP.glyphY;
        if (gx >= 0 && gx < SP.perRow && gy >= 0 && gy < glyphRows) glyph = GLYPHS[gy * SP.perRow + gx] ?? glyph;
        // Colors: two cells each.
        const ci = Math.floor((Math.floor(p.x) - PX) / 2);
        if (Math.floor(p.y) === SP.colorY && ci >= 0 && ci < COLORS.length) color = COLORS[ci]!;
        // Size buttons.
        const sy = Math.floor(p.y);
        const sx = Math.floor(p.x);
        if (sy === sizeRow()) for (const [x0, dw, dh] of sizeButtons()) if (sx >= x0 && sx < x0 + 3) resize(dw, dh);
      }
      const changed = paint(
        spriteCv,
        (b) => (b === 'left' ? { ch: glyph, color } : { ch: ' ', color: 0 }),
        (x, y, ch, c) => spriteCv.grid.set(x, y, ch, c),
        (x, y) => {
          glyph = spriteCv.grid.get(x, y);
          color = spriteCv.grid.color(x, y);
        },
      );
      if (changed) spriteDirty = true;
    },
    draw() {
      g.clear(' ', C.fg, rgb(0, 0, 0));
      const gr = spriteCv.grid;
      topBar(`Sprite: ${spriteName ?? 'untitled'}${spriteDirty ? ' *' : ''}`, `${gr.w}x${gr.h}`);
      // Canvas with a checker so blank cells show.
      drawFrame(buf, spriteCv.ox - 1, spriteCv.oy - 1, gr.w + 2, gr.h + 2, { style: 'single', fg: theme.border });
      for (let y = 0; y < gr.h; y++) {
        for (let x = 0; x < gr.w; x++) {
          const ch = gr.get(x, y);
          const bg = (x + y) % 2 ? rgb(16, 17, 22) : rgb(22, 24, 30);
          buf.set(spriteCv.ox + x, spriteCv.oy + y, ch === ' ' ? '·' : ch, ch === ' ' ? rgb(40, 44, 52) : gr.color(x, y) || NONE_SHOWN, bg);
        }
      }
      const at = cellAt(spriteCv);
      const st = spriteCv.stroke;
      if (st && at) for (const c of shapeCells(spriteCv, at)) buf.set(spriteCv.ox + c.x, spriteCv.oy + c.y, st.ch === ' ' ? '·' : st.ch, st.color || NONE_SHOWN);
      if (at) {
        const k = buf.index(spriteCv.ox + at.x, spriteCv.oy + at.y);
        if (k >= 0) buf.bg[k] = rgb(120, 90, 30);
      }
      // Previews: on black and on grass, at real size.
      const pvY = Math.min(spriteCv.oy + gr.h + 3, EDITOR_ROWS - 2 - gr.h - 1);
      buf.text(2, pvY - 1, 'preview', C.dim);
      for (const [i, bg] of [rgb(0, 0, 0), rgb(12, 22, 14)].entries()) {
        const ox = 2 + i * (gr.w + 4);
        buf.rect(ox, pvY, gr.w + 2, gr.h + 2, ' ', C.fg, bg);
        for (let y = 0; y < gr.h; y++) for (let x = 0; x < gr.w; x++) {
          const ch = gr.get(x, y);
          if (ch !== ' ') buf.set(ox + 1 + x, pvY + 1 + y, ch, gr.color(x, y) || (i ? rgb(240, 96, 72) : NONE_SHOWN), bg);
          else if (i) buf.set(ox + 1 + x, pvY + 1 + y, cellHash(x, y) > 0.8 ? ',' : ' ', rgb(52, 96, 50), bg);
        }
      }
      // Glyph palette.
      buf.text(PX, SP.glyphY - 1, 'Glyphs', theme.accent);
      GLYPHS.forEach((ch, i) => {
        const x = SP.glyphX + (i % SP.perRow) * 2;
        const y = SP.glyphY + Math.floor(i / SP.perRow);
        const on = ch === glyph;
        const hover = pointerIn(g.pointer, x, y, 2, 1);
        const bg = on ? theme.accent : hover ? theme.hoverBg : rgb(14, 15, 20);
        buf.set(x, y, ch, on ? rgb(0, 0, 0) : C.fg, bg);
        buf.set(x + 1, y, ' ', C.fg, bg);
      });
      buf.text(PX, SP.colorY - 1, 'Color', theme.accent);
      COLORS.forEach((c, i) => {
        const x = PX + i * 2;
        const on = c === color;
        if (c === 0) buf.text(x, SP.colorY, on ? '[]' : '..', NONE_SHOWN, rgb(30, 30, 36));
        else buf.text(x, SP.colorY, on ? '[]' : '██', c, on ? c : undefined);
        if (on) buf.text(x, SP.colorY, '[]', c === 0 ? NONE_SHOWN : rgb(0, 0, 0), c === 0 ? rgb(30, 30, 36) : c);
      });
      buf.text(PX, SP.colorY + 1, color === 0 ? '.. = no color: games tint it' : 'ink', C.dim);
      buf.text(PX + 30, SP.colorY + 1, glyph, color || NONE_SHOWN);
      spriteTools.draw(buf);
      spriteFile.draw(buf);
      // Size controls.
      const sy = sizeRow();
      buf.text(PX, sy, 'size', C.dim);
      for (const [x0, dw, dh] of sizeButtons()) {
        const label = dw < 0 ? 'w-' : dw > 0 ? 'w+' : dh < 0 ? 'h-' : 'h+';
        const hover = pointerIn(g.pointer, x0, sy, 3, 1);
        buf.text(x0, sy, `${label} `, hover ? theme.accent : C.fg, hover ? theme.hoverBg : rgb(20, 20, 26));
      }
      buf.text(PX + 22, sy, '[ ] - =', C.faint);
      bottomBar(at ? `${at.x},${at.y}  '${gr.get(at.x, at.y)}'` : 'left: paint   right: erase   click a glyph and a color   [ ] - = resize', 'sprite');
    },
  };
  const sizeRow = () => spriteFile.y + spriteFile.height + 1;
  const sizeButtons = (): [number, number, number][] => [
    [PX + 5, -1, 0],
    [PX + 9, 1, 0],
    [PX + 13, 0, -1],
    [PX + 17, 0, 1],
  ];

  // -------------------------------------------------------------------------
  // Dialogs

  interface OpenItem {
    kind: string;
    name: string;
    builtin?: boolean;
    rows?: string[];
  }
  let openMenu: Menu<OpenItem> | undefined;
  let armedDelete: { name: string; time: number } | undefined;
  const KIND_LABEL: Record<string, string> = { 'runestead-map': 'Runestead', 'orbkeep-map': 'Orbkeep', 'wickrun-map': 'Wickrun', 'unspell-map': 'Unspell', 'afterglyph-map': 'Afterglyph', sprite: 'sprite', 'runestead-art': 'bldg art' };

  const buildOpenMenu = (only?: string) => {
    const items: MenuItem<OpenItem>[] = [
      { label: 'Runestead: built-in map', action: { kind: 'runestead-map', name: '', builtin: true }, hint: 'built-in' },
      { label: 'Orbkeep: built-in keep', action: { kind: 'orbkeep-map', name: '', builtin: true }, hint: 'built-in' },
      ...(wickrunKind.builtins ?? []).map((b) => ({ label: `Wickrun: ${b.name}`, action: { kind: 'wickrun-map', name: '', builtin: true, rows: b.rows }, hint: 'built-in' })),
      ...(unspellKind.builtins ?? []).map((b) => ({ label: `Unspell: ${b.name}`, action: { kind: 'unspell-map', name: '', builtin: true, rows: b.rows }, hint: 'built-in' })),
      ...(afterglyphKind.builtins ?? []).map((b) => ({ label: `Afterglyph: ${b.name}`, action: { kind: 'afterglyph-map', name: '', builtin: true, rows: b.rows }, hint: 'built-in' })),
    ];
    for (const e of lib.list()) {
      if (!KIND_LABEL[e.kind]) continue;
      const label = e.kind === 'runestead-art' ? `${BUILDINGS[e.name as BuildingType]?.name ?? e.name} art` : e.name;
      items.push({ label: label.slice(0, 30), action: { kind: e.kind, name: e.name }, hint: KIND_LABEL[e.kind] });
    }
    if (only) items.splice(0, items.length, ...items.filter((it) => it.action.kind === only));
    openMenu = new Menu<OpenItem>({ x: 0, y: 0, w: 46, items, title: 'Open (Delete removes a saved one)', theme }).centerOn(EDITOR_COLS / 2, EDITOR_ROWS / 2);
  };

  const openItem = (it: OpenItem) => {
    const k = MAP_KINDS.find((m) => m.id === it.kind);
    if (k) {
      if (it.builtin) openMap(k, it.rows ?? k.builtin, undefined);
      else {
        const d = lib.load<{ rows: string[] }>(k.id, it.name);
        if (d) openMap(k, d.rows, it.name);
      }
      return;
    }
    const d = lib.load<{ rows: string[]; colors?: number[] }>(it.kind, it.name);
    if (d) openSprite(GlyphGrid.fromRows(d.rows, ' ', d.colors), it.kind === 'sprite' ? it.name : undefined);
  };

  let openOnly: string | undefined;
  const openDialog: Screen<{ only?: string }> = {
    name: 'open',
    overlay: true,
    enter(d) {
      openOnly = d?.only;
      buildOpenMenu(openOnly);
      armedDelete = undefined;
    },
    update(dt) {
      if (g.input.pressed('Escape')) return void screens.pop();
      if (armedDelete) armedDelete.time -= dt;
      const pick = openMenu!.update(g);
      if (pick) {
        screens.pop();
        openItem(pick);
        return;
      }
      const sel = openMenu!.selected?.action;
      if (g.pressed('del') && sel && !sel.builtin) {
        const key = `${sel.kind}:${sel.name}`;
        if (armedDelete?.name === key && armedDelete.time > 0) {
          lib.remove(sel.kind, sel.name);
          say(`Deleted "${sel.name}"`);
          buildOpenMenu(openOnly);
          armedDelete = undefined;
        } else {
          armedDelete = { name: key, time: 2.5 };
          say(`Press Delete again to remove "${sel.name}"`);
        }
      }
    },
    draw() {
      dimBuffer(buf, 0.3);
      openMenu!.draw(buf);
    },
  };

  let field: TextField | undefined;
  let saveKind: 'map' | 'sprite' = 'map';
  const saveDialog: Screen<{ kind: 'map' | 'sprite' }> = {
    name: 'save',
    overlay: true,
    enter(d) {
      saveKind = d?.kind ?? 'map';
      const current = saveKind === 'map' ? mapName : spriteName;
      field = new TextField({ x: EDITOR_COLS / 2 - 18, y: EDITOR_ROWS / 2, w: 36, value: current ?? '', placeholder: 'name', maxLength: 30, theme });
    },
    update(dt) {
      const r = field!.update(g, dt);
      if (r === 'cancel') screens.pop();
      if (r === 'submit') {
        const name = field!.value.trim();
        if (!name) return say('Type a name first');
        screens.pop();
        if (saveKind === 'map') saveMap(name);
        else saveSprite(name);
      }
    },
    draw() {
      dimBuffer(buf, 0.3);
      const f = field!;
      drawFrame(buf, f.x - 2, f.y - 2, f.w + 4, 5, { style: 'double', fg: theme.accent, fill: theme.bg, title: `Save ${saveKind} as`, titleFg: theme.accent });
      f.draw(buf);
      buf.text(f.x, f.y + 1, 'Enter saves, Esc cancels', C.dim, theme.bg);
    },
  };

  const ART_TYPES: BuildingType[] = ['hall', 'hut', 'barracks', 'forge', 'tower', 'archery', 'warcamp'];
  const artMenu = new Menu<string>({
    x: 0,
    y: 0,
    w: 40,
    title: 'Use this sprite as Runestead art for',
    theme,
    items: [
      ...ART_TYPES.map((t) => ({ label: BUILDINGS[t].name, action: t, hint: () => `${BUILDINGS[t].w}x${BUILDINGS[t].h}${lib.has('runestead-art', t) ? ' *' : ''}` })),
      { label: 'Clear all building art', action: 'clear' },
      { label: 'Play test Runestead', action: 'play' },
    ],
  }).centerOn(EDITOR_COLS / 2, EDITOR_ROWS / 2);
  const artDialog: Screen = {
    name: 'art',
    overlay: true,
    update() {
      if (g.input.pressed('Escape')) return void screens.pop();
      const pick = artMenu.update(g);
      if (!pick) return;
      if (pick === 'play') {
        host?.open('./play.html?demo=runestead&art=1');
        return;
      }
      if (pick === 'clear') {
        for (const t of ART_TYPES) lib.remove('runestead-art', t);
        say('Building art cleared');
        return;
      }
      const spec = BUILDINGS[pick as BuildingType];
      const rows = spriteCv.grid.resized(spec.w, spec.h).toRows();
      lib.save('runestead-art', pick, { rows });
      say(`Saved as ${spec.name} art (${spec.w}x${spec.h}). Play test to see it.`);
    },
    draw() {
      dimBuffer(buf, 0.3);
      artMenu.draw(buf);
      buf.text(artMenu.x + 1, artMenu.y + artMenu.height, 'larger sprites are cropped, smaller ones padded', C.dim);
    },
  };

  const help: Screen = {
    name: 'help',
    overlay: true,
    update() {
      if (g.input.pressed('Escape') || g.input.pressed('Enter') || g.pointer.pressed) screens.pop();
    },
    draw() {
      dimBuffer(buf, 0.25);
      const x = 14;
      const y = 5;
      drawFrame(buf, x, y, 72, 36, { style: 'double', fg: theme.accent, fill: theme.bg, title: 'Editor help', titleFg: theme.accent });
      const lines = [
        'PAINTING',
        '  left button paints, right button erases (grass, floor or blank)',
        '  P pencil   L line   R rectangle   B filled box   F flood fill',
        '  I eyedropper: click a cell to take its tile, glyph and color',
        '  Z undo   Y redo',
        '',
        'MAPS',
        '  1-9 or click pick a tile. Hall, Warcamp and the starts and exits are',
        '  unique: painting one moves it. The panel lists what a map still needs.',
        '  Big maps (Wickrun) scroll: arrow keys, or the wheel (Shift: other way).',
        '  T play test: saves the map and opens the game with it in a new tab.',
        '',
        'SPRITES',
        '  click a glyph and a color, then paint. ".." is no color: games tint',
        '  it (building art takes the team color).  [ ] width   - = height',
        '  U uses the sprite as Runestead building art; play test to see it.',
        '',
        'FILES',
        '  S save   A save as   O open   X export   M import',
        '  Work is kept in this browser (localStorage). Export to keep a copy',
        '  or share it: maps as .txt rows, sprites as .json.',
        '  Games load saved maps by name:  play.html?demo=runestead&map=NAME',
        '',
        '  Esc goes back to the start screen.',
        '',
        '                       click or press Esc to close',
      ];
      lines.forEach((l, i) => buf.text(x + 3, y + 2 + i, l, l === l.toUpperCase() && l.trim() ? theme.accent : C.fg, theme.bg));
    },
  };

  // -------------------------------------------------------------------------
  // Start screen, with a map being drawn behind the menu.

  const reveal = GlyphGrid.fromRows(runesteadKind.builtin);
  const homeMenu = new Menu<string>({
    x: 0,
    y: 0,
    w: 32,
    theme,
    items: [
      { label: 'New Runestead map', action: 'new-rs' },
      { label: 'Edit the Runestead map', action: 'edit-rs' },
      { label: 'New Orbkeep map', action: 'new-ok' },
      { label: 'Edit the Orbkeep keep', action: 'edit-ok' },
      { label: 'New Wickrun level', action: 'new-wr' },
      { label: 'Edit a Wickrun level', action: 'edit-wr' },
      { label: 'New Unspell level', action: 'new-us' },
      { label: 'Edit an Unspell level', action: 'edit-us' },
      { label: 'New Afterglyph level', action: 'new-ag' },
      { label: 'Edit an Afterglyph level', action: 'edit-ag' },
      { label: 'New sprite', action: 'sprite' },
      { label: 'Open saved...', action: 'open', hint: () => `${lib.list().length}` },
      { label: 'Help', action: 'help' },
    ],
  }).centerOn(EDITOR_COLS / 2, 30);
  const [rsKind, okKind] = MAP_KINDS as [MapKind, MapKind];

  const home: Screen = {
    name: 'home',
    update() {
      const a = homeMenu.update(g);
      if (a === 'new-rs') openMap(rsKind, rsKind.empty(), undefined);
      else if (a === 'edit-rs') openMap(rsKind, rsKind.builtin, undefined);
      else if (a === 'new-ok') openMap(okKind, okKind.empty(), undefined);
      else if (a === 'edit-ok') openMap(okKind, okKind.builtin, undefined);
      else if (a === 'new-wr') openMap(wickrunKind, wickrunKind.empty(), undefined);
      else if (a === 'edit-wr') screens.push(openDialog, { only: 'wickrun-map' });
      else if (a === 'new-us') openMap(unspellKind, unspellKind.empty(), undefined);
      else if (a === 'edit-us') screens.push(openDialog, { only: 'unspell-map' });
      else if (a === 'new-ag') openMap(afterglyphKind, afterglyphKind.empty(), undefined);
      else if (a === 'edit-ag') screens.push(openDialog, { only: 'afterglyph-map' });
      else if (a === 'sprite') {
        const gr = new GlyphGrid(5, 3);
        BUILDINGS.hall.art.forEach((r, y) => [...r].forEach((ch, x) => gr.set(x, y, ch)));
        openSprite(gr, undefined);
      } else if (a === 'open') screens.push(openDialog);
      else if (a === 'help') screens.push(help);
    },
    draw() {
      g.clear(' ', C.fg, rgb(0, 0, 0));
      // A brush sweeps across the map, painting it in; then it fades and starts over.
      const t = (g.time % 14) / 10;
      const ox = 20;
      const oy = 3;
      let bx = -1;
      let by = -1;
      for (let y = 0; y < reveal.h; y++) {
        for (let x = 0; x < reveal.w; x++) {
          const k = (x + y * 0.6) / (reveal.w + reveal.h * 0.6) + cellHash(x, y) * 0.04;
          if (k > t) continue;
          if (k > t - 0.01) [bx, by] = [x, y];
          rsKind.drawTile(buf, ox + x, oy + y, reveal.get(x, y), x, y, g.time);
        }
      }
      if (t >= 1) rsKind.overlay?.(buf, reveal, ox, oy);
      dimBuffer(buf, 0.35);
      if (bx >= 0) buf.set(ox + bx, oy + by, '✎', theme.accent);
      const word = 'EDITOR';
      const bw = bannerWidth(word, { scaleX: 2 });
      buf.rect(0, 8, EDITOR_COLS, 9, ' ', C.fg, rgb(0, 0, 0));
      g.banner(Math.floor((EDITOR_COLS - bw) / 2), 9, word, theme.accent, { scaleX: 2 });
      drawCentered(buf, EDITOR_COLS / 2, 15, 'maps for Runestead, Orbkeep, Wickrun, Unspell, Afterglyph  .  sprites', C.fg, rgb(0, 0, 0));
      homeMenu.draw(buf);
      drawCentered(buf, EDITOR_COLS / 2, 36, 'arrows + Enter, or click', C.dim, rgb(0, 0, 0));
      bottomBar('ASCIIForge editor: saves stay in this browser; export to share', 'home');
    },
  };

  // -------------------------------------------------------------------------
  // Chrome

  const topBar = (left: string, right: string) => {
    buf.rect(0, 0, EDITOR_COLS, 1, ' ', C.fg, C.bar);
    buf.text(1, 0, 'ASCIIFORGE EDITOR', theme.accent, C.bar);
    buf.text(20, 0, left.slice(0, 60), C.fg, C.bar);
    buf.text(EDITOR_COLS - right.length - 1, 0, right, C.dim, C.bar);
  };

  const bottomBar = (text: string, _where: string) => {
    const y = EDITOR_ROWS - 1;
    buf.rect(0, y, EDITOR_COLS, 1, ' ', C.fg, C.bar);
    const msg = toast.time > 0 ? toast.text : text;
    buf.text(1, y, msg.slice(0, EDITOR_COLS - 2), toast.time > 0 ? theme.accent : C.dim, C.bar);
  };

  openMap(runesteadKind, runesteadKind.builtin, undefined);
  screens.reset(home);

  g.update = (dt) => {
    toast.time -= dt;
    leaveArmed -= dt;
    screens.update(dt);
  };
  g.draw = () => {
    screens.draw();
    // Overlays keep the toast line visible.
    if (screens.top?.overlay && toast.time > 0) bottomBar('', '');
  };
}

/** Browser implementations of the editor's host hooks. */
export function browserHost(): EditorHost {
  return {
    open: (url) => window.open(url, '_blank'),
    download(filename, text) {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
      a.download = filename;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    },
    copy: (text) => void navigator.clipboard?.writeText(text).catch(() => undefined),
    pickFile: () =>
      new Promise((resolve) => {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.txt,.json,text/plain,application/json';
        input.onchange = async () => {
          const f = input.files?.[0];
          resolve(f ? { name: f.name, text: await f.text() } : undefined);
        };
        input.click();
      }),
  };
}

