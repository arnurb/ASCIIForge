# Natyalipi

Play it at **<https://natyalipi.com>**.

A 3D ASCII game engine for desktop browsers, written in TypeScript. Every renderer draws into one grid of character cells (glyph, foreground, background, depth); a backend turns that grid into pixels.

Status: **Phase 1 (Atari-style 2D games)**. Games so far: ShutterByte (a photography game in generative ASCII worlds, from alpine lakes to a dreamscape, a macro garden and an esports final: move the camera in 3D, frame, focus and expose shots scored on photographic measures, learn the camera in a tutorial, a taste test that learns your eye, and a reviewed shared gallery), Turnstone (a 3D perspective puzzle where you turn a block world a quarter at a time so far ledges line up, with domino and seesaw machines that only move while you face their plane), Typecast (an online starship card duel for two captains with a join code, that prints the battle as a dot-matrix captain's log), Ringward (a radial tower defense where you fly a paddle around a core), Unspell (a rule-writing puzzle where the world is spelled in letters), Wickrun (a side-scrolling platformer), Runestead (a small real-time strategy game), Pong, Bricksmith (brick breaker), Glyph Raid (fixed shooter), Driftchord (a particle-flow music puzzle) and Liar's Compass (a comic-panel visual novel about Frankfurt's On Bullshit), all drawn with plain characters, plus Orbkeep, a first-person raycaster prototype that opens Phase 2 (pseudo-3D). See the design doc and roadmap for the full plan.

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

## Architecture

Natyalipi is layered the way most engines are described (runtime layers from the platform up to the game): each folder in `src/` is one module, and a module may only import from modules in lower layers. The [engine docs](docs/README.md) (also on the site as [engine docs](https://arnurb.github.io/natyalipi/examples/docs.html)) cover each layer and module, the frame pipeline, the main APIs and the rules for adding a module.

![Natyalipi runtime architecture: browser, platform, core systems, resources, low-level subsystems, gameplay foundations, genre kits, application and tools, games](docs/architecture.svg)

| Layer | Path | What |
| --- | --- | --- |
| 0 platform | `src/platform/` | Every browser API in one place: frame clock (`requestFrame`, `now`), keyboard and pointer listeners, Web Audio context and gesture unlock, `localStorage`, canvas mounting and device pixel ratio. Exported as `platform` |
| 1 core | `src/core/` | `FixedStepLoop` (fixed-step simulation, variable-rate render), `Color` (`rgb`, `hsl`, `named`), seeded `Random`, `clamp` and `angleDelta` |
| 2 assets | `src/assets/` | Brightness-to-glyph `ramps`; `Library`: named JSON documents (maps, sprites, saves) in localStorage, in memory headless |
| 3 render | `src/render/` | `CellBuffer`, the cell grid every renderer draws into (typed arrays for glyph, fg, bg, depth); half-block pixels (`g.pixel`); the 3x5 font and ASCII-art banners (`g.banner`); the `Renderer` interface with the `Canvas2DRenderer` (dirty-cell redraw, cells snapped to device pixels, overflowing glyphs clipped to their cell) and `TextRenderer` (headless) backends |
| 3 input | `src/input/` | Action-based keyboard `Input`; Mouse and touch in cell coordinates (`g.pointer`): position, left and right button edges, drag start, wheel |
| 3 audio | `src/audio/` | Chiptune tones via Web Audio (`g.beep`, `g.jingle` for note runs), with flat, pluck and pad envelopes; Layered music (`g.music`): text patterns per stem, look-ahead scheduling on the audio clock, per-stem levels that fade with play, `pulse()` for visuals on the beat |
| 3 physics | `src/physics/` | Box overlap, swept collision (no tunnelling), `sweepAll` for the first hit among many boxes; `GridMap` tile maps with DDA `castRay`, `lineOfSight`, sliding `moveCircle` |
| 3 net | `src/net/` | Two-player networking: readable join codes; signaling hubs (`MemoryHub` for tests, `LocalHub` between tabs, `SupabaseHub` on Supabase Realtime broadcast over a raw WebSocket); `NetSession` (host seats one guest by code, reliable ordered messages with resend and acks, presence and reconnect, upgrade to a WebRTC data channel with the hub as relay); `SharedLog`, a host-ordered action log for turn-based and lockstep games that resyncs after a reload |
| 3 print | `src/print/` | Dot-matrix printouts: `paginate` for 80-column fanfold pages, `toPlainText` and `toEscP` (bytes for a real Epson-compatible printer), a 5x7 `DotFont`, and `drawFanfold` / `renderFanfold`, which strike text as ink dots on green-bar paper with tractor holes and perforations |
| 4 scene | `src/scene/` | Object management: `World` (ids, tags, systems, deferred removal, `pick` for hit-testing) and `ObjectPool` |
| 4 particles | `src/particles/` | Particle system: struct-of-arrays `ParticlePool`, `Emitter`, fields (`DirectionalField`, `PointForce`, `Vortex`, `Cruise`, `Drag`, `UniformForce`, `Bounds`, `Recolor`, `Sink`, `Zone`), and `ParticleRenderer`, which draws thousands of particles as density and flow-direction glyphs; `Debris`: bursts of flying, fading characters for explosions and broken bricks |
| 4 ui | `src/ui/` | Interface chrome from characters: `drawFrame` (ascii, single, double, round, heavy boxes), `drawBar`, `wrapText`, `drawCentered`, `dimBuffer` for backdrops, a shared `Theme`. Retained widgets driven by keyboard and mouse: `Menu` (arrows/Enter, hover/click, hotkeys, disabled items, hints), `Button` and `TextField` (typed text via `input.typed`). `ScreenStack`: title, game, pause and dialog screens with push/pop/replace, overlays that draw over a frozen screen, and a dissolve wipe between screens. `PauseMenu`, the shared pause menu, with a Credits screen (`Credits`, `CreditsPanel`, `formatCredits`) |
| 4 nav | `src/nav/` | BFS `flowField` / `findPath` over a `GridMap`, and `findPathNear` to reach the closest side of a building or tree |
| 4 gameplay | `src/gameplay/` | `Inventory`: counted items with caps, `canAfford` / `spend` / `missing` / `refund` on cost objects, change listeners. `HintLadder`: progressive puzzle hints that notice when a player is stuck. `LevelProgress`: solved levels saved between visits |
| 4 voxel | `src/voxel/` | Voxel worlds seen from four sides: `VoxelGrid`, `QuarterView` (quarter-turn views, world to screen and back), `project` (collapse along the view so far blocks join near ones), `mergeCells` / `colliders` (static RigidWorld boxes for that view), and a 3D cell rasterizer: `Camera3D`, `drawVoxels`, `fillQuad`, `drawBox` with glyph textures mapped across faces, per-face light and depth fog |
| 5 kits | `src/kits/platformer/` | Platformer kit: `TileMap` (solid, one-way, hazard and ramp tiles from text rows, plus markers), kinematic `moveBody` (axis-separated, no tunnelling, ramps, step-up, floor snapping), `PlatformerController` (acceleration, variable jump, coyote time, jump buffering, drop-through), `FollowCamera` (dead zone, look-ahead, landing-based vertical framing, level clamping) and `drawTileMap`, `MovingPlatform` (riders carried), `Patroller`, `stomp`, `collect`, `Checkpoints` |
| 5 kits | `src/kits/raycast/` | `Raycaster`: glyph-shaded textured walls, fading floor and ceiling, ASCII-art billboard sprites with sizes for distance |
| 5 kits | `src/kits/story/` | Story kit: `parseStory` (knots, dialogue with moods, narration, `@page`/`@panel`/`@cue`, choices with variable ops, `[conditions]`), `StoryRunner` (choices, variables, rewind, backlog), `StoryView` (comic panel layouts row/grid/wide, paper captions, ASCII portraits, typewriter dialogue box, choice menu) |
| 6 app | `src/app/` | p5.js-style `sketch()` API and `headless()` for tests |
| 6 tools | `src/tools/` | Tool building blocks: `GlyphGrid` (a character + color grid document) with `lineCells`, `rectCells`, `floodFill`; `History` (undo/redo) |
| games | `examples/sketches/` | Games and demos: ShutterByte (photography game, in its own folder: the lens renderer with a 3D camera, eight generative scenes plus a practice field, tutorial lessons, scoring metrics, album, taste test, share print), Turnstone (3D perspective puzzle, in its own folder: rules with quarter turns, plane-locked machine parts, plates, bridges and gates; levels with proven solution scripts; 3D drawing), Typecast (online starship card duel, in its own folder: rules, practice bot, online wiring, recap and souvenir print view), Liar's Compass (visual novel on the story kit: script, ASCII art and portraits), Ringward (radial tower defense, in its own folder: rules with foes, paddle deflection, foe-on-foe smashes, towers and waves, a CPU pilot, drawing), Unspell (rule-writing puzzle, in its own folder: word and sentence rules, mirror and flip pads, a push-based solver, levels with proven solutions, drawing), Wickrun (platformer, in its own folder: levels, rules, look-ahead autoplayer, drawing), Runestead (RTS, in its own folder: data tables, rules, autoplayer, drawing, screens), Driftchord, Orbkeep, Bricksmith, Glyph Raid, Pong, lit cube, plasma, starfield, glyph rain |
| tools | `examples/editor/` | The editor (`examples/editor.html`): map editor for Runestead, Orbkeep, Wickrun and Unspell levels (big maps scroll) with checks and play test, and a glyph sprite painter that can save Runestead building art |
| tests | `tests/` | Unit tests per module and game, golden frames per demo in `tests/__golden__/`, and `architecture.test.ts`, which fails if a module imports from a higher layer or touches the browser outside `platform` |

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

## Community games

Players can submit their own games: a folder in `community/<id>/` with a
`manifest.json` and a `game.ts` that exports `defineGame(setup)`. The
maintainer reviews each pull request, and merged games appear in the
[community gallery](https://natyalipi.com/examples/community.html),
where they run in a sandboxed, network-less iframe. Start from
`community/letterfall/` and read [community/README.md](community/README.md).

## Reinforcement learning (optional)

`rl/` is a separate, optional Python package, `natyalipi-rl`, that exposes games as
Gymnasium environments (`Natyalipi/Volley-v0`, `Natyalipi/Bricksmith-v0`) for training
test players with any Farama-compatible RL library. The engine never imports it and the
site never ships it. See [rl/README.md](rl/README.md) and the PPO baselines in
[rl/benchmarks/REPORT.md](rl/benchmarks/REPORT.md).

## Golden-frame tests

Each demo runs headlessly with a fixed seed for 120 steps, and its cell grid is compared with `tests/__golden__/<demo>.txt`. After an intended visual change, update them with `npx vitest run -u` and review the text diff.

## Deploys

Every push to `main` runs CI and deploys the playground to GitHub Pages (enable Pages with source "GitHub Actions" in the repository settings). The site is served at the root of the custom domain <https://natyalipi.com>: `public/CNAME` names the domain and the workflow builds with `BASE_PATH=/`. A fork without a domain should delete `public/CNAME` and set `BASE_PATH` to `/<repo>/`.

Visits (GoatCounter), likes and play events (Supabase) and the admin page at `examples/admin.html` are optional and off until configured: see [docs/ANALYTICS.md](docs/ANALYTICS.md) for the account steps.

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
