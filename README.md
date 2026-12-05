# ASCIIForge

A 3D ASCII game engine for desktop browsers, written in TypeScript. Every renderer draws into one grid of character cells (glyph, foreground, background, depth); a backend turns that grid into pixels.

Status: **Phase 1 (Atari-style 2D games)**. Games so far: Ringward (a radial tower defense where you fly a paddle around a core), Unspell (a rule-writing puzzle where the world is spelled in letters), Wickrun (a side-scrolling platformer), Runestead (a small real-time strategy game), Pong, Bricksmith (brick breaker), Glyph Raid (fixed shooter) and Driftchord (a particle-flow music puzzle), all drawn with plain characters, plus Orbkeep, a first-person raycaster prototype that opens Phase 2 (pseudo-3D). See the design doc and roadmap for the full plan.

## Quick start

```sh
npm install
npm run dev      # http://localhost:5173 with hot reload
npm test         # unit + golden-frame tests
npm run build    # static site in dist/
```

## A sketch

```ts
import { sketch } from './src';

sketch({ cols: 80, rows: 40 }, (g) => {
  let x = 0;
  g.update = (dt) => { x = (x + 20 * dt) % g.cols; };
  g.draw = () => {
    g.clear();
    g.char(x, 20, '@', g.color('yellow'));
  };
});
```

## Layout

| Path | What |
| --- | --- |
| `src/core/cell-buffer.ts` | The cell grid: typed arrays for glyph, fg, bg, depth |
| `src/core/loop.ts` | Fixed-step simulation, variable-rate render |
| `src/core/input.ts` | Action-based keyboard input |
| `src/core/pointer.ts` | Mouse and touch in cell coordinates (`g.pointer`): position, left and right button edges, drag start, wheel |
| `src/core/world.ts` | Object management: `World` (ids, tags, systems, deferred removal, `pick` for hit-testing) and `ObjectPool` |
| `src/core/ramp.ts` | Brightness-to-glyph ramps |
| `src/core/pixels.ts` | Half-block pixels: two square pixels per cell (`g.pixel`, `g.pixelRect`) |
| `src/core/pixel-font.ts` | 3x5 font: half-block pixels (`g.bigText`) or ASCII-art banners in cells (`g.banner`) |
| `src/core/collide.ts` | Box overlap, swept collision (no tunnelling), `sweepAll` for the first hit among many boxes |
| `src/core/debris.ts` | `Debris`: bursts of flying, fading characters for explosions and broken bricks |
| `src/platformer/` | Platformer kit: `TileMap` (solid, one-way, hazard and ramp tiles from text rows, plus markers), kinematic `moveBody` (axis-separated, no tunnelling, ramps, step-up, floor snapping), `PlatformerController` (acceleration, variable jump, coyote time, jump buffering, drop-through), `FollowCamera` (dead zone, look-ahead, landing-based vertical framing, level clamping) and `drawTileMap`, `MovingPlatform` (riders carried), `Patroller`, `stomp`, `collect`, `Checkpoints` |
| `src/raycast/grid-map.ts` | Tile maps: DDA `castRay`, `lineOfSight`, sliding `moveCircle`, BFS `flowField` / `findPath`, and `findPathNear` to reach the closest side of a building or tree |
| `src/raycast/raycaster.ts` | `Raycaster`: glyph-shaded textured walls, fading floor and ceiling, ASCII-art billboard sprites with sizes for distance |
| `src/audio/beeper.ts` | Chiptune tones via Web Audio (`g.beep`, `g.jingle` for note runs), with flat, pluck and pad envelopes |
| `src/audio/music.ts` | Layered music (`g.music`): text patterns per stem, look-ahead scheduling on the audio clock, per-stem levels that fade with play, `pulse()` for visuals on the beat |
| `src/particles/` | Particle system: struct-of-arrays `ParticlePool`, `Emitter`, fields (`DirectionalField`, `PointForce`, `Vortex`, `Cruise`, `Drag`, `UniformForce`, `Bounds`, `Recolor`, `Sink`, `Zone`), and `ParticleRenderer`, which draws thousands of particles as density and flow-direction glyphs |
| `src/core/inventory.ts` | `Inventory`: counted items with caps, `canAfford` / `spend` / `missing` / `refund` on cost objects, change listeners |
| `src/ui/draw.ts` | Interface chrome from characters: `drawFrame` (ascii, single, double, round, heavy boxes), `drawBar`, `wrapText`, `drawCentered`, `dimBuffer` for backdrops, a shared `Theme` |
| `src/ui/widgets.ts` | Retained widgets driven by keyboard and mouse: `Menu` (arrows/Enter, hover/click, hotkeys, disabled items, hints), `Button` and `TextField` (typed text via `input.typed`) |
| `src/ui/screens.ts` | `ScreenStack`: title, game, pause and dialog screens with push/pop/replace, overlays that draw over a frozen screen, and a dissolve wipe between screens |
| `src/edit/` | Tool building blocks: `GlyphGrid` (a character + color grid document) with `lineCells`, `rectCells`, `floodFill`; `History` (undo/redo); `Library` (named JSON documents in localStorage, in memory headless) |
| `examples/editor/` | The editor (`examples/editor.html`): map editor for Runestead, Orbkeep, Wickrun and Unspell levels (big maps scroll) with checks and play test, and a glyph sprite painter that can save Runestead building art |
| `src/render/canvas2d.ts` | Canvas 2D backend with dirty-cell redraw |
| `src/sketch/sketch.ts` | p5.js-style `sketch()` API and `headless()` for tests |
| `examples/sketches/` | Games and demos: Ringward (radial tower defense, in its own folder: rules with foes, paddle deflection, foe-on-foe smashes, towers and waves, a CPU pilot, drawing), Unspell (rule-writing puzzle, in its own folder: word and sentence rules, mirror and flip pads, a push-based solver, levels with proven solutions, drawing), Wickrun (platformer, in its own folder: levels, rules, look-ahead autoplayer, drawing), Runestead (RTS, in its own folder: data tables, rules, autoplayer, drawing, screens), Driftchord, Orbkeep, Bricksmith, Glyph Raid, Pong, lit cube, plasma, starfield, glyph rain |
| `tests/__golden__/` | Golden frames: expected cell grids per demo |

## A platformer in a sketch

```ts
import { FollowCamera, PlatformerController, TileMap, drawTileMap, newBody, sketch } from './src';

const { map, markers } = TileMap.parse([
  '########################################',
  '#......................................#',
  '#.............-----.......^^^..........#',
  '#.P....../####\\........................#',
  '########################################',
]);
const start = markers.find((m) => m.ch === 'P')!;

sketch({ cols: 80, rows: 45 }, (g) => {
  g.input.bind('jump', ['Space', 'ArrowUp']);
  const body = newBody(start.x, start.y - 1, 0.8, 1.8);
  const ctl = new PlatformerController({ jumpHeight: 4 });
  const cam = new FollowCamera(g.cols, g.rows, map.w, map.h);
  g.update = (dt) => {
    ctl.step(body, map, { x: g.input.axis('left', 'right'), jump: g.pressed('jump'), jumpHeld: g.down('jump'), down: g.down('down') }, dt);
    cam.follow(body.x, body.y + body.h, dt, ctl.facing, body.onGround);
  };
  g.draw = () => {
    g.clear();
    drawTileMap(g.buffer, map, cam, { x: 0, y: 0, w: g.cols, h: g.rows }, (buf, x, y, _t, ch) => buf.set(x, y, ch));
    g.char(cam.toScreenX(body.x), cam.toScreenY(body.y), 'o');
    g.char(cam.toScreenX(body.x), cam.toScreenY(body.y) + 1, 'A');
  };
});
```

## Particles and music in a sketch

```ts
import { Cruise, Emitter, ParticleRenderer, ParticleSystem, PointForce, sketch } from './src';

sketch({ cols: 80, rows: 45 }, (g) => {
  const ps = new ParticleSystem(10000);
  ps.addEmitter(new Emitter({ x: 4, y: 45, angle: 0, rate: 800, speed: 26 }));
  const well = ps.addField(new PointForce(40, 45, 12, 150)); // drag it with g.pointer
  ps.addField(new Cruise(26));
  const view = new ParticleRenderer(g.cols, g.rows, { trail: 0.3 });
  g.music.play({ bpm: 100, stems: [{ name: 'bass', pattern: 'A2 . . A2 . . E2 .', wave: 'triangle', level: 1 }] });
  g.update = (dt) => {
    if (g.pointer.down) [well.x, well.y] = [g.pointer.x, g.pointer.y * 2];
    ps.step(dt);
  };
  g.draw = () => {
    g.clear();
    view.render(g.buffer, ps.pool);
  };
});
```

## Golden-frame tests

Each demo runs headlessly with a fixed seed for 120 steps, and its cell grid is compared with `tests/__golden__/<demo>.txt`. After an intended visual change, update them with `npx vitest run -u` and review the text diff.

## Deploys

Every push to `main` runs CI and deploys the playground to GitHub Pages (enable Pages with source "GitHub Actions" in the repository settings).

## Menus and screens

```ts
import { Menu, ScreenStack, sketch } from './src';

sketch({ cols: 80, rows: 45 }, (g) => {
  const screens = new ScreenStack(g.buffer);
  const menu = new Menu({ x: 0, y: 0, items: [{ label: 'Play', action: 'play' }, { label: 'Quit', action: 'quit' }] }).centerOn(40, 22);
  const play = { update() { if (g.pressed('pause')) screens.push(pause); }, draw() { g.clear(); g.text(2, 2, 'playing'); } };
  const pause = { overlay: true, update() { if (g.pressed('pause')) screens.pop(); }, draw() { g.text(36, 22, 'PAUSED'); } };
  const title = { update() { if (menu.update(g) === 'play') screens.replace(play, undefined, { wipe: 0.4 }); }, draw() { g.clear(); menu.draw(g.buffer); } };
  screens.reset(title);
  g.update = (dt) => screens.update(dt);
  g.draw = () => screens.draw();
});
```

## The editor

`npm run dev`, then open `/examples/editor.html` (or the Editor tile on the landing page).

- **Maps:** paint Runestead or Orbkeep levels with pencil, line, rectangle, filled box, flood fill and eyedropper; right button erases; Z/Y undo and redo. The panel lists what a map still needs (a Hall and a Warcamp, a player start and an orb). T saves and play tests the map in a new tab.
- **Sprites:** pick glyphs and colors and paint art of any size up to 56x30, with previews on black and on grass. U saves the sprite as Runestead building art.
- **Files:** saves go to the browser's localStorage. X exports (maps as `.txt` rows, sprites as `.json`, also copied to the clipboard) and M imports.
- **Games load them:** `examples/play.html?demo=runestead&map=NAME&art=1` and `?demo=orbkeep&map=NAME`.
