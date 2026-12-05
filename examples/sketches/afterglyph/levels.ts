/**
 * Afterglyph levels. One character per cell:
 *   . floor   @ # ~ + * %  things drawn with that symbol
 *   a h w c s v  name tiles for @ # ~ + * %
 *   0-9  IS with that delay
 *   Y YOU  P PUSH  S STOP  W WIN  K SINK
 * Sentences fenced in with % (under [%] IS STOP) are the level's laws: you
 * can read them but not reach them.
 *
 * `solution` is replayed by tests, so every level is proven solvable.
 */
export interface LevelInfo {
  name: string;
  hint: string;
  rows: string[];
  solution?: string;
}

export const LEVELS: LevelInfo[] = [
  {
    name: 'Hash marks',
    hint: 'Rules name symbols. Break [#] IS STOP to pass #.',
    rows: [
      '%%%%%%%%%%%%%%',
      '%a0Y.s0W.v0S.%',
      '%%%%%%%%%%%%%%',
      '..............',
      '.@............',
      '..........###.',
      '..h0S.....#*#.',
      '..........###.',
      '..............',
    ],
    solution: 'RRRDDRRRRRRR',
  },
  {
    name: 'Every #',
    hint: 'Walls are #. Make # PUSH and fill the river.',
    rows: [
      '%%%%%%%%%%%%%%%%%%',
      '%a0Y.s0W.w0K.v0S.%',
      '%%%%%%%%%%%%%%%%%%',
      '.............~....',
      '.#######.....~....',
      '.#.@...#.....~....',
      '.#...P.#.....~..*.',
      '.#.h0S.#.....~....',
      '.#.....#.....~....',
      '.#######.....~....',
      '.............~....',
    ],
    solution: 'RRDRRRRRRRRRRR',
  },
  {
    name: 'Rewrite',
    hint: 'A rule can turn one symbol into another: [~] IS [+].',
    rows: [
      '%%%%%%%%%%%%%%%%%%',
      '%a0Y.s0W.w0K.c0P.%',
      '%v0S.............%',
      '%%%%%%%%%%%%%%%%%%',
      '........~~~.......',
      '.@......~~~.......',
      '........~~~...*...',
      '...w....~~~.......',
      '....0...~~~.......',
      '.....c..~~~.......',
      '........~~~.......',
    ],
    solution: 'RRDDRRRDDDLURRRRRRUUURRR',
  },
  {
    name: 'Afterimage',
    hint: 'IS 3 is 3 moves late, both ways. Space waits.',
    rows: [
      '%%%%%%%%%%%%%%',
      '%a0Y.s0W.v0S.%',
      '%%%%%%%%%%%%%%',
      '..............',
      '.@......h3S...',
      '.........###..',
      '.........#*#..',
      '.........###..',
      '..............',
    ],
    solution: 'RRRRRRURDRRWDD',
  },
  {
    name: 'Hand-off',
    hint: 'YOU lingers 3 moves after you break it. Pass it on.',
    rows: [
      '%%%%%%%%%%%%%%%%%%',
      '%s0W.v0S%.........',
      '%%%%%%%%%.........',
      '%.......%.........',
      '%..a3Y..%..+......',
      '%.......%.........',
      '%..c3...%.......*.',
      '%..@....%.........',
      '%%%%%%%%%.........',
    ],
    solution: 'UULLRRRRRRDD',
  },
  {
    name: 'Two jobs',
    hint: 'One IS, two rules. A broken PUSH lingers 2 moves.',
    rows: [
      '%%%%%%%%%%%%%%%%%%',
      '%a0Y.v0S.h0S.....%',
      '%%%%%%%%%%%%%%%%%%',
      '......%h%%s%%%%...',
      '.@.....2##....%...',
      '........%%W%%%%...',
      '........%%%%%%%...',
      '...P............*.',
      '..................',
    ],
    solution: 'RDDDRRRRDRUULUURRRLLDDDRRRRRRRRR',
  },
  {
    name: 'Wall walk',
    hint: 'Turn every # into @. Every @ is you.',
    rows: [
      '%%%%%%%%%%%%%%%%%%',
      '%a0Y.s0W.w0K.v0S.%',
      '%%%%%%%%%%%%%%%%%%',
      '..........~~~~~~~.',
      '.@........~.~~~*~.',
      '..........~#~~~.~.',
      '....h.....~.....~.',
      '....3.....~~~~~~~.',
      '.....a............',
    ],
    solution: 'RRDDRLDRLLLDRRRRUU',
  },
  {
    name: 'Become the star',
    hint: 'There is no star. One IS, read two ways.',
    rows: [
      '%%%%%%%%%%%%',
      '%v0S.s0W...%',
      '%%%%%%%%%%%%',
      '............',
      '....a.......',
      '...s4.......',
      '...sY.......',
      '............',
      '.@..........',
    ],
    solution: 'RUURDRRULLLL',
  },
];
