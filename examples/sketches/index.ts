import type { Credits, SketchSetup } from '../../src';
import { gameCredits, techCredits } from './credits';
import { afterglyph, makeAfterglyph } from './afterglyph';
import { bricksmith } from './bricksmith';
import { compass } from './compass';
import { cube } from './cube';
import { driftchord } from './driftchord';
import { glyphRaid } from './glyph-raid';
import { makeOrbkeep, orbkeep } from './orbkeep';
import { physicsTestbed } from './physics-testbed';
import { plasma } from './plasma';
import { pong } from './pong';
import { rain } from './rain';
import { rigidSandbox } from './rigid-sandbox';
import { ropeCloth } from './rope-cloth';
import { ringward } from './ringward';
import { makeRunestead, runestead } from './runestead';
import type { BuildingType } from './runestead/data';
import { shadowCaster } from './shadow-caster';
import { starfield } from './starfield';
import { torchCellar } from './torch-cellar';
import { turnstone } from './turnstone';
import { typecast } from './typecast';
import { shutterbyte } from './shutterbyte';
import { makeUnspell, unspell } from './unspell';
import { makeWickrun, wickrun } from './wickrun';

/** Where a demo is listed on the landing page. */
export type DemoSection = 'games' | 'tech';

export interface Demo {
  id: string;
  section: DemoSection;
  title: string;
  blurb: string;
  setup: SketchSetup;
  /** Who made it: shown in the pause menu, under the game and on its landing tile. */
  credits: Credits;
  /** Screen size when it is not the usual 80 x 45 cells at 14 px (a game that needs finer detail). */
  screen?: { cols: number; rows: number; fontSize: number };
  /** Kind of map document this game loads from the editor's library. */
  mapKind?: string;
  /** Build the game with a map (and, for Runestead, building art) from the editor. */
  load?: (map: string[] | undefined, art?: Record<string, string[]>) => SketchSetup;
}

export const demos: Demo[] = [
  { id: 'shutterbyte', section: 'games', credits: gameCredits({ role: 'Inspired by', names: ['Panorama by Escoffery, Swanson and Jhala'] }), title: 'ShutterByte', blurb: 'Photography in generative ASCII landscapes: walk, aim, zoom, focus and expose, hold your breath and shoot. Photos are scored on framing, thirds, horizon, focus, exposure and the moment; a taste test learns your eye, and the best go to a shared gallery.', setup: shutterbyte,
    screen: { cols: 160, rows: 64, fontSize: 9 } },
  { id: 'turnstone', section: 'games', credits: gameCredits(), title: 'Turnstone', blurb: 'Perspective puzzle in 3D: roll a marble through floating towers you only ever see flat. Turn the world a quarter at a time so far ledges line up and join, and set off domino and seesaw machines that only move while you face their plane.', setup: turnstone },
  { id: 'typecast', section: 'games', credits: gameCredits(), title: 'Typecast', blurb: 'Starship card duel for two captains, online: host a duel and send the 6-letter hail code, or drill against a drone. Deploy crew and ships to three sectors, then print the captain\'s log of the battle on dot-matrix green-bar paper.', setup: typecast },
  { id: 'liars-compass', section: 'games', credits: gameCredits({ role: 'Based on', names: ['On Bullshit by Harry G. Frankfurt'] }), title: "Liar's Compass", blurb: 'Comic-panel visual novel on Harry Frankfurt\'s On Bullshit: a night-shift fact-checker learns why a liar tracks the truth and a bullshitter ignores it, then sorts the town\'s claims into true, lie and the third bin.', setup: compass },
  { id: 'ringward', section: 'games', credits: gameCredits(), title: 'Ringward', blurb: 'Radial tower defense: foes close in from every side on a glowing core. Fly a curved paddle around it, bat them back into each other, and buy bolt, pulse and frost towers with the shards.', setup: ringward },
  { id: 'afterglyph', section: 'games', credits: gameCredits(), title: 'Afterglyph', blurb: 'Rule-pushing puzzle where rules name symbols and arrive late. [#] IS PUSH moves every #, and IS 3 only takes hold three moves on, then lingers three moves after you break it.', setup: afterglyph,
    mapKind: 'afterglyph-map', load: (map) => makeAfterglyph({ map }) },
  { id: 'unspell', section: 'games', credits: gameCredits(), title: 'Unspell', blurb: 'Rule-writing puzzle: the world is spelled in letters. Pull letters out of words to break them, spell new sentences, and flip the board so every line reads backwards.', setup: unspell,
    mapKind: 'unspell-map', load: (map) => makeUnspell({ map }) },
  { id: 'wickrun', section: 'games', credits: gameCredits(), title: 'Wickrun', blurb: 'Platformer: carry a lamp through a dark quarry, ride lifts over lava, stomp mites, relight braziers as checkpoints and find the way out.', setup: wickrun,
    mapKind: 'wickrun-map', load: (map) => makeWickrun({ map }) },
  { id: 'runestead', section: 'games', credits: gameCredits(), title: 'Runestead', blurb: 'Real-time strategy: workers cut wood and mine ore, raise huts, barracks and a forge, research up to a Keep, and burn the raiders\' warcamp.', setup: runestead,
    mapKind: 'runestead-map',
    load: (map, art) => makeRunestead({ map, art: art as Partial<Record<BuildingType, string[]>> }) },
  { id: 'driftchord', section: 'games', credits: gameCredits(), title: 'Driftchord', blurb: 'Particle-flow music puzzle: drag arrows and wells to steer thousands of motes into jars; each full jar brings a layer of the song in.', setup: driftchord },
  { id: 'orbkeep', section: 'games', credits: gameCredits(), title: 'Orbkeep', blurb: 'First-person raycaster: glyph-shaded walls, ASCII-art Husks that shrink with distance, six orbs to gather across four rooms.', setup: orbkeep, mapKind: 'orbkeep-map', load: (map) => makeOrbkeep({ map }) },
  { id: 'bricksmith', section: 'games', credits: gameCredits(), title: 'Bricksmith', blurb: 'Brick breaker: bracketed bricks that wear down, a paddle that grows D\'s, power-up capsules, five forge-themed levels.', setup: bricksmith },
  { id: 'glyph-raid', section: 'games', credits: gameCredits(), title: 'Glyph Raid', blurb: 'Fixed shooter: a marching formation of two-pose raiders, bunkers that erode # % : ., a bonus courier.', setup: glyphRaid },
  { id: 'pong', section: 'games', credits: gameCredits(), title: 'Pong', blurb: 'All-character Pong: lettered paddles, O ball, # banner scores, chiptune beeps. 1P vs CPU or 2P.', setup: pong },
  { id: 'physics-testbed', section: 'tech', credits: techCredits(), title: 'Physics testbed', blurb: 'A bench of nine rigid body scenes: stacks, a pyramid, dominoes, friction and bounce side by side, a pinned bridge, a chain, a seesaw and a pile. Drag, bomb, single step and tune the solver.', setup: physicsTestbed },
  { id: 'torch-cellar', section: 'tech', credits: techCredits(), title: 'Torch cellar', blurb: 'Colored point lights in a dark cellar: flickering torches, a drifting wisp and your lantern fall off through the glyph ramp, mix where they overlap and are blocked by walls. Click to place more.', setup: torchCellar },
  { id: 'shadow-caster', section: 'tech', credits: techCredits(), title: 'Shadow caster', blurb: 'Drag a lamp around a room and watch hard shadows swing behind every wall. Sentries spot it only by clear line of sight; Tab turns the lamp into an eye with fog of war.', setup: shadowCaster },
  { id: 'rigid-sandbox', section: 'tech', credits: techCredits(), title: 'Rigid sandbox', blurb: 'Crates, balls and planks that fall, tumble, stack and slide. Drop and fling them with the mouse, and switch between wood, ice, rubber and stone to feel friction and bounce.', setup: rigidSandbox },
  { id: 'rope-cloth', section: 'tech', credits: techCredits(), title: 'Rope & cloth', blurb: 'Verlet physics in letters: an ASCIIFORGE banner flaps on a pole in gusty wind beside weighted ropes. Pull points with the mouse, tear the banner, cut ropes with a right-drag.', setup: ropeCloth },
  { id: 'cube', section: 'tech', credits: techCredits(), title: 'Lit cube', blurb: 'Per-cell triangle rasterizer, depth test, Lambert shading to a glyph ramp.', setup: cube },
  { id: 'plasma', section: 'tech', credits: techCredits(), title: 'Plasma', blurb: 'Sine fields mapped to a 70-glyph ramp and hue.', setup: plasma },
  { id: 'starfield', section: 'tech', credits: techCredits(), title: 'Starfield', blurb: 'Perspective projection with a depth buffer.', setup: starfield },
  { id: 'rain', section: 'tech', credits: techCredits(), title: 'Glyph rain', blurb: 'Falling Unicode glyphs with fading trails.', setup: rain },
];
