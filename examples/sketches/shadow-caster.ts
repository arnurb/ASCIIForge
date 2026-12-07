import { GridMap, LightMap, PauseMenu, type SketchSetup, fieldOfView, ramps, reaches, rgb } from '../../src';

/**
 * Shadow caster: drag a lamp around a room of walls and watch hard 2D
 * shadows swing behind every block. Sentries (&) can see the lamp only along
 * a clear line of sight, and gems ($) glint only while light reaches them.
 * Tab switches to sight mode: the lamp becomes an eye, and the room shows
 * what it sees now, what it has seen before (fog of war) and what it never saw.
 */

export const SHADOW_ROWS = [
  '################################################################################',
  '#                                                                              #',
  '#    &                              $                                    &     #',
  '#                                                                              #',
  '#         ####                                         ######                  #',
  '#         ####          $                ##            #                $      #',
  '#         ####                          ####           #                       #',
  '#                                        ##            #      ###              #',
  '#                   ########                                  ###              #',
  '#   $                                        $                                 #',
  '#                                                                       ##     #',
  '#                         ##      ##                                    ##     #',
  '#          #              ##      ##                  $                        #',
  '#          #                                                                   #',
  '#          ##########                     L                   #######          #',
  '#                                                                   #          #',
  '#     $                    ##      ##                           #   #     $    #',
  '#                          ##      ##          ###                  #          #',
  '#                                              ###                             #',
  '#          ###                                 ###           $                 #',
  '#         #####                  $                                  ##         #',
  '#          ###                                                      ##         #',
  '#                     #                                  #                     #',
  '#                     #               ##########         #                     #',
  '#    ##               #                                  #           $         #',
  '#    ##               ######                        ######                     #',
  '#                                                                              #',
  '#             $                                                                #',
  '#                                ##          ##                    ######      #',
  '#                                ##    $     ##                    #    #      #',
  '#                                ##          ##          $         #  $ #      #',
  '#     &          ######          ##############                    ##  ##      #',
  '#                #                                                             #',
  '#                #    $                                       ##               #',
  '#                                                            ####       &      #',
  '#                                                             ##               #',
  '#                                                                              #',
  '#                                                                              #',
  '#                                                                              #',
  '#                                                                              #',
  '#                                                                              #',
  '################################################################################',
];

export type ShadowMode = 'light' | 'sight';

export interface ShadowRoom {
  map: GridMap;
  /** Walls the player added or removed, on top of the map: 1 wall, 0 not. */
  walls: Uint8Array;
  lamp: { x: number; y: number };
  radius: number;
  sentries: { x: number; y: number }[];
  gems: { x: number; y: number }[];
  /** Sight mode memory: 1 for every cell the eye has seen. */
  seen: Uint8Array;
}

export function newShadowRoom(): ShadowRoom {
  const map = GridMap.parse(SHADOW_ROWS, '#');
  const walls = new Uint8Array(map.w * map.h);
  for (let i = 0; i < walls.length; i++) walls[i] = map.cells[i] ? 1 : 0;
  return {
    map,
    walls,
    lamp: map.find('L')[0]!,
    radius: 42,
    sentries: map.find('&'),
    gems: map.find('$'),
    seen: new Uint8Array(map.w * map.h),
  };
}

export function isWall(s: ShadowRoom, cx: number, cy: number): boolean {
  if (cx < 0 || cy < 0 || cx >= s.map.w || cy >= s.map.h) return true;
  return s.walls[cy * s.map.w + cx] === 1;
}

/** Sentries that have a clear line of sight to the lamp within their view range. */
export function sentriesSeeing(s: ShadowRoom, range = 60): { x: number; y: number }[] {
  const wall = (x: number, y: number) => isWall(s, x, y);
  return s.sentries.filter((e) => {
    if (Math.hypot(e.x - s.lamp.x, (e.y - s.lamp.y) * 2) > range) return false;
    return reaches(wall, e.x, e.y, Math.floor(s.lamp.x), Math.floor(s.lamp.y));
  });
}

const HUD_ROWS = 3;
const LAMP = rgb(255, 214, 150);
const SHADOW = rgb(34, 38, 66);
const WALL_DARK = rgb(60, 64, 82);
const WALL_BG = rgb(22, 24, 34);

export const shadowCaster: SketchSetup = (g) => {
  g.input.bind('mode', ['Tab', 'KeyV']);
  g.input.bind('wider', ['BracketRight', 'Equal']);
  g.input.bind('narrower', ['BracketLeft', 'Minus']);
  g.input.bind('clear', ['KeyR']);
  const pause = new PauseMenu({ credits: g.credits, cols: g.cols, rows: g.rows, restart: true, titleLabel: 'Reset room' });

  let s = newShadowRoom();
  let mode: ShadowMode = 'light';
  let auto = true;
  let autoT = 0;
  let dragging = false;
  const H = g.rows - HUD_ROWS;
  const lm = new LightMap(g.cols, H);
  const fov = new Uint8Array(g.cols * H);
  const wall = (x: number, y: number) => isWall(s, x, y);
  const ramp = ramps.standard;

  const moveLamp = (x: number, y: number) => {
    x = Math.max(1, Math.min(g.cols - 1.01, x));
    y = Math.max(1, Math.min(H - 1.01, y));
    // Slide: take each axis that does not end inside a wall.
    if (!wall(Math.floor(x), Math.floor(s.lamp.y))) s.lamp.x = x;
    if (!wall(Math.floor(s.lamp.x), Math.floor(y))) s.lamp.y = y;
  };

  g.update = (dt) => {
    if (pause.open) {
      const a = pause.update(g);
      if (a === 'restart' || a === 'title') {
        s = newShadowRoom();
        auto = true;
      }
      return;
    }
    if (g.pressed('pause')) return pause.show();
    if (g.pressed('mode')) {
      mode = mode === 'light' ? 'sight' : 'light';
      s.seen.fill(0);
    }
    if (g.pressed('wider')) s.radius = Math.min(80, s.radius + 6);
    if (g.pressed('narrower')) s.radius = Math.max(8, s.radius - 6);
    if (g.pressed('clear')) {
      const fresh = newShadowRoom();
      s.walls.set(fresh.walls);
    }

    const p = g.pointer;
    if (p.wheel) s.radius = Math.max(8, Math.min(80, s.radius - Math.sign(p.wheel) * 3));
    const mx = (g.down('right') ? 1 : 0) - (g.down('left') ? 1 : 0);
    const my = (g.down('down') ? 1 : 0) - (g.down('up') ? 1 : 0);
    if (mx || my || p.pressed || p.rightPressed) auto = false;

    if (p.pressed && p.inside && p.y < H) dragging = true;
    if (!p.down) dragging = false;
    if (dragging) {
      // Ease toward the pointer in small steps, so the lamp slides along walls instead of jumping through them.
      for (let i = 0; i < 4; i++) moveLamp(s.lamp.x + (p.x - s.lamp.x) * 0.35, s.lamp.y + (p.y - s.lamp.y) * 0.35);
    } else if (mx || my) {
      moveLamp(s.lamp.x + mx * 22 * dt, s.lamp.y + my * 11 * dt);
    } else if (auto) {
      autoT += dt;
      moveLamp(40 + Math.sin(autoT * 0.31) * 30, 20 + Math.sin(autoT * 0.53 + 1) * 13);
    }

    // Right click builds or knocks down a wall block (the outer wall stays).
    if (p.rightPressed && p.inside) {
      const cx = Math.floor(p.x);
      const cy = Math.floor(p.y);
      if (cx > 0 && cy > 0 && cx < g.cols - 1 && cy < H - 1 && !(cx === Math.floor(s.lamp.x) && cy === Math.floor(s.lamp.y))) {
        const i = cy * g.cols + cx;
        s.walls[i] = s.walls[i] ? 0 : 1;
        g.beep({ freq: s.walls[i] ? 180 : 320, duration: 0.04, wave: 'square' });
      }
    }
  };

  g.draw = () => {
    g.clear();
    fieldOfView(wall, s.lamp.x, s.lamp.y, s.radius, g.cols, H, 2, fov);
    if (mode === 'light') {
      lm.clear(0);
      lm.add({ x: s.lamp.x, y: s.lamp.y, color: LAMP, radius: s.radius, intensity: 1 }, wall);
    } else {
      for (let i = 0; i < fov.length; i++) if (fov[i]) s.seen[i] = 1;
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < g.cols; x++) {
        const i = y * g.cols + x;
        const isW = s.walls[i] === 1;
        if (mode === 'light') {
          const level = lm.level(x, y);
          if (isW) {
            const lit = fov[i] === 1 && level > 0.02;
            g.char(x, y, '#', lit ? lm.tint(rgb(255, 240, 220), x, y) : WALL_DARK, lit ? lm.tint(rgb(110, 90, 60), x, y) : WALL_BG);
          }
          else if (fov[i] && level > 0.04) g.char(x, y, ramp.at(Math.min(0.99, level * 0.9)), lm.tint(rgb(255, 245, 230), x, y));
          else g.char(x, y, (x + y) % 2 ? '.' : ' ', SHADOW);
        } else {
          const near = 1 - Math.min(1, Math.hypot(x + 0.5 - s.lamp.x, (y + 0.5 - s.lamp.y) * 2) / s.radius);
          if (fov[i]) g.char(x, y, isW ? '#' : '.', isW ? rgb(240, 240, 255) : rgb(120 + near * 100, 200 + near * 50, 255), isW ? rgb(60, 80, 110) : undefined);
          else if (s.seen[i]) g.char(x, y, isW ? '#' : '.', isW ? rgb(80, 86, 120) : rgb(40, 46, 80), isW ? rgb(26, 30, 46) : undefined);
        }
      }
    }

    // Gems glint only where light (or sight) reaches them.
    let lit = 0;
    for (const gem of s.gems) {
      const i = Math.floor(gem.y) * g.cols + Math.floor(gem.x);
      const on = fov[i] === 1 && (mode === 'sight' || lm.level(Math.floor(gem.x), Math.floor(gem.y)) > 0.08);
      if (on) lit++;
      const twinkle = Math.sin(g.time * 8 + gem.x) > 0.6;
      if (on) g.char(gem.x, gem.y, twinkle ? '*' : '$', rgb(255, 225, 90));
      else if (mode === 'light' || s.seen[i]) g.char(gem.x, gem.y, '$', rgb(70, 66, 50));
    }

    // Sentries: a red line of sight to the lamp when nothing blocks it.
    const seeing = sentriesSeeing(s);
    for (const e of seeing) {
      g.buffer.line(e.x, e.y, s.lamp.x, s.lamp.y, '·', rgb(255, 70, 70));
    }
    for (const e of s.sentries) {
      const alert = seeing.includes(e);
      g.char(e.x, e.y, '&', alert ? rgb(255, 80, 80) : rgb(130, 140, 170));
      if (alert) g.char(e.x, e.y - 1, '!', rgb(255, 80, 80));
    }

    // The lamp (or the eye).
    if (mode === 'light') g.char(s.lamp.x, s.lamp.y, '☼', rgb(255, 255, 220), rgb(150, 105, 30));
    else g.char(s.lamp.x, s.lamp.y, '@', rgb(220, 245, 255), rgb(30, 70, 110));

    // HUD.
    const dim = rgb(110, 115, 130);
    const bg = rgb(10, 11, 14);
    g.rect(0, H, g.cols, HUD_ROWS, ' ', dim, bg);
    g.text(1, H, 'SHADOW CASTER', rgb(255, 214, 150), bg);
    g.text(16, H, `${mode} mode   radius ${s.radius}   gems lit ${lit}/${s.gems.length}   sentries alerted ${seeing.length}/${s.sentries.length}`, dim, bg);
    g.text(1, H + 1, 'drag/arrows: lamp  right click: wall  wheel or [ ]: radius  Tab: light/sight', dim, bg);
    g.text(1, H + 2, 'A cell is lit only if a straight line from the lamp reaches it.  R walls  Esc', rgb(70, 74, 86), bg);
    pause.draw(g.buffer);
  };
};
