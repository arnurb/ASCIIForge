import { describe, expect, it } from 'vitest';
import { headless } from '../src';
import { unspellKind } from '../examples/editor/kinds';
import { cropRows, makeUnspell } from '../examples/sketches/unspell';
import { LEVELS } from '../examples/sketches/unspell/levels';
import { flipBoard, MOVE_KEYS, parseLevel, play, solve, step, toRows, type UEvent, type UState } from '../examples/sketches/unspell/rules';

const rules = (s: UState) => s.reading.rules.map((r) => `${r.noun} IS ${r.prop}`).sort();
const words = (s: UState) => s.reading.words.map((w) => `${w.text}/${w.dir}`).sort();

describe('unspell: reading', () => {
  it('finds words in rows and columns, and sentences with a gap or none', () => {
    const s = parseLevel([
      'WALL.IS.STOP',
      'A...........',
      'L.GEMISWIN..',
      'L...........',
      '@...........',
    ]);
    expect(words(s)).toEqual(['GEM/h', 'IS/h', 'IS/h', 'STOP/h', 'WALL/h', 'WALL/v', 'WIN/h'].sort());
    expect(rules(s)).toEqual(['GEM IS WIN', 'WALL IS STOP']);
    // The W is in both WALLs, so it is a wall twice over: STOP.
    expect(s.reading.props.get(0)?.has('STOP')).toBe(true);
    expect(s.reading.props.get(2 * 12)?.has('STOP')).toBe(true);
  });

  it('needs words in order and at most one empty cell apart', () => {
    expect(rules(parseLevel(['WALL..IS.STOP@']))).toEqual([]);
    expect(rules(parseLevel(['STOP.IS.WALL@']))).toEqual([]);
    expect(rules(parseLevel(['WALLXIS.STOP@']))).toEqual([]);
  });

  it('leaves unknown letters loose and reads past them', () => {
    const s = parseLevel(['XWALLQ@']);
    expect(words(s)).toEqual(['WALL/h']);
    expect(s.reading.kind.has(0)).toBe(false);
  });
});

describe('unspell: moves', () => {
  it('pushes a whole word along its line and pulls one letter from the side', () => {
    const s = parseLevel(['@GEM..', '......']);
    step(s, 'right');
    expect(toRows(s)[0]).toBe('.@GEM.');
    const t = parseLevel(['.@....', '.GEM..', '......']);
    expect(step(t, 'down')).toContain('push');
    expect(toRows(t)).toEqual(['......', '.@EM..', '.G....']);
    expect(words(t)).toEqual([]);
  });

  it('is stopped by STOP words, rock and the edge', () => {
    const s = parseLevel(['WALL.IS.STOP', '............', '@WALL.......']);
    expect(step(s, 'right')).toEqual(['bump']);
    const r = parseLevel(['@A#']);
    expect(step(r, 'right')).toEqual(['bump']);
    expect(step(parseLevel(['A@']), 'right')).toEqual(['bump']);
  });

  it('pushes chains of letters, and a chain against STOP does not move', () => {
    const s = parseLevel(['WALL.IS.STOP', '............', '@AB.........']);
    step(s, 'right');
    expect(toRows(s)[2]).toBe('.@AB........');
    const t = parseLevel(['WALL.IS.STOP', '............', '@ABWALL.....']);
    expect(step(t, 'right')).toEqual(['bump']);
  });

  it('wins by walking into a WIN letter, and that counts the rule noun too', () => {
    const s = parseLevel(['GEM.IS.WIN', '..........', '@.GEM.....']);
    play(s, 'R');
    expect(s.won).toBe(false);
    expect(step(s, 'right')).toEqual(['win']);
    expect(s.won).toBe(true);
    // The GEM in the sentence is a gem as well.
    const t = parseLevel(['@GEM.IS.WIN']);
    expect(step(t, 'right')).toEqual(['win']);
  });

  it('sinks a pushed letter into a SINK word, taking one of its letters', () => {
    const s = parseLevel(['POOL.IS.SINK', '............', '@AP.........', '...O........', '...O........', '...L........']);
    // A vertical POOL at column 3; push A right into it.
    expect(rules(s)).toContain('POOL IS SINK');
    play(s, 'R');
    const ev = step(s, 'right');
    expect(ev).toContain('sink');
    expect(toRows(s)[2]).toBe('..@.........');
    // P and A are gone, so the column reads OOL: no longer a pool.
    expect(s.reading.words.filter((w) => w.text === 'POOL')).toHaveLength(1);
  });

  it('cannot push a SINK letter directly', () => {
    const s = parseLevel(['POOL.IS.SINK', '............', '@POOL.......']);
    expect(step(s, 'right')).toEqual(['bump']);
  });
});

describe('unspell: mirror and flip pads', () => {
  it('the | pad mirrors the board, so rows read backwards', () => {
    const s = parseLevel(['NIW.SI.RATS', '...........', '@|.........']);
    expect(rules(s)).toEqual([]);
    const ev = step(s, 'right');
    expect(ev).toContain('mirror');
    expect(ev).toContain('rule');
    expect(s.mirrored).toBe(true);
    expect(toRows(s)).toEqual(['STAR.IS.WIN', '...........', '.........@.']);
    expect(rules(s)).toEqual(['STAR IS WIN']);
  });

  it('the - pad flips the board, so columns read upward, and rows are untouched', () => {
    const s = parseLevel(['M.W@', 'E.A-', 'G.L.', '..L.']);
    expect(words(s)).toEqual(['WALL/v']);
    step(s, 'down');
    expect(s.flipped).toBe(true);
    expect(words(s)).toEqual(['GEM/v']);
  });

  it('flipping twice puts everything back', () => {
    const s = parseLevel(['@|..NIW', 'G......', 'E......']);
    const start = toRows(s);
    for (const axis of ['h', 'v'] as const) {
      flipBoard(s, axis);
      expect(toRows(s)).not.toEqual(start);
      flipBoard(s, axis);
      expect(toRows(s)).toEqual(start);
    }
  });
});

describe('unspell: levels', () => {
  const replay = (rows: string[], moves: string) => {
    const s = parseLevel(rows);
    const ev: UEvent[] = [];
    let wonAt = -1;
    [...moves].forEach((m, i) => {
      ev.push(...step(s, MOVE_KEYS[m]!));
      if (s.won && wonAt < 0) wonAt = i;
    });
    return { s, ev, wonAt };
  };

  it('are rectangular, have one player and fit the screen', () => {
    for (const l of LEVELS) {
      const w = l.rows[0]!.length;
      expect(l.rows.every((r) => r.length === w), l.name).toBe(true);
      expect(l.rows.join('').split('@').length - 1, l.name).toBe(1);
      expect(w * 3, l.name).toBeLessThanOrEqual(80);
      expect(l.rows.length * 2, l.name).toBeLessThanOrEqual(40);
      expect(l.hint.length, l.name).toBeLessThanOrEqual(50);
      expect(parseLevel(l.rows).won).toBe(false);
    }
  });

  for (const l of LEVELS)
    it(`${l.name}: the stored solution wins on its last move`, () => {
      const { s, wonAt } = replay(l.rows, l.solution!);
      expect(s.won).toBe(true);
      expect(wonAt).toBe(l.solution!.length - 1);
    });

  it('the mirror and flip levels need their pads', () => {
    const uses = (name: string) => {
      const l = LEVELS.find((x) => x.name === name)!;
      const { ev } = replay(l.rows, l.solution!);
      return { mirror: ev.filter((e) => e === 'mirror').length, flip: ev.filter((e) => e === 'flip').length };
    };
    expect(uses('Looking glass').mirror).toBe(1);
    expect(uses('Upside down').flip).toBe(1);
    expect(uses('Backwards').mirror).toBe(2);
    expect(uses('Both ways')).toEqual({ mirror: 1, flip: 1 });
    // And without the pads those levels have no way to win at all.
    for (const name of ['Looking glass', 'Upside down', 'Backwards', 'Both ways']) {
      const l = LEVELS.find((x) => x.name === name)!;
      const s = parseLevel(l.rows.map((r) => r.replace(/[|-]/g, '.')));
      expect(s.reading.rules.some((r) => r.prop === 'WIN'), name).toBe(name === 'Backwards');
    }
  });

  it('the search solver proves the smaller levels from scratch', () => {
    for (const name of ['Spell it', 'Looking glass', 'Upside down']) {
      const l = LEVELS.find((x) => x.name === name)!;
      const sol = solve(parseLevel(l.rows), 20000);
      expect(sol, name).toBeDefined();
      expect(replay(l.rows, sol!).s.won, name).toBe(true);
    }
  });
});

describe('unspell: sketch and editor', () => {
  it('plays its attract demo headlessly', () => {
    let last: UState | undefined;
    const { g, loop } = headless({ cols: 80, rows: 45, seed: 1 }, makeUnspell({ onState: (s) => (last = s) }));
    loop.step(60 * 6);
    expect(last).toBeDefined();
    expect(last!.moves).toBeGreaterThan(0);
    expect(g.buffer.toText()).toContain('The world is spelled out');
  });

  it('plays an editor level, cropped to its content', () => {
    const map = unspellKind.empty();
    expect(map).toHaveLength(unspellKind.h);
    expect(unspellKind.check(map)).toEqual([]);
    const cropped = cropRows(['......', '.#@A#.', '......']);
    expect(cropped).toEqual(['#@A#']);
    let last: UState | undefined;
    const { loop } = headless({ cols: 80, rows: 45 }, makeUnspell({ map, onState: (s) => (last = s) }));
    loop.step(5);
    expect(last!.w).toBe(unspellKind.w);
  });

  it('the editor flags a level with no player or no way to win', () => {
    expect(unspellKind.check(['#####', '#...#', '#####'])).toEqual(['place yourself (@)', 'no X IS WIN sentence, and no letters to spell one']);
    for (const b of unspellKind.builtins!) expect(unspellKind.check(b.rows), b.name).toEqual([]);
  });
});
