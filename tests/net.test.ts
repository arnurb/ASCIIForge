import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryHub, NetSession, type NetSessionOptions, SharedLog, SupabaseHub, type SocketLike, formatJoinCode, makeJoinCode, parseJoinCode, Random } from '../src';

/** A hub whose deliveries wait until flush(), and a clock tests move by hand. */
function world() {
  const q: (() => void)[] = [];
  const hub = new MemoryHub((fn) => q.push(fn));
  let t = 0;
  const rand = new Random(7);
  const sessions: NetSession[] = [];
  const flush = () => {
    for (let n = 0; q.length && n < 10000; n++) q.shift()!();
  };
  const make = (o: Partial<NetSessionOptions> & Pick<NetSessionOptions, 'role' | 'name'>) => {
    const s = new NetSession({ hub, game: 'test', code: 'ABC234', rtc: null, now: () => t, random: () => rand.next(), ...o });
    sessions.push(s);
    return s;
  };
  /** Advance the clock and run every session's timers, with deliveries in between. */
  const advance = (ms: number, step = 250) => {
    for (let d = 0; d < ms; d += step) {
      t += step;
      for (const s of sessions) s.tick();
      flush();
    }
  };
  return { hub, flush, make, advance };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('join codes', () => {
  it('makes readable codes and parses what people type', () => {
    const r = new Random(3);
    const code = makeJoinCode(() => r.next());
    expect(code).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
    expect(parseJoinCode(` ${formatJoinCode(code).toLowerCase()} `)).toBe(code);
    expect(parseJoinCode('ABC10O')).toBeUndefined();
    expect(parseJoinCode('ABC')).toBeUndefined();
  });
});

describe('NetSession', () => {
  it('seats a guest with the host meta and delivers in both directions', () => {
    const w = world();
    const host = w.make({ role: 'host', name: 'Ada', meta: { seed: 42 } });
    w.flush();
    expect(host.status).toBe('waiting');
    const guest = w.make({ role: 'guest', name: 'Bo' });
    const got: unknown[] = [];
    const gotHost: unknown[] = [];
    guest.onMessage = (m) => got.push(m);
    host.onMessage = (m) => gotHost.push(m);
    w.flush();
    expect(host.status).toBe('connected');
    expect(guest.status).toBe('connected');
    expect(guest.meta).toEqual({ seed: 42 });
    expect(host.peer?.name).toBe('Bo');
    expect(guest.peer?.name).toBe('Ada');
    host.send('a');
    host.send('b');
    guest.send({ x: 1 });
    w.flush();
    expect(got).toEqual(['a', 'b']);
    expect(gotHost).toEqual([{ x: 1 }]);
    expect(host.pending).toBe(0);
  });

  it('works when the guest arrives first and messages were sent early', () => {
    const w = world();
    const guest = w.make({ role: 'guest', name: 'Bo' });
    const got: unknown[] = [];
    guest.onMessage = (m) => got.push(m);
    w.flush();
    expect(guest.status).toBe('waiting');
    const host = w.make({ role: 'host', name: 'Ada' });
    host.send('early');
    w.flush();
    w.advance(1000);
    expect(guest.status).toBe('connected');
    expect(got).toEqual(['early']);
  });

  it('turns away a third player', () => {
    const w = world();
    w.make({ role: 'host', name: 'Ada' });
    w.flush();
    w.make({ role: 'guest', name: 'Bo' });
    w.flush();
    const third = w.make({ role: 'guest', name: 'Cy' });
    w.flush();
    expect(third.status).toBe('full');
  });

  it('resends lost messages and keeps order', () => {
    const w = world();
    const host = w.make({ role: 'host', name: 'Ada' });
    const guest = w.make({ role: 'guest', name: 'Bo' });
    w.flush();
    const got: unknown[] = [];
    guest.onMessage = (m) => got.push(m);
    let n = 0;
    // Lose every other data message on the first try.
    w.hub.drop = (m) => (m as { t: string }).t === 'd' && n++ % 2 === 0;
    for (let i = 1; i <= 6; i++) host.send(i);
    w.flush();
    w.hub.drop = undefined;
    w.advance(2000);
    expect(got).toEqual([1, 2, 3, 4, 5, 6]);
    expect(host.pending).toBe(0);
  });

  it('marks a silent peer away and recovers when they return', () => {
    const w = world();
    const host = w.make({ role: 'host', name: 'Ada' });
    const guest = w.make({ role: 'guest', name: 'Bo' });
    w.flush();
    const backs: boolean[] = [];
    host.onPeer = (_p, fresh) => backs.push(fresh);
    w.hub.offline = true;
    host.send('while away');
    w.advance(8000);
    expect(host.status).toBe('peer-away');
    w.hub.offline = false;
    const got: unknown[] = [];
    guest.onMessage = (m) => got.push(m);
    w.advance(3000);
    expect(host.status).toBe('connected');
    expect(backs).toEqual([false]);
    expect(got).toEqual(['while away']);
  });

  it('gives a reloaded guest its seat back and signals a resync', () => {
    const w = world();
    const host = w.make({ role: 'host', name: 'Ada' });
    const guest = w.make({ role: 'guest', name: 'Bo', peerId: 'bo-seat' });
    w.flush();
    const fresh: boolean[] = [];
    host.onPeer = (_p, f) => fresh.push(f);
    guest.close();
    w.flush();
    const again = w.make({ role: 'guest', name: 'Bo', peerId: 'bo-seat' });
    const got: unknown[] = [];
    again.onMessage = (m) => got.push(m);
    w.flush();
    expect(again.status).toBe('connected');
    expect(fresh).toEqual([true]);
    host.send('hi again');
    w.flush();
    expect(got).toEqual(['hi again']);
  });
});

describe('SharedLog', () => {
  it('orders actions from both players and checks the guest', () => {
    const w = world();
    const host = new SharedLog<number>(w.make({ role: 'host', name: 'Ada' }), { validate: (a) => a > 0 });
    const guest = new SharedLog<number>(w.make({ role: 'guest', name: 'Bo' }));
    w.flush();
    host.submit(1);
    guest.submit(2);
    guest.submit(-5);
    host.submit(3);
    w.flush();
    w.advance(1000);
    expect(host.entries).toEqual([1, 3, 2]);
    expect(guest.entries).toEqual([1, 3, 2]);
  });

  it('catches a reloaded host up from the guest', () => {
    const w = world();
    const host = new SharedLog<string>(w.make({ role: 'host', name: 'Ada', peerId: 'h' }));
    const guest = new SharedLog<string>(w.make({ role: 'guest', name: 'Bo' }));
    w.flush();
    host.submit('a');
    guest.submit('b');
    w.flush();
    host.session.close();
    w.flush();
    // The host's page reloads with nothing saved.
    const host2 = new SharedLog<string>(w.make({ role: 'host', name: 'Ada', peerId: 'h' }));
    w.flush();
    w.advance(1500);
    expect(host2.entries).toEqual(['a', 'b']);
    host2.submit('c');
    w.flush();
    expect(guest.entries).toEqual(['a', 'b', 'c']);
  });
});

describe('SupabaseHub', () => {
  it('speaks the Realtime protocol: join, broadcast, receive', () => {
    const sent: { topic: string; event: string; payload: { type?: string; payload?: unknown }; ref: string }[] = [];
    let sock!: SocketLike & { readyState: number };
    const hub = new SupabaseHub({
      url: 'https://abc.supabase.co',
      key: 'sb_publishable_x',
      socket: (url) => {
        expect(url).toBe('wss://abc.supabase.co/realtime/v1/websocket?apikey=sb_publishable_x&vsn=1.0.0');
        sock = { readyState: 0, send: (d) => sent.push(JSON.parse(d)), close: () => undefined, onopen: null, onmessage: null, onclose: null, onerror: null };
        return sock;
      },
    });
    const got: unknown[] = [];
    const room = hub.join('duel:ABC234', (m) => got.push(m));
    room.send({ hi: 1 });
    sock.readyState = 1;
    sock.onopen!(new Event('open'));
    const join = sent.find((m) => m.event === 'phx_join')!;
    expect(join.topic).toBe('realtime:asciiforge:duel:ABC234');
    sock.onmessage!({ data: JSON.stringify({ topic: join.topic, event: 'phx_reply', ref: join.ref, payload: { status: 'ok', response: {} } }) } as MessageEvent);
    expect(room.status).toBe('open');
    const out = sent.find((m) => m.event === 'broadcast')!;
    expect(out.payload).toEqual({ type: 'broadcast', event: 'm', payload: { hi: 1 } });
    sock.onmessage!({ data: JSON.stringify({ topic: join.topic, event: 'broadcast', payload: { type: 'broadcast', event: 'm', payload: { yo: 2 } } }) } as MessageEvent);
    expect(got).toEqual([{ yo: 2 }]);
    room.leave();
  });
});
