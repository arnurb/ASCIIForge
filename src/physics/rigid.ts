/**
 * 2D rigid bodies: circles and boxes that rotate, fall, stack, slide and
 * bounce. A small impulse solver in the style of Box2D Lite: contacts from
 * separating-axis tests with edge clipping, sequential impulses with friction
 * and restitution, warm starting so stacks settle, and sleeping so settled
 * piles stop costing time.
 *
 * Units are free; the demos use square world units where one column is 1
 * and one row is 2, so shapes look right on screen. y grows downward, so
 * gravity is positive.
 */

export interface Vec {
  x: number;
  y: number;
}

export type BodyShape = { kind: 'circle'; r: number } | { kind: 'box'; hw: number; hh: number };

export interface BodyOptions {
  x: number;
  y: number;
  shape: BodyShape;
  angle?: number;
  vx?: number;
  vy?: number;
  spin?: number;
  /** Mass per unit area. 0 makes the body static (walls, floors). Default 1. */
  density?: number;
  /** Bounciness, 0..1. The higher of two bodies wins. Default 0.2. */
  restitution?: number;
  /** Coulomb friction. Two bodies combine as the square root of the product. Default 0.5. */
  friction?: number;
  /** Anything the game wants to keep on the body (a glyph, a color). */
  tag?: string;
}

export class RigidBody {
  readonly id: number;
  x: number;
  y: number;
  angle: number;
  vx: number;
  vy: number;
  /** Angular velocity, radians per second. */
  w: number;
  shape: BodyShape;
  invMass: number;
  invInertia: number;
  restitution: number;
  friction: number;
  tag: string | undefined;
  /** Seconds the body has been nearly still; it sleeps past RigidWorld.sleepTime. */
  idle = 0;
  asleep = false;
  /** Local vertices for boxes (counter-clockwise on screen with y down: TL, TR, BR, BL) and their outward normals. */
  readonly verts: Vec[] = [];
  readonly normals: Vec[] = [];

  constructor(id: number, o: BodyOptions) {
    this.id = id;
    this.x = o.x;
    this.y = o.y;
    this.angle = o.angle ?? 0;
    this.vx = o.vx ?? 0;
    this.vy = o.vy ?? 0;
    this.w = o.spin ?? 0;
    this.shape = o.shape;
    this.restitution = o.restitution ?? 0.2;
    this.friction = o.friction ?? 0.5;
    this.tag = o.tag;
    const density = o.density ?? 1;
    let mass: number;
    let inertia: number;
    if (o.shape.kind === 'circle') {
      mass = density * Math.PI * o.shape.r * o.shape.r;
      inertia = 0.5 * mass * o.shape.r * o.shape.r;
    } else {
      const { hw, hh } = o.shape;
      mass = density * 4 * hw * hh;
      inertia = (mass * (4 * hw * hw + 4 * hh * hh)) / 12;
      this.verts.push({ x: -hw, y: -hh }, { x: hw, y: -hh }, { x: hw, y: hh }, { x: -hw, y: hh });
      this.normals.push({ x: 0, y: -1 }, { x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 });
    }
    this.invMass = density > 0 ? 1 / mass : 0;
    this.invInertia = density > 0 ? 1 / inertia : 0;
  }

  /** Inverse mass the solver uses: a sleeping body acts as if it were static until something wakes it. */
  get im(): number {
    return this.asleep ? 0 : this.invMass;
  }

  get ii(): number {
    return this.asleep ? 0 : this.invInertia;
  }

  get isStatic(): boolean {
    return this.invMass === 0;
  }

  /** Radius of a circle that holds the whole shape. */
  get bound(): number {
    return this.shape.kind === 'circle' ? this.shape.r : Math.hypot(this.shape.hw, this.shape.hh);
  }

  /** A world point in this body's frame. */
  toLocal(px: number, py: number): Vec {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    const dx = px - this.x;
    const dy = py - this.y;
    return { x: c * dx + s * dy, y: -s * dx + c * dy };
  }

  /** A point in this body's frame, in world coordinates. */
  toWorld(lx: number, ly: number): Vec {
    const c = Math.cos(this.angle);
    const s = Math.sin(this.angle);
    return { x: this.x + c * lx - s * ly, y: this.y + s * lx + c * ly };
  }

  /** True when the world point is inside the shape. */
  contains(px: number, py: number): boolean {
    const p = this.toLocal(px, py);
    if (this.shape.kind === 'circle') return p.x * p.x + p.y * p.y <= this.shape.r * this.shape.r;
    return Math.abs(p.x) <= this.shape.hw && Math.abs(p.y) <= this.shape.hh;
  }

  /** Push the body with an impulse at a world point. */
  applyImpulse(jx: number, jy: number, px = this.x, py = this.y): void {
    this.vx += jx * this.invMass;
    this.vy += jy * this.invMass;
    this.w += ((px - this.x) * jy - (py - this.y) * jx) * this.invInertia;
    this.wake();
  }

  wake(): void {
    this.asleep = false;
    this.idle = 0;
  }
}

interface ContactPoint {
  x: number;
  y: number;
  /** Penetration depth (positive when overlapping). */
  pen: number;
  /** Which features touched, so impulses carry over between steps (warm starting). */
  key: number;
  jn: number;
  jt: number;
  /** True on the first step of a touch (nothing to warm start from). */
  fresh: boolean;
  massN: number;
  massT: number;
  bias: number;
}

export interface Contact {
  a: RigidBody;
  b: RigidBody;
  /** Unit normal pointing from a to b. */
  nx: number;
  ny: number;
  points: ContactPoint[];
  /** @internal effective-mass matrix for solving two points together. */
  block?: [number, number, number];
}

export interface RigidWorldOptions {
  gravity?: number;
  /** Velocity iterations per step: more makes stacks stiffer. Default 10. */
  iterations?: number;
  /** Let still bodies sleep. Default true. */
  sleep?: boolean;
}

function point(x: number, y: number, pen: number, key: number): ContactPoint {
  return { x, y, pen, key, jn: 0, jt: 0, fresh: true, massN: 0, massT: 0, bias: 0 };
}

/**
 * Contacts are kept while bodies are this close but not yet touching
 * (speculative contacts), so resting stacks never lose a contact for a step
 * and the warm-started impulses carry over.
 */
const MARGIN = 0.15;

function collideCircles(a: RigidBody, b: RigidBody, ra: number, rb: number): Contact | undefined {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d2 = dx * dx + dy * dy;
  const r = ra + rb;
  if (d2 >= (r + MARGIN) * (r + MARGIN)) return undefined;
  const d = Math.sqrt(d2);
  const nx = d > 1e-9 ? dx / d : 0;
  const ny = d > 1e-9 ? dy / d : 1;
  return { a, b, nx, ny, points: [point(a.x + nx * (ra - (r - d) / 2), a.y + ny * (ra - (r - d) / 2), r - d, 0)] };
}

/** Box a against circle b. */
function collideBoxCircle(a: RigidBody, b: RigidBody, r: number): Contact | undefined {
  if (a.shape.kind !== 'box') return undefined;
  const { hw, hh } = a.shape;
  const p = a.toLocal(b.x, b.y);
  const cx = Math.max(-hw, Math.min(hw, p.x));
  const cy = Math.max(-hh, Math.min(hh, p.y));
  let nx: number;
  let ny: number;
  let pen: number;
  let qx = cx;
  let qy = cy;
  const inside = cx === p.x && cy === p.y;
  if (inside) {
    // Centre inside the box: push out through the nearest face.
    const ox = hw - Math.abs(p.x);
    const oy = hh - Math.abs(p.y);
    if (ox < oy) {
      nx = Math.sign(p.x) || 1;
      ny = 0;
      qx = nx * hw;
      pen = ox + r;
    } else {
      nx = 0;
      ny = Math.sign(p.y) || 1;
      qy = ny * hh;
      pen = oy + r;
    }
  } else {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const d = Math.hypot(dx, dy);
    if (d >= r + MARGIN) return undefined;
    nx = dx / d;
    ny = dy / d;
    pen = r - d;
  }
  const c = Math.cos(a.angle);
  const s = Math.sin(a.angle);
  const wn = { x: c * nx - s * ny, y: s * nx + c * ny };
  const q = a.toWorld(qx, qy);
  return { a, b, nx: wn.x, ny: wn.y, points: [point(q.x, q.y, pen, 0)] };
}

function worldVerts(b: RigidBody): Vec[] {
  return b.verts.map((v) => b.toWorld(v.x, v.y));
}

function worldNormals(b: RigidBody): Vec[] {
  const c = Math.cos(b.angle);
  const s = Math.sin(b.angle);
  return b.normals.map((n) => ({ x: c * n.x - s * n.y, y: s * n.x + c * n.y }));
}

/** Deepest separation along a's face normals: the best face and its (negative when overlapping) distance. */
function maxSeparation(va: Vec[], na: Vec[], vb: Vec[]): { face: number; sep: number } {
  let best = { face: 0, sep: -Infinity };
  for (let i = 0; i < na.length; i++) {
    const n = na[i]!;
    const v = va[i]!;
    let min = Infinity;
    for (const p of vb) min = Math.min(min, (p.x - v.x) * n.x + (p.y - v.y) * n.y);
    if (min > best.sep) best = { face: i, sep: min };
  }
  return best;
}

function clip(seg: [Vec & { k: number }, Vec & { k: number }], nx: number, ny: number, offset: number): (Vec & { k: number })[] {
  const out: (Vec & { k: number })[] = [];
  const d0 = nx * seg[0].x + ny * seg[0].y - offset;
  const d1 = nx * seg[1].x + ny * seg[1].y - offset;
  if (d0 <= 0) out.push(seg[0]);
  if (d1 <= 0) out.push(seg[1]);
  if (d0 * d1 < 0) {
    const t = d0 / (d0 - d1);
    out.push({ x: seg[0].x + (seg[1].x - seg[0].x) * t, y: seg[0].y + (seg[1].y - seg[0].y) * t, k: d0 > 0 ? seg[0].k : seg[1].k });
  }
  return out;
}

function collideBoxes(a: RigidBody, b: RigidBody): Contact | undefined {
  const va = worldVerts(a);
  const vb = worldVerts(b);
  const na = worldNormals(a);
  const nb = worldNormals(b);
  const sa = maxSeparation(va, na, vb);
  if (sa.sep > MARGIN) return undefined;
  const sb = maxSeparation(vb, nb, va);
  if (sb.sep > MARGIN) return undefined;
  // Prefer a's face unless b's is clearly better, to keep the choice stable between steps.
  const flip = sb.sep > sa.sep * 0.95 + 0.01;
  const [refV, refN, incV, incN, face] = flip ? [vb, nb, va, na, sb.face] : [va, na, vb, nb, sa.face];
  const n = refN[face]!;
  // Incident face: the one on the other body most opposed to the reference normal.
  let inc = 0;
  let minDot = Infinity;
  for (let i = 0; i < incN.length; i++) {
    const d = incN[i]!.x * n.x + incN[i]!.y * n.y;
    if (d < minDot) {
      minDot = d;
      inc = i;
    }
  }
  const i2 = (inc + 1) % incV.length;
  let seg: (Vec & { k: number })[] = [
    { ...incV[inc]!, k: inc },
    { ...incV[i2]!, k: i2 },
  ];
  const r1 = refV[face]!;
  const r2 = refV[(face + 1) % refV.length]!;
  const tx = r2.x - r1.x;
  const ty = r2.y - r1.y;
  const tl = Math.hypot(tx, ty);
  const ux = tx / tl;
  const uy = ty / tl;
  // Clip against the two side planes of the reference face.
  seg = clip(seg as [Vec & { k: number }, Vec & { k: number }], -ux, -uy, -(ux * r1.x + uy * r1.y));
  if (seg.length < 2) return undefined;
  seg = clip(seg as [Vec & { k: number }, Vec & { k: number }], ux, uy, ux * r2.x + uy * r2.y);
  if (seg.length < 2) return undefined;
  const refOff = n.x * r1.x + n.y * r1.y;
  const points: ContactPoint[] = [];
  for (const p of seg) {
    const sep = n.x * p.x + n.y * p.y - refOff;
    // Contact halfway between the incident point and the reference face.
    if (sep <= MARGIN) points.push(point(p.x - (n.x * sep) / 2, p.y - (n.y * sep) / 2, -sep, (flip ? 100 : 0) + face * 10 + p.k));
  }
  if (!points.length) return undefined;
  // Normal must point from a to b.
  return flip ? { a, b, nx: -n.x, ny: -n.y, points } : { a, b, nx: n.x, ny: n.y, points };
}

/** Contact between two bodies, or undefined when they do not touch. */
export function collideBodies(a: RigidBody, b: RigidBody): Contact | undefined {
  const sa = a.shape;
  const sb = b.shape;
  if (sa.kind === 'circle' && sb.kind === 'circle') return collideCircles(a, b, sa.r, sb.r);
  if (sa.kind === 'box' && sb.kind === 'circle') return collideBoxCircle(a, b, sb.r);
  if (sa.kind === 'circle' && sb.kind === 'box') {
    const c = collideBoxCircle(b, a, sa.r);
    if (!c) return undefined;
    return { a, b, nx: -c.nx, ny: -c.ny, points: c.points };
  }
  return collideBoxes(a, b);
}

/**
 * A pin joint: two bodies share one point and may swing freely around it
 * (a hinge). Chains, bridges, pendulums and ragdolls are made of these.
 * Pin a body to the world by joining it to a static body.
 */
export class RigidJoint {
  readonly a: RigidBody;
  readonly b: RigidBody;
  /** The anchor in each body's own frame. */
  readonly localA: Vec;
  readonly localB: Vec;
  /** 0 = rigid; higher lets the joint stretch like a stiff spring. */
  softness: number;
  /** Accumulated impulse, kept between steps (warm starting). */
  px = 0;
  py = 0;
  private m11 = 0;
  private m12 = 0;
  private m22 = 0;
  private rax = 0;
  private ray = 0;
  private rbx = 0;
  private rby = 0;
  private bx = 0;
  private by = 0;

  constructor(a: RigidBody, b: RigidBody, anchorX: number, anchorY: number, softness = 0) {
    this.a = a;
    this.b = b;
    this.localA = a.toLocal(anchorX, anchorY);
    this.localB = b.toLocal(anchorX, anchorY);
    this.softness = softness;
  }

  /** The anchor on each body, in world coordinates (they drift apart a little under load). */
  anchors(): [Vec, Vec] {
    return [this.a.toWorld(this.localA.x, this.localA.y), this.b.toWorld(this.localB.x, this.localB.y)];
  }

  /** @internal */
  prepare(invDt: number): void {
    const { a, b } = this;
    const [pa, pb] = this.anchors();
    this.rax = pa.x - a.x;
    this.ray = pa.y - a.y;
    this.rbx = pb.x - b.x;
    this.rby = pb.y - b.y;
    const im = a.im + b.im;
    const k11 = im + a.ii * this.ray * this.ray + b.ii * this.rby * this.rby + this.softness;
    const k12 = -a.ii * this.rax * this.ray - b.ii * this.rbx * this.rby;
    const k22 = im + a.ii * this.rax * this.rax + b.ii * this.rbx * this.rbx + this.softness;
    const det = k11 * k22 - k12 * k12;
    const inv = det !== 0 ? 1 / det : 0;
    this.m11 = k22 * inv;
    this.m12 = -k12 * inv;
    this.m22 = k11 * inv;
    this.bx = -0.2 * invDt * (pb.x - pa.x);
    this.by = -0.2 * invDt * (pb.y - pa.y);
    this.push(this.px, this.py);
  }

  /** @internal */
  solve(): void {
    const { a, b } = this;
    const dvx = b.vx - b.w * this.rby - a.vx + a.w * this.ray;
    const dvy = b.vy + b.w * this.rbx - a.vy - a.w * this.rax;
    const ex = this.bx - dvx - this.softness * this.px;
    const ey = this.by - dvy - this.softness * this.py;
    const jx = this.m11 * ex + this.m12 * ey;
    const jy = this.m12 * ex + this.m22 * ey;
    this.push(jx, jy);
    this.px += jx;
    this.py += jy;
  }

  private push(jx: number, jy: number): void {
    const { a, b } = this;
    a.vx -= jx * a.im;
    a.vy -= jy * a.im;
    a.w -= (this.rax * jy - this.ray * jx) * a.ii;
    b.vx += jx * b.im;
    b.vy += jy * b.im;
    b.w += (this.rbx * jy - this.rby * jx) * b.ii;
  }
}

const SLOP = 0.02;
const BAUMGARTE = 0.2;

/**
 * A world of rigid bodies. Call step(dt) at a fixed rate. Bodies with
 * density 0 are static and never move: use them for floors and walls.
 */
export class RigidWorld {
  bodies: RigidBody[] = [];
  joints: RigidJoint[] = [];
  gravity: number;
  iterations: number;
  sleep: boolean;
  /** Seconds of stillness before a body sleeps. */
  sleepTime = 0.6;
  /** Speed below which a body counts as still. */
  sleepSpeed = 0.6;
  /** Closing speed below which impacts do not bounce, so resting bodies stay put. */
  bounceSpeed = 3;
  /** Speed at which a moving body wakes a sleeping one it touches. */
  wakeSpeed = 3;
  /** Contacts from the last step, for drawing and for games that react to hits. */
  contacts: Contact[] = [];
  private nextId = 1;
  private cache = new Map<number, Contact>();

  constructor(options: RigidWorldOptions = {}) {
    this.gravity = options.gravity ?? 30;
    this.iterations = options.iterations ?? 10;
    this.sleep = options.sleep ?? true;
  }

  add(options: BodyOptions): RigidBody {
    const b = new RigidBody(this.nextId++, options);
    this.bodies.push(b);
    return b;
  }

  /** Pin two bodies together at a world point, like a hinge. */
  join(a: RigidBody, b: RigidBody, anchorX: number, anchorY: number, softness = 0): RigidJoint {
    const j = new RigidJoint(a, b, anchorX, anchorY, softness);
    this.joints.push(j);
    a.wake();
    b.wake();
    return j;
  }

  removeJoint(joint: RigidJoint): void {
    this.joints = this.joints.filter((j) => j !== joint);
    joint.a.wake();
    joint.b.wake();
  }

  /** Remove a body and every joint on it. */
  remove(body: RigidBody): void {
    this.bodies = this.bodies.filter((b) => b !== body);
    this.joints = this.joints.filter((j) => j.a !== body && j.b !== body);
    for (const b of this.bodies) b.wake();
  }

  /** The topmost dynamic body containing a world point. */
  pick(x: number, y: number): RigidBody | undefined {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i]!;
      if (!b.isStatic && b.contains(x, y)) return b;
    }
    return undefined;
  }

  /** Wake every body, for instance after gravity or materials change. */
  wakeAll(): void {
    for (const b of this.bodies) b.wake();
  }

  step(dt: number): void {
    const bodies = this.bodies;
    // 1. Forces.
    for (const b of bodies) {
      if (b.isStatic || b.asleep) continue;
      b.vy += this.gravity * dt;
    }

    // 2. Contacts (broad phase by bounding circles).
    const contacts: Contact[] = [];
    const next = new Map<number, Contact>();
    // Bodies joined together do not collide with each other (links of a chain overlap at the pins).
    const joined = new Set<number>();
    for (const j of this.joints) {
      joined.add(Math.min(j.a.id, j.b.id) * 65536 + Math.max(j.a.id, j.b.id));
    }
    for (let i = 0; i < bodies.length; i++) {
      const a = bodies[i]!;
      for (let j = i + 1; j < bodies.length; j++) {
        const b = bodies[j]!;
        if (a.isStatic && b.isStatic) continue;
        if (joined.size && joined.has(Math.min(a.id, b.id) * 65536 + Math.max(a.id, b.id))) continue;
        if ((a.asleep || a.isStatic) && (b.asleep || b.isStatic)) {
          // Sleeping pairs keep their old contact so a wake-up is smooth.
          const key = a.id * 65536 + b.id;
          const old = this.cache.get(key);
          if (old) next.set(key, old);
          continue;
        }
        const r = a.bound + b.bound;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        if (dx * dx + dy * dy > r * r) continue;
        const c = collideBodies(a, b);
        if (!c) continue;
        // A sleeper wakes only when something hits it with some speed; gentle resting contact keeps it asleep.
        const speed = (q: RigidBody) => Math.hypot(q.vx, q.vy) + Math.abs(q.w) * q.bound;
        if (a.asleep && !b.isStatic && !b.asleep && speed(b) > this.wakeSpeed) a.wake();
        if (b.asleep && !a.isStatic && !a.asleep && speed(a) > this.wakeSpeed) b.wake();
        const key = a.id * 65536 + b.id;
        const old = this.cache.get(key);
        if (old) {
          for (const p of c.points) {
            const q = old.points.find((o) => o.key === p.key);
            if (q) {
              p.jn = q.jn;
              p.jt = q.jt;
              p.fresh = false;
            }
          }
        }
        next.set(key, c);
        contacts.push(c);
      }
    }
    this.cache = next;
    this.contacts = contacts;

    // 3. Prepare: effective masses, bounce and position bias, warm start.
    const inv = 1 / dt;
    // A joint keeps its two bodies awake together.
    for (const j of this.joints) {
      if (j.a.asleep && !j.b.asleep && !j.b.isStatic) j.a.wake();
      if (j.b.asleep && !j.a.asleep && !j.a.isStatic) j.b.wake();
    }
    const joints = this.joints.filter((j) => !((j.a.asleep || j.a.isStatic) && (j.b.asleep || j.b.isStatic)));
    for (const j of joints) j.prepare(inv);
    for (const c of contacts) {
      const { a, b, nx, ny } = c;
      const tx = -ny;
      const ty = nx;
      const e = Math.max(a.restitution, b.restitution);
      c.block = undefined;
      if (c.points.length === 2) {
        const [p1, p2] = c.points as [ContactPoint, ContactPoint];
        const rn = (p: ContactPoint, q: RigidBody) => (p.x - q.x) * ny - (p.y - q.y) * nx;
        const m = a.im + b.im;
        const k11 = m + a.ii * rn(p1, a) ** 2 + b.ii * rn(p1, b) ** 2;
        const k22 = m + a.ii * rn(p2, a) ** 2 + b.ii * rn(p2, b) ** 2;
        const k12 = m + a.ii * rn(p1, a) * rn(p2, a) + b.ii * rn(p1, b) * rn(p2, b);
        // Only when well conditioned; nearly parallel points fall back to one at a time.
        if (k11 * k11 < 1000 * (k11 * k22 - k12 * k12)) c.block = [k11, k12, k22];
      }
      for (const p of c.points) {
        const rax = p.x - a.x;
        const ray = p.y - a.y;
        const rbx = p.x - b.x;
        const rby = p.y - b.y;
        const rna = rax * ny - ray * nx;
        const rnb = rbx * ny - rby * nx;
        p.massN = 1 / (a.im + b.im + a.ii * rna * rna + b.ii * rnb * rnb);
        const rta = rax * ty - ray * tx;
        const rtb = rbx * ty - rby * tx;
        p.massT = 1 / (a.im + b.im + a.ii * rta * rta + b.ii * rtb * rtb);
        const rvx = b.vx - b.w * rby - (a.vx - a.w * ray);
        const rvy = b.vy + b.w * rbx - (a.vy + a.w * rax);
        const vn = rvx * nx + rvy * ny;
        // Overlapping: push apart gently. Not yet touching: allow closing the gap this step, no more.
        p.bias = p.pen >= 0 ? BAUMGARTE * inv * Math.max(0, p.pen - SLOP) : p.pen * inv;
        // Bounce only on a new impact, never inside a resting stack.
        if (p.fresh && vn < -this.bounceSpeed && p.pen > -SLOP) p.bias = Math.max(p.bias, -e * vn);
      }
    }
    // Warm start: replay last step's impulses, once every bias is known.
    for (const c of contacts) {
      const { a, b, nx, ny } = c;
      for (const p of c.points) {
        const jx = nx * p.jn - ny * p.jt;
        const jy = ny * p.jn + nx * p.jt;
        a.vx -= jx * a.im;
        a.vy -= jy * a.im;
        a.w -= ((p.x - a.x) * jy - (p.y - a.y) * jx) * a.ii;
        b.vx += jx * b.im;
        b.vy += jy * b.im;
        b.w += ((p.x - b.x) * jy - (p.y - b.y) * jx) * b.ii;
      }
    }

    // 4. Sequential impulses: friction first, then the normal, which matters more.
    for (let it = 0; it < this.iterations; it++) {
      for (const j of joints) j.solve();
      for (const c of contacts) {
        const { a, b, nx, ny } = c;
        const tx = -ny;
        const ty = nx;
        const mu = Math.sqrt(a.friction * b.friction);
        const apply = (p: ContactPoint, jx: number, jy: number) => {
          a.vx -= jx * a.im;
          a.vy -= jy * a.im;
          a.w -= ((p.x - a.x) * jy - (p.y - a.y) * jx) * a.ii;
          b.vx += jx * b.im;
          b.vy += jy * b.im;
          b.w += ((p.x - b.x) * jy - (p.y - b.y) * jx) * b.ii;
        };
        const relVel = (p: ContactPoint, dx: number, dy: number) => {
          const rvx = b.vx - b.w * (p.y - b.y) - (a.vx - a.w * (p.y - a.y));
          const rvy = b.vy + b.w * (p.x - b.x) - (a.vy + a.w * (p.x - a.x));
          return rvx * dx + rvy * dy;
        };
        for (const p of c.points) {
          const vt = relVel(p, tx, ty);
          const maxF = mu * p.jn;
          const jt0 = p.jt;
          p.jt = Math.max(-maxF, Math.min(maxF, jt0 - p.massT * vt));
          const d = p.jt - jt0;
          apply(p, tx * d, ty * d);
        }
        if (c.points.length === 2 && c.block) {
          // Two points solved together (a small LCP), so neither point's push tips the body before the other acts.
          const p1 = c.points[0]!;
          const p2 = c.points[1]!;
          const [k11, k12, k22] = c.block;
          const a1 = p1.jn;
          const a2 = p2.jn;
          const b1 = relVel(p1, nx, ny) - p1.bias - (k11 * a1 + k12 * a2);
          const b2 = relVel(p2, nx, ny) - p2.bias - (k12 * a1 + k22 * a2);
          const det = k11 * k22 - k12 * k12;
          let x1 = -(k22 * b1 - k12 * b2) / det;
          let x2 = -(k11 * b2 - k12 * b1) / det;
          if (!(x1 >= 0 && x2 >= 0)) {
            x1 = -b1 / k11;
            x2 = 0;
            if (!(x1 >= 0 && k12 * x1 + b2 >= 0)) {
              x1 = 0;
              x2 = -b2 / k22;
              if (!(x2 >= 0 && k12 * x2 + b1 >= 0)) {
                x1 = 0;
                x2 = 0;
                if (!(b1 >= 0 && b2 >= 0)) continue; // no valid solution this pass; keep the old impulses
              }
            }
          }
          const d1 = x1 - a1;
          const d2 = x2 - a2;
          apply(p1, nx * d1, ny * d1);
          apply(p2, nx * d2, ny * d2);
          p1.jn = x1;
          p2.jn = x2;
        } else {
          for (const p of c.points) {
            const vn = relVel(p, nx, ny);
            const jn0 = p.jn;
            p.jn = Math.max(jn0 + p.massN * (-vn + p.bias), 0);
            const d = p.jn - jn0;
            apply(p, nx * d, ny * d);
          }
        }
      }
    }

    // 5. Move, and put still bodies to sleep.
    for (const b of bodies) {
      if (b.isStatic || b.asleep) continue;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.w * dt;
      if (!this.sleep) continue;
      const still = b.vx * b.vx + b.vy * b.vy < this.sleepSpeed * this.sleepSpeed && Math.abs(b.w) < this.sleepSpeed * 0.5;
      b.idle = still ? b.idle + dt : 0;
      if (b.idle > this.sleepTime) {
        b.asleep = true;
        b.vx = b.vy = b.w = 0;
      }
    }
  }
}
