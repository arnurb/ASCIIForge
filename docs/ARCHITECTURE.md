# ASCIIForge architecture

ASCIIForge is organised the way game engines are usually drawn in engine
books and tutorials: a stack of runtime layers, from the host platform at the
bottom to the games at the top. Each layer is built only on the layers below
it, so lower layers never know about higher ones.

![ASCIIForge runtime architecture](architecture.svg)

The same stack as text:

```
+----------------------------------------------------------------------------+
|  GAMES & TOOLS   Ringward  Afterglyph  Unspell  Wickrun  Runestead  ...     |
|                  Editor (examples/editor)   Landing page (examples/landing) |
+============================================================================+
| 6 APPLICATION    app: Sketch API, sketch(), headless()  |  tools: GlyphGrid, |
|                                                          |  History          |
+----------------------------------------------------------------------------+
| 5 GENRE KITS     kits/platformer                |  kits/raycast              |
+----------------------------------------------------------------------------+
| 4 GAMEPLAY       scene     | particles   | ui         | nav        | gameplay|
|   FOUNDATIONS    World,    | pool, fields| widgets,   | flow fields| Inven-  |
|                  ObjectPool| Debris      | screens    | paths      | tory    |
+----------------------------------------------------------------------------+
| 3 LOW-LEVEL      render             | input       | audio      | physics     |
|   SUBSYSTEMS     CellBuffer, text,  | actions,    | Beeper,    | sweep,      |
|                  Canvas2D / Text    | pointer     | Music      | GridMap rays|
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

## Modules

| Layer | Module | Responsibility | Main types |
| --- | --- | --- | --- |
| 0 | `platform` | The only code that touches browser APIs. Porting the engine to another host means rewriting this folder. | `requestFrame`, `now`, `listenKeys`, `listenPointer`, `createAudioContext`, `onUserGesture`, `defaultStore`, `createCanvas`, `pixelRatio` |
| 1 | `core` | Foundations everything else uses. The loop runs a fixed-step update and a variable-rate render, and is driven by `platform` frames in a browser or stepped directly headless. | `FixedStepLoop`, `Color`, `rgb`, `hsl`, `Random`, `clamp`, `angleDelta` |
| 2 | `assets` | Resource management: named JSON documents (maps, sprites, saves) and the glyph ramps renderers shade with. | `Library`, `Ramp`, `ramps` |
| 3 | `render` | The CellBuffer that every renderer writes, the drawing primitives on it, and the backends that present it. | `CellBuffer`, `Renderer`, `Canvas2DRenderer`, `TextRenderer`, `banner`, `setPixel` |
| 3 | `input` | Human interface devices: action-mapped keys and a pointer in cell coordinates, with per-step edges. | `Input`, `Pointer` |
| 3 | `audio` | Chiptune tones and layered music scheduled on the audio clock. | `Beeper`, `Music` |
| 3 | `physics` | Collision: boxes and swept moves; tile grids with DDA rays, line of sight and sliding circles. | `sweep`, `sweepAll`, `GridMap`, `castRay`, `moveCircle` |
| 4 | `scene` | Entity management: ids, tags, systems, deferred removal, picking, object pools. | `World`, `ObjectPool` |
| 4 | `particles` | Effects: a struct-of-arrays particle system, emitters, force fields, a density/flow glyph renderer, and character debris. | `ParticleSystem`, `Emitter`, fields, `Debris` |
| 4 | `ui` | Interface drawn in characters: frames and bars, menus, buttons, text fields, a screen stack with transitions, the shared pause menu. | `Menu`, `Button`, `TextField`, `ScreenStack`, `PauseMenu` |
| 4 | `nav` | Navigation on a `GridMap`: shared flow fields and paths. | `flowField`, `findPath`, `findPathNear` |
| 4 | `gameplay` | Genre-independent game rules. | `Inventory` |
| 5 | `kits` | Genre kits that bundle the layers below into a ready way to make one kind of game. | platformer: `TileMap`, `moveBody`, `PlatformerController`, `FollowCamera`; raycast: `Raycaster` |
| 6 | `app` | The p5.js-style application API that wires a loop, input, sound, pointer and a backend together. | `sketch`, `headless`, `Sketch` |
| 6 | `tools` | Building blocks for editors. | `GlyphGrid`, `History` |

Games, demos and the editor live in `examples/` and use only the public API in
`src/index.ts`.

## Rules

`tests/architecture.test.ts` runs with the rest of the tests and fails when:

- a module imports from a module in the same or a higher layer;
- a module outside `platform` uses a browser global (`window`, `document`,
  `localStorage`, `requestAnimationFrame`, `AudioContext`, ...);
- a file in `examples/` imports from inside `src/` instead of `src/index.ts`;
- a new folder in `src/` has no layer.

To add a module: create `src/<name>/` with an `index.ts` that exports its
public API, give it a layer in `LAYERS` in the architecture test and in the
table above, and re-export it from `src/index.ts`.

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

Everything that draws (UI, particles, the raycaster, games) writes into one
`CellBuffer`. Backends only present it, so a new backend (WebGL, DOM, a
terminal) needs no change to game code, and headless tests compare buffers
directly (golden frames).

The Canvas 2D backend redraws only cells that changed. It lays cells out in
whole device pixels and clips any glyph whose ink reaches outside its cell,
so a partial redraw is pixel-identical to a full one.
