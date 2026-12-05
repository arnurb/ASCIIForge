import type { SketchSetup } from '../../src';
import { afterglyph, makeAfterglyph } from './afterglyph';
import { bricksmith } from './bricksmith';
import { cube } from './cube';
import { driftchord } from './driftchord';
import { glyphRaid } from './glyph-raid';
import { makeOrbkeep, orbkeep } from './orbkeep';
import { plasma } from './plasma';
import { pong } from './pong';
import { rain } from './rain';
import { ringward } from './ringward';
import { makeRunestead, runestead } from './runestead';
import type { BuildingType } from './runestead/data';
import { starfield } from './starfield';
import { makeUnspell, unspell } from './unspell';
import { makeWickrun, wickrun } from './wickrun';

export interface Demo {
  id: string;
  title: string;
  blurb: string;
  setup: SketchSetup;
  /** Kind of map document this game loads from the editor's library. */
  mapKind?: string;
  /** Build the game with a map (and, for Runestead, building art) from the editor. */
  load?: (map: string[] | undefined, art?: Record<string, string[]>) => SketchSetup;
}

export const demos: Demo[] = [
  { id: 'ringward', title: 'Ringward', blurb: 'Radial tower defense: foes close in from every side on a glowing core. Fly a curved paddle around it, bat them back into each other, and buy bolt, pulse and frost towers with the shards.', setup: ringward },
  { id: 'afterglyph', title: 'Afterglyph', blurb: 'Rule-pushing puzzle where rules name symbols and arrive late. [#] IS PUSH moves every #, and IS 3 only takes hold three moves on, then lingers three moves after you break it.', setup: afterglyph,
    mapKind: 'afterglyph-map', load: (map) => makeAfterglyph({ map }) },
  { id: 'unspell', title: 'Unspell', blurb: 'Rule-writing puzzle: the world is spelled in letters. Pull letters out of words to break them, spell new sentences, and flip the board so every line reads backwards.', setup: unspell,
    mapKind: 'unspell-map', load: (map) => makeUnspell({ map }) },
  { id: 'wickrun', title: 'Wickrun', blurb: 'Platformer: carry a lamp through a dark quarry, ride lifts over lava, stomp mites, relight braziers as checkpoints and find the way out.', setup: wickrun,
    mapKind: 'wickrun-map', load: (map) => makeWickrun({ map }) },
  { id: 'runestead', title: 'Runestead', blurb: 'Real-time strategy: workers cut wood and mine ore, raise huts, barracks and a forge, research up to a Keep, and burn the raiders\' warcamp.', setup: runestead,
    mapKind: 'runestead-map',
    load: (map, art) => makeRunestead({ map, art: art as Partial<Record<BuildingType, string[]>> }) },
  { id: 'driftchord', title: 'Driftchord', blurb: 'Particle-flow music puzzle: drag arrows and wells to steer thousands of motes into jars; each full jar brings a layer of the song in.', setup: driftchord },
  { id: 'orbkeep', title: 'Orbkeep', blurb: 'First-person raycaster: glyph-shaded walls, ASCII-art Husks that shrink with distance, six orbs to gather across four rooms.', setup: orbkeep, mapKind: 'orbkeep-map', load: (map) => makeOrbkeep({ map }) },
  { id: 'bricksmith', title: 'Bricksmith', blurb: 'Brick breaker: bracketed bricks that wear down, a paddle that grows D\'s, power-up capsules, five forge-themed levels.', setup: bricksmith },
  { id: 'glyph-raid', title: 'Glyph Raid', blurb: 'Fixed shooter: a marching formation of two-pose raiders, bunkers that erode # % : ., a bonus courier.', setup: glyphRaid },
  { id: 'pong', title: 'Pong', blurb: 'All-character Pong: lettered paddles, O ball, # banner scores, chiptune beeps. 1P vs CPU or 2P.', setup: pong },
  { id: 'cube', title: 'Lit cube', blurb: 'Per-cell triangle rasterizer, depth test, Lambert shading to a glyph ramp.', setup: cube },
  { id: 'plasma', title: 'Plasma', blurb: 'Sine fields mapped to a 70-glyph ramp and hue.', setup: plasma },
  { id: 'starfield', title: 'Starfield', blurb: 'Perspective projection with a depth buffer.', setup: starfield },
  { id: 'rain', title: 'Glyph rain', blurb: 'Falling Unicode glyphs with fading trails.', setup: rain },
];
