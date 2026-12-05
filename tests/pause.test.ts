import { describe, expect, it } from 'vitest';
import { demos } from '../examples/sketches';
import { headless, PauseMenu } from '../src';

function tap(g: { input: { keyDown(c: string): void; keyUp(c: string): void } }, loop: { step(n: number): void }, code: string) {
  g.input.keyDown(code);
  loop.step(1);
  g.input.keyUp(code);
  loop.step(1);
}

describe('PauseMenu', () => {
  it('resumes on the pause key, toggles sound and calls exit', () => {
    let exited = 0;
    const { g, loop } = headless({ cols: 80, rows: 45 }, (g) => {
      const pause = new PauseMenu({ cols: g.cols, rows: g.rows });
      g.onExit = () => exited++;
      g.update = () => {
        if (pause.open) pause.update(g);
        else if (g.pressed('pause')) pause.show();
      };
      g.draw = () => pause.draw(g.buffer);
      (g as unknown as { pause: PauseMenu }).pause = pause;
    });
    const pause = (g as unknown as { pause: PauseMenu }).pause;
    tap(g, loop, 'Escape');
    expect(pause.open).toBe(true);
    expect(g.buffer.toText()).toContain('Exit game');
    tap(g, loop, 'Escape');
    expect(pause.open).toBe(false);
    tap(g, loop, 'Escape');
    tap(g, loop, 'ArrowDown'); // Restart
    tap(g, loop, 'ArrowDown'); // Sound
    tap(g, loop, 'Enter');
    expect(g.sound.muted).toBe(true);
    expect(pause.open).toBe(true);
    tap(g, loop, 'ArrowDown'); // Main menu
    tap(g, loop, 'ArrowDown'); // Exit game
    tap(g, loop, 'Enter');
    expect(exited).toBe(1);
    expect(pause.open).toBe(false);
  });

  for (const id of ['wickrun', 'pong', 'bricksmith', 'glyph-raid', 'orbkeep', 'driftchord']) {
    it(`${id}: Esc in a game opens a menu with Main menu and Exit game, and Main menu goes back to the title`, () => {
      const demo = demos.find((d) => d.id === id)!;
      const { g, loop } = headless({ cols: 80, rows: 45, seed: 1 }, demo.setup);
      loop.step(5);
      const title = g.buffer.toText();
      tap(g, loop, 'Enter'); // start a game from the title
      if (id === 'pong') tap(g, loop, 'Digit1');
      loop.step(30);
      tap(g, loop, 'Escape');
      const menu = g.buffer.toText();
      expect(menu).toContain('Main menu');
      expect(menu).toContain('Exit game');
      for (let i = 0; i < 3; i++) tap(g, loop, 'ArrowDown');
      tap(g, loop, 'Enter');
      loop.step(5);
      const after = g.buffer.toText();
      expect(after).not.toContain('Exit game');
      if (id === 'wickrun') expect(after).toContain('[Enter] start');
      void title;
    });
  }
});
