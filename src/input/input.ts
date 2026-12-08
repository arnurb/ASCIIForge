import { defaultTarget, listenKeys } from '../platform/keyboard';

/**
 * Action-based input. Games ask about actions ('left', 'fire'), never key codes,
 * so bindings can change without touching game code.
 *
 * Keys use KeyboardEvent.code names ('ArrowLeft', 'KeyA', 'Space').
 */
export type Bindings = Record<string, readonly string[]>;

export const defaultBindings: Bindings = {
  left: ['ArrowLeft', 'KeyA'],
  right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'],
  down: ['ArrowDown', 'KeyS'],
  fire: ['Space', 'KeyJ'],
  alt: ['ShiftLeft', 'KeyK'],
  pause: ['Escape', 'KeyP'],
};

export class Input {
  private readonly held = new Set<string>();
  private readonly pressedThisStep = new Set<string>();
  private readonly releasedThisStep = new Set<string>();
  private bindings: Map<string, readonly string[]>;
  private detach: (() => void) | undefined;
  /** Printable characters typed during the current step, for text fields. */
  typed = '';

  constructor(bindings: Bindings = defaultBindings) {
    this.bindings = new Map(Object.entries(bindings));
  }

  bind(action: string, keys: readonly string[]): void {
    this.bindings.set(action, keys);
  }

  /** Feed a raw key event. Called by attach() in browsers and directly in tests. */
  keyDown(code: string, key?: string): void {
    if (key !== undefined && [...key].length === 1) this.typed += key;
    if (!this.held.has(code)) this.pressedThisStep.add(code);
    this.held.add(code);
  }

  keyUp(code: string): void {
    if (this.held.delete(code)) this.releasedThisStep.add(code);
  }

  /** Raw key state, for sketches that want it. */
  key(code: string): boolean {
    return this.held.has(code);
  }

  /** Action is held down. */
  down(action: string): boolean {
    return this.any(action, this.held);
  }

  /** Action went down during the current simulation step. */
  pressed(action: string): boolean {
    return this.any(action, this.pressedThisStep);
  }

  /** Any key at all went down during the current simulation step. */
  anyPressed(): boolean {
    return this.pressedThisStep.size > 0;
  }

  /** Action went up during the current simulation step. */
  released(action: string): boolean {
    return this.any(action, this.releasedThisStep);
  }

  /** -1, 0 or 1 from a pair of actions, e.g. axis('left', 'right'). */
  axis(negative: string, positive: string): number {
    return (this.down(positive) ? 1 : 0) - (this.down(negative) ? 1 : 0);
  }

  /** Clear per-step edges. The engine calls this after each simulation step. */
  endStep(): void {
    this.pressedThisStep.clear();
    this.releasedThisStep.clear();
    this.typed = '';
  }

  /** Every held key goes up at once, e.g. when the window loses focus. */
  releaseAll(): void {
    for (const code of this.held) this.releasedThisStep.add(code);
    this.held.clear();
  }

  /** Listen to the keyboard on `target` (the page by default). */
  attach(target: Window = defaultTarget()): void {
    this.detach?.();
    const codes = () => new Set([...this.bindings.values()].flat());
    this.detach = listenKeys(target, this, (code) => codes().has(code));
  }

  dispose(): void {
    this.detach?.();
    this.detach = undefined;
  }

  private any(action: string, set: Set<string>): boolean {
    const keys = this.bindings.get(action);
    if (!keys) return set.has(action); // allow raw codes as a fallback
    for (const k of keys) if (set.has(k)) return true;
    return false;
  }
}
