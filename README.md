# ASCIIForge

A 3D ASCII game engine for desktop browsers, written in TypeScript. Every renderer draws into one grid of character cells (glyph, foreground, background, depth); a backend turns that grid into pixels.

Status: **Phase 1 (Atari-style 2D games)**. Games so far: Pong, Bricksmith (brick breaker) and Glyph Raid (fixed shooter), all drawn with plain characters, plus Orbkeep, a first-person raycaster prototype that opens Phase 2 (pseudo-3D). See the design doc and roadmap for the full plan.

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
| `src/core/ramp.ts` | Brightness-to-glyph ramps |
| `src/core/pixels.ts` | Half-block pixels: two square pixels per cell (`g.pixel`, `g.pixelRect`) |
| `src/core/pixel-font.ts` | 3x5 font: half-block pixels (`g.bigText`) or ASCII-art banners in cells (`g.banner`) |
| `src/core/collide.ts` | Box overlap, swept collision (no tunnelling), `sweepAll` for the first hit among many boxes |
| `src/core/debris.ts` | `Debris`: bursts of flying, fading characters for explosions and broken bricks |
| `src/raycast/grid-map.ts` | Tile maps for first-person worlds: DDA `castRay`, `lineOfSight`, sliding `moveCircle`, BFS `flowField` / `findPath` |
| `src/raycast/raycaster.ts` | `Raycaster`: glyph-shaded textured walls, fading floor and ceiling, ASCII-art billboard sprites with sizes for distance |
| `src/audio/beeper.ts` | Chiptune tones via Web Audio (`g.beep`, `g.jingle` for note runs) |
| `src/render/canvas2d.ts` | Canvas 2D backend with dirty-cell redraw |
| `src/sketch/sketch.ts` | p5.js-style `sketch()` API and `headless()` for tests |
| `examples/sketches/` | Games and demos: Orbkeep, Bricksmith, Glyph Raid, Pong, lit cube, plasma, starfield, glyph rain |
| `tests/__golden__/` | Golden frames: expected cell grids per demo |

## Golden-frame tests

Each demo runs headlessly with a fixed seed for 120 steps, and its cell grid is compared with `tests/__golden__/<demo>.txt`. After an intended visual change, update them with `npx vitest run -u` and review the text diff.

## Deploys

Every push to `main` runs CI and deploys the playground to GitHub Pages (enable Pages with source "GitHub Actions" in the repository settings).
