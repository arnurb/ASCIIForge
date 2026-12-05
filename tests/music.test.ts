import { describe, expect, it } from 'vitest';
import { Music, type MusicNote, type MusicSink, noteFreq, parsePattern } from '../src';

class Recorder implements MusicSink {
  time: number | undefined = 0;
  notes: MusicNote[] = [];
  gains = new Map<number, number>();
  note(n: MusicNote) {
    this.notes.push(n);
  }
  gain(stem: number, v: number) {
    this.gains.set(stem, v);
  }
}

describe('patterns', () => {
  it('parses notes, chords, rests, holds and drums', () => {
    expect(noteFreq('A4')).toBeCloseTo(440);
    expect(noteFreq('C#4')).toBeCloseTo(noteFreq('Db4')!);
    expect(noteFreq('A3')).toBeCloseTo(220);
    const steps = parsePattern('C4 - - . | C4+E4+G4 k h .');
    expect(steps).toHaveLength(8);
    expect(steps[0]!.length).toBe(3);
    expect(steps[1]).toBeUndefined();
    expect(steps[4]!.freqs).toHaveLength(3);
    expect(steps[5]!.drum).toBe('k');
    expect(() => parsePattern('H9')).toThrow();
  });
});

describe('music', () => {
  const song = {
    bpm: 120,
    stems: [
      { name: 'bed', pattern: 'C3 - - -', level: 1 },
      { name: 'lead', pattern: 'C5 E5 G5 .' },
    ],
  };

  it('schedules notes on the audio clock, only for stems that are up', () => {
    const sink = new Recorder();
    const m = new Music(sink);
    m.play(song);
    for (let i = 0; i < 60; i++) {
      sink.time! += 1 / 60;
      m.update(1 / 60);
    }
    // One second at 120 bpm is 8 sixteenths, so two bars of the 4-step bed loop.
    const bed = sink.notes.filter((n) => n.stem === 0);
    expect(bed.length).toBeGreaterThanOrEqual(2);
    expect(bed[0]!.duration).toBeCloseTo(4 * 0.125 * 0.9);
    expect(sink.notes.filter((n) => n.stem === 1)).toHaveLength(0);
    // Notes are evenly spaced on the clock.
    expect(bed[1]!.time - bed[0]!.time).toBeCloseTo(0.5);
  });

  it('fades stem levels and pulses with notes', () => {
    const sink = new Recorder();
    const m = new Music(sink);
    m.volume = 1;
    m.play(song);
    m.setLevel('lead', 1, 0.3);
    for (let i = 0; i < 30; i++) {
      sink.time! += 1 / 60;
      m.update(1 / 60);
    }
    expect(m.level('lead')).toBeGreaterThan(0.95);
    expect(sink.gains.get(1)).toBeGreaterThan(0.95);
    expect(sink.notes.some((n) => n.stem === 1)).toBe(true);
    expect(m.pulse('lead')).toBeGreaterThan(0);
    expect(m.beat).toBeGreaterThan(0.8);
  });

  it('keeps time on a virtual clock with no audio', () => {
    const m = new Music();
    m.play(song);
    for (let i = 0; i < 120; i++) m.update(1 / 60);
    expect(m.beat).toBeCloseTo(4 - 0.1, 0);
    expect(m.pulse('bed')).toBeGreaterThan(0);
  });
});
