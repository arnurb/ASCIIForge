// Letterfall: the community starter kit game. Copy this folder to
// community/<your-game-id>/, change manifest.json, and make it yours.
//
// Rules for community games (checked by tests/community.test.ts):
// - import the engine only as 'asciiforge', and other files only from this folder;
// - no network, storage, eval, popups or reaching outside the game's frame.
// The game runs in a sandboxed frame, so those would not work anyway.
import { PauseMenu, defineGame } from 'asciiforge';

const WORDS = ['FORGE', 'GLYPH', 'ASCII', 'PIXEL', 'SPARK', 'EMBER', 'ANVIL', 'QUEST'];
const ABC = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

interface Drop {
  x: number;
  y: number;
  ch: string;
  speed: number;
}

export default defineGame((g) => {
  const pause = new PauseMenu({ cols: g.cols, rows: g.rows, titleLabel: 'New word', credits: g.credits });
  const basketY = g.rows - 3;
  let basket = g.cols / 2;
  let drops: Drop[] = [];
  let word = '';
  let got = 0;
  let lives = 3;
  let score = 0;
  let spawn = 0;
  let flash = 0;

  const newWord = () => {
    word = WORDS[g.random.int(0, WORDS.length - 1)]!;
    got = 0;
    drops = [];
  };
  const restart = () => {
    lives = 3;
    score = 0;
    newWord();
  };
  restart();

  g.update = (dt) => {
    if (pause.open) {
      const a = pause.update(g);
      if (a === 'restart') restart();
      if (a === 'title') newWord();
      return;
    }
    if (g.pressed('pause')) return pause.show();
    if (lives <= 0) {
      if (g.pressed('fire')) restart();
      return;
    }
    basket = Math.max(3, Math.min(g.cols - 4, basket + g.input.axis('left', 'right') * 40 * dt));
    spawn -= dt;
    if (spawn <= 0) {
      spawn = g.random.range(0.25, 0.6);
      // Half the drops are the letter you need, so a round never stalls.
      const ch = g.random.next() < 0.5 ? word[got]! : ABC[g.random.int(0, 25)]!;
      drops.push({ x: g.random.int(2, g.cols - 3), y: 3, ch, speed: g.random.range(8, 14 + score) });
    }
    flash = Math.max(0, flash - dt);
    for (const d of drops) d.y += d.speed * dt;
    for (const d of drops) {
      if (Math.floor(d.y) === basketY && Math.abs(d.x - basket) <= 3) {
        d.y = g.rows + 1;
        if (d.ch === word[got]) {
          got++;
          g.beep({ freq: 440 + got * 110, duration: 0.05 });
          if (got === word.length) {
            score++;
            g.jingle([523, 659, 784, 1047], { step: 0.07 });
            newWord();
          }
        } else {
          lives--;
          flash = 0.3;
          g.beep({ freq: 110, duration: 0.15 });
        }
      }
    }
    drops = drops.filter((d) => d.y < g.rows);
  };

  g.draw = () => {
    g.clear(' ', g.color('white'), flash > 0 ? g.rgb(60, 0, 0) : g.rgb(0, 0, 0));
    g.text(2, 1, 'spell', g.rgb(110, 120, 130));
    [...word].forEach((c, i) => g.char(8 + i * 2, 1, c, i < got ? g.color('#7ee787') : i === got ? g.color('yellow') : g.rgb(90, 90, 90)));
    const hud = `words ${score}   basket ${'#'.repeat(lives)}${'.'.repeat(3 - lives)}`;
    g.text(g.cols - hud.length - 2, 1, hud, g.rgb(150, 160, 170));
    g.line(0, 2, g.cols - 1, 2, '-', g.rgb(40, 46, 54));
    for (const d of drops) g.char(d.x, Math.floor(d.y), d.ch, d.ch === word[got] ? g.color('yellow') : g.rgb(170, 180, 190));
    const b = Math.round(basket);
    g.text(b - 3, basketY, '\\_____/', g.color('#7ee787'));
    g.line(0, g.rows - 1, g.cols - 1, g.rows - 1, '=', g.rgb(40, 46, 54));
    if (lives <= 0) {
      g.text(g.cols / 2 - 7, g.rows / 2, 'basket broken', g.color('red'));
      g.text(g.cols / 2 - 10, g.rows / 2 + 2, 'space to play again', g.rgb(150, 160, 170));
    }
    if (pause.open) pause.draw(g.buffer);
  };
});
