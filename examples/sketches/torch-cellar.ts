import { GridMap, type Light, LightMap, PauseMenu, type SketchSetup, ramps, rgb } from '../../src';

/**
 * Torch cellar: a lighting showcase. The cellar is pitch dark; flickering
 * wall torches, red braziers, pulsing green fungus, a drifting blue wisp and
 * your own lantern add colored light that falls off with distance, is blocked
 * by walls and barrels, and mixes where pools overlap. Each floor cell's
 * glyph comes from how much light reaches it, through the ramp ` .:-=+*#%@`.
 */

export const CELLAR_ROWS = [
  '################################################################################',
  '#T          #                     #T                  #                       T#',
  '#           #       o  o          #                   #       ~~~              #',
  '#     ,     #                     #                   #      ~~~~~             #',
  '#           #         o           #        ##         #       ~~~      G       #',
  '#                                          ##                                  #',
  '#     B                    ~~                                        ,         #',
  '#                         ~~~~             ##                                  #',
  '#           #              ~~         #    ##    #    #        oo              #',
  '#     ,     #                         #          #    #        oo        ,     #',
  '#           #T                        #          #T   #                        #',
  '######  #############    ##############          ######   ##########   #########',
  '#           #                                                     #            #',
  '#   oo      #     ,                                         ,     #    G       #',
  '#   oo      #             ###                    ###              #            #',
  '#           #             ###                    ###              #            #',
  '#T                                                                             #',
  '#           #                                                     #            #',
  '#     G     #             ###        w           ###              #   ,        #',
  '#           #             ###                    ###              #            #',
  '#     ,     #                                                     #            #',
  '#           #       ,                                     ~~      #     oo     #',
  '#           #                                            ~~~~     #     oo     #',
  '####   ######T            ###                    ###     T~~      ###   ########',
  '#           #             ###                    ###              #            #',
  '#    ~~~    #                                                     #     ,      #',
  '#   ~~~~~   #                         ,                           #            #',
  '#    ~~~    #                                                     #            #',
  '#           #####   ##########################   ###########   ####            #',
  '#     ,                  #                              #                      #',
  '#               G        #       o  o      ,            #          B           #',
  '#                        #                              #                      #',
  '#           o          T #                              #T                     #',
  '#           o            #       ~~~~                   #     ,                #',
  '#                        #      ~~~~~~        G         #                      #',
  '#    ,                   #       ~~~~                   #           oo         #',
  '#              @                                                    oo         #',
  '#                        #                              #                      #',
  '#     B                  #             ,                #     G                #',
  '#                        #                              #                      #',
  '#T                       #                              #                      #',
  '################################################################################',
];

/** Barrels block light like walls do, so they throw shadows too. */
const OPAQUE = '#o';

export const COLORS = {
  torch: rgb(255, 140, 50),
  brazier: rgb(255, 55, 35),
  fungus: rgb(70, 255, 120),
  wisp: rgb(70, 130, 255),
  lantern: rgb(255, 236, 200),
} as const;

/** Colors a click cycles through when placing a light. */
export const PLACE_COLORS = [rgb(255, 60, 60), rgb(60, 255, 90), rgb(70, 110, 255), rgb(220, 80, 255), rgb(255, 230, 80), rgb(60, 240, 240)];

export interface CellarLight extends Light {
  kind: 'torch' | 'brazier' | 'fungus' | 'wisp' | 'lantern' | 'placed';
}

export interface Cellar {
  map: GridMap;
  lights: CellarLight[];
  wisp: CellarLight;
  lantern: CellarLight;
  wispHome: { x: number; y: number };
}

export function newCellar(): Cellar {
  const map = GridMap.parse(CELLAR_ROWS, OPAQUE);
  const lights: CellarLight[] = [];
  let seed = 1;
  for (const p of map.find('T')) lights.push({ kind: 'torch', ...p, color: COLORS.torch, radius: 14, intensity: 0.8, flicker: 0.35, seed: seed++ });
  for (const p of map.find('B')) lights.push({ kind: 'brazier', ...p, color: COLORS.brazier, radius: 13, intensity: 0.85, flicker: 0.25, seed: seed++ });
  for (const p of map.find('G')) lights.push({ kind: 'fungus', ...p, color: COLORS.fungus, radius: 9, intensity: 0.6, seed: seed++ });
  const wispHome = map.find('w')[0]!;
  const wisp: CellarLight = { kind: 'wisp', ...wispHome, color: COLORS.wisp, radius: 18, intensity: 0.85 };
  const start = map.find('@')[0]!;
  const lantern: CellarLight = { kind: 'lantern', ...start, color: COLORS.lantern, radius: 17, intensity: 0.8, flicker: 0.08, seed: 99 };
  lights.push(wisp, lantern);
  return { map, lights, wisp, lantern, wispHome };
}

/** The wisp drifts in a slow figure eight around the central hall. */
export function wispAt(home: { x: number; y: number }, t: number): { x: number; y: number } {
  return { x: home.x + Math.sin(t * 0.45) * 17, y: home.y + Math.sin(t * 0.9) * 3.2 };
}

const FLOOR = rgb(225, 215, 200);
const STONE = rgb(200, 190, 175);
const WATER = rgb(120, 190, 255);
const WALL_BG = rgb(70, 62, 54);
const WOOD = rgb(220, 160, 100);
const HUD_ROWS = 3;

export const torchCellar: SketchSetup = (g) => {
  g.input.bind('lantern', ['KeyL']);
  g.input.bind('flicker', ['KeyF']);
  g.input.bind('mono', ['KeyC']);
  g.input.bind('clear', ['KeyR']);
  const pause = new PauseMenu({ credits: g.credits, cols: g.cols, rows: g.rows, restart: true, titleLabel: 'Reset lights' });

  let s = newCellar();
  let flickerOn = true;
  let mono = false;
  let placed = 0;
  /** The lantern walks a loop on its own until a movement key is pressed. */
  let auto = true;
  let autoT = 0;
  const lm = new LightMap(g.cols, g.rows - HUD_ROWS);
  const wall = (x: number, y: number) => s.map.solidCell(x, y);
  const ramp = ramps.standard;

  const reset = () => {
    s = newCellar();
    placed = 0;
    auto = true;
  };

  g.update = (dt) => {
    if (pause.open) {
      const a = pause.update(g);
      if (a === 'restart' || a === 'title') reset();
      return;
    }
    if (g.pressed('pause')) return pause.show();
    if (g.pressed('lantern')) s.lantern.on = s.lantern.on === false;
    if (g.pressed('flicker')) flickerOn = !flickerOn;
    if (g.pressed('mono')) mono = !mono;
    if (g.pressed('clear')) s.lights = s.lights.filter((l) => l.kind !== 'placed');

    // Lantern: arrows or WASD, sliding along walls.
    const mx = (g.down('right') ? 1 : 0) - (g.down('left') ? 1 : 0);
    const my = (g.down('down') ? 1 : 0) - (g.down('up') ? 1 : 0);
    if (mx || my) auto = false;
    if (auto) {
      autoT += dt;
      // Wander the bottom-left vault and back up the west corridor.
      const tx = 15 + Math.sin(autoT * 0.35) * 10;
      const ty = 33 + Math.sin(autoT * 0.5) * 4;
      s.lantern.x += (tx - s.lantern.x) * Math.min(1, dt * 2);
      s.lantern.y += (ty - s.lantern.y) * Math.min(1, dt * 2);
    } else {
      const speed = 14 * dt;
      const nx = s.lantern.x + mx * speed;
      const ny = s.lantern.y + (my * speed) / 2;
      if (!s.map.solid(nx, s.lantern.y)) s.lantern.x = nx;
      if (!s.map.solid(s.lantern.x, ny)) s.lantern.y = ny;
    }

    const w = wispAt(s.wispHome, g.time);
    s.wisp.x = w.x;
    s.wisp.y = w.y;

    // Click places a colored light on the floor; right click takes away the nearest placed one.
    const p = g.pointer;
    if (p.pressed && p.inside && p.y < g.rows - HUD_ROWS && !s.map.solid(p.x, p.y)) {
      s.lights.push({ kind: 'placed', x: p.x, y: p.y, color: PLACE_COLORS[placed++ % PLACE_COLORS.length]!, radius: 13, intensity: 0.85, seed: placed });
      g.beep({ freq: 520 + (placed % 6) * 60, duration: 0.05, wave: 'triangle' });
    }
    if (p.rightPressed && p.inside) {
      let best = -1;
      let bestD = 4;
      s.lights.forEach((l, i) => {
        const d = Math.hypot(l.x - p.x, (l.y - p.y) * 2);
        if (l.kind === 'placed' && d < bestD) {
          bestD = d;
          best = i;
        }
      });
      if (best >= 0) s.lights.splice(best, 1);
    }
  };

  g.draw = () => {
    const t = flickerOn ? g.time : 0;
    lm.clear(rgb(8, 8, 16));
    for (const l of s.lights) {
      if (l.kind === 'fungus') l.intensity = 0.5 + 0.2 * Math.sin(g.time * 1.7 + (l.seed ?? 0));
      if (!flickerOn) {
        const f = l.flicker;
        l.flicker = 0;
        lm.add(l, wall, t);
        l.flicker = f;
      } else lm.add(l, wall, t);
    }

    g.clear();
    const H = g.rows - HUD_ROWS;
    for (let y = 0; y < H; y++) {
      const row = CELLAR_ROWS[y] ?? '';
      for (let x = 0; x < g.cols; x++) {
        const c = row[x] ?? ' ';
        const level = lm.level(x, y);
        if (level < 0.06) {
          // Unlit stone is only just visible, so you can read the cellar's shape.
          if (c === '#') g.char(x, y, '#', rgb(34, 34, 46), rgb(14, 14, 20));
          continue;
        }
        const tint = (base: number) => (mono ? gray(lm.luminance(x, y)) : lm.tint(base, x, y));
        if (c === '#') g.char(x, y, '#', tint(STONE), tint(WALL_BG));
        else if (c === 'o') g.char(x, y, 'o', tint(WOOD));
        else if (c === '~') g.char(x, y, level > 0.5 ? '≈' : '~', tint(WATER));
        else if (c === ',') g.char(x, y, ',', tint(FLOOR));
        else g.char(x, y, ramp.at(Math.min(0.89, level * 0.85)), tint(FLOOR)); // tops out at '%', so '@' stays you
      }
    }
    // The light sources themselves.
    for (const l of s.lights) {
      if (l.on === false) continue;
      const k = flickerOn && l.flicker ? Math.floor(g.time * 9 + (l.seed ?? 0)) % 3 : 0;
      const glyph = l.kind === 'torch' ? '*+*'[k]! : l.kind === 'brazier' ? 'ΨΨW'[k]! : l.kind === 'fungus' ? '♣' : l.kind === 'wisp' ? 'o' : l.kind === 'lantern' ? '@' : '◊';
      g.char(l.x, l.y, glyph, mono ? rgb(255, 255, 255) : l.kind === 'lantern' ? rgb(255, 250, 220) : sourceColor(l.color));
    }
    if (s.lantern.on === false) g.char(s.lantern.x, s.lantern.y, '@', rgb(90, 90, 110));
    else g.char(s.lantern.x, s.lantern.y, '@', rgb(255, 255, 240), rgb(90, 70, 40));

    // HUD.
    const dim = rgb(110, 115, 130);
    const hi = rgb(255, 200, 120);
    g.rect(0, H, g.cols, HUD_ROWS, ' ', dim, rgb(10, 11, 14));
    g.text(1, H, 'TORCH CELLAR', hi, rgb(10, 11, 14));
    g.text(15, H, `${s.lights.filter((l) => l.on !== false).length} lights   ramp " .:-=+*#%"   ${mono ? 'mono' : 'color'}   flicker ${flickerOn ? 'on' : 'off'}`, dim);
    g.text(1, H + 1, 'arrows walk  L lantern  F flicker  C color  click/right click: add/remove light', dim);
    g.text(1, H + 2, 'Colored lights add up where they overlap; walls and barrels cast shadows. Esc', rgb(70, 74, 86));
    pause.draw(g.buffer);
  };
};

/** Mono mode: brightness only, so the glyph ramp does all the work. */
function gray(lum: number): number {
  const v = Math.round(Math.min(1, lum * 1.1) * 235 + 20 * Math.min(1, lum * 4));
  return rgb(v, v, v);
}

/** Brighten a light's color for drawing its source glyph. */
function sourceColor(c: number): number {
  const r = (c >>> 24) & 255;
  const gg = (c >>> 16) & 255;
  const b = (c >>> 8) & 255;
  const m = Math.max(r, gg, b, 1);
  return rgb(Math.min(255, (r * 255) / m + 40), Math.min(255, (gg * 255) / m + 40), Math.min(255, (b * 255) / m + 40));
}
