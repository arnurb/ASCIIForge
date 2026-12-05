/** What the pointer listener feeds, in cell coordinates: Pointer implements it. */
export interface PointerSink {
  readonly down: boolean;
  inside: boolean;
  move(x: number, y: number): void;
  press(): void;
  release(): void;
  pressRight(): void;
  releaseRight(): void;
  scroll(delta: number): void;
}

/**
 * Listen to mouse, pen and touch events on `element`, mapping them to a
 * cols x rows grid stretched over its box (however CSS scales it), and feed
 * them to `sink`. Returns a function that stops listening.
 */
export function listenPointer(element: HTMLElement, cols: number, rows: number, sink: PointerSink): () => void {
  const toCells = (e: PointerEvent | WheelEvent) => {
    const r = element.getBoundingClientRect();
    sink.move(((e.clientX - r.left) / r.width) * cols, ((e.clientY - r.top) / r.height) * rows);
  };
  const onMove = (e: PointerEvent) => toCells(e);
  const onDown = (e: PointerEvent) => {
    if (e.button === 2) {
      toCells(e);
      sink.pressRight();
      e.preventDefault();
      return;
    }
    if (e.button !== 0) return;
    toCells(e);
    element.setPointerCapture?.(e.pointerId);
    sink.press();
    e.preventDefault();
  };
  const onUp = (e: PointerEvent) => {
    if (e.button === 2) {
      toCells(e);
      sink.releaseRight();
      return;
    }
    if (e.button !== 0) return;
    toCells(e);
    sink.release();
  };
  const onLeave = () => {
    if (!sink.down) sink.inside = false;
  };
  const onWheel = (e: WheelEvent) => {
    toCells(e);
    sink.scroll(Math.sign(e.deltaY));
    e.preventDefault();
  };
  const onMenu = (e: Event) => e.preventDefault();
  element.addEventListener('pointermove', onMove);
  element.addEventListener('pointerdown', onDown);
  element.addEventListener('pointerup', onUp);
  element.addEventListener('pointercancel', onUp);
  element.addEventListener('pointerleave', onLeave);
  element.addEventListener('wheel', onWheel, { passive: false });
  element.addEventListener('contextmenu', onMenu);
  element.style.touchAction = 'none';
  return () => {
    element.removeEventListener('pointermove', onMove);
    element.removeEventListener('pointerdown', onDown);
    element.removeEventListener('pointerup', onUp);
    element.removeEventListener('pointercancel', onUp);
    element.removeEventListener('pointerleave', onLeave);
    element.removeEventListener('wheel', onWheel);
    element.removeEventListener('contextmenu', onMenu);
  };
}
