import type { Beeper, ToneOptions, Wave } from './beeper';

/**
 * Layered music: a song is a set of looping stems (bass, drums, lead...),
 * each with its own volume that games turn up and down as play goes on: a
 * stem per objective, an intensity layer for danger, a quiet bed for menus.
 *
 * Patterns are text, one token per step (a sixteenth note by default):
 *
 *   'C3 . . C3  G2 . - .  A#2 . . .  F2 - - -'
 *
 *   C3, A#2, Db4   a note (sharps with #, flats with b)
 *   C3+E3+G3       a chord
 *   .              rest
 *   -              hold the previous note one more step
 *   k s h          kick, snare, hi-hat
 *   |              bar line, ignored
 *
 * Each stem loops on its own length, so a 16-step drum loop can run under a
 * 64-step melody. Notes are scheduled slightly ahead on the audio clock, so
 * timing does not depend on the frame rate. Without audio (headless, muted,
 * before the first click) a virtual clock keeps time, so the beat and the
 * per-stem pulses that visuals use still advance.
 */
export interface StemSpec {
  name: string;
  pattern: string;
  /** Default 'square'. */
  wave?: Wave;
  /** Stem volume at full level, 0..1. Default 1. */
  volume?: number;
  /** Starting level, 0..1. Default 0 (silent until the game turns it up). */
  level?: number;
  /** Volume shape of each note. Default 'flat'. */
  envelope?: ToneOptions['envelope'];
  /** Fraction of its steps a note sounds for. Default 0.9. */
  gate?: number;
}

export interface Song {
  bpm: number;
  /** Steps per beat. Default 4 (sixteenth notes). */
  stepsPerBeat?: number;
  stems: StemSpec[];
}

/** One parsed step: notes to start (Hz), how many steps they last, or a drum. */
export interface Step {
  freqs: number[];
  length: number;
  drum?: 'k' | 's' | 'h';
}

/** A note, ready for a sink to play. */
export interface MusicNote {
  stem: number;
  time: number;
  duration: number;
  tone: ToneOptions;
}

/** Where music goes. The default plays through a Beeper; tests use a recorder. */
export interface MusicSink {
  /** The audio clock in seconds, or undefined when sound cannot play right now. */
  readonly time: number | undefined;
  note(note: MusicNote): void;
  /** Set a stem's gain (already multiplied by music volume). */
  gain(stem: number, value: number): void;
}

const NOTE_INDEX: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** Frequency of a note name like 'A4', 'C#3' or 'Bb2'. Undefined if it is not a note. */
export function noteFreq(name: string): number | undefined {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(name);
  if (!m) return undefined;
  const semi = NOTE_INDEX[m[1]!]! + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  const midi = 12 * (Number(m[3]) + 1) + semi;
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Parse a pattern into one entry per step; undefined is a rest or a held step. */
export function parsePattern(src: string): (Step | undefined)[] {
  const tokens = src.split(/\s+/).filter((t) => t && t !== '|');
  const out: (Step | undefined)[] = [];
  let last: Step | undefined;
  for (const t of tokens) {
    if (t === '.') {
      out.push(undefined);
      last = undefined;
    } else if (t === '-') {
      if (last) last.length++;
      out.push(undefined);
    } else if (t === 'k' || t === 's' || t === 'h') {
      last = undefined;
      out.push({ freqs: [], length: 1, drum: t });
    } else {
      const freqs = t.split('+').map((n) => {
        const f = noteFreq(n);
        if (f === undefined) throw new Error(`Bad note "${n}" in pattern`);
        return f;
      });
      last = { freqs, length: 1 };
      out.push(last);
    }
  }
  return out;
}

const DRUMS: Record<'k' | 's' | 'h', ToneOptions> = {
  k: { freq: 150, to: 40, duration: 0.16, wave: 'sine', volume: 1.6 },
  s: { freq: 1800, to: 700, duration: 0.12, wave: 'noise', volume: 0.7 },
  h: { freq: 7000, duration: 0.03, wave: 'noise', volume: 0.35 },
};

interface StemState {
  spec: StemSpec;
  steps: (Step | undefined)[];
  level: number;
  target: number;
  fade: number;
  hits: number[];
}

export class Music {
  /** Overall music volume, 0..1. */
  volume = 0.6;
  /** Seconds ahead notes are scheduled. */
  lookahead = 0.15;
  private song: Song | undefined;
  private stems: StemState[] = [];
  private stepIndex = 0;
  private nextTime = 0;
  private startTime = 0;
  private virtual = 0;
  private usingAudio = false;
  private now = 0;

  constructor(private readonly sink: MusicSink = silentSink) {}

  get playing(): boolean {
    return this.song !== undefined;
  }

  get stemNames(): string[] {
    return this.stems.map((s) => s.spec.name);
  }

  /** Seconds per step. */
  get stepTime(): number {
    const s = this.song;
    return s ? 60 / s.bpm / (s.stepsPerBeat ?? 4) : 0;
  }

  /** Beats since the song started, on whichever clock is running. */
  get beat(): number {
    const s = this.song;
    if (!s) return 0;
    return Math.max(0, (this.now - this.startTime) / (60 / s.bpm));
  }

  /** Start a song from the top. Stems start at their spec'd level. */
  play(song: Song): void {
    this.song = song;
    this.stems = song.stems.map((spec) => ({
      spec,
      steps: parsePattern(spec.pattern),
      level: spec.level ?? 0,
      target: spec.level ?? 0,
      fade: 0.5,
      hits: [],
    }));
    this.stepIndex = 0;
    this.usingAudio = this.sink.time !== undefined;
    this.now = this.sink.time ?? this.virtual;
    this.startTime = this.nextTime = this.now + 0.05;
    this.pushGains();
  }

  stop(): void {
    this.song = undefined;
    for (let i = 0; i < this.stems.length; i++) this.sink.gain(i, 0);
    this.stems = [];
  }

  /** Fade a stem (by name or index) to `level` (0..1) over about `fade` seconds. */
  setLevel(stem: string | number, level: number, fade = 0.5): void {
    const s = this.stem(stem);
    if (!s) return;
    s.target = Math.max(0, Math.min(1, level));
    s.fade = fade;
  }

  /** The stem's current (smoothed) level. */
  level(stem: string | number): number {
    return this.stem(stem)?.level ?? 0;
  }

  /**
   * 0..1, peaking each time the stem plays a note and decaying after: drive
   * visuals with it so they move with the music. Scaled by the stem's level.
   */
  pulse(stem: string | number, decay = 8): number {
    const s = this.stem(stem);
    if (!s) return 0;
    let last = -Infinity;
    for (const t of s.hits) if (t <= this.now && t > last) last = t;
    return last === -Infinity ? 0 : Math.exp(-(this.now - last) * decay) * s.level;
  }

  /** Call every step: smooths levels and schedules notes ahead. */
  update(dt: number): void {
    this.virtual += dt;
    const song = this.song;
    if (!song) return;
    const audio = this.sink.time;
    const useAudio = audio !== undefined;
    if (useAudio !== this.usingAudio) {
      // The clock changed (sound unlocked or muted): carry on from the same beat.
      const beat = this.beat;
      this.usingAudio = useAudio;
      this.now = audio ?? this.virtual;
      this.startTime = this.now - beat * (60 / song.bpm);
      this.nextTime = this.now + 0.05;
      for (const s of this.stems) s.hits.length = 0;
    } else this.now = audio ?? this.virtual;
    if (this.nextTime < this.now - 0.5) this.nextTime = this.now + 0.05; // stalled tab: skip ahead

    for (const s of this.stems) {
      const k = 1 - Math.exp(-dt / Math.max(0.01, s.fade / 3));
      s.level += (s.target - s.level) * k;
      if (Math.abs(s.target - s.level) < 1e-3) s.level = s.target;
      const cut = this.now - 1;
      if (s.hits.length > 8) s.hits = s.hits.filter((t) => t > cut);
    }
    this.pushGains();

    const st = this.stepTime;
    while (this.nextTime < this.now + this.lookahead) {
      this.stems.forEach((s, i) => {
        const step = s.steps[this.stepIndex % s.steps.length];
        if (!step) return;
        s.hits.push(this.nextTime);
        if (!useAudio || (s.level < 1e-3 && s.target < 1e-3)) return;
        const volume = s.spec.volume ?? 1;
        if (step.drum) {
          this.sink.note({ stem: i, time: this.nextTime, duration: DRUMS[step.drum].duration!, tone: { ...DRUMS[step.drum], volume: DRUMS[step.drum].volume! * volume } });
          return;
        }
        const duration = step.length * st * (s.spec.gate ?? 0.9);
        const each = volume / Math.sqrt(step.freqs.length);
        for (const freq of step.freqs) {
          this.sink.note({
            stem: i,
            time: this.nextTime,
            duration,
            tone: { freq, duration, wave: s.spec.wave ?? 'square', volume: each, envelope: s.spec.envelope },
          });
        }
      });
      this.stepIndex++;
      this.nextTime += st;
    }
  }

  private stem(stem: string | number): StemState | undefined {
    return typeof stem === 'number' ? this.stems[stem] : this.stems.find((s) => s.spec.name === stem);
  }

  private pushGains(): void {
    this.stems.forEach((s, i) => this.sink.gain(i, s.level * this.volume));
  }
}

const silentSink: MusicSink = { time: undefined, note() {}, gain() {} };

/**
 * Plays music through a Beeper: each stem gets a gain node feeding a master
 * gain, so stem levels change smoothly without touching notes already playing.
 * Silent until the Beeper's audio is unlocked by a user gesture, and while muted.
 */
export class BeeperSink implements MusicSink {
  private ctx: AudioContext | undefined;
  private master: GainNode | undefined;
  private stems: GainNode[] = [];
  private gains: number[] = [];

  constructor(private readonly beeper: Beeper) {}

  get time(): number | undefined {
    const ctx = this.beeper.context;
    if (!ctx || ctx.state !== 'running' || this.beeper.muted) return undefined;
    if (ctx !== this.ctx) {
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 1;
      this.master.connect(ctx.destination);
      this.stems = [];
    }
    return ctx.currentTime;
  }

  note(n: MusicNote): void {
    const out = this.stemNode(n.stem);
    if (out) this.beeper.tone({ ...n.tone, at: n.time, output: out });
  }

  gain(stem: number, value: number): void {
    this.gains[stem] = value;
    const node = this.stemNode(stem);
    if (node && this.ctx) node.gain.setTargetAtTime(value, this.ctx.currentTime, 0.03);
  }

  private stemNode(i: number): GainNode | undefined {
    if (!this.ctx || !this.master) return undefined;
    let node = this.stems[i];
    if (!node) {
      node = this.ctx.createGain();
      node.gain.value = this.gains[i] ?? 0;
      node.connect(this.master);
      this.stems[i] = node;
    }
    return node;
  }
}
