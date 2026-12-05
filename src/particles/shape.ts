/** An area in world units: a circle or an axis-aligned rectangle. */
export type Shape =
  | { kind: 'circle'; x: number; y: number; r: number }
  | { kind: 'rect'; x: number; y: number; w: number; h: number };

export function circle(x: number, y: number, r: number): Shape {
  return { kind: 'circle', x, y, r };
}

export function rect(x: number, y: number, w: number, h: number): Shape {
  return { kind: 'rect', x, y, w, h };
}

export function inside(s: Shape, px: number, py: number): boolean {
  if (s.kind === 'circle') {
    const dx = px - s.x;
    const dy = py - s.y;
    return dx * dx + dy * dy <= s.r * s.r;
  }
  return px >= s.x && py >= s.y && px < s.x + s.w && py < s.y + s.h;
}
