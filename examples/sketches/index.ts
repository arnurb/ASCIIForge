import type { SketchSetup } from '../../src';
import { bricksmith } from './bricksmith';
import { cube } from './cube';
import { driftchord } from './driftchord';
import { glyphRaid } from './glyph-raid';
import { orbkeep } from './orbkeep';
import { plasma } from './plasma';
import { pong } from './pong';
import { rain } from './rain';
import { runestead } from './runestead';
import { starfield } from './starfield';

export interface Demo {
  id: string;
  title: string;
  blurb: string;
  setup: SketchSetup;
}

export const demos: Demo[] = [
  { id: 'runestead', title: 'Runestead', blurb: 'Real-time strategy: workers cut wood and mine ore, raise huts, barracks and a forge, research up to a Keep, and burn the raiders\' warcamp.', setup: runestead },
  { id: 'driftchord', title: 'Driftchord', blurb: 'Particle-flow music puzzle: drag arrows and wells to steer thousands of motes into jars; each full jar brings a layer of the song in.', setup: driftchord },
  { id: 'orbkeep', title: 'Orbkeep', blurb: 'First-person raycaster: glyph-shaded walls, ASCII-art Husks that shrink with distance, six orbs to gather across four rooms.', setup: orbkeep },
  { id: 'bricksmith', title: 'Bricksmith', blurb: 'Brick breaker: bracketed bricks that wear down, a paddle that grows D\'s, power-up capsules, five forge-themed levels.', setup: bricksmith },
  { id: 'glyph-raid', title: 'Glyph Raid', blurb: 'Fixed shooter: a marching formation of two-pose raiders, bunkers that erode # % : ., a bonus courier.', setup: glyphRaid },
  { id: 'pong', title: 'Pong', blurb: 'All-character Pong: lettered paddles, O ball, # banner scores, chiptune beeps. 1P vs CPU or 2P.', setup: pong },
  { id: 'cube', title: 'Lit cube', blurb: 'Per-cell triangle rasterizer, depth test, Lambert shading to a glyph ramp.', setup: cube },
  { id: 'plasma', title: 'Plasma', blurb: 'Sine fields mapped to a 70-glyph ramp and hue.', setup: plasma },
  { id: 'starfield', title: 'Starfield', blurb: 'Perspective projection with a depth buffer.', setup: starfield },
  { id: 'rain', title: 'Glyph rain', blurb: 'Falling Unicode glyphs with fading trails.', setup: rain },
];
