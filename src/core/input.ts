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

  attach(target: Window = window): void {
    this.detach?.();
    const codes = () => new Set([...this.bindings.values()].flat());
    const down = (e: KeyboardEvent) => {
      if (codes().has(e.code)) e.preventDefault();
      this.keyDown(e.code, e.ctrlKey || e.metaKey || e.altKey ? undefined : e.key);
    };
    const up = (e: KeyboardEvent) => this.keyUp(e.code);
    const blur = () => {
      for (const code of this.held) this.releasedThisStep.add(code);
      this.held.clear();
    };
    target.addEventListener('keydown', down);
    target.addEventListener('keyup', up);
    target.addEventListener('blur', blur);
    this.detach = () => {
      target.removeEventListener('keydown', down);
      target.removeEventListener('keyup', up);
      target.removeEventListener('blur', blur);
    };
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
