import type { SketchSetup } from '../../src';
import { cube } from './cube';
import { plasma } from './plasma';
import { pong } from './pong';
import { rain } from './rain';
import { starfield } from './starfield';

export interface Demo {
  id: string;
  title: string;
  blurb: string;
  setup: SketchSetup;
}

export const demos: Demo[] = [
  { id: 'pong', title: 'Pong', blurb: 'Phase 1 game: half-block pixels, 3x5 pixel font, swept collisions, chiptune beeps. 1P vs CPU or 2P.', setup: pong },
  { id: 'cube', title: 'Lit cube', blurb: 'Per-cell triangle rasterizer, depth test, Lambert shading to a glyph ramp.', setup: cube },
  { id: 'plasma', title: 'Plasma', blurb: 'Sine fields mapped to a 70-glyph ramp and hue.', setup: plasma },
  { id: 'starfield', title: 'Starfield', blurb: 'Perspective projection with a depth buffer.', setup: starfield },
  { id: 'rain', title: 'Glyph rain', blurb: 'Falling Unicode glyphs with fading trails.', setup: rain },
];
