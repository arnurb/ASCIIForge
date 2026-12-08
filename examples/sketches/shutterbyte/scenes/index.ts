import type { SceneDef } from '../scene';
import { dunesea } from './dunesea';
import { finalround } from './finalround';
import { glasswater } from './glasswater';
import { lanternrain } from './lanternrain';
import { lucid } from './lucid';
import { saltlight } from './saltlight';
import { undergrowth } from './undergrowth';
import { veil } from './veil';

/** Every place to shoot, in the order the scene list shows them. */
export const SCENES: SceneDef[] = [glasswater, saltlight, dunesea, veil, lanternrain, lucid, undergrowth, finalround];
