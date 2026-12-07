import { Kind, type LevelDef } from './rules';

/**
 * Turnstone levels. Coordinates are voxels: x right, y up, z away from the
 * front view. View 1 looks from the right side (across the screen runs z),
 * view 2 from the back and view 3 from the left.
 *
 * Every level carries a solution script that tests play headless:
 * R/L<steps> roll right/left, W<steps> wait, > and < turn the world.
 */
export const LEVELS: LevelDef[] = [
  {
    name: 'First turn',
    hint: 'The gap is real from here. Turn the world with Q / E and look again.',
    size: [12, 8, 12],
    build: (g) => {
      // Start tower, front left.
      g.fill(0, 0, 0, 3, 2, 4, Kind.Stone);
      g.fill(1, 3, 1, 1, 3, 1, Kind.Empty);
      // Beacon tower, back right: far from the start, but level with it seen from the side.
      g.fill(8, 0, 5, 11, 2, 11, Kind.Sand);
      g.fill(9, 3, 9, 10, 4, 10, Kind.Sand);
      // A low wall between them that hides nothing.
      g.fill(5, 0, 6, 6, 0, 8, Kind.Moss);
    },
    start: [1, 3, 2],
    beacon: [9, 3, 7],
    view: 0,
    solution: '> R70',
  },
  {
    name: 'Far side',
    hint: 'Seen flat, the near ledge meets the far wall. Roll across, then turn: you are where you stand.',
    size: [12, 9, 10],
    build: (g) => {
      // Near ledge, high and short.
      g.fill(0, 4, 1, 3, 4, 2, Kind.Stone);
      // Far wall, level with the ledge from the front.
      g.fill(4, 0, 8, 11, 4, 9, Kind.Brick);
      // A low shelf running to the front along the right side.
      g.fill(10, 0, 0, 11, 2, 3, Kind.Sand);
    },
    ramps: [{ axis: 'z', at: 10, a0: 8, y0: 5, a1: 4, y1: 3 }],
    start: [1, 5, 1],
    beacon: [10, 3, 1],
    view: 0,
    solution: 'R55 W20 > L200',
  },
  {
    name: 'Domino run',
    hint: 'Machines only move when you face their plane. Seen from the side they wait, frozen in time.',
    size: [14, 10, 12],
    build: (g) => {
      // Start ledge, high on the left, on a thin post.
      g.fill(0, 7, 8, 2, 7, 9, Kind.Stone);
      g.fill(1, 0, 9, 1, 6, 9, Kind.Stone);
      // The domino shelf and its end wall.
      g.fill(6, 0, 8, 11, 5, 9, Kind.Brick);
      g.fill(12, 5, 9, 12, 8, 9, Kind.Stone);
      // The beacon's perch, out front on the right.
      g.fill(12, 0, 0, 12, 5, 1, Kind.Sand);
    },
    ramps: [{ axis: 'x', at: 9, a0: 3, y0: 8, a1: 6, y1: 6 }],
    props: [
      { kind: 'domino', axis: 'x', at: 9, a: 7.3, y: 6.72 },
      { kind: 'domino', axis: 'x', at: 9, a: 8.2, y: 6.72 },
      { kind: 'domino', axis: 'x', at: 9, a: 9.1, y: 6.72 },
      { kind: 'domino', axis: 'x', at: 9, a: 10.0, y: 6.72 },
      { kind: 'domino', axis: 'x', at: 9, a: 10.9, y: 6.72 },
    ],
    plates: [{ x: 11, y: 6, z: 9, group: 'bridge' }],
    groups: [{ id: 'bridge', kind: Kind.Bridge, boxes: [[11, 5, 2, 12, 5, 7]] }],
    start: [1, 8, 8],
    beacon: [12, 6, 1],
    view: 1,
    solution: '< R60 W150 > L200',
  },
  {
    name: 'Freefall',
    hint: 'The pillar boxes you in from the side. Fall past it, and turn before you hit the ground.',
    size: [12, 14, 6],
    build: (g) => {
      // A lone ledge high up, and a pillar that walls it in from the side.
      g.fill(0, 11, 0, 3, 11, 0, Kind.Stone);
      g.fill(9, 10, 0, 9, 13, 1, Kind.Brick);
      // The landing, far to the right: under you only from the side.
      g.fill(10, 0, 0, 11, 1, 4, Kind.Sand);
    },
    start: [1, 12, 0],
    beacon: [10, 2, 4],
    view: 0,
    solution: 'R40 W35 > R80',
  },
  {
    name: 'Held breath',
    hint: 'Sit on the low end and wait for the weight. At the top of your flight, turn.',
    size: [16, 14, 10],
    build: (g) => {
      // Start ledge on the left, and the floor the seesaw stands on.
      g.fill(0, 4, 0, 2, 4, 0, Kind.Stone);
      g.fill(3, 0, 4, 12, 1, 6, Kind.Stone);
      g.fill(3, 2, 5, 3, 3, 5, Kind.Stone);
      // The weight's shelf, high on the right; it rests on a trapdoor.
      g.fill(12, 9, 5, 15, 9, 5, Kind.Brick);
      // The landing, off to the right: under you only from the side.
      g.fill(14, 0, 5, 15, 3, 9, Kind.Sand);
    },
    props: [
      { kind: 'seesaw', axis: 'x', at: 5, a: 8, y: 2.75, len: 7.9, angle: -0.16 },
      { kind: 'weight', axis: 'x', at: 5, a: 11.5, y: 10.45 },
    ],
    plates: [{ x: 4, y: 2, z: 5, group: 'gate' }],
    groups: [{ id: 'gate', kind: Kind.Gate, boxes: [[11, 9, 5, 11, 9, 5]] }],
    start: [1, 5, 0],
    beacon: [14, 4, 9],
    view: 0,
    solution: 'R25 W10 L30 W105 > R100',
  },
];
