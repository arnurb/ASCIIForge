import { type CastMember, type Color, rgb, type StoryArt } from '../../../src';

/** Liar's Compass art: every panel and portrait is plain characters, colored per glyph. */

const raw = (s: string) => s.split('\n').slice(1, -1);
const art = (s: string, palette: Record<string, Color> = {}, more: Partial<StoryArt> = {}): StoryArt => ({ rows: raw(s), palette, ...more });

export const INK = {
  paper: rgb(238, 226, 170),
  wood: rgb(170, 120, 70),
  lamp: rgb(255, 214, 120),
  night: rgb(12, 14, 26),
  steel: rgb(150, 160, 178),
  red: rgb(235, 96, 84),
  blue: rgb(110, 170, 255),
  green: rgb(130, 220, 140),
  gold: rgb(255, 200, 80),
  grey: rgb(120, 124, 138),
  fog: rgb(150, 156, 170),
  white: rgb(236, 238, 244),
  skin: rgb(236, 196, 160),
  pink: rgb(255, 150, 170),
};

const bgNight = rgb(12, 14, 24);
const bgDesk = rgb(20, 17, 14);
const bgDay = rgb(18, 26, 40);
const bgWard = rgb(20, 24, 26);

export const ART: Record<string, StoryArt> = {
  title: art(String.raw`
    _     ___    _    ____  _ ____
   | |   |_ _|  / \  |  _ \( ) ___|
   | |    | |  / _ \ | |_) |/\___ \
   | |___ | | / ___ \|  _ <   ___) |
   |_____|___/_/   \_\_| \_\ |____/

      C  O  M  P  A  S  S

               N
               |
          W ---+--- E
               |\
               S \
                  \  ?
`, { N: INK.red, '?': INK.fog, '\\': INK.fog, '+': INK.gold, '-': INK.steel, C: INK.gold, O: INK.gold, M: INK.gold, P: INK.gold, A: INK.gold, S: INK.gold, E: INK.steel, W: INK.steel }, { ink: INK.paper, bg: bgNight }),

  newsroom: art(String.raw`
   .-----------.                         _________________
   |  *    .   |      __                |  CLAIM CHECK    |
   |     (  )  |     /  \__             |  due 2:00 AM    |
   | .   *     |    | () | \  o         |_________________|
   '-----------'    '-[]-'  )-/|
  ____________________|____/_/_|__________________________
 |    [=====]   ##  _|_   | ||           |  ~coffee~      |
 |    |_____|  ##   |-|   | ||           |   (____)       |
 |_____________________________________________________________|
`, { '*': INK.lamp, '(': INK.white, ')': INK.white, '#': INK.paper, o: INK.lamp, _: INK.wood, '|': INK.wood, '~': INK.grey, '=': INK.steel }, { ink: INK.steel, bg: bgDesk }),

  slips: art(String.raw`
    _______
   |=== ==|___
   |== ===|== |__
   |======|=== |==|
   |______|====|==|
     |_____|===|
          |____|
`, { '=': INK.grey }, { ink: INK.paper, bg: bgDesk }),

  bins: art(String.raw`
   .--------.   .--------.
   |  TRUE  |   |  LIE   |
   |        |   |        |
   |   ##   |   |   ##   |
   '--------'   '--------'
`, { T: INK.green, R: INK.green, U: INK.green, E: INK.red, L: INK.red, I: INK.red, '#': INK.paper }, { ink: INK.wood, bg: bgDesk }),

  bins3: art(String.raw`
  .--------.  .--------.  .--------.
  |  TRUE  |  |  LIE   |  |   ???  |
  |        |  |        |  |        |
  |   ##   |  |   ##   |  |  ####  |
  |        |  |        |  | ###### |
  '--------'  '--------'  '--------'
`, { T: INK.green, R: INK.green, U: INK.green, E: INK.red, L: INK.red, I: INK.red, '?': INK.gold, '#': INK.paper }, { ink: INK.wood, bg: bgDesk }),

  book: art(String.raw`
     ____________________
    |\                   \
    | \     O N           \
    |  \    B U L L - - -  \
    |   \                   \
    |    \   H. G.           \
    |     \  FRANKFURT        \
    |      \___________________\
     \     |___________________|
      \____|___________________|
`, { O: INK.gold, N: INK.gold, B: INK.gold, U: INK.gold, L: INK.gold, '-': INK.gold, H: INK.paper, F: INK.paper, R: INK.paper, A: INK.paper, K: INK.paper, T: INK.paper, G: INK.paper }, { ink: INK.red, bg: bgDesk }),

  oda_desk: art(String.raw`
        %%%
       %%%%%       ~ ~
       (o-o)      ~ ~
        \_/      .---.
      __/ \__    |   |]
     /       \   '---'
  ___|_______|____________
  |  [ RED PENCIL ]  ##  |
`, { '%': INK.grey, '~': INK.grey, o: INK.white, R: INK.red, E: INK.red, D: INK.red, '#': INK.paper }, { ink: INK.skin, bg: bgDesk }),

  podium: art(String.raw`
        \o/       founders'
         |           day
        / \        1826-1926
     _______________
    |   *   *   *   |
    | HUMBUG HOLLOW |
    |_______________|
`, { o: INK.skin, '*': INK.gold, H: INK.blue, U: INK.blue, M: INK.blue, B: INK.blue, G: INK.blue, O: INK.blue, L: INK.blue, W: INK.blue, f: INK.gold, u: INK.gold, n: INK.gold, d: INK.gold, e: INK.gold, r: INK.gold, s: INK.gold, "'": INK.gold, a: INK.gold, y: INK.gold }, { ink: INK.white, bg: bgDay }),

  crowd: art(String.raw`
   o  o   o  o  o   o
  /|\/|\ /|\/|\/|\ /|\
   o   o  o   o  o   o
  /|\ /|\/|\ /|\/|\ /|\
`, { o: INK.skin }, { ink: INK.steel, bg: bgDay }),

  flags: art(String.raw`
  |>>>   |>>>   |>>>
  |      |      |
  |      |      |
 \/\/\/\/\/\/\/\/\/\/
`, { '>': INK.red, '/': INK.blue, '\\': INK.white }, { ink: INK.steel, bg: bgDay }),

  builder: art(String.raw`
          /\
         /  \
        /____\        o
        |[] []|      /|-+
        |  _  |      / \
     ___|_|_|_|___  [###]
`, { o: INK.skin, '#': INK.steel, '+': INK.steel }, { ink: INK.paper, bg: rgb(24, 22, 30) }),

  shoddy: art(String.raw`
       __
     _/  \_ ?
    | _  _ |
    |/ \/ \|
     \_/\_/
   ~~~~~~~~~~
`, { '?': INK.gold, '~': INK.wood }, { ink: INK.grey, bg: rgb(24, 22, 30) }),

  billboard: art(String.raw`
  .--------------------------------.
  |   H U M B U G   H O L L O W    |
  |   America's friendliest        |
  |   town.*                       |
  |               *scientifically  |
  '--------------------------------'
          ||                ||
          ||                ||
  ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
`, { H: INK.gold, U: INK.gold, M: INK.gold, B: INK.gold, G: INK.gold, O: INK.gold, L: INK.gold, W: INK.gold, '*': INK.pink, '~': INK.green, '|': INK.steel }, { ink: INK.white, bg: bgDay }),

  ward: art(String.raw`
    ___________   o
   |  _______  | /|\
   | |  ~~~  | | / \
   | |_______| |
   |___________|
   ||         ||
`, { '~': INK.white, o: INK.skin }, { ink: INK.steel, bg: bgWard }),

  dog: art(String.raw`
      __
   o-''|\_____/)
    \_/|_)     )
       \  __  /
       (_/ (_/
     "I feel like..."
`, { '"': INK.gold, I: INK.gold, f: INK.gold, e: INK.gold, l: INK.gold, i: INK.gold, k: INK.gold }, { ink: INK.paper, bg: bgWard }),

  table: art(String.raw`
     "what if"       "no but"
         o   o     o   o
        /|\ /|\   /|\ /|\
   ___________________________
   |  [_]   [_]    [_]   [_] |
`, { '"': INK.gold, w: INK.gold, h: INK.gold, a: INK.gold, t: INK.gold, i: INK.gold, f: INK.gold, n: INK.gold, b: INK.gold, u: INK.gold, o: INK.skin }, { ink: INK.wood, bg: rgb(20, 16, 24) }),

  compass: art(String.raw`
          .-----.
        .'   N   '.
       /     |     \
      |  W --+-- E  |
       \     |     /
        '.   v   .'
          '-----'
     knows where north is
       ...points away
`, { N: INK.red, '|': INK.red, v: INK.red, '+': INK.gold, W: INK.steel, E: INK.steel }, { ink: INK.paper, bg: rgb(14, 20, 30) }),

  fog: art(String.raw`
    ~   ~~~   ~~   ~~~
  ~~~  ~   ~~~  ~~   ~
     ~~   ~  .-.  ~~~
   ~   ~~~  ( ? )  ~
  ~~  ~   ~  '-'  ~~ ~
    ~~~   ~~   ~~~  ~~
     doesn't own one
      ...points anywhere
`, { '?': INK.gold, '~': INK.fog }, { ink: INK.paper, bg: rgb(22, 22, 28) }),

  audit: art(String.raw`
   ____________
  | AUDIT      |
  | ========== |
  | ========== |
  | ======     |
  | sig: Ruddle|
  |____________|
`, { '=': INK.grey, s: INK.blue, i: INK.blue, g: INK.blue, R: INK.blue, u: INK.blue, d: INK.blue, l: INK.blue, e: INK.blue }, { ink: INK.paper, bg: bgDesk }),

  rain: art(String.raw`
     .--.   .-.
   (    )_(   ).
  (___________)  )
       /  /  /
      /  /  /       \o
                   /|\
            T      / \
           /|\
`, { '/': INK.blue, T: INK.red, o: INK.skin }, { ink: INK.white, bg: bgDay }),

  pie: art(String.raw`
   ________________
  | GRANDMA'S PIES |
  |________________|
    _(____)_  o
   (________) /|\
      |  |    / \
`, { G: INK.pink, R: INK.pink, A: INK.pink, N: INK.pink, D: INK.pink, M: INK.pink, S: INK.pink, P: INK.pink, I: INK.pink, E: INK.pink, "'": INK.pink, o: INK.skin, '(': INK.gold, ')': INK.gold }, { ink: INK.wood, bg: bgDay }),

  phone: art(String.raw`
      R I N G !
    \  .-----.  /
      /  ___  \
     |  |###|  |
     |__|___|__|
`, { R: INK.gold, I: INK.gold, N: INK.gold, G: INK.gold, '!': INK.gold, '\\': INK.gold, '/': INK.gold, '#': INK.grey }, { ink: INK.red, bg: bgNight }),

  phone_down: art(String.raw`
       .-----.
      /  ___  \
     |  |###|  |
     |__|___|__|
       click.
`, { '#': INK.grey, c: INK.grey, l: INK.grey, i: INK.grey, k: INK.grey }, { ink: INK.red, bg: bgNight }),

  crystal: art(String.raw`
        .---.
       / $   \
      |   $   |
       \_____/
       /_____\
    ~ MADAME ORIEL ~
`, { $: INK.gold, '~': INK.pink }, { ink: INK.blue, bg: rgb(26, 16, 34) }),

  bridge: art(String.raw`
    ____    ____    ___
   |    |__|    |__|   ...
   |    |  |    |  |
  ~~~~~~~~~~~~~~~~~~~~~~~~
  ~  ~  ~  ~  ~  ~  ~  ~
     OPENING: SPRING?
`, { '~': INK.blue, O: INK.gold, P: INK.gold, E: INK.gold, N: INK.gold, I: INK.gold, G: INK.gold, S: INK.gold, R: INK.gold, '?': INK.gold, ':': INK.gold }, { ink: INK.steel, bg: bgDay }),

  tally: art(String.raw`
    ||||| ||||| ||||| |||
    ||||| ||||| ||||| ||
     o      [ 4,0?? ]
    /|\
    / \   wristbands: 3,987
`, { '|': INK.green, o: INK.skin }, { ink: INK.paper, bg: bgDay }),

  megaphone: art(String.raw`
     opinions on:          _
   - the economy       ___/ |
   - the bridge      <|     |
   - the soul           \__ |
   - everything            \|
`, { '-': INK.gold, '<': INK.red, '|': INK.red, '/': INK.red, '\\': INK.red, _: INK.red }, { ink: INK.paper, bg: rgb(26, 20, 20) }),

  mirror: art(String.raw`
       .-----.
      /  o o  \
     |    ^    |   "just being
     |   ~~~   |    true to
      \       /     myself"
       '-----'
         | |
`, { '"': INK.gold, '~': INK.pink }, { ink: INK.steel, bg: rgb(22, 22, 30) }),

  frontpage: art(String.raw`
   _____________________________
  | THE HUMBUG HOLLOW LAMP      |
  |=============================|
  | CLAIM CHECK                 |
  |  [ TRUE ] [ LIE ] [ ??? ]   |
  |  ======  ======  ======     |
  |  ======  ====    ========   |
  |_____________________________|
`, { T: INK.green, R: INK.green, U: INK.green, E: INK.red, L: INK.red, I: INK.red, '?': INK.gold, '=': INK.grey, C: INK.paper, H: INK.paper, A: INK.paper, K: INK.paper, M: INK.paper, B: INK.paper, O: INK.paper, P: INK.paper, G: INK.paper, W: INK.paper }, { ink: INK.steel, bg: bgDesk }),

  credits: art(String.raw`
            N
            |
       W ---+--- E
            |
            S

   thanks for playing
`, { N: INK.red, '+': INK.gold }, { ink: INK.paper, bg: bgNight }),
};

/** Faces built from one template; moods swap the eyes and mouth. */
function face(tpl: string, eyes: Record<string, string>, mouths: Record<string, string>, palette: Record<string, Color>, bg: Color): Record<string, StoryArt> {
  const out: Record<string, StoryArt> = {};
  for (const mood of Object.keys(eyes)) {
    const rows = raw(tpl).map((r) => r.replace('EEEEEE', eyes[mood]!).replace('MMMM', mouths[mood]!));
    out[mood] = { rows, palette, bg };
  }
  return out;
}

const VERA_FACE = String.raw`
    ,######,
   ##########
  ###/    \###
  ## EEEEEE ##
  ##   >    ##
  ##  MMMM  ##
   #\______/#
     _|  |_
    / '--' \
`;

const ERNESTINE_FACE = String.raw`
      (%%)
    .%%%%%%.
   %%      %%
   | EEEEEE |
   |   L    |
   |  MMMM  |
    \ '''' /
   __'----'__
  /  [mug]   \
`;

const BUSTER_FACE = String.raw`
   ==========
  ============
  |          |
  | EEEEEE   |
  |    J     |
  | MMMM     |
   \________/
     >-<o>-<
    /  ||  \
`;

export const CAST: Record<string, CastMember> = {
  VERA: {
    name: 'Vera City',
    color: rgb(140, 210, 255),
    portraits: face(
      VERA_FACE,
      { neutral: '(o)(o)', happy: '(^)(^)', puzzled: '(o)(-)', aha: '(O)(O)', sad: '(-)(-)' },
      { neutral: ' -- ', happy: '\\__/', puzzled: ' ~~ ', aha: ' () ', sad: ' /\\ ' },
      { '#': rgb(120, 80, 50), '(': INK.white, ')': INK.white, o: rgb(140, 210, 255), O: rgb(140, 210, 255), '^': rgb(140, 210, 255), '-': INK.skin, '|': INK.blue, "'": INK.blue, '/': INK.skin, '\\': INK.skin },
      rgb(14, 26, 38),
    ),
  },
  ERNESTINE: {
    name: 'Ernestine Proof',
    color: rgb(255, 190, 120),
    portraits: face(
      ERNESTINE_FACE,
      { neutral: '-o--o-', smile: '-^--^-', wry: '-o--^-', stern: '\\o--o/' },
      { neutral: '----', smile: '\\__/', wry: ' __/', stern: '====' },
      { '%': rgb(190, 192, 200), o: INK.white, '^': INK.white, '[': INK.red, ']': INK.red, m: INK.red, u: INK.red, g: INK.red, "'": rgb(160, 120, 100) },
      rgb(34, 24, 16),
    ),
  },
  BUSTER: {
    name: 'Buster Blather',
    color: rgb(255, 120, 200),
    portraits: face(
      BUSTER_FACE,
      { grin: '(*)(*)', smooth: '(-)(*)' },
      { grin: '[##]', smooth: '[==]' },
      { '=': rgb(60, 60, 80), '*': INK.gold, '#': INK.white, '>': INK.pink, '<': INK.pink, o: INK.pink, '[': INK.white, ']': INK.white },
      rgb(36, 14, 30),
    ),
  },
};
