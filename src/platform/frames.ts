/**
 * Frame clock: the only place the engine touches requestAnimationFrame and
 * the high-resolution timer. Outside a browser (tests, tools, servers) there
 * are no frames and time falls back to Date.now().
 */

export function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/** True when the host can call us back once per display frame. */
export function hasFrames(): boolean {
  return typeof requestAnimationFrame !== 'undefined';
}

export function requestFrame(callback: (timeMs: number) => void): number {
  return requestAnimationFrame(callback);
}

export function cancelFrame(id: number): void {
  if (typeof cancelAnimationFrame !== 'undefined') cancelAnimationFrame(id);
}
