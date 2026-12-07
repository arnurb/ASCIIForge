import { describe, expect, it } from 'vitest';
import { paginate, toEscP, toPlainText } from '../src';
import { botTurn } from '../examples/sketches/typecast/bot';
import { buildRecap, shareText } from '../examples/sketches/typecast/recap';
import { applyAction, type Duel, type DuelAction, newDuel, replay, whyNot } from '../examples/sketches/typecast/rules';

function botMatch(seed: number): { d: Duel; log: DuelAction[] } {
  const d = newDuel(seed, ['Ada', 'Bo']);
  const log: DuelAction[] = [];
  for (let i = 0; i < 200 && d.winner === -1; i++) {
    botTurn(d, d.active, (a) => {
      expect(whyNot(d, a)).toBeUndefined();
      log.push(a);
      applyAction(d, a);
    });
  }
  return { d, log };
}

describe('Typecast rules', () => {
  it('bot matches finish, and replays agree', () => {
    const wins = [0, 0];
    let turns = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const { d, log } = botMatch(seed);
      expect(d.winner).not.toBe(-1);
      wins[d.winner]!++;
      turns += d.hpHistory.length - 1;
      const again = replay(seed, ['Ada', 'Bo'], log);
      expect(again.sides.map((s) => s.hp)).toEqual(d.sides.map((s) => s.hp));
      expect(again.events.length).toBe(d.events.length);
    }
    // Neither seat should be a lock.
    expect(Math.min(...wins)).toBeGreaterThan(15);
    const avg = turns / 60;
    expect(avg).toBeGreaterThan(8);
    expect(avg).toBeLessThan(30);
  });

  it('refuses illegal moves', () => {
    const d = newDuel(3, ['Ada', 'Bo']);
    const p = d.active;
    expect(whyNot(d, { k: 'end', p: p === 0 ? 1 : 0 })).toBe('not your turn');
    expect(applyAction(d, { k: 'play', p, hand: 99, lane: 0 })).toBe(false);
  });
});

describe('Typecast souvenir', () => {
  it('fits 80 columns and exports text and ESC/P', () => {
    const { d } = botMatch(5);
    const lines = buildRecap(d, { mode: 'online', code: 'K7QX2M', date: new Date(2026, 11, 7, 2, 40), url: 'arnurb.github.io/ASCIIForge' });
    for (const l of lines) expect((typeof l === 'string' ? l : l.text).length).toBeLessThanOrEqual(80);
    const pages = paginate(lines);
    const text = toPlainText(pages);
    expect(text).toContain('MATCH RECAP'.toLowerCase().replace('match recap', 'match recap'));
    expect(text).toContain('K7Q-X2M');
    const bytes = toEscP(pages);
    expect([...bytes.slice(0, 2)]).toEqual([0x1b, 0x40]);
    expect(bytes.filter((b) => b === 0x0c).length).toBe(pages.length);
    expect(shareText(d, { mode: 'online', code: 'K7QX2M', date: new Date(), url: 'x' })).toMatch(/beat .* in \d+ turns/);
    if (process.env.SHOW_RECAP) console.log(text);
  });
});

describe('Typecast online', () => {
  it('two players over a hub play the same match, and a reload resumes it', async () => {
    const { MemoryHub, NetSession, SharedLog } = await import('../src');
    const q: (() => void)[] = [];
    const hub = new MemoryHub((fn) => q.push(fn));
    const flush = () => {
      for (let n = 0; q.length && n < 100000; n++) q.shift()!();
    };
    const seed = 99;
    const mk = (role: 'host' | 'guest', name: string, peerId: string, entries: DuelAction[] = []) => {
      const session = new NetSession({ hub, game: 'typecast', code: 'ABC234', role, name, peerId, rtc: null, meta: role === 'host' ? { seed } : undefined });
      const side = { duel: undefined as Duel | undefined, log: undefined as unknown as InstanceType<typeof SharedLog<DuelAction>> };
      session.onPeer = (peer) => {
        if (!side.duel) side.duel = replay(seed, role === 'host' ? [name, peer.name] : [peer.name, name], side.log.entries);
      };
      side.log = new SharedLog<DuelAction>(session, { entries, validate: (a) => a.p === 1 && !!side.duel && !whyNot(side.duel, a) });
      side.log.onCommit = (a) => side.duel && applyAction(side.duel, a);
      return side;
    };
    const host = mk('host', 'Ada', 'h');
    let guest = mk('guest', 'Bo', 'g');
    flush();
    expect(host.duel && guest.duel).toBeTruthy();
    for (let i = 0; i < 400 && host.duel!.winner === -1; i++) {
      if (i === 40) {
        // The guest's tab reloads mid-match with its saved log.
        guest.log.session.close();
        flush();
        guest = mk('guest', 'Bo', 'g', [...guest.log.entries]);
        flush();
      }
      const d = host.duel!;
      const p = d.active;
      const side = p === 0 ? host : guest;
      const { botAction } = await import('../examples/sketches/typecast/bot');
      side.log.submit(botAction(side.duel!, p));
      flush();
    }
    expect(host.duel!.winner).not.toBe(-1);
    expect(guest.duel!.winner).toBe(host.duel!.winner);
    expect(guest.duel!.sides.map((s) => s.hp)).toEqual(host.duel!.sides.map((s) => s.hp));
    expect(guest.log.entries).toEqual(host.log.entries);
    host.log.session.close();
    guest.log.session.close();
  });
});
