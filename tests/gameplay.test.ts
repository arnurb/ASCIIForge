import { describe, expect, it } from 'vitest';
import { HintLadder, LevelProgress, platform } from '../src';

describe('LevelProgress', () => {
  it('keeps solved levels in the store and finds the first unsolved', () => {
    const store = new platform.MemoryStore();
    const p = new LevelProgress('t.solved', store);
    expect(p.firstUnsolved(3)).toBe(0);
    p.mark(0);
    p.mark(2);
    expect(p.firstUnsolved(3)).toBe(1);
    const again = new LevelProgress('t.solved', store);
    expect(again.has(2)).toBe(true);
    expect(again.count).toBe(2);
    again.mark(1);
    expect(again.firstUnsolved(3)).toBe(0);
    again.reset();
    expect(new LevelProgress('t.solved', store).count).toBe(0);
  });

  it('ignores junk in storage', () => {
    const store = new platform.MemoryStore();
    store.setItem('k', '{oops');
    expect(new LevelProgress('k', store).count).toBe(0);
    store.setItem('k', '[1,"x",2.5,3]');
    expect(new LevelProgress('k', store).count).toBe(2);
  });
});

describe('HintLadder', () => {
  it('reveals hints in order and stops at the last', () => {
    const h = new HintLadder(['a', 'b']);
    expect(h.current).toBeUndefined();
    expect(h.reveal()).toBe(true);
    expect(h.current).toBe('a');
    expect(h.label).toBe('hint 1/2');
    h.reveal();
    expect(h.reveal()).toBe(false);
    expect(h.current).toBe('b');
    expect(h.remaining).toBe(0);
  });

  it('offers a hint after time or failures, later each time', () => {
    const h = new HintLadder(['a', 'b'], { stuckAfter: 10, stuckStep: 5, failsAfter: 2, failsStep: 1 });
    h.tick(9);
    expect(h.stuck).toBe(false);
    h.tick(2);
    expect(h.stuck).toBe(true);
    h.reveal();
    expect(h.stuck).toBe(false);
    h.fail();
    h.fail();
    expect(h.stuck).toBe(false);
    h.fail();
    expect(h.stuck).toBe(true);
    h.reveal();
    expect(h.stuck).toBe(false); // none left
    h.reset(['c']);
    expect(h.shown + h.time + h.fails).toBe(0);
    expect(h.hints).toEqual(['c']);
  });
});
