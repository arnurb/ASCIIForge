import { describe, expect, it } from 'vitest';
import { headless, layoutPanels, parseStory, StoryRunner, StoryView } from '../src';
import { makeCompass, STORY } from '../examples/sketches/compass';
import { ART, CAST } from '../examples/sketches/compass/art';

const run = (src: string, vars = {}) => new StoryRunner(parseStory(src), vars);
const text = (r: StoryRunner) => (r.beat.kind === 'line' ? r.beat.text : r.beat.kind);

describe('story script', () => {
  it('reads dialogue, moods, narration, panels and cues', () => {
    const r = run(`
== a
@page grid
@panel desk | Night. / Late.
@cue music calm
ANN (happy): Hi {n}.
> The lamp hums.`, { n: 3 });
    expect(r.beat).toEqual({ kind: 'line', speaker: 'ANN', mood: 'happy', text: 'Hi 3.' });
    expect(r.page.layout).toBe('grid');
    expect(r.page.panels.map((p) => [p.art, p.caption])).toEqual([['desk', 'Night. / Late.']]);
    expect(r.cues).toEqual([{ name: 'music', args: ['calm'] }]);
    r.next();
    expect(r.beat).toEqual({ kind: 'line', speaker: undefined, mood: undefined, text: 'The lamp hums.' });
    r.next();
    expect(r.ended).toBe(true);
  });

  it('reports mistakes with line numbers', () => {
    expect(() => parseStory('== a\n-> nowhere')).toThrow('line 2: no knot named "nowhere"');
    expect(() => parseStory('hello')).toThrow('line 1');
    expect(() => parseStory('== a\n~ x ** 2')).toThrow("line 2: can't read");
    expect(() => parseStory('== a\n@page diagonal')).toThrow('unknown page layout');
    expect(() => parseStory('== a\n== a')).toThrow('defined twice');
  });

  it('collects the speakers and arts a story needs', () => {
    const s = parseStory('== a\n@panel x\nBO: hi\n@panel y | c\nCY (sad): yo');
    expect([...s.speakers]).toEqual(['BO', 'CY']);
    expect([...s.arts]).toEqual(['x', 'y']);
  });
});

describe('story runner', () => {
  const src = `
== start
A: Pick one.
* Left {score += 1} -> left
* Right
* [score >= 5] Secret -> END
A: You went right.
-> after
== left
A: You went left.
== after
[score] A: Scored {score}.
[!score] A: No score.
[score >= 1 && score < 2] A: Exactly one.
A: Done.`;

  it('opens a menu after a line, keeps the line as its prompt, and hides options whose condition fails', () => {
    const r = run(src);
    r.next();
    expect(r.beat.kind).toBe('choice');
    if (r.beat.kind !== 'choice') return;
    expect(r.beat.prompt?.text).toBe('Pick one.');
    expect(r.beat.options).toEqual([{ label: 'Left', index: 0 }, { label: 'Right', index: 1 }]);
    expect(run(src, { score: 5 }).next().kind === 'choice' && true).toBe(true);
  });

  it('applies a choice, jumps, falls through into the next knot and tests conditions', () => {
    const r = run(src);
    r.next();
    r.choose(0);
    expect(text(r)).toBe('You went left.');
    r.next();
    expect(text(r)).toBe('Scored 1.');
    r.next();
    expect(text(r)).toBe('Exactly one.');
    r.next();
    expect(text(r)).toBe('Done.');
  });

  it('carries on below the menu when a choice has no target', () => {
    const r = run(src);
    r.next();
    r.choose(1);
    expect(text(r)).toBe('You went right.');
    r.next();
    expect(text(r)).toBe('No score.');
  });

  it('rewinds lines, menus and variables', () => {
    const r = run(src);
    r.next();
    r.choose(0);
    expect(r.vars.score).toBe(1);
    expect(r.back()).toBe(true);
    expect(r.beat.kind).toBe('choice');
    expect(r.vars.score ?? 0).toBe(0);
    r.choose(1);
    expect(text(r)).toBe('You went right.');
    while (r.back());
    expect(text(r)).toBe('Pick one.');
    expect(r.canGoBack).toBe(false);
  });

  it('ignores a choose() outside a menu and options that are hidden', () => {
    const r = run(src);
    r.choose(0);
    expect(text(r)).toBe('Pick one.');
    r.next();
    r.choose(2);
    expect(r.beat.kind).toBe('choice');
  });

  it('stops a story that loops without showing anything', () => {
    expect(() => run('== a\n-> b\n== b\n-> a')).toThrow('loops forever');
  });
});

describe('story view', () => {
  it('lays panels out in a row, a grid, or one wide panel over the rest', () => {
    const area = { x: 0, y: 0, w: 41, h: 21 };
    expect(layoutPanels('row', 2, area)).toEqual([{ x: 0, y: 0, w: 20, h: 21 }, { x: 21, y: 0, w: 20, h: 21 }]);
    expect(layoutPanels('grid', 4, area).map((r) => [r.x, r.y])).toEqual([[0, 0], [21, 0], [0, 11], [21, 11]]);
    const wide = layoutPanels('wide', 3, area);
    expect(wide[0]).toEqual({ x: 0, y: 0, w: 41, h: 10 });
    expect(wide.slice(1).map((r) => r.y)).toEqual([11, 11]);
  });

  it('types a line out, finishes it on the first press and advances on the second', () => {
    let r!: StoryRunner;
    const { g, loop } = headless({ cols: 80, rows: 45 }, (g) => {
      r = new StoryRunner(parseStory('== a\nANN: A fairly long line of dialogue to type.\nANN: Second.'));
      const view = new StoryView({ cols: 80, rows: 45, cast: {}, art: {}, keys: { next: ['Enter'] } });
      g.update = (dt) => view.update(g, r, dt);
      g.draw = () => view.draw(g.buffer, r);
    });
    loop.step(5);
    expect(g.buffer.toText()).not.toContain('to type.');
    g.input.keyDown('Enter');
    loop.step(1);
    g.input.keyUp('Enter');
    loop.step(1);
    expect(g.buffer.toText()).toContain('to type.');
    g.input.keyDown('Enter');
    loop.step(1);
    expect(r.beat.kind === 'line' && r.beat.text).toBe('Second.');
  });
});

describe("Liar's Compass", () => {
  it('has portraits for every speaker and mood, and art for every panel', () => {
    for (const s of STORY.speakers) expect(CAST, s).toHaveProperty(s);
    for (const a of STORY.arts) expect(ART, a).toHaveProperty(a);
    for (const cmds of STORY.knots.values())
      for (const c of cmds) if (c.kind === 'say' && c.speaker && c.mood) expect(CAST[c.speaker]!.portraits, `${c.speaker} (${c.mood})`).toHaveProperty(c.mood);
  });

  it('art fits its panels and portraits fit the portrait box', () => {
    for (const [name, a] of Object.entries(ART)) {
      expect(a.rows.length, name).toBeLessThanOrEqual(16);
      expect(Math.max(...a.rows.map((r) => r.length)), name).toBeLessThanOrEqual(76);
    }
    for (const m of Object.values(CAST)) for (const [mood, p] of Object.entries(m.portraits)) {
      expect(p.rows.length, mood).toBeLessThanOrEqual(9);
      expect(Math.max(...p.rows.map((r) => r.length)), mood).toBeLessThanOrEqual(16);
    }
  });

  /** Play to the end, picking with `pick`. */
  const playThrough = (pick: (labels: string[], r: StoryRunner) => number) => {
    const r = new StoryRunner(STORY);
    const seen = new Set<string>();
    for (let i = 0; i < 2000 && !r.ended; i++) {
      seen.add(r.position.split(':')[0]!);
      if (r.beat.kind === 'choice') r.choose(r.beat.options[pick(r.beat.options.map((o) => o.label), r)]!.index);
      else r.next();
    }
    return { r, seen };
  };

  it('scores 8 of 8 when every claim is sorted right, and visits every knot', () => {
    const answers = ['LIE', 'BULLSHIT', 'HONEST', 'LIE', 'BULLSHIT', 'BULLSHIT', 'HONEST', 'BULLSHIT'];
    let k = 0;
    const { r, seen } = playThrough((labels) => (labels[0] === 'LIE' ? labels.indexOf(answers[k++]!) : 0));
    expect(r.ended).toBe(true);
    expect(r.vars.score).toBe(8);
    expect([...STORY.knots.keys()].filter((n) => !seen.has(n))).toEqual([]);
    expect(r.log.some((l) => l.text.includes('fine copy chief'))).toBe(true);
  });

  it('reaches the end on any path', () => {
    for (let seed = 1; seed <= 40; seed++) {
      let s = seed;
      const { r } = playThrough((labels) => {
        s = (s * 1103515245 + 12345) % 2147483648;
        return s % labels.length;
      });
      expect(r.ended).toBe(true);
      expect(r.vars.score ?? 0).toBeLessThanOrEqual(8);
    }
  });

  it('credits Frankfurt and the sources in the game', () => {
    const { r } = playThrough(() => 0);
    const all = r.log.map((l) => l.text).join(' ');
    expect(all).toContain('Harry G. Frankfurt, On Bullshit');
    expect(all).toContain('Max Black');
    expect(all).toContain('Longfellow');
  });

  it('plays in the sketch: Enter steps through the opening and a number key picks a choice', () => {
    let r!: StoryRunner;
    const { g, loop } = headless({ cols: 80, rows: 45 }, makeCompass({ onRunner: (x) => (r = x) }));
    const press = (code: string) => {
      g.input.keyDown(code);
      loop.step(1);
      g.input.keyUp(code);
      loop.step(1);
    };
    loop.step(1);
    for (let i = 0; i < 40 && r.beat.kind !== 'choice'; i++) {
      press('Enter');
      press('Enter');
    }
    expect(r.beat.kind).toBe('choice');
    press('Digit2');
    expect(r.vars.asked_intent).toBe(1);
    expect(g.buffer.toText()).toContain('Ernestine Proof');
  });
});
