import type { SceneDef } from '../scene';
import { dunesea } from './dunesea';
import { glasswater } from './glasswater';
import { lanternrain } from './lanternrain';
import { saltlight } from './saltlight';
import { veil } from './veil';

/** Every place to shoot, in the order the scene list shows them. */
export const SCENES: SceneDef[] = [glasswater, saltlight, dunesea, veil, lanternrain];
