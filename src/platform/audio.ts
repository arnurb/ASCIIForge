type AudioContextCtor = new () => AudioContext;

function audioCtor(): AudioContextCtor | undefined {
  const g = globalThis as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return g.AudioContext ?? g.webkitAudioContext;
}

/** True when Web Audio exists here at all. */
export function hasAudio(): boolean {
  return audioCtor() !== undefined;
}

/** A new audio context, or undefined where there is no Web Audio (tests, old browsers). */
export function createAudioContext(): AudioContext | undefined {
  const Ctor = audioCtor();
  return Ctor ? new Ctor() : undefined;
}

/**
 * Browsers only let audio start from a user gesture: call `unlock` on every
 * key press and pointer press on `target`. Returns a function that stops listening.
 */
export function onUserGesture(target: Window, unlock: () => void): () => void {
  target.addEventListener('keydown', unlock);
  target.addEventListener('pointerdown', unlock);
  return () => {
    target.removeEventListener('keydown', unlock);
    target.removeEventListener('pointerdown', unlock);
  };
}
