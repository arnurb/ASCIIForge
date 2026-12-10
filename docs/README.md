# Natyalipi engine docs

Natyalipi is a game engine for desktop browsers, written in TypeScript, in
which everything on screen is a character. Games, menus, particles and even a
first-person raycaster all draw into one grid of character cells (glyph,
foreground color, background color, depth). A render backend turns that grid
into pixels, or into text when the engine runs headless in tests.

These docs describe how the engine is put together: its layers, what each
module does, the main APIs, and the rules that keep the structure clean.

## Contents

- [Architecture](#architecture)
- [One frame](#one-frame)
- [Modules](#modules)
- [Writing a game](#writing-a-game)
- [Testing](#testing)
- [Rules and adding a module](#rules-and-adding-a-module)

## Architecture

The engine is organised the way game engines are usually drawn in engine books
and tutorials: a stack of runtime layers, from the host platform at the bottom
to the games at the top. Each layer is built only on the layers below it, so
lower layers never know about higher ones. Every folder in `src/` is one
module, and every module belongs to exactly one layer.

![Natyalipi runtime architecture](architecture.svg)

The same stack as text:

```
+----------------------------------------------------------------------------+
|  GAMES & TOOLS   Turnstone  Ringward  Afterglyph  Unspell  Wickrun  ...     |
|                  Editor (examples/editor)   Landing page (examples/landing) |
+============================================================================+
| 6 APPLICATION    app: Sketch API, sketch(), headless()  |  tools: GlyphGrid, |
|                                                          |  History          |
+----------------------------------------------------------------------------+
| 5 GENRE KITS     kits/platformer                |  kits/raycast              |
+----------------------------------------------------------------------------+
| 4 GAMEPLAY    scene |particles|ui     |nav  |gameplay|light   |physdraw|voxel|
|   FOUNDATIONS World,|fields,  |widgets|flow |Inven-  |LightMap|view,   |3D,  |
|               pools |Debris   |pause  |paths|tory    |shadows |bodies  |views|
|               brand: the Natyalipi logo and "Made with Natyalipi" intro      |
+----------------------------------------------------------------------------+
| 3 LOW-LEVEL      render             | input       | audio      | physics     |
|   SUBSYSTEMS     CellBuffer, text,  | actions,    | Beeper,    | joints,     |
|                  Canvas2D / Text    | pointer     | Music      | Verlet, rays|
+----------------------------------------------------------------------------+
| 2 RESOURCES      assets: Library (maps, sprites, saves), glyph ramps         |
+----------------------------------------------------------------------------+
| 1 CORE SYSTEMS   core: FixedStepLoop, math, color, Random                    |
+----------------------------------------------------------------------------+
| 0 PLATFORM       platform: frames, keyboard, pointer, audio, storage, canvas |
+============================================================================+
|  BROWSER         Canvas 2D, DOM events, Web Audio, Web Storage, rAF          |
+----------------------------------------------------------------------------+
```

| Layer | Name | Modules | Why it is a layer |
| --- | --- | --- | --- |
| 0 | Platform | `platform` | The only code that touches the browser. Porting the engine to another host means rewriting this folder and nothing else. |
| 1 | Core systems | `core` | Plain building blocks with no dependencies: the game loop, math, color and random numbers. |
| 2 | Resources | `assets` | Data the engine loads and saves: documents (maps, sprites, saves) and glyph ramps. |
| 3 | Low-level subsystems | `render`, `input`, `audio`, `physics`, `net`, `print` | One subsystem per kind of hardware or simulation: pixels, keys and mouse, sound, collision and dynamics, the network, and paper. |
| 4 | Gameplay foundations | `scene`, `particles`, `ui`, `nav`, `gameplay`, `light`, `physdraw`, `voxel`, `brand` | Genre-neutral machinery most games need: entities, effects, menus, pathfinding, inventories, lighting, drawing physics, voxel worlds in 3D, and the engine's own logo and intro. |
| 5 | Genre kits | `kits/platformer`, `kits/raycast` | Complete ways to make one kind of game, assembled from the layers below. |
| 6 | Application | `app`, `tools` | The API a game is written against, and building blocks for editors. |
| | Games and tools | `examples/` | Games, demos, the editor and the landing page. They use only the public API in `src/index.ts`. |

## One frame

```
 platform frames ──> FixedStepLoop.tick(time)
                       │
                       ├─ while time is owed: update(1/60)     (fixed step)
                       │     input + pointer edges ──> game update
                       │     scene / physics / particles / audio
                       │
                       └─ render(alpha)                        (once per frame)
                             game draw ──> CellBuffer (glyph, fg, bg, depth)
                                              │
                               Renderer backend presents changed cells
                               Canvas2DRenderer (browser) | TextRenderer (headless)
```

- **Fixed step.** Simulation always advances in steps of exactly 1/60 s, so
  games behave the same on every machine and in tests. If the page stalls, the
  loop runs at most five steps in one frame and drops the rest, so it never
  spirals.
- **One buffer.** Everything that draws (UI, particles, the raycaster, games)
  writes into one `CellBuffer`. Backends only present it, so a new backend
  (WebGL, DOM, a terminal) needs no change to game code.
- **Dirty cells.** The Canvas 2D backend compares the buffer with the last
  frame and redraws only the cells that changed. Cells are laid out in whole
  device pixels, and a glyph whose ink would reach outside its cell is clipped
  to it, so a partial redraw is pixel-identical to a full one.

## Modules

Every module has an `index.ts` that lists its public API, and `src/index.ts`
re-exports them all (`platform` as a namespace: `platform.now()`).

### platform (layer 0)

Every browser API the engine uses, behind small functions. The rest of the
engine is plain TypeScript that also runs in Node.

| API | What |
| --- | --- |
| `now()`, `requestFrame(cb)`, `cancelFrame(id)`, `hasFrames()` | Frame clock; no frames outside a browser |
| `listenKeys(target, sink, claims)` | Keyboard events into a `KeySink` (Input implements it) |
| `listenPointer(element, cols, rows, sink)` | Mouse, pen and touch mapped to cell coordinates |
| `createAudioContext()`, `onUserGesture(target, fn)` | Web Audio, unlocked on the first key or click |
| `defaultStore()`, `MemoryStore` | localStorage where allowed, memory elsewhere |
| `createCanvas(parent)`, `createOffscreenCanvas(w, h)`, `pixelRatio()` | Canvas mounting, hidden canvases for images, and device pixel ratio |
| `openSocket(url)`, `openBroadcast(name)`, `createPeer(config)` | WebSocket, BroadcastChannel and WebRTC; undefined where missing |
| `canvasToBlob(canvas)`, `downloadBlob(blob, name)`, `shareFile(blob, name, text)` | Save a picture, or open the system share sheet with it (falls back to a download) |

### core (layer 1)

| API | What |
| --- | --- |
| `FixedStepLoop` | `tick(timeMs)` from frames, `step(n)` in tests, `start()`, `stop()`, `stats` |
| `rgb`, `hsl`, `hex`, `named`, `shade`, `alpha` | Colors are packed 32-bit RGBA numbers |
| `Random` | Seeded: `next()`, `range(a, b)`, `int(a, b)`, `pick(list)` |
| `clamp`, `angleDelta` | Small math helpers |
| `dsin`, `dcos`, `datan`, `datan2`, `dhypot` | Deterministic trig: bit-identical in every browser and in Node (Math.sin and friends can differ by an ulp between engines). Use them in game rules that must replay exactly, such as agent replays or lockstep networking |
| `hash3`, `noise1`, `noise2`, `fbm1`, `fbm2`, `ridge1` | Deterministic hash and value noise for generative art: same seed, same landscape on every machine. `ridge1` gives sharp mountain crests |

### assets (layer 2)

| API | What |
| --- | --- |
| `Library` | Named JSON documents by kind: `save(kind, name, doc)`, `load`, `list`, `remove`. The editor saves maps here and games load them with `?map=NAME`. |
| `Ramp`, `ramps` | Brightness-to-glyph ramps, such as ` .:-=+*#%@`, used for shading |

### render (layer 3)

| API | What |
| --- | --- |
| `CellBuffer` | Typed arrays for glyph, fg, bg and depth: `set`, `text`, `rect`, `line`, `setDepth` (depth-tested), `toText()`, `hash()` |
| `banner`, `bannerWidth` | ASCII-art titles from a 3x5 font, inked with `#` or the letter itself |
| `setPixel`, `fillPixels`, `pixelText` | Half-block pixels: two square pixels per cell |
| `Renderer` | Backend interface: `present()`, `invalidate()`, `lastDirtyCount` |
| `Canvas2DRenderer` | Browser backend with dirty-cell redraw |
| `TextRenderer` | Headless backend; `text` is the last frame as plain text |
| `bufferToSvg(buf, { cell, background, radius })` | A frame as an SVG of real text glyphs, for icons and print (the favicon is one) |
| `renderImage(buf, { fontSize })` | Draw a buffer once onto an offscreen canvas, to save or share as a PNG (browser only) |
| `takeSnapshot(buf, x, y, w, h)`, `drawSnapshot(buf, snap, x, y)`, `isSnapshot` | A region as compact text: glyphs plus 15-bit colors, run-length coded (`encodeColors`, `decodeColors`). A 160 x 54 picture is a few kB, so pictures can live in localStorage or a database as plain text |

### input (layer 3)

| API | What |
| --- | --- |
| `Input` | Action mapping: `bind('jump', ['Space'])`, then `down`, `pressed`, `released` (edges last one step), `axis('left', 'right')`, `typed` text |
| `Pointer` | Mouse in cell coordinates (floats): `x`, `y`, `pressed`, `released`, `rightPressed`, `wheel`, `dragDistance` |

### audio (layer 3)

| API | What |
| --- | --- |
| `Beeper` | Chiptune tones: `tone({ freq, to, duration, wave, envelope })`, `jingle(freqs)`; square, triangle, sawtooth, sine and noise |
| `Music` | Layered songs from text patterns per stem, scheduled ahead on the audio clock; `setLevel(stem, level)` fades stems in and out with play, `pulse(stem)` drives visuals on the beat |

### physics (layer 3)

| API | What |
| --- | --- |
| `overlaps`, `sweep`, `sweepAll` | Box overlap and swept moves: the time of first contact and the normal, so fast objects never tunnel |
| `GridMap` | Tile maps from text rows: `parse(rows, walls)`, `solid(x, y)`, `find(ch)` |
| `castRay`, `lineOfSight`, `moveCircle` | DDA ray casts, visibility, and sliding circle movement on a grid |
| `RigidWorld` | 2D rigid bodies: `add({ x, y, shape, density, friction, restitution })`, `join`, `step(dt)`, `pick(x, y)`, `remove`, `contacts`, `iterations`. Boxes and circles rotate, stack, slide and bounce |
| `RigidBody` | `x`, `y`, `angle`, `vx`, `vy`, `w`, `applyImpulse`, `contains`, `toLocal`/`toWorld`, `asleep`; density 0 makes it static |
| `RigidJoint` | `world.join(a, b, x, y)` pins two bodies at a point (a hinge): chains, bridges, pendulums, seesaws. Pin to the world with a static body. Joined bodies do not collide with each other |
| `collideBodies` | Contact points, normal and depth between two bodies (separating axes with edge clipping) |
| `VerletWorld` | Points and sticks: `rope`, `cloth`, `addPoint`, `addStick`, `nearest`, `cut`, a `force` field (wind) and circle `colliders`; sticks past their tear limit break |

Rigid bodies and Verlet points work in any units; the demos use square units
where a column is 1 and a row is 2, so shapes look right on screen.

How the rigid body solver works, per fixed step:

1. **Forces.** Gravity is added to every awake body's velocity.
2. **Contacts.** Pairs whose bounding circles overlap are tested: separating axes and edge clipping for box against box, closest points for circles. Contacts are kept while bodies are within a small margin of touching (speculative contacts), so a resting stack never drops a contact for a step.
3. **Prepare.** Effective masses, a gentle push-out for overlap (Baumgarte), and bounce only on a fresh impact faster than `bounceSpeed`, never inside a resting stack. Last step's impulses are replayed (warm starting), matched by which corner touched which face.
4. **Solve.** `iterations` passes over joints and contacts: friction first, then the normal impulse. A face-to-face contact's two points are solved together as a small 2x2 problem, so neither corner tips the body before the other pushes back. That is what lets tall towers and pyramids stand.
5. **Integrate and sleep.** Bodies that stay slow for `sleepTime` fall asleep. A sleeping body acts as static until something hits it faster than `wakeSpeed`, or a joint partner, an impulse or a removal wakes it.

### net (layer 3)

Networking for two-player games. A host starts a match and gets a short join
code; a second player joins with it. Players meet on a signaling hub, then
talk over a direct WebRTC data channel when one opens, or through the hub
when it does not (strict NATs, no WebRTC). The game sees the same messages
either way.

| API | What |
| --- | --- |
| `makeJoinCode(random)`, `parseJoinCode(typed)`, `formatJoinCode(code)` | 6-character codes without look-alikes (no 0/O, 1/I/L): `K7Q-X2M` |
| `SignalHub`: `MemoryHub`, `LocalHub`, `SupabaseHub` | Rooms where every message reaches the other members. In-process (tests, with `offline` and `drop` to fake trouble), between tabs of one browser, or Supabase Realtime public broadcast channels spoken over a raw WebSocket (no SDK; heartbeats, reconnect with backoff) |
| `NetSession({ hub, game, code, role, name, peerId, meta })` | Hello/welcome handshake that seats one guest (a third gets `full`) and gives a returning `peerId` its seat back; `send(body)` / `onMessage` are reliable and ordered (sequence numbers, acks, resends); `status` (`waiting`, `connected`, `peer-away`, ...) from pings; `transport` is `p2p` or `relay`; `onPeer(peer, fresh)` says when to resync after a reload |
| `SharedLog<A>(session, { validate, entries })` | One ordered action list both players agree on: `submit(action)` commits on the host or proposes from the guest (the host validates); `onCommit` applies it. After a reload the two sides swap logs and catch up. Deterministic rules plus this log is all a turn-based game needs |

### print (layer 3)

Printouts in the style of a 9-pin dot-matrix printer on fanfold paper.

| API | What |
| --- | --- |
| `PrintLine` | A line of text, or `{ text, bold, wide }` (emphasized and double-width modes) |
| `paginate(lines, { cols, pageLines, top, bottom })` | 80 columns by 66 lines (11 inches at 6 lines per inch), margins over the perforations |
| `toPlainText(pages)`, `toEscP(pages)` | A .txt with form feeds, or Epson ESC/P bytes (reset, 6 lpi, draft, bold, wide, form feed) to send raw to a real printer |
| `DotFont` | The built-in 5x7 ASCII font (`FONT_5X7`) on a 7x9 pin grid; `art(ch)` shows a glyph as text |
| `drawFanfold(ctx, pages, font, setup, style)`, `renderFanfold(...)` | Pages struck as ink dots, bold lines struck twice half a dot apart, on green-bar paper with tractor holes and perforations; one canvas per page for printing or one continuous strip for an image |

### scene (layer 4)

| API | What |
| --- | --- |
| `World` | Entities with ids and tags: `add`, `remove` (deferred to the end of the update), `tagged`, `each`, `filter`, `pick` for hit-testing, `addSystem(name, fn)` and `update(dt)` |
| `ObjectPool` | Reuses objects instead of allocating, for bullets and sparks |

### particles (layer 4)

| API | What |
| --- | --- |
| `ParticleSystem` | Struct-of-arrays pool of thousands of particles: `addEmitter`, `addField`, `step(dt)` |
| `Emitter` | Position, angle, spread, speed, rate, life, color |
| Fields | `DirectionalField`, `PointForce`, `Vortex`, `Cruise`, `Drag`, `UniformForce`, `Bounds`, `Recolor`, `Sink`, `Zone` |
| `ParticleRenderer` | Draws particles as density and flow-direction glyphs |
| `Debris` | Bursts of flying, fading characters for explosions and broken bricks |

### ui (layer 4)

| API | What |
| --- | --- |
| `drawFrame`, `drawBar`, `drawWrapped`, `drawCentered`, `dimBuffer` | Interface chrome from characters, in ascii, single, double, round and heavy box styles |
| `Menu`, `Button`, `TextField` | Widgets driven by keyboard and mouse: arrows and Enter, hover and click, hotkeys, disabled items |
| `ScreenStack` | Title, game, pause and dialog screens: `push`, `pop`, `replace`, overlays that draw over a frozen screen, dissolve transitions |
| `PauseMenu` | The shared pause menu every game uses: Resume, Restart, Sound, Credits, Main menu, Exit game. Pass `credits: g.credits` to get the Credits item |
| `Credits`, `CreditLine`, `CreditsPanel` | Who made a game, as roles with names (`{ role: 'Made by', names: ['Arnav', 'Claude'] }`, shown as "Made by Arnav and Claude"; `joinNames` writes the names), and the framed panel the pause menu opens, played on the stage when there is room |
| `drawStage(buf, x, y, w, h, { time })`, `STAGE_MARGIN` | The rangamanch: a proscenium arch around a rectangle whose crimson curtains part over its first second, with a spotlight star and two glyph dancers in the wings. The credits play on it |
| `formatCredits`, `creditsSummary`, `creditedNames` | Credits as aligned text lines, as one short line, or as the list of everyone named |

### nav (layer 4)

| API | What |
| --- | --- |
| `flowField`, `flowFieldFrom`, `downhill` | One breadth-first field that many walkers share to reach a target |
| `findPath`, `findPathNear` | Single paths, or a path to the nearest free side of a building |

### gameplay (layer 4)

| API | What |
| --- | --- |
| `Inventory` | Counted items with caps: `canAfford(cost)`, `spend`, `missing`, `refund`, change listeners |
| `HintLadder` | Progressive puzzle hints: `reveal()` one at a time, `current`, `label` ("hint 2/3"), and `stuck` when time on the level or failures (`tick(dt)`, `fail()`) say it is time to offer the next one |
| `LevelProgress` | Which levels are solved, saved between visits: `mark(i)`, `has(i)`, `firstUnsolved(total)`, `reset()`; never throws when storage is blocked |
| `EloRatings` | Ratings from "this one or that one" picks (an online Bradley-Terry fit): `update(winner, loser)`, `expected(a, b)`, `ranked()`, JSON round trip |
| `PairwiseModel` | A Bradley-Terry model over item features, learned by logistic regression on each pick's feature difference: `update(a, b, aWins)`, `predict`, `utility`, `weights`, `accuracy`. Its weights say what the chooser values |

### light (layer 4)

Colored 2D lighting on the cell grid. Lights add into a `LightMap` (an RGB
float per cell); a game reads brightness to pick glyphs from a ramp and tints
colors by the light that reaches each cell. Distances count a row as two
columns, so light pools look round on screen.

| API | What |
| --- | --- |
| `Light` | `{ x, y, color, radius, intensity, flicker, seed, on }`: a point light in cells |
| `LightMap` | `clear(ambient)`, `add(light, opaque, time)`, `addAll`; read with `level`, `luminance`, `tint(color, x, y)`, `hue`; `shade(buffer)` tints a whole drawn frame |
| `Occluder` | `(cx, cy) => boolean`: walls that block light. Lit wall faces are lit, cells behind them stay dark |
| `reaches`, `fieldOfView` | Grid line of sight from a point to a cell, and the set of cells a point can see within a radius |
| `flicker`, `falloff` | Flame noise around 1, and the smooth distance falloff lights use |

```ts
const lights = new LightMap(g.cols, g.rows);
const wall = (x: number, y: number) => map.solidCell(x, y);
lights.clear(rgb(10, 10, 20));
lights.add({ x: 20, y: 10, color: rgb(255, 150, 60), radius: 18, flicker: 0.3 }, wall, g.time);
g.char(x, y, ramps.standard.at(lights.level(x, y)), lights.tint(stone, x, y));
```

### physdraw (layer 4)

Physics drawn in characters, the ASCII cousin of a physics engine's debug draw.
Box faces become `-`, `|`, `/` or `\` by the angle they make on screen, one
cell thick whatever the rotation; circles get a rim and a spoke that shows
their spin.

| API | What |
| --- | --- |
| `PhysicsView` | Maps world units to a rectangle of cells (`cellX`, `cellY`) and back (`worldX`, `worldY` for the pointer); a column is `1 / scale` world units and a row twice that |
| `drawBodies`, `drawBody` | Every body of a `RigidWorld`, with a style per body (outline color, fill glyph, background); sleeping bodies dimmed |
| `drawJoints`, `drawContacts` | Pins as `o` (with arms to each body for pendulums), contact points as `*` with a tick along the normal |
| `drawSegment`, `drawSticks`, `edgeGlyph` | Lines in world space drawn with the glyph for their direction; Verlet ropes |

```ts
const view = new PhysicsView({ cols: 57, rows: 45 });
drawBodies(g.buffer, view, world, { style: (b) => ({ color: rgb(225, 165, 95), fill: ':' }) });
drawJoints(g.buffer, view, world);
const grab = world.pick(view.worldX(g.pointer.x), view.worldY(g.pointer.y));
```

### voxel (layer 4)

Block worlds in 3D that a game looks at straight on from one of four sides,
the way perspective puzzles work. Seen flat, voxels at different depths that
line up on screen join, so a 2D game in that view (physics included) treats
them as one shape. The same grid also draws in real 3D, with textured,
shaded faces, so a game can swing the camera between two views and land
exactly on the flat picture.

| API | What |
| --- | --- |
| `VoxelGrid` | `w x h x d` bytes, 0 empty: `get`, `set`, `fill` (a box, corners inclusive), `clone` |
| `QuarterView` | One of four sides (`turn` 0 to 3, a quarter turn apart): `toView(x, z)` gives `{ u, depth }` across and into the screen, `toWorld` goes back, `width`, `depthSize`, `axis`, `turned(by)` |
| `project` | Collapse a grid along a view's depth: per screen cell, the nearest voxel's kind and depth layer |
| `mergeCells`, `colliders` | Cover a projection with few rectangles, and make them static `RigidWorld` boxes (one voxel is one unit, y down) |
| `Camera3D` | Orthographic camera orbiting a pivot: `yaw`, `pitch`, `scale` (columns per unit; rows are half). With pitch 0 and a quarter-turn yaw, voxel fronts land on exact `scale x scale/2` cell blocks |
| `drawVoxels`, `fillQuad`, `drawBox` | Depth-tested 3D raster into the CellBuffer: every visible face, with art rows mapped across it (so glyph textures stretch and turn with the face), a light per face (`shoulderLight` by default) and optional fog by depth. `drawBox` draws tilted boxes (planks, crates) |

```ts
const grid = new VoxelGrid(12, 8, 12);
grid.fill(0, 0, 0, 3, 2, 4, 1);
const view = new QuarterView(grid.w, grid.d, 1); // seen from the right
for (const box of colliders(mergeCells(project(grid, view)), grid.h)) world.add(box);
const cam = new Camera3D();
cam.yaw = view.yaw; // swing this between two views to animate a turn
drawVoxels(g.buffer, grid, cam, { style: () => ({ art: ['#==#', '#==#'], fg: stone }) });
```

### sdf (layer 4)

Signed distance shapes drawn as ASCII art. A shape is a function giving the
distance to its edge (negative inside). Sampled once per cell it gives how
much of the cell is covered and which way the edge runs, which picks a
stroke (`_ - / \ | ( )`) for outline cells; thin parts (legs, masts) get a
line glyph along them. Shapes scale to any size, so a subject stays crisp
under a zoom lens. ShutterByte's animals, boats and buildings are drawn this way.

| API | What |
| --- | --- |
| `sdCircle`, `sdBox`, `sdEllipse`, `sdCapsule`, `sdTaper`, `sdTriangle`, `smoothUnion` | Primitives and a soft union; combine with `Math.min` / `Math.max` |
| `shapeCell(sdf, x, y, cw, ch, out)`, `newShapeCell()` | Sample a shape over one cell of size `cw x ch` (shape units): `coverage`, screen-space edge normal, and a stroke `glyph` (0 when fully inside or outside) |
| `strokeGlyph(nx, ny, coverage)`, `lineGlyph(nx, ny)` | The stroke for an edge or a thin line with a given normal |

```ts
const stag = (x: number, y: number) => Math.min(sdEllipse(x, y - 1.2, 0.8, 0.35), sdCapsule(x, y, 0.5, 1.1, 0.5, 0, 0.06));
const c = newShapeCell();
shapeCell(stag, wx, wy, cellW, cellH, c);
if (c.coverage >= 0.9) fillInterior();
else if (c.glyph) buf.set(x, y, c.glyph, rim);
```

### brand (layer 4)

The Natyalipi logo, drawn by the engine in real characters: a lekhani
(stylus) writing a short line onto a palm-leaf manuscript, older lines dimming
above it, then lifting while the fresh ink glows; and the wordmark "Natya"
(palm-leaf gold) "lipi" (ink orange) in the 5x7 dot font from `print`, every
dot a character. Natyalipi joins natya, the drama of the Natyashastra, and
lipi, script. A frame is a pure function of its `time` (seconds since the
logo started), so tests and the icon generator draw exact frames with no wall
clock.

| API | What |
| --- | --- |
| `drawLogo(buf, x, y, { size, time, wordScale })`, `logoSize` | The stacked logo (mark over wordmark) |
| `drawMark(buf, cx, cy, { size, time, shadow })`, `markLayout` | The mark alone, anchored at the middle of the leaf; `markLayout` fits its box (raised stylus included) at a corner |
| `drawWordmark(buf, x, y, { scaleX, time, letters, stacked })`, `wordmarkWidth`, `WORDMARK_ROWS` | The wordmark; `letters` types it in |
| `LOGO_PERIOD`, `LOGO_BEAT_AT`, `sinceBeat(time)`, `beatGlow(time)`, `leafLight(k)` | The cycle: the stylus writes, then lifts at `LOGO_BEAT_AT` of every `LOGO_PERIOD` seconds, the beat the landing banner's light sweep and the intro's typing key off |
| `drawIcon(buf, rows)` | The favicon: the stylus point on a scrap of leaf |
| `Splash`, `SPLASH_SECONDS` | The "Made with Natyalipi" intro: a line written, the stylus lifting, the wordmark typing in, then the game. Any key or click skips it. `sketch()` runs it before every game (`SketchOptions.splash`, default on for interactive sketches, off for previews and `headless`), community games included, so games need no code for it |

The credits play on a stage, the rangamanch, which lives in `ui` (`drawStage`)
so the pause menu's credits panel can use it.

The favicon and touch icons in `public/` are engine renders of `drawIcon`:
`npm run icons` regenerates them (`scripts/icons.ts`).

### kits (layer 5)

| Kit | What |
| --- | --- |
| `kits/platformer` | `TileMap` (solid, one-way, hazard and ramp tiles from text), `moveBody` (no tunnelling, ramps, step-up), `PlatformerController` (coyote time, jump buffering, variable jump), `FollowCamera`, `MovingPlatform`, `Patroller`, `Checkpoints` |
| `kits/raycast` | `Raycaster`: first-person glyph-shaded walls, fading floor and ceiling, ASCII-art billboard sprites that shrink with distance |
| `kits/story` | Visual novels and comic-panel stories: `parseStory` reads a small script format, `StoryRunner` steps through lines, choices and variables (with rewind and a backlog), `StoryView` draws comic pages of panels with captions over a dialogue box with ASCII portraits, a typewriter and a choice menu |

A story script is plain text. Knots are sections; lines inside them are
dialogue, narration, panels, choices and variables:

```text
== desk
@page row                    # new comic page: row, grid or wide
@panel newsroom | 11:40 PM.  # a panel with art "newsroom" and a caption
@cue music desk              # an event the game handles (music, sounds)
ERNESTINE (wry): Two bins. How tidy.
> Narration has no speaker.
* Anything false.            # a menu; with no -> the story carries on
* Said to fool people {asked = 1} -> intent
[asked] ERNESTINE: Closer.   # [condition] guards any line
~ score += 1                 # set variables; show them in text with {score}
-> END
```

The game supplies the cast (a name, a color and a portrait per mood) and
the panel art as rows of characters with a color per glyph. Liar's Compass
(`examples/sketches/compass`) is the worked example.

### app and tools (layer 6)

| API | What |
| --- | --- |
| `sketch(options, setup, parent)` | Mounts a canvas and starts a game in the browser, after the "Made with Natyalipi" intro (`splash: false` to leave it out, e.g. for previews); returns `{ g, loop, renderer, stop }` |
| `headless(options, setup)` | The same game with no display, for tests and tools; returns `{ g, loop, renderer }` |
| `Sketch` (`g`) | What a game receives: `g.update` and `g.draw` callbacks; drawing (`char`, `text`, `rect`, `line`, `banner`, `color`, `rgb`, `hsl`); `g.input`, `g.pointer`, `g.beep`, `g.jingle`, `g.music`, `g.random`, `g.buffer`; `g.credits` from `SketchOptions.credits` |
| `defineGame(setup, options)`, `isGamePackage`, `gameOptions(manifest, game)` | Game packaging: a module's default export that any host page can run (see [Packaging a game and community games](#packaging-a-game-and-community-games)) |
| `GameManifest`, `validateManifest(json)`, `MANIFEST_LIMITS` | A game's metadata as plain JSON (id, title, blurb, author, credits, controls, grid size, license), checked field by field with every problem reported |
| `GlyphGrid`, `lineCells`, `rectCells`, `floodFill`, `History` | Editor building blocks: a character and color grid document with paint operations, and undo/redo |

## Writing a game

A game is a setup function that receives `g` and assigns `update` and `draw`:

```ts
import { sketch } from './src';

sketch({ cols: 80, rows: 45 }, (g) => {
  g.input.bind('jump', ['Space']);
  let x = 0;
  g.update = (dt) => {
    x = (x + 20 * dt) % g.cols;
    if (g.pressed('jump')) g.beep({ freq: 660, duration: 0.05 });
  };
  g.draw = () => {
    g.clear();
    g.char(x, 20, '@', g.color('yellow'));
  };
});
```

Larger games keep their rules as plain functions on plain state
(`newRingward()`, `stepRingward(state, controls, dt, random)`) and keep drawing
in the setup function. Then tests can play the rules headless, and an
autoplayer can prove a level can be beaten or a game is balanced.

### Credits

Every game says who made it. Credits are plain data, a list of roles with
names, so the same list shows in the pause menu, under the game on its page,
on its landing tile and in a community game's manifest:

```ts
// The built-in games keep it to one line; add roles when a game needs them.
const credits: Credits = [{ role: 'Made by', names: ['Arnav', 'Claude'] }];
sketch({ cols: 80, rows: 45, credits }, (g) => {
  const pause = new PauseMenu({ credits: g.credits, cols: g.cols, rows: g.rows });
  // ...
});
```

The built-in games list their credits in `examples/sketches/index.ts` (the
`credits` field of each entry, built with `gameCredits()` or `techCredits()`
from `examples/sketches/credits.ts`), and `examples/play.ts` passes them to
`sketch()`. A new game adds its own line there; a role is any label (`'Art'`,
`'Music'`, `'Based on'`). Tests check that every game credits design,
testing and review and that its pause menu shows them.

### Packaging a game and community games

A packaged game is two parts kept apart on purpose: a **manifest**, plain JSON
that galleries read without running any code, and a **game module** whose
default export is `defineGame(setup)`, which only the player loads.

```ts
// community/my-game/game.ts
import { PauseMenu, defineGame } from 'natyalipi';

export default defineGame((g) => {
  const pause = new PauseMenu({ cols: g.cols, rows: g.rows, credits: g.credits });
  g.update = (dt) => { /* ... */ };
  g.draw = () => { g.clear(); pause.draw(g.buffer); };
});
```

```json
{ "id": "my-game", "title": "My game", "blurb": "...", "author": "you",
  "credits": [{ "role": "Design", "names": ["you"] }], "license": "MIT" }
```

`validateManifest(json)` checks a manifest (lengths, id format, https links,
no control or bidi characters, credit lines) and returns every problem.
A host runs a package with `sketch({ ...gameOptions(manifest, game), credits:
manifest.credits }, game.setup, parent)`. `'natyalipi'` is an alias for
`src/index.ts` (in `vite.config.ts` and `tsconfig.json`), so game code reads
like it uses a published package.

Players contribute games this way through pull requests to
`community/<id>/`, which the maintainer reviews and merges. The site runs them
isolated:

| Piece | Where | What |
| --- | --- | --- |
| Registry | `examples/community/registry.ts` | Manifests and `preview.txt` files, data only, for galleries |
| Gallery | `examples/community.html`, landing `#community` | Tiles with text previews, credits and likes; no game code runs |
| Player | `examples/community-play.html` | Trusted page: title, credits, likes, play counts (ids `cg-<id>`), and the sandboxed iframe |
| Frame | `examples/community-frame.html` | `sandbox="allow-scripts"` (opaque origin) plus a CSP with `connect-src 'none'`; loads the game only when really sandboxed |
| Protocol | `examples/community/protocol.ts` | The only messages a game can send the player: size, exit, error |
| Checks | `tests/community.test.ts`, `.github/workflows/community.yml` | Manifest, files, imports, forbidden APIs, a headless run; submissions may only change their own folder |

The contributor guide, rules and review steps are in `community/README.md`.

### Hints and saved progress

Puzzle games share two helpers from `gameplay`. `HintLadder` holds a
level's hints: show a vague motto by default, reveal hints on a key or from
the pause menu, and offer one ("stuck? press H") when `stuck` turns true.
`LevelProgress` remembers solved levels between visits under one storage key
per game, for level menus and "continue" (Unspell, Afterglyph and Turnstone
use it).

```ts
const hints = new HintLadder(level.hints);
const solved = new LevelProgress('mygame.solved');
g.update = (dt) => {
  hints.tick(dt);
  if (g.pressed('hint')) hints.reveal();
  if (fell) hints.fail();
  if (won) solved.mark(levelIndex);
};
```

## Testing

- **Unit tests** per module and game, with Vitest (`npm test`).
- **Golden frames**: each demo runs headless for 120 steps and its buffer is
  compared with a stored snapshot in `tests/__golden__/` (glyphs as text plus
  a hash of the colors). Update after an intended visual change with
  `npx vitest run -u`.
- **Architecture test**: `tests/architecture.test.ts` checks the layer rules below.
- **In the browser**, `examples/play.html` puts the running sketch handle on
  `window.forge`, so smoke tests and the console can step, stop and inspect a game.

## Rules and adding a module

`tests/architecture.test.ts` runs with the rest of the tests and fails when:

- a module imports from a module in the same or a higher layer;
- a module outside `platform` uses a browser global (`window`, `document`,
  `localStorage`, `requestAnimationFrame`, `AudioContext`, ...);
- a file in `examples/` imports from inside `src/` instead of `src/index.ts`;
- a new folder in `src/` has no layer.

To add a module:

1. Create `src/<name>/` with an `index.ts` that exports its public API.
2. Give it a layer in `LAYERS` in `tests/layers.ts` and in the tables above.
3. Re-export it from `src/index.ts`.
