/**
 * Tiny chiptune sound: one-shot oscillator tones through Web Audio, in the
 * spirit of an Atari TIA. No assets, no setup. Silent where Web Audio is
 * missing (tests, headless) and until the page gets a key press or click,
 * because browsers block audio before a user gesture.
 */
export type Wave = 'square' | 'triangle' | 'sawtooth' | 'sine' | 'noise';

export interface ToneOptions {
  /** Start frequency in Hz. Default 440. */
  freq?: number;
  /** End frequency in Hz for a slide. Default: no slide. */
  to?: number;
  /** Length in seconds. Default 0.08. */
  duration?: number;
  /** Default 'square'. */
  wave?: Wave;
  /** 0..1, before the master volume. Default 1. */
  volume?: number;
  /** Seconds from now. Default 0. */
  delay?: number;
}

type AudioContextCtor = new () => AudioContext;

export class Beeper {
  /** Master volume, 0..1. */
  volume = 0.15;
  muted = false;
  private ctx: AudioContext | undefined;
  private noise: AudioBuffer | undefined;
  private detach: (() => void) | undefined;

  /** True when Web Audio exists here at all. */
  get supported(): boolean {
    return getCtor() !== undefined;
  }

  /** Create or resume the audio context on the first user gesture on `target`. */
  attach(target: Window): void {
    this.detach?.();
    const unlock = () => {
      this.resume();
    };
    target.addEventListener('keydown', unlock);
    target.addEventListener('pointerdown', unlock);
    this.detach = () => {
      target.removeEventListener('keydown', unlock);
      target.removeEventListener('pointerdown', unlock);
    };
  }

  resume(): void {
    const Ctor = getCtor();
    if (!Ctor) return;
    this.ctx ??= new Ctor();
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  tone(options: ToneOptions = {}): void {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running' || this.muted) return;
    const { freq = 440, to, duration = 0.08, wave = 'square', volume = 1, delay = 0 } = options;
    const start = ctx.currentTime + delay;
    const end = start + duration;

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(this.volume * volume, start);
    // Short release so tones click less without losing the hard chiptune attack.
    gain.gain.setValueAtTime(this.volume * volume, Math.max(start, end - 0.01));
    gain.gain.linearRampToValueAtTime(0, end);
    gain.connect(ctx.destination);

    let source: AudioScheduledSourceNode;
    if (wave === 'noise') {
      const node = ctx.createBufferSource();
      node.buffer = this.noiseBuffer(ctx);
      node.loop = true;
      node.playbackRate.setValueAtTime(freq / 440, start);
      if (to !== undefined) node.playbackRate.exponentialRampToValueAtTime(Math.max(0.01, to / 440), end);
      source = node;
    } else {
      const osc = ctx.createOscillator();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, start);
      if (to !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(1, to), end);
      source = osc;
    }
    source.connect(gain);
    source.start(start);
    source.stop(end);
    source.onended = () => gain.disconnect();
  }

  /**
   * A run of notes, one after another: a jingle for level clears, game overs
   * and power-ups. A frequency of 0 is a rest.
   */
  jingle(freqs: readonly number[], options: ToneOptions & { step?: number } = {}): void {
    const { step = 0.1, delay = 0, ...rest } = options;
    freqs.forEach((freq, i) => {
      if (freq > 0) this.tone({ duration: step * 0.9, ...rest, freq, delay: delay + i * step });
    });
  }

  dispose(): void {
    this.detach?.();
    this.detach = undefined;
    void this.ctx?.close();
    this.ctx = undefined;
  }

  private noiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noise) {
      const buf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = buf.getChannelData(0);
      // Deterministic LFSR-ish noise; Math.random is avoided engine-wide.
      let s = 1;
      for (let i = 0; i < data.length; i++) {
        s ^= s << 13;
        s ^= s >>> 17;
        s ^= s << 5;
        data[i] = ((s >>> 0) / 4294967296) * 2 - 1;
      }
      this.noise = buf;
    }
    return this.noise;
  }
}

function getCtor(): AudioContextCtor | undefined {
  const g = globalThis as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor };
  return g.AudioContext ?? g.webkitAudioContext;
}
