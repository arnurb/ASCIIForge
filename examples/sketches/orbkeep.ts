import {
  angleDelta,
  bannerWidth,
  clamp,
  type Color,
  Debris,
  downhill,
  flowField,
  GridMap,
  lineOfSight,
  moveCircle,
  type Random,
  Ramp,
  Raycaster,
  type Sprite,
  type SketchSetup,
  type Viewport, PauseMenu } from '../../src';

/**
 * Orbkeep, a first-person maze shooter drawn in characters. Walk the keep's
 * four rooms, gather the six orbs and keep the Husks off you with your spark
 * staff. Walls are shaded with glyph density ramps; Husks and orbs are ASCII
 * art billboards that shrink through hand-drawn sizes as they get far away.
 *
 * Game rules are plain functions on a plain state object so tests can run
 * them headlessly; the sketch at the bottom only reads input, draws and plays
 * sounds. The world is in tiles: x east, y south, angles in radians.
 */

/** '#' hall stone, '=' crypt brick, '%' moss, '+' vault panels. P start, O orb, E husk. */
export const KEEP = [
  '###########=================',
  '#.........#=...............=',
  '#.......O.#=.......O....E..=',
  '#..#......#=...=......=....=',
  '#..........................=',
  '#.........#=...............=',
  '#.P....#..#=...=......=....=',
  '#.........#=.............O.=',
  '#.........#=...............=',
  '#####.#####=========.======#',
  '%%%%%.%%%%%%%+++++++.+++++++',
  '%............%+............+',
  '%............%+..........E.+',
  '%............%+...+....+...+',
  '%.....%%.....%+.....O......+',
  '%.....%%...................+',
  '%............%+...+....+...+',
  '%.O.......E..%+.E........O.+',
  '%............%+............+',
  '%%%%%%%%%%%%%%++++++++++++++',
];
export const WALLS = '#=%+';

export const PLAYER_RADIUS = 0.25;
export const PLAYER_HP = 100;
export const HUSK_HP = 3;
export const BOLT_DAMAGE = 12;
const MOVE_SPEED = 3.2;
const STRAFE_SPEED = 2.8;
const TURN_SPEED = 2.4;
const FIRE_COOLDOWN = 0.35;
const SHOT_RANGE = 16;
const HUSK_RADIUS = 0.3;
const HUSK_SIGHT = 9;
const HUSK_SHOOT_RANGE = 7.5;
const HUSK_CHASE_SPEED = 1.7;
const HUSK_CLOSE_SPEED = 1.0;
const HUSK_MELEE_RANGE = 0.75;
const HUSK_MELEE_DPS = 30;
const BOLT_SPEED = 6;
const ORB_REACH = 0.55;

export type Mode = 'attract' | 'play';
export type Phase = 'play' | 'won' | 'dead';
export type KeepEvent = 'fire' | 'hit' | 'kill' | 'orb' | 'hurt' | 'bolt' | 'alert' | 'won' | 'dead';

export interface Husk {
  x: number;
  y: number;
  hp: number;
  state: 'idle' | 'chase' | 'dead';
  /** Seconds until the next bolt. */
  cooldown: number;
  /** Seconds of hit flash left. */
  hurt: number;
  /** Seconds since death. */
  deadTime: number;
  /** Walk cycle clock. */
  walk: number;
  /** Seconds of arms-up pose after throwing a bolt. */
  cast: number;
}

export interface Bolt {
  x: number;
  y: number;
  dx: number;
  dy: number;
  life: number;
}

export interface Orb {
  x: number;
  y: number;
  taken: boolean;
}

export interface KeepState {
  mode: Mode;
  phase: Phase;
  map: GridMap;
  player: { x: number; y: number; angle: number; hp: number };
  /** Attract mode's player cannot be hurt. */
  god: boolean;
  husks: Husk[];
  bolts: Bolt[];
  orbs: Orb[];
  /** Seconds played. */
  time: number;
  kills: number;
  fireCooldown: number;
  /** Seconds left of the staff's firing flash. */
  flash: number;
  /** Seconds left of the red hurt flash. */
  hurtFlash: number;
  /** Seconds walked, for the staff's sway. */
  walk: number;
  /** Flow field toward the player for chasing husks, and its refresh timer. */
  field: Int32Array;
  fieldTimer: number;
  meleeTick: number;
  /** Seconds since the game ended. */
  endTime: number;
  cpu: { orb: number; field: Int32Array | undefined; timer: number };
}

export interface KeepControls {
  /** -1..1 backward/forward. */
  move: number;
  /** -1..1 left/right. */
  strafe: number;
  /** -1..1 turn left/right. */
  turn: number;
  fire: boolean;
}

export function newOrbkeep(mode: Mode, rows: readonly string[] = KEEP): KeepState {
  const map = GridMap.parse(rows, WALLS);
  const start = map.find('P')[0] ?? { x: 1.5, y: 1.5 };
  return {
    mode,
    phase: 'play',
    map,
    player: { x: start.x, y: start.y, angle: 0, hp: PLAYER_HP },
    god: mode === 'attract',
    husks: map.find('E').map((p) => ({ ...p, hp: HUSK_HP, state: 'idle', cooldown: 1, hurt: 0, deadTime: 0, walk: 0, cast: 0 })),
    bolts: [],
    orbs: map.find('O').map((p) => ({ ...p, taken: false })),
    time: 0,
    kills: 0,
    fireCooldown: 0,
    flash: 0,
    hurtFlash: 0,
    walk: 0,
    field: flowField(map, Math.floor(start.x), Math.floor(start.y)),
    fieldTimer: 0,
    meleeTick: 0,
    endTime: 0,
    cpu: { orb: -1, field: undefined, timer: 0 },
  };
}

export const orbsLeft = (s: KeepState) => s.orbs.filter((o) => !o.taken).length;

/** The nearest live husk the staff would hit if fired now, if any. */
export function aimedHusk(s: KeepState): Husk | undefined {
  const p = s.player;
  let best: Husk | undefined;
  let bestD = SHOT_RANGE;
  for (const h of s.husks) {
    if (h.state === 'dead') continue;
    const d = Math.hypot(h.x - p.x, h.y - p.y);
    if (d >= bestD) continue;
    const off = Math.abs(angleDelta(p.angle, Math.atan2(h.y - p.y, h.x - p.x)));
    if (off > Math.atan2(HUSK_RADIUS + 0.05, d)) continue;
    if (!lineOfSight(s.map, p.x, p.y, h.x, h.y)) continue;
    best = h;
    bestD = d;
  }
  return best;
}

/** Advance the game by dt seconds. `controls` undefined lets the CPU play. */
export function stepOrbkeep(s: KeepState, controls: KeepControls | undefined, dt: number, rng: Random): KeepEvent[] {
  const events: KeepEvent[] = [];
  s.flash = Math.max(0, s.flash - dt);
  s.hurtFlash = Math.max(0, s.hurtFlash - dt);
  if (s.phase !== 'play') {
    s.endTime += dt;
    for (const h of s.husks) if (h.state === 'dead') h.deadTime += dt;
    return events;
  }
  s.time += dt;
  const p = s.player;
  const c = controls ?? cpuControls(s, dt);

  // Player movement: turn, then walk and strafe in small sliding steps.
  p.angle += clamp(c.turn, -1, 1) * TURN_SPEED * dt;
  const fx = Math.cos(p.angle);
  const fy = Math.sin(p.angle);
  const mx = (fx * clamp(c.move, -1, 1) * MOVE_SPEED - fy * clamp(c.strafe, -1, 1) * STRAFE_SPEED) * dt;
  const my = (fy * clamp(c.move, -1, 1) * MOVE_SPEED + fx * clamp(c.strafe, -1, 1) * STRAFE_SPEED) * dt;
  if (mx !== 0 || my !== 0) {
    moveCircle(s.map, p, mx / 2, my / 2, PLAYER_RADIUS);
    moveCircle(s.map, p, mx / 2, my / 2, PLAYER_RADIUS);
    s.walk += dt;
  }

  // Spark staff: hitscan along the view direction.
  s.fireCooldown = Math.max(0, s.fireCooldown - dt);
  if (c.fire && s.fireCooldown === 0) {
    s.fireCooldown = FIRE_COOLDOWN;
    s.flash = 0.12;
    events.push('fire');
    const h = aimedHusk(s);
    if (h) {
      h.hp--;
      h.hurt = 0.15;
      if (h.state === 'idle') h.state = 'chase';
      if (h.hp <= 0) {
        h.state = 'dead';
        s.kills++;
        events.push('kill');
      } else events.push('hit');
    }
  }

  // Orbs.
  for (const o of s.orbs) {
    if (!o.taken && Math.hypot(o.x - p.x, o.y - p.y) < ORB_REACH) {
      o.taken = true;
      events.push('orb');
    }
  }
  if (orbsLeft(s) === 0) {
    s.phase = 'won';
    events.push('won');
    return events;
  }

  // Husks.
  s.fieldTimer -= dt;
  if (s.fieldTimer <= 0) {
    flowField(s.map, Math.floor(p.x), Math.floor(p.y), s.field);
    s.fieldTimer = 0.3;
  }
  let melee = false;
  for (const h of s.husks) {
    if (h.state === 'dead') {
      h.deadTime += dt;
      continue;
    }
    h.hurt = Math.max(0, h.hurt - dt);
    h.cast = Math.max(0, h.cast - dt);
    const dx = p.x - h.x;
    const dy = p.y - h.y;
    const dist = Math.hypot(dx, dy);
    const sees = dist < HUSK_SIGHT * 1.5 && lineOfSight(s.map, h.x, h.y, p.x, p.y);
    if (h.state === 'idle') {
      if (sees && dist < HUSK_SIGHT) {
        h.state = 'chase';
        events.push('alert');
      } else continue;
    }
    let speed = 0;
    let tx = h.x;
    let ty = h.y;
    if (sees && dist < HUSK_SHOOT_RANGE) {
      // In range: close in slowly and throw bolts.
      if (dist > 2.2) {
        speed = HUSK_CLOSE_SPEED;
        tx = p.x;
        ty = p.y;
      }
      h.cooldown -= dt;
      if (h.cooldown <= 0) {
        h.cooldown = rng.range(1.4, 2.4);
        h.cast = 0.35;
        s.bolts.push({ x: h.x, y: h.y, dx: (dx / dist) * BOLT_SPEED, dy: (dy / dist) * BOLT_SPEED, life: 4 });
        events.push('bolt');
      }
    } else {
      // Out of sight: follow the flow field toward the player.
      const next = downhill(s.map, s.field, h.x, h.y) ?? (sees ? p : undefined);
      if (next) {
        speed = HUSK_CHASE_SPEED;
        tx = next.x;
        ty = next.y;
      }
      h.cooldown = Math.max(h.cooldown, 0.6);
    }
    if (dist < HUSK_MELEE_RANGE) {
      melee = true;
      speed = 0;
    }
    const ex = tx - h.x;
    const ey = ty - h.y;
    const el = Math.hypot(ex, ey);
    if (speed > 0 && el > 1e-3) {
      const step = Math.min(el, speed * dt);
      moveCircle(s.map, h, (ex / el) * step, (ey / el) * step, HUSK_RADIUS - 0.05);
      h.walk += dt;
    }
  }
  if (melee) {
    hurt(s, HUSK_MELEE_DPS * dt);
    s.meleeTick -= dt;
    if (s.meleeTick <= 0) {
      s.meleeTick = 0.4;
      events.push('hurt');
    }
  }

  // Bolts fly straight until they hit a wall or the player.
  let n = 0;
  for (const b of s.bolts) {
    b.x += b.dx * dt;
    b.y += b.dy * dt;
    b.life -= dt;
    if (b.life <= 0 || s.map.solid(b.x, b.y)) continue;
    if (Math.hypot(b.x - p.x, b.y - p.y) < PLAYER_RADIUS + 0.1) {
      hurt(s, BOLT_DAMAGE);
      events.push('hurt');
      continue;
    }
    s.bolts[n++] = b;
  }
  s.bolts.length = n;

  if (p.hp <= 0) {
    p.hp = 0;
    s.phase = 'dead';
    events.push('dead');
  }
  return events;
}

function hurt(s: KeepState, amount: number): void {
  s.hurtFlash = 0.25;
  if (!s.god) s.player.hp -= amount;
}

/** Attract-mode pilot: head for the nearest orb by flow field, and shoot husks that come close. */
function cpuControls(s: KeepState, dt: number): KeepControls {
  const p = s.player;
  const cpu = s.cpu;
  cpu.timer -= dt;
  if (cpu.timer <= 0 || cpu.orb < 0 || s.orbs[cpu.orb]!.taken) {
    cpu.timer = 1;
    const fromMe = flowField(s.map, Math.floor(p.x), Math.floor(p.y));
    let best = -1;
    let bestD = Infinity;
    s.orbs.forEach((o, i) => {
      const d = fromMe[Math.floor(o.y) * s.map.w + Math.floor(o.x)]!;
      if (!o.taken && d >= 0 && d < bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best !== cpu.orb || !cpu.field) {
      cpu.orb = best;
      const o = s.orbs[best];
      cpu.field = o ? flowField(s.map, Math.floor(o.x), Math.floor(o.y)) : undefined;
    }
  }

  // Threat first: turn to a nearby husk that can see us and fire when lined up.
  let threat: Husk | undefined;
  let threatD = 6;
  for (const h of s.husks) {
    if (h.state !== 'chase') continue;
    const d = Math.hypot(h.x - p.x, h.y - p.y);
    if (d < threatD && lineOfSight(s.map, p.x, p.y, h.x, h.y)) {
      threat = h;
      threatD = d;
    }
  }
  if (threat) {
    const delta = angleDelta(p.angle, Math.atan2(threat.y - p.y, threat.x - p.x));
    return { move: 0, strafe: 0, turn: clamp(delta * 5, -1, 1), fire: Math.abs(delta) < 0.08 };
  }

  const orb = s.orbs[cpu.orb];
  if (!orb || !cpu.field) return { move: 0, strafe: 0, turn: 0.3, fire: false };
  const next = downhill(s.map, cpu.field, p.x, p.y) ?? orb;
  const delta = angleDelta(p.angle, Math.atan2(next.y - p.y, next.x - p.x));
  return { move: Math.abs(delta) < 0.5 ? 1 : 0, strafe: 0, turn: clamp(delta * 4, -1, 1), fire: false };
}

// ---------------------------------------------------------------------------
// Art. Every picture is drawn in characters at a few sizes; the renderer
// picks the one closest to the size on screen.

const HUSK_LEGS_A = ['  /   \\  ', ' /     \\ '];
const HUSK_LEGS_B = ['  |   |  ', '  |   |  '];
const huskBig = (legs: string[], arms: 'down' | 'up') => [
  arms === 'up' ? '\\ _____ /' : '  _____  ',
  arms === 'up' ? ' |/o o\\| ' : ' / o o \\ ',
  ' \\  w  / ',
  arms === 'up' ? '  |###|  ' : ' /|###|\\ ',
  arms === 'up' ? '  |###|  ' : '/ |###| \\',
  '  |###|  ',
  ...legs,
];
const huskMid = (legs: string, arms: 'down' | 'up') => [arms === 'up' ? '\\/oo\\/' : ' /oo\\ ', arms === 'up' ? ' |##| ' : '/|##|\\', ' |##| ', legs];
const huskSmall = (legs: string) => ['(o)', '/#\\', legs];

const HUSK_ART = {
  walkA: [huskBig(HUSK_LEGS_A, 'down'), huskMid(' /  \\ ', 'down'), huskSmall('/ \\'), ['o', '#']],
  walkB: [huskBig(HUSK_LEGS_B, 'down'), huskMid(' |  | ', 'down'), huskSmall('| |'), ['o', '#']],
  cast: [huskBig(HUSK_LEGS_B, 'up'), huskMid(' |  | ', 'up'), ['\\o/', ' # ', '| |'], ['o', '#']],
};
const HUSK_REMAINS = [['   .:.   ', '_.#%#%#._'], ['.#%#.'], ['#']];
const ORB_ART = [[' .-. ', '( @ )', " '-' "], ['(@)'], ['@']];
const BOLT_ART = [[' * ', '*@*', ' * '], ['*']];

const STAFF_IDLE = ['   .   ', '  (o)  ', '   ||  ', '   ||  ', '   ||  ', '  /##\\ '];
const STAFF_FIRE = [' \\ | / ', ' -(@)- ', ' / ||\\ ', '   ||  ', '   ||  ', '  /##\\ '];

// ---------------------------------------------------------------------------

export interface OrbkeepOptions {
  /** Called with every new game state, e.g. to stage a scene for screenshots or tools. */
  onState?: (s: KeepState) => void;
  /** A map in Orbkeep's text format (see KEEP). Default: the built-in keep. */
  map?: readonly string[];
}

export const orbkeep: SketchSetup = (g) => makeOrbkeep()(g);

export const makeOrbkeep = (options: OrbkeepOptions = {}): SketchSetup => (g) => {
  const fresh = (mode: Mode) => {
    const st = newOrbkeep(mode, options.map);
    options.onState?.(st);
    return st;
  };
  g.input.bind('start', ['Enter', 'Space', 'Digit1']);
  g.input.bind('fire', ['Space', 'KeyJ', 'ControlLeft', 'ControlRight']);
  g.input.bind('strafeLeft', ['KeyQ', 'Comma']);
  g.input.bind('strafeRight', ['KeyE', 'Period']);
  g.input.bind('map', ['Tab']);
  g.input.bind('mute', ['KeyM']);

  let s = fresh('attract');
  const pause = new PauseMenu({ credits: g.credits, cols: g.cols, rows: g.rows });
  let showMap = false;
  const sparks = new Debris();
  sparks.gravity = 20;

  const view: Viewport = { x: 0, y: 0, w: g.cols, h: g.rows - 4 };
  const rc = new Raycaster({
    fogDistance: 13,
    surfaceFog: 5,
    materials: {
      '#': {
        color: g.rgb(150, 160, 180),
        texture: ['#####.###', '#####.###', '#####.###', '.........', '##.######', '##.######', '##.######', '.........'],
      },
      '=': {
        color: g.rgb(210, 110, 80),
        texture: ['###.####', '###.####', '........', '#######.', '#######.', '........'],
      },
      '%': {
        color: g.rgb(110, 190, 100),
        texture: ['##+#####', '#####:##', '#+######', '####+###', '##:#####', '######+#'],
      },
      '+': {
        color: g.rgb(230, 190, 90),
        texture: ['........', '.######.', '.#====#.', '.#=++=#.', '.#====#.', '.######.', '........'],
      },
    },
    floor: { color: g.rgb(150, 120, 90), checker: g.rgb(90, 90, 120), ramp: new Ramp('   ..,,--') },
    ceiling: { color: g.rgb(70, 70, 100), ramp: new Ramp('  ') },
  });

  const white = g.color('white');
  const dim = g.rgb(110, 115, 125);
  const faint = g.rgb(60, 62, 70);
  const red = g.rgb(240, 70, 60);
  const huskColor = g.rgb(185, 165, 215);
  const huskEyes = g.rgb(255, 80, 60);
  const orbColor = g.rgb(120, 230, 255);
  const black = g.color('black');
  const sparkFade: Color[] = [g.rgb(255, 255, 200), g.rgb(250, 200, 90), g.rgb(200, 110, 60), g.rgb(90, 50, 40)];

  const sounds: Partial<Record<KeepEvent, () => void>> = {
    fire: () => g.beep({ freq: 1400, to: 500, duration: 0.07, wave: 'square', volume: 0.4 }),
    hit: () => g.beep({ freq: 300, to: 120, duration: 0.1, wave: 'noise' }),
    kill: () => g.beep({ freq: 400, to: 40, duration: 0.45, wave: 'noise' }),
    orb: () => g.jingle([784, 988, 1319], { step: 0.06, wave: 'triangle' }),
    hurt: () => g.beep({ freq: 160, to: 90, duration: 0.15, wave: 'square', volume: 0.6 }),
    bolt: () => g.beep({ freq: 220, to: 440, duration: 0.18, wave: 'triangle', volume: 0.5 }),
    alert: () => g.beep({ freq: 110, to: 160, duration: 0.2, wave: 'square', volume: 0.4 }),
    won: () => g.jingle([523, 659, 784, 1047, 0, 784, 1047], { step: 0.11 }),
    dead: () => g.jingle([392, 330, 262, 196], { step: 0.22, wave: 'triangle' }),
  };

  g.update = (dt) => {
    if (g.pressed('mute')) g.sound.muted = !g.sound.muted;
    if (pause.open) {
      const a = pause.update(g);
      if (a === 'restart') s = fresh('play');
      else if (a === 'title') s = fresh('attract');
      sparks.clear();
      return;
    }
    const idle = s.mode === 'attract' || s.phase !== 'play';
    if (idle && g.pressed('start') && (s.mode === 'attract' || s.endTime > 1)) {
      s = fresh('play');
      sparks.clear();
      return;
    }
    if (s.mode === 'attract' && s.phase !== 'play' && s.endTime > 4) s = fresh('attract');
    if (s.mode === 'play' && s.phase === 'play' && g.pressed('pause')) return pause.show();
    if (g.pressed('map')) showMap = !showMap;

    const controls: KeepControls | undefined =
      s.mode === 'attract'
        ? undefined
        : {
            move: g.input.axis('down', 'up'),
            strafe: g.input.axis('strafeLeft', 'strafeRight') || (g.down('alt') ? g.input.axis('left', 'right') : 0),
            turn: g.down('alt') ? 0 : g.input.axis('left', 'right'),
            fire: g.down('fire'),
          };
    const target = aimedHusk(s);
    const events = stepOrbkeep(s, controls, dt, g.random);
    if (target && (events.includes('hit') || events.includes('kill'))) {
      const at = rc.project(s.player, view, target.x, target.y);
      if (at) {
        const row = view.h / 2 + 0.1 * (rc.focal(view) * rc.aspect) / at.depth;
        sparks.burst(at.col, row, g.random, { count: events.includes('kill') ? 16 : 7, speed: 14, life: 0.45, glyphs: "*+'.,:%#" });
      }
    }
    sparks.step(dt);
    if (s.mode === 'play') for (const e of events) sounds[e]?.();
  };

  const centerText = (row: number, str: string, fg = white) =>
    g.text(Math.floor((g.cols - str.length) / 2), row, str, fg, black);

  g.draw = () => {
    g.clear();
    const p = s.player;
    const attract = s.mode === 'attract';

    // The world: walls, floor and ceiling, then billboards.
    rc.render(g.buffer, s.map, p, view);
    const sprites: Sprite[] = [];
    for (const o of s.orbs) {
      if (o.taken) continue;
      const pulse = 0.5 + 0.5 * Math.sin(g.time * 4 + o.x);
      sprites.push({
        x: o.x,
        y: o.y,
        art: ORB_ART,
        height: 0.32,
        lift: 0.28 + 0.06 * Math.sin(g.time * 2 + o.y),
        color: g.hsl(0.52 + 0.06 * pulse, 0.9, 0.55 + 0.2 * pulse),
        palette: { '@': white },
        glow: true,
      });
    }
    for (const h of s.husks) {
      if (h.state === 'dead') {
        if (h.deadTime < 0.25) sprites.push({ x: h.x, y: h.y, art: HUSK_ART.cast, height: 0.75 * (1 - h.deadTime * 3), color: white });
        else sprites.push({ x: h.x, y: h.y, art: HUSK_REMAINS, height: 0.14, color: huskColor });
        continue;
      }
      const art = h.cast > 0 ? HUSK_ART.cast : Math.floor(h.walk * 5) % 2 === 0 ? HUSK_ART.walkA : HUSK_ART.walkB;
      const flash = h.hurt > 0;
      sprites.push({
        x: h.x,
        y: h.y,
        art,
        height: 0.8,
        color: flash ? white : huskColor,
        palette: flash ? undefined : { o: huskEyes, w: huskEyes, '#': g.rgb(130, 110, 160) },
      });
    }
    for (const b of s.bolts) sprites.push({ x: b.x, y: b.y, art: BOLT_ART, height: 0.16, lift: 0.4, color: g.rgb(255, 150, 60), palette: { '@': g.rgb(255, 240, 160) }, glow: true });
    rc.drawSprites(g.buffer, p, sprites, view);
    sparks.draw(g.buffer, sparkFade);

    // Staff, swaying as you walk; crosshair.
    if (s.phase === 'play') {
      const sway = Math.round(Math.sin(s.walk * 7) * 1.5);
      const bob = Math.abs(Math.round(Math.cos(s.walk * 7)));
      const staff = s.flash > 0 ? STAFF_FIRE : STAFF_IDLE;
      const sx = Math.floor(g.cols / 2) - 3 + 8 + sway;
      const sy = view.y + view.h - staff.length - bob;
      staff.forEach((line, i) => {
        for (let j = 0; j < line.length; j++) {
          const ch = line[j]!;
          if (ch === ' ') continue;
          const tip = i < 2;
          g.char(sx + j, sy + i, ch, tip ? (s.flash > 0 ? g.rgb(255, 255, 180) : orbColor) : g.rgb(160, 120, 80));
        }
      });
      g.char(Math.floor(g.cols / 2), Math.floor(view.y + view.h / 2), '+', aimedHusk(s) ? red : faint);
    }

    // Hurt: the screen's edge flashes red.
    if (s.hurtFlash > 0) {
      const tint = g.rgb(110, 10, 10);
      for (let x = 0; x < view.w; x++) {
        g.buffer.set(x, view.y, '!', red, tint);
        g.buffer.set(x, view.y + view.h - 1, '!', red, tint);
      }
      for (let y = 0; y < view.h; y++) {
        g.buffer.set(view.x, view.y + y, '!', red, tint);
        g.buffer.set(view.x + view.w - 1, view.y + y, '!', red, tint);
      }
    }

    // HUD.
    const hudY = view.y + view.h;
    g.text(0, hudY, '='.repeat(g.cols), faint);
    const hpCells = Math.ceil((p.hp / PLAYER_HP) * 20);
    g.text(1, hudY + 1, 'HEALTH', dim);
    g.text(8, hudY + 1, `[${'#'.repeat(hpCells)}${'.'.repeat(20 - hpCells)}]`, p.hp > 35 ? g.rgb(120, 220, 120) : red);
    g.text(32, hudY + 1, 'ORBS', dim);
    s.orbs.forEach((o, i) => g.char(37 + i * 2, hudY + 1, o.taken ? '@' : 'o', o.taken ? orbColor : faint));
    const secs = Math.floor(s.time);
    g.text(51, hudY + 1, `TIME ${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`, dim);
    g.text(64, hudY + 1, `HUSKS ${s.kills}/${s.husks.length}`, dim);
    g.text(1, hudY + 2, '[WASD/arrows] move  [Q E] strafe  [Space] fire  [Tab] map  [Esc] menu  [M] mute', faint);

    if (showMap) drawMap();

    if (attract) {
      g.rect(10, 7, 60, 14, ' ', white, black);
      const title = 'ORBKEEP';
      const big = { ink: 'self', scaleX: 2 };
      g.banner(Math.floor((g.cols - bannerWidth(title, big)) / 2), 9, title, orbColor, big);
      centerText(16, 'Gather the six orbs. Mind the Husks.', dim);
      centerText(18, '[Enter] or [Space]  start', white);
    } else if (s.phase === 'won') {
      g.rect(14, 10, 52, 12, ' ', white, black);
      const title = 'KEEP LIT';
      g.banner(Math.floor((g.cols - bannerWidth(title, { ink: 'self' })) / 2), 12, title, orbColor, { ink: 'self' });
      centerText(18, `All six orbs in ${secs}s, ${s.kills} husks put down.`, white);
      if (s.endTime > 1) centerText(20, '[Enter] play again', dim);
    } else if (s.phase === 'dead') {
      g.rect(14, 10, 52, 12, ' ', white, black);
      const title = 'FALLEN';
      g.banner(Math.floor((g.cols - bannerWidth(title, { ink: 'self' })) / 2), 12, title, red, { ink: 'self' });
      centerText(18, `${s.orbs.length - orbsLeft(s)} of ${s.orbs.length} orbs gathered.`, white);
      if (s.endTime > 1) centerText(20, '[Enter] try again', dim);
    } else if (s.time < 3) {
      centerText(4, ' Gather the six orbs. ', white);
    }
    pause.draw(g.buffer);
  };

  /** Overhead map, two cells per tile so tiles come out roughly square. */
  function drawMap(): void {
    const { map } = s;
    const ox = Math.floor((g.cols - map.w * 2) / 2);
    const oy = Math.floor((view.h - map.h) / 2);
    const wallColor: Record<string, Color> = { '#': g.rgb(150, 160, 180), '=': g.rgb(210, 110, 80), '%': g.rgb(110, 190, 100), '+': g.rgb(230, 190, 90) };
    g.rect(ox - 1, oy - 1, map.w * 2 + 2, map.h + 2, ' ', white, black);
    for (let y = 0; y < map.h; y++) {
      for (let x = 0; x < map.w; x++) {
        const t = map.tile(x, y);
        if (t === 0) {
          g.text(ox + x * 2, oy + y, ' .', faint, black);
          continue;
        }
        const ch = String.fromCodePoint(t);
        g.text(ox + x * 2, oy + y, ch + ch, wallColor[ch] ?? white, black);
      }
    }
    for (const o of s.orbs) if (!o.taken) g.char(ox + Math.floor(o.x) * 2, oy + Math.floor(o.y), '@', orbColor, black);
    const arrows = ['>', 'v', '<', '^'];
    const dir = Math.round((((s.player.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI / 2)) % 4;
    g.char(ox + Math.floor(s.player.x) * 2, oy + Math.floor(s.player.y), arrows[dir]!, g.color('yellow'), black);
  }
};
