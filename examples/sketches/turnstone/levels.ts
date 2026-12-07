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
    motto: 'Some gaps are only gaps from here.',
    hints: ['Q and E turn the whole world around.', 'From the side, the two towers look like one.', 'Turn once, then roll right.'],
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
    motto: 'Where you stand decides where you are.',
    hints: ['From the front, your ledge seems to touch the far wall.', 'Roll onto the wall, then turn. You will still be standing on it.', 'Roll right onto the wall, turn with E, then roll left down the ramp.'],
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
    name: 'Switchback',
    motto: 'Down is easy. Down is also four different ways.',
    hints: ['Each ledge lines up with the next one from only one side.', 'Roll as far as the ledge goes, then turn and look for the next step down.', 'Right, turn E, left, turn Q, left, turn E, left.'],
    size: [12, 12, 12],
    build: (g) => {
      g.fill(0, 9, 0, 3, 9, 1, Kind.Stone);
      g.fill(4, 8, 6, 7, 8, 7, Kind.Brick);
      g.fill(10, 7, 2, 11, 7, 5, Kind.Sand);
      g.fill(6, 6, 11, 9, 6, 11, Kind.Moss);
      g.fill(0, 5, 3, 1, 5, 10, Kind.Stone);
      g.fill(0, 0, 4, 0, 4, 4, Kind.Stone);
    },
    start: [1, 10, 0],
    beacon: [0, 6, 4],
    view: 0,
    solution: 'R50 W20 > L20 W40 < L20 W30 R20 > L120',
  },
  {
    name: 'Domino run',
    motto: 'Some things wait for you to look at them.',
    hints: ['The pale blue pieces are stopped in time.', 'Face their row and they wake. Something at the end of the row matters.', 'Turn with Q, roll right down the ramp, wait for the bridge, then turn back.'],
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
    name: 'Nudge',
    motto: 'Heavy things only need a little push, from the right side.',
    hints: ['The iron ball is frozen from the front. It belongs to the other plane.', 'Face its plane and push it off the shelf. Watch where it lands.', 'Roll onto the shelf, turn with E, push the ball right, then roll left to the new bridge.'],
    size: [12, 10, 12],
    build: (g) => {
      g.fill(0, 6, 5, 3, 6, 5, Kind.Stone);
      g.fill(4, 6, 3, 6, 6, 7, Kind.Brick);
      g.fill(4, 0, 8, 6, 1, 11, Kind.Stone);
      g.fill(4, 2, 11, 6, 3, 11, Kind.Stone);
      g.fill(9, 0, 0, 10, 6, 0, Kind.Sand);
    },
    props: [{ kind: 'weight', axis: 'z', at: 5, a: 6.5, y: 7.4 }],
    plates: [{ x: 5, y: 2, z: 9, group: 'bridge' }],
    groups: [{ id: 'bridge', kind: Kind.Bridge, boxes: [[9, 6, 1, 10, 6, 2]] }],
    start: [1, 7, 5],
    beacon: [9, 7, 0],
    view: 0,
    solution: 'R40 W20 > R60 W60 L150',
  },
  {
    name: 'Freefall',
    motto: 'Not every turn is allowed. Not every fall is final.',
    hints: ['Up here the pillar walls you in from the side, so the world will not turn.', 'Leave the ledge. Below the pillar, turning is free again.', 'Roll right off the edge and press E while you are falling.'],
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
    motto: 'Wait for it.',
    hints: ['The low end of the plank sits on a plate.', 'The weight lands on the high end and throws you up.', 'Roll onto the low end, wait, and press E at the top of your flight.'],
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
  {
    name: 'Relay',
    motto: 'One machine wakes another. You only have to look.',
    hints: ['Something happens far from the dominoes when the last one falls.', 'The weight is frozen in mid-air until you face its plane.', 'Roll into the dominoes, then turn with Q and wait for the bridge.'],
    size: [14, 13, 14],
    build: (g) => {
      // Start, and the domino shelf along z with its end wall.
      g.fill(2, 8, 0, 3, 8, 2, Kind.Stone);
      g.fill(2, 6, 6, 4, 6, 11, Kind.Brick);
      g.fill(3, 0, 8, 3, 5, 8, Kind.Brick);
      g.fill(2, 7, 12, 2, 8, 12, Kind.Stone);
      // The weight's shelf, high up in the other plane, and the floor under its trapdoor.
      g.fill(10, 10, 4, 12, 10, 4, Kind.Brick);
      g.fill(8, 0, 3, 11, 2, 5, Kind.Stone);
      // The beacon tower, far right.
      g.fill(12, 0, 12, 13, 6, 13, Kind.Sand);
    },
    ramps: [{ axis: 'z', at: 2, a0: 3, y0: 9, a1: 6, y1: 7 }],
    props: [
      { kind: 'domino', axis: 'z', at: 2, a: 7.0, y: 7.72 },
      { kind: 'domino', axis: 'z', at: 2, a: 7.9, y: 7.72 },
      { kind: 'domino', axis: 'z', at: 2, a: 8.8, y: 7.72 },
      { kind: 'domino', axis: 'z', at: 2, a: 9.7, y: 7.72 },
      { kind: 'domino', axis: 'z', at: 2, a: 10.6, y: 7.72 },
      { kind: 'weight', axis: 'x', at: 4, a: 9.5, y: 11.45 },
    ],
    plates: [
      { x: 2, y: 7, z: 11, group: 'trap' },
      { x: 9, y: 3, z: 4, group: 'bridge' },
    ],
    groups: [
      { id: 'trap', kind: Kind.Gate, boxes: [[9, 10, 4, 9, 10, 4]] },
      { id: 'bridge', kind: Kind.Bridge, boxes: [[5, 6, 12, 11, 6, 12]] },
    ],
    start: [2, 9, 1],
    beacon: [12, 7, 12],
    view: 1,
    solution: 'R60 W150 < W60 R150',
  },
];
