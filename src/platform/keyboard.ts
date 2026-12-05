/** What the keyboard listener feeds: Input implements it. */
export interface KeySink {
  keyDown(code: string, key?: string): void;
  keyUp(code: string): void;
  /** The window lost focus: every held key is released. */
  releaseAll(): void;
}

/** The page's window, for the default keyboard and audio-unlock targets. */
export function defaultTarget(): Window {
  return window;
}

/**
 * Listen to keyboard events on `target` and feed them to `sink`. Keys that
 * `claims` says are bound get preventDefault, so arrows and Space do not
 * scroll the page. Returns a function that stops listening.
 */
export function listenKeys(target: Window, sink: KeySink, claims: (code: string) => boolean): () => void {
  const down = (e: KeyboardEvent) => {
    if (claims(e.code)) e.preventDefault();
    sink.keyDown(e.code, e.ctrlKey || e.metaKey || e.altKey ? undefined : e.key);
  };
  const up = (e: KeyboardEvent) => sink.keyUp(e.code);
  const blur = () => sink.releaseAll();
  target.addEventListener('keydown', down);
  target.addEventListener('keyup', up);
  target.addEventListener('blur', blur);
  return () => {
    target.removeEventListener('keydown', down);
    target.removeEventListener('keyup', up);
    target.removeEventListener('blur', blur);
  };
}
