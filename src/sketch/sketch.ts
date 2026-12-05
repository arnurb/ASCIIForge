import { CellBuffer } from '../core/cell-buffer';
import { type Color, type ColorName, hex, hsl, named, rgb } from '../core/color';
import { type Bindings, Input } from '../core/input';
import { FixedStepLoop } from '../core/loop';
import { Random } from '../core/random';
import { Canvas2DRenderer } from '../render/canvas2d';

export interface SketchOptions {
  cols?: number;
  rows?: number;
  /** Simulation steps per second. Default 60. */
  stepRate?: number;
  /** Seed for g.random. Default 1. */
  seed?: number;
  bindings?: Bindings;
  /** Browser only. */
  fontSize?: number;
  fontFamily?: string;
  clearColor?: Color;
}

/**
 * The object a sketch receives: p5.js-style drawing helpers over a CellBuffer.
 * Assign g.update and g.draw in the setup function.
 */
export class Sketch {
  readonly buffer: CellBuffer;
  readonly input: Input;
  readonly random: Random;
  readonly dt: number;
  /** Simulation steps run so far. */
  frame = 0;
  /** Simulation time in seconds. */
  time = 0;
  update: ((dt: number) => void) | undefined;
  draw: (() => void) | undefined;

  constructor(options: SketchOptions = {}) {
    this.buffer = new CellBuffer(options.cols ?? 80, options.rows ?? 45);
    this.input = new Input(options.bindings);
    this.random = new Random(options.seed ?? 1);
    this.dt = 1 / (options.stepRate ?? 60);
  }

  get cols(): number {
    return this.buffer.cols;
  }

  get rows(): number {
    return this.buffer.rows;
  }

  clear(ch: string | number = ' ', fg: Color = named.white, bg: Color = named.transparent): void {
    this.buffer.clear(typeof ch === 'number' ? ch : (ch.codePointAt(0) ?? 32), fg, bg);
  }

  char(x: number, y: number, ch: string | number, fg?: Color, bg?: Color): void {
    this.buffer.set(x, y, ch, fg, bg);
  }

  text(x: number, y: number, str: string, fg?: Color, bg?: Color): void {
    this.buffer.text(x, y, str, fg, bg);
  }

  rect(x: number, y: number, w: number, h: number, ch: string | number, fg?: Color, bg?: Color): void {
    this.buffer.rect(x, y, w, h, ch, fg, bg);
  }

  line(x0: number, y0: number, x1: number, y1: number, ch: string | number, fg?: Color, bg?: Color): void {
    this.buffer.line(x0, y0, x1, y1, ch, fg, bg);
  }

  /** A named color ('yellow') or hex string ('#ffcc00'). */
  color(value: ColorName | `#${string}`): Color {
    return value.startsWith('#') ? hex(value) : named[value as ColorName];
  }

  rgb(r: number, g: number, b: number, a?: number): Color {
    return rgb(r, g, b, a);
  }

  hsl(h: number, s: number, l: number): Color {
    return hsl(h, s, l);
  }

  /** Raw key held, by KeyboardEvent.code ('ArrowUp', 'KeyW'). */
  key(code: string): boolean {
    return this.input.key(code);
  }

  down(action: string): boolean {
    return this.input.down(action);
  }

  pressed(action: string): boolean {
    return this.input.pressed(action);
  }

  /** @internal one simulation step. */
  _step(dt: number): void {
    this.update?.(dt);
    this.frame++;
    this.time += dt;
    this.input.endStep();
  }

  /** @internal one draw. */
  _draw(): void {
    this.draw?.();
  }
}

export type SketchSetup = (g: Sketch) => void;

/** Create a sketch with no display, for tests, tools and servers. */
export function headless(options: SketchOptions, setup: SketchSetup): { g: Sketch; loop: FixedStepLoop } {
  const g = new Sketch(options);
  setup(g);
  const loop = new FixedStepLoop(
    { update: (dt) => g._step(dt), render: () => g._draw() },
    { stepRate: options.stepRate },
  );
  return { g, loop };
}

export interface SketchHandle {
  g: Sketch;
  loop: FixedStepLoop;
  renderer: Canvas2DRenderer;
  stop(): void;
}

/** Create a sketch, mount a canvas in `parent` (default document.body) and start it. */
export function sketch(options: SketchOptions, setup: SketchSetup, parent?: HTMLElement): SketchHandle {
  const g = new Sketch(options);
  const canvas = document.createElement('canvas');
  canvas.className = 'asciiforge';
  (parent ?? document.body).appendChild(canvas);
  const renderer = new Canvas2DRenderer(g.buffer, canvas, {
    fontSize: options.fontSize,
    fontFamily: options.fontFamily,
    clearColor: options.clearColor,
  });
  g.input.attach(window);
  setup(g);
  const loop = new FixedStepLoop(
    {
      update: (dt) => g._step(dt),
      render: () => {
        g._draw();
        renderer.present();
      },
    },
    { stepRate: options.stepRate },
  );
  loop.start();
  return {
    g,
    loop,
    renderer,
    stop() {
      loop.stop();
      g.input.dispose();
      canvas.remove();
    },
  };
}
