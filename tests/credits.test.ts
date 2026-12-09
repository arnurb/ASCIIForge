import { describe, expect, it } from 'vitest';
import { demos } from '../examples/sketches';
import { type Credits, CellBuffer, CreditsPanel, creditedNames, creditsSummary, formatCredits, joinNames, headless, PauseMenu } from '../src';

const CREDITS: Credits = [
  { role: 'Design', names: ['Arnav', 'Claude'] },
  { role: 'Testing', names: ['Claude'] },
  { role: 'Art', names: [] },
  { role: 'Review', names: ['Arnav'] },
];

function tap(g: { input: { keyDown(c: string): void; keyUp(c: string): void } }, loop: { step(n: number): void }, code: string) {
  g.input.keyDown(code);
  loop.step(1);
  g.input.keyUp(code);
  loop.step(1);
}

describe('credits', () => {
  it('formats a role column and leaves out empty roles', () => {
    expect(formatCredits(CREDITS)).toEqual(['Design   Arnav and Claude', 'Testing  Claude', 'Review   Arnav']);
    expect(creditsSummary(CREDITS)).toBe('Design Arnav and Claude · Testing Claude · Review Arnav');
    expect(creditedNames(CREDITS)).toEqual(['Arnav', 'Claude']);
  });

  it('wraps long name lists under the names column', () => {
    const lines = formatCredits([{ role: 'Testing', names: ['Ada', 'Grace', 'Edsger', 'Barbara', 'Donald'] }], 24);
    expect(lines.length).toBeGreaterThan(1);
    for (const l of lines) expect(l.length).toBeLessThanOrEqual(24);
    expect(lines[1]!.startsWith(' '.repeat(9))).toBe(true);
  });

  it('draws a panel with every credited name', () => {
    const buf = new CellBuffer(80, 45);
    new CreditsPanel(CREDITS, { footer: 'Made with Natyalipi' }).draw(buf, 40, 22);
    const text = buf.toText();
    expect(text).toContain('Credits');
    expect(text).toContain('Arnav and Claude');
    expect(text).toContain('Made with Natyalipi');
  });

  it('the pause menu gets a Credits item that opens the panel and goes back', () => {
    const { g, loop } = headless({ cols: 80, rows: 45, credits: CREDITS }, (g) => {
      const pause = new PauseMenu({ credits: g.credits, cols: g.cols, rows: g.rows });
      g.update = () => {
        if (pause.open) pause.update(g);
        else if (g.pressed('pause')) pause.show();
      };
      g.draw = () => {
        g.clear();
        pause.draw(g.buffer);
      };
      (g as unknown as { pause: PauseMenu }).pause = pause;
    });
    const pause = (g as unknown as { pause: PauseMenu }).pause;
    tap(g, loop, 'Escape');
    expect(g.buffer.toText()).toContain('Credits');
    // Resume, Restart, Sound, Credits
    for (let i = 0; i < 3; i++) tap(g, loop, 'ArrowDown');
    tap(g, loop, 'Enter');
    expect(pause.showingCredits).toBe(true);
    // The credits open on the stage: curtains closed over the list, parting within a second.
    expect(g.buffer.toText()).not.toContain('Review   Arnav');
    loop.step(60);
    expect(g.buffer.toText()).toContain('Review   Arnav');
    expect(g.buffer.toText()).toContain('-*-');
    tap(g, loop, 'Escape');
    expect(pause.showingCredits).toBe(false);
    expect(pause.open).toBe(true);
    expect(g.buffer.toText()).toContain('Exit game');
  });

  it('a pause menu without credits has no Credits item', () => {
    const pause = new PauseMenu({ cols: 80, rows: 45 });
    expect(pause.menu.items.map((i) => i.label)).not.toContain('Credits');
  });

  it('every game and demo is credited simply to Arnav and Claude', () => {
    for (const d of demos) expect(creditsSummary(d.credits.slice(0, 1)), d.id).toBe('Made by Arnav and Claude');
  });

  it('joins names the way people write them', () => {
    expect(joinNames(['Arnav'])).toBe('Arnav');
    expect(joinNames(['Arnav', 'Claude'])).toBe('Arnav and Claude');
    expect(joinNames(['Ann', 'Bo', 'Cy'])).toBe('Ann, Bo and Cy');
  });

  /** Keys that get from each game's title into play. Small visual demos have no pause menu: their credits are on the page. */
  const START: Record<string, string[]> = { pong: ['Enter', 'Digit1'], turnstone: ['Enter', 'Enter'], afterglyph: ['Enter', 'Enter'], unspell: ['Enter', 'Enter'], typecast: ['KeyP'], shutterbyte: ['Enter', 'Enter', 'Enter'] };
  const NO_PAUSE = new Set(['cube', 'plasma', 'starfield', 'rain']);

  for (const d of demos.filter((d) => !NO_PAUSE.has(d.id))) {
    it(`${d.id}: its pause menu shows its credits`, () => {
      const { g, loop } = headless({ cols: d.screen?.cols ?? 80, rows: d.screen?.rows ?? 45, seed: 1, credits: d.credits }, d.setup);
      loop.step(5);
      for (const k of START[d.id] ?? ['Enter']) tap(g, loop, k);
      loop.step(60);
      tap(g, loop, 'Escape');
      loop.step(2);
      const menu = g.buffer.toText();
      expect(menu, `${d.id} pause menu has Credits`).toContain('Credits');
    });
  }
});
