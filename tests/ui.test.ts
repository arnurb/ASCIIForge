import { describe, expect, it } from 'vitest';
import {
  Button,
  CellBuffer,
  cellsAround,
  dimBuffer,
  drawBar,
  drawFrame,
  findPathNear,
  formatCost,
  GridMap,
  Input,
  Inventory,
  Menu,
  Pointer,
  rgb,
  type Screen,
  ScreenStack,
  wrapText,
} from '../src';

const io = () => ({ pointer: new Pointer(), input: new Input() });
const step = (x: { pointer: Pointer; input: Input }) => {
  x.input.endStep();
  x.pointer.endStep();
};

describe('Inventory', () => {
  it('adds, caps, spends whole costs or nothing, and reports what is missing', () => {
    const bag = new Inventory<'wood' | 'ore'>({ wood: 100 }, { wood: 150 });
    expect(bag.add('wood', 80)).toBe(50);
    expect(bag.count('wood')).toBe(150);
    expect(bag.count('ore')).toBe(0);
    expect(bag.canAfford({ wood: 40, ore: 10 })).toBe(false);
    expect(bag.missing({ wood: 40, ore: 10 })).toEqual({ ore: 10 });
    expect(bag.spend({ wood: 40, ore: 10 })).toBe(false);
    expect(bag.count('wood')).toBe(150);
    bag.add('ore', 25);
    expect(bag.spend({ wood: 40, ore: 10 })).toBe(true);
    expect(bag.toJSON()).toEqual({ wood: 110, ore: 15 });
    bag.refund({ wood: 40, ore: 10 }, 0.5);
    expect(bag.toJSON()).toEqual({ wood: 130, ore: 20 });
    expect(bag.add('ore', -50)).toBe(-20);
  });

  it('tells listeners about changes', () => {
    const bag = new Inventory<'gem'>();
    const seen: [string, number, number][] = [];
    const off = bag.onChange((k, n, d) => seen.push([k, n, d]));
    bag.add('gem', 3);
    bag.spend({ gem: 2 });
    off();
    bag.add('gem', 5);
    expect(seen).toEqual([['gem', 3, 3], ['gem', 1, -2]]);
    expect(formatCost({ wood: 40, ore: 10 })).toBe('40 wood 10 ore');
  });
});

describe('Menu', () => {
  const items = () => [
    { label: 'New game', action: 'new' },
    { label: 'Locked', action: 'locked', enabled: false },
    { label: 'Quit', action: 'quit', hint: 'Q', hotkey: 'KeyQ' },
  ];

  it('keyboard moves past disabled items and picks with Enter', () => {
    const x = io();
    const m = new Menu({ x: 0, y: 0, items: items() });
    x.input.keyDown('ArrowDown');
    expect(m.update(x)).toBeUndefined();
    expect(m.index).toBe(2);
    step(x);
    x.input.keyUp('ArrowDown');
    x.input.keyDown('Enter');
    expect(m.update(x)).toBe('quit');
  });

  it('mouse hover selects and a click picks; hotkeys pick directly', () => {
    const x = io();
    const m = new Menu({ x: 5, y: 5, items: items() });
    // Frame at row 5, items from row 6.
    x.pointer.move(8, 8.5);
    expect(m.update(x)).toBeUndefined();
    expect(m.index).toBe(2);
    x.pointer.press();
    expect(m.update(x)).toBe('quit');
    step(x);
    x.pointer.move(8, 7.5); // the disabled row
    x.pointer.press();
    expect(m.update(x)).toBeUndefined();
    step(x);
    x.input.keyDown('KeyQ');
    expect(m.update(x)).toBe('quit');
  });

  it('draws a framed list with a cursor and hints', () => {
    const buf = new CellBuffer(30, 6);
    const m = new Menu({ x: 0, y: 0, items: items(), title: 'Main' });
    m.draw(buf);
    const text = buf.toText().split('\n');
    expect(text[0]).toContain('Main');
    expect(text[1]).toContain('> New game');
    expect(text[3]).toMatch(/Quit +Q/);
  });
});

describe('Button', () => {
  it('clicks on release over the button, not when dragged off', () => {
    const x = io();
    const b = new Button({ x: 2, y: 2, label: 'OK' });
    expect(b.w).toBe(6);
    x.pointer.press(3, 2.5);
    expect(b.update(x)).toBe(false);
    step(x);
    x.pointer.release(3, 2.5);
    expect(b.update(x)).toBe(true);
    step(x);
    x.pointer.press(3, 2.5);
    b.update(x);
    step(x);
    x.pointer.release(20, 20);
    expect(b.update(x)).toBe(false);
  });
});

describe('ScreenStack', () => {
  it('updates only the top, draws overlays over what is below, and calls the hooks', () => {
    const log: string[] = [];
    const mk = (name: string, overlay = false): Screen => ({
      name,
      overlay,
      enter: () => log.push(`enter ${name}`),
      exit: () => log.push(`exit ${name}`),
      resume: () => log.push(`resume ${name}`),
      update: () => log.push(`update ${name}`),
      draw: () => log.push(`draw ${name}`),
    });
    const game = mk('game');
    const pause = mk('pause', true);
    const st = new ScreenStack();
    st.reset(game);
    st.push(pause);
    log.length = 0;
    st.update(1 / 60);
    st.draw();
    expect(log).toEqual(['update pause', 'draw game', 'draw pause']);
    log.length = 0;
    st.pop();
    expect(log).toEqual(['exit pause', 'resume game']);
    st.replace(mk('title'));
    expect(st.names).toEqual(['title']);
  });

  it('dissolves from the old picture to the new one', () => {
    const buf = new CellBuffer(20, 10);
    const st = new ScreenStack(buf);
    st.reset({ draw: () => buf.clear(97) });
    st.draw();
    st.replace({ draw: () => buf.clear(98) }, undefined, { wipe: 1 });
    st.update(0.5);
    st.draw();
    const mid = buf.toText();
    expect(mid).toContain('a');
    expect(mid).toContain('b');
    st.update(0.6);
    st.draw();
    expect(buf.toText()).not.toContain('a');
    expect(st.transitioning).toBe(false);
  });
});

describe('drawing helpers', () => {
  it('frames, bars, wraps and dims', () => {
    const buf = new CellBuffer(12, 4);
    drawFrame(buf, 0, 0, 12, 4, { style: 'ascii', title: 'Hi' });
    drawBar(buf, 1, 2, 10, 0.3);
    expect(buf.toText().split('\n')).toEqual(['+- Hi -----+', '|          |', '|===-------|', '+----------+']);
    expect(wrapText('the quick brown fox', 9)).toEqual(['the quick', 'brown fox']);
    expect(wrapText('abcdefghij', 4)).toEqual(['abcd', 'efgh', 'ij']);
    buf.set(0, 0, 'x', rgb(200, 100, 50));
    dimBuffer(buf, 0.5);
    expect(buf.fg[0]).toBe(rgb(100, 50, 25));
  });
});

describe('pointer and paths', () => {
  it('tracks the right button and where a drag began', () => {
    const p = new Pointer();
    p.press(3, 4);
    p.move(6, 8);
    expect(p.dragDistance).toBe(5);
    p.pressRight();
    expect(p.rightPressed).toBe(true);
    p.endStep();
    expect(p.rightPressed).toBe(false);
    expect(p.rightDown).toBe(true);
  });

  it('findPathNear walks to the nearest side of a blocked rectangle', () => {
    const map = GridMap.parse(['..........', '....##....', '....##....', '..........'], '#');
    expect(cellsAround(map, 4, 1, 2, 2).length).toBe(12);
    const path = findPathNear(map, 0.5, 1.5, 4, 1, 2, 2)!;
    const end = path[path.length - 1]!;
    expect(end).toEqual({ x: 3.5, y: 1.5 });
    expect(findPathNear(map, 3.5, 1.5, 4, 1, 2, 2)).toEqual([]);
  });
});
