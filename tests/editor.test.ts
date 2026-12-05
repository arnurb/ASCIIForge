import { describe, expect, it } from 'vitest';
import { EDITOR_COLS, EDITOR_ROWS, makeEditor } from '../examples/editor/editor';
import { orbkeepKind, runesteadKind } from '../examples/editor/kinds';
import { newOrbkeep } from '../examples/sketches/orbkeep';
import { newRts } from '../examples/sketches/runestead/rules';
import { floodFill, GlyphGrid, headless, History, Input, Library, lineCells, MemoryStore, rectCells, rgb, TextField, Pointer } from '../src';

describe('GlyphGrid and paint operations', () => {
  it('round-trips text rows and paints lines, rectangles and fills', () => {
    const g = GlyphGrid.fromRows(['....', '.##.', '....']);
    expect(g.w).toBe(4);
    expect(g.toRows()).toEqual(['....', '.##.', '....']);
    expect(lineCells(0, 0, 3, 2).length).toBe(4);
    expect(rectCells(0, 0, 2, 2, false).length).toBe(8);
    expect(rectCells(0, 0, 2, 2, true).length).toBe(9);
    expect(floodFill(g, 0, 0, '~')).toBe(10);
    expect(g.toRows()).toEqual(['~~~~', '~##~', '~~~~']);
    g.set(1, 1, '@', rgb(255, 0, 0));
    expect(g.color(1, 1)).toBe(rgb(255, 0, 0));
    expect(g.resized(2, 2).toRows()).toEqual(['~~', '~@']);
    expect(g.find('#')).toEqual([{ x: 2, y: 1 }]);
  });

  it('History undoes and redoes snapshots', () => {
    const h = new History<string>();
    h.push('a');
    h.push('b');
    expect(h.undo('c')).toBe('b');
    expect(h.undo('b')).toBe('a');
    expect(h.undo('a')).toBeUndefined();
    expect(h.redo('a')).toBe('b');
    h.push('x');
    expect(h.canRedo).toBe(false);
  });

  it('Library saves, lists newest first and deletes', () => {
    const lib = new Library('t', new MemoryStore());
    lib.save('map', 'one', { rows: ['a'] });
    lib.save('sprite', 'two', { rows: ['b'] });
    expect(lib.load<{ rows: string[] }>('map', 'one')?.rows).toEqual(['a']);
    expect(lib.list().map((e) => e.name).sort()).toEqual(['one', 'two']);
    expect(lib.list('sprite').map((e) => e.name)).toEqual(['two']);
    lib.remove('map', 'one');
    expect(lib.has('map', 'one')).toBe(false);
  });

  it('TextField takes typed characters, Backspace and Enter', () => {
    const io = { input: new Input(), pointer: new Pointer() };
    const f = new TextField({ x: 0, y: 0, w: 20 });
    io.input.keyDown('KeyH', 'h');
    io.input.keyDown('KeyI', 'i');
    expect(f.update(io)).toBeUndefined();
    io.input.endStep();
    io.input.keyDown('Backspace', 'Backspace');
    f.update(io);
    io.input.endStep();
    io.input.keyDown('Enter', 'Enter');
    expect(f.update(io)).toBe('submit');
    expect(f.value).toBe('h');
  });
});

describe('map kinds', () => {
  it('the built-in maps pass their checks and blank maps say what is missing', () => {
    expect(runesteadKind.check(runesteadKind.builtin)).toEqual([]);
    expect(orbkeepKind.check(orbkeepKind.builtin)).toEqual([]);
    expect(runesteadKind.check(runesteadKind.empty())).toEqual(['no trees: nothing to cut', 'no ore: nothing to mine']);
    expect(orbkeepKind.check(orbkeepKind.empty())).toEqual(['place at least one orb (O)']);
  });

  it('games load edited maps', () => {
    const rs = runesteadKind.empty();
    rs[10] = 'TTTT*'.padEnd(60, '.');
    const s = newRts(rs);
    expect(s.ground[10 * 60]).toBe(1);
    const ok = orbkeepKind.empty();
    ok[5] = '#..O'.padEnd(27, '.') + '#';
    const k = newOrbkeep('play', ok);
    expect(k.orbs.length).toBe(1);
    expect(k.player.x).toBe(2.5);
  });
});

describe('editor', () => {
  it('opens a new map, paints with the mouse, and saves it by name', () => {
    const lib = new Library('t', new MemoryStore());
    const { g, loop } = headless({ cols: EDITOR_COLS, rows: EDITOR_ROWS }, makeEditor({ library: lib }));
    loop.step(2);
    // Start screen menu: first item is "New Runestead map".
    g.input.keyDown('Enter');
    loop.step(1);
    g.input.keyUp('Enter');
    loop.step(30);
    // Pick ore (3) and drag a rectangle (R) on the canvas, which starts at (1, 2).
    g.input.keyDown('Digit3');
    g.input.keyDown('KeyR');
    loop.step(1);
    g.pointer.press(11.5, 12.5);
    loop.step(1);
    g.pointer.move(15.5, 14.5);
    loop.step(1);
    g.pointer.release();
    loop.step(1);
    // Save as "quarry".
    g.input.keyDown('KeyA');
    loop.step(1);
    g.input.keyUp('KeyA');
    for (const ch of 'quarry') g.input.keyDown(`Key${ch.toUpperCase()}`, ch);
    loop.step(1);
    g.input.keyDown('Enter', 'Enter');
    loop.step(1);
    const doc = lib.load<{ rows: string[] }>('runestead-map', 'quarry');
    expect(doc).toBeDefined();
    expect(doc!.rows[10]!.slice(10, 15)).toBe('*****');
    expect(doc!.rows[11]!.slice(10, 15)).toBe('*...*');
    expect(runesteadKind.check(doc!.rows)).toEqual(['no trees: nothing to cut']);
  });
});
