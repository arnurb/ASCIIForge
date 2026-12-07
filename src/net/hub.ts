import { openBroadcast, openSocket } from '../platform/net';

/**
 * Signaling: the meeting point two players use before (and, when a direct
 * connection fails, instead of) a peer to peer link. A hub has rooms; every
 * message sent to a room reaches every other member of it, never the sender.
 * Delivery is best effort, and NetSession adds ordering and resends on top.
 */
export type SignalStatus = 'connecting' | 'open' | 'closed';

export interface SignalRoom {
  readonly status: SignalStatus;
  /** Send a JSON-safe message to the room's other members. Queued until open. */
  send(msg: object): void;
  leave(): void;
}

export interface SignalHub {
  /** Short name for status lines: 'memory', 'local', 'supabase'. */
  readonly kind: string;
  join(room: string, onMessage: (msg: unknown) => void, onStatus?: (s: SignalStatus) => void): SignalRoom;
}

interface MemoryMember {
  onMessage: (msg: unknown) => void;
}

/**
 * Rooms inside one program, for tests and same-page demos. Messages are
 * copied through JSON, like a real wire, and delivered later by `defer`.
 * Set `offline` to drop everything, or `drop` to lose chosen messages.
 */
export class MemoryHub implements SignalHub {
  readonly kind = 'memory';
  offline = false;
  drop: ((msg: unknown) => boolean) | undefined;
  private readonly rooms = new Map<string, Set<MemoryMember>>();

  constructor(private readonly defer: (fn: () => void) => void = (fn) => queueMicrotask(fn)) {}

  join(room: string, onMessage: (msg: unknown) => void, onStatus?: (s: SignalStatus) => void): SignalRoom {
    const members = this.rooms.get(room) ?? new Set<MemoryMember>();
    this.rooms.set(room, members);
    const me: MemoryMember = { onMessage };
    members.add(me);
    let status: SignalStatus = 'open';
    this.defer(() => onStatus?.('open'));
    return {
      get status() {
        return status;
      },
      send: (msg) => {
        if (status !== 'open' || this.offline || this.drop?.(msg)) return;
        const wire = JSON.stringify(msg);
        for (const m of members) if (m !== me) this.defer(() => members.has(m) && m.onMessage(JSON.parse(wire)));
      },
      leave: () => {
        status = 'closed';
        members.delete(me);
      },
    };
  }

  /** Members in a room now. */
  size(room: string): number {
    return this.rooms.get(room)?.size ?? 0;
  }
}

/**
 * Rooms between tabs of one browser (BroadcastChannel). No server: two
 * windows on one machine can play each other, which is handy for development.
 */
export class LocalHub implements SignalHub {
  readonly kind = 'local';

  join(room: string, onMessage: (msg: unknown) => void, onStatus?: (s: SignalStatus) => void): SignalRoom {
    const ch = openBroadcast(`asciiforge-net:${room}`);
    let status: SignalStatus = ch ? 'open' : 'closed';
    if (ch) ch.onmessage = (e: MessageEvent) => onMessage(e.data);
    queueMicrotask(() => onStatus?.(status));
    return {
      get status() {
        return status;
      },
      send: (msg) => {
        if (status === 'open') ch?.postMessage(JSON.parse(JSON.stringify(msg)));
      },
      leave: () => {
        status = 'closed';
        ch?.close();
      },
    };
  }
}

/** The parts of a WebSocket the Supabase hub uses, so tests can fake one. */
export interface SocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  onopen: ((ev: Event) => unknown) | null;
  onmessage: ((ev: MessageEvent) => unknown) | null;
  onclose: ((ev: CloseEvent) => unknown) | null;
  onerror: ((ev: Event) => unknown) | null;
}

export interface SupabaseHubOptions {
  /** Project URL, https://<ref>.supabase.co */
  url: string;
  /** The public anon or publishable key. */
  key: string;
  /** Prefix for channel names, so games on one project do not meet. Default 'asciiforge'. */
  prefix?: string;
  /** Make a socket; defaults to the browser's WebSocket. */
  socket?: (url: string) => SocketLike | undefined;
  /** Heartbeat period in ms. Supabase drops a socket after about 30 s without one. */
  heartbeatMs?: number;
}

interface Topic {
  room: string;
  onMessage: (msg: unknown) => void;
  onStatus?: (s: SignalStatus) => void;
  status: SignalStatus;
  joinRef: string;
  queue: object[];
}

/**
 * Rooms on Supabase Realtime broadcast channels, spoken over a raw WebSocket
 * (the Phoenix protocol, version 1.0.0 JSON objects), so no SDK is needed.
 * Public channels are on by default in a Supabase project and need no table
 * or policy. One socket carries every room; it reconnects with backoff and
 * joins its rooms again.
 */
export class SupabaseHub implements SignalHub {
  readonly kind = 'supabase';
  private ws: SocketLike | undefined;
  private readonly topics = new Map<string, Topic>();
  private ref = 0;
  private heartbeat: ReturnType<typeof setInterval> | undefined;
  private retry: ReturnType<typeof setTimeout> | undefined;
  private backoff = 500;
  private readonly prefix: string;
  private readonly makeSocket: (url: string) => SocketLike | undefined;

  constructor(private readonly o: SupabaseHubOptions) {
    this.prefix = o.prefix ?? 'asciiforge';
    this.makeSocket = o.socket ?? ((u) => openSocket(u));
  }

  /** The socket URL for a project. */
  static socketUrl(url: string, key: string): string {
    return `${url.replace(/\/+$/, '').replace(/^http/, 'ws')}/realtime/v1/websocket?apikey=${encodeURIComponent(key)}&vsn=1.0.0`;
  }

  join(room: string, onMessage: (msg: unknown) => void, onStatus?: (s: SignalStatus) => void): SignalRoom {
    const name = `realtime:${this.prefix}:${room}`;
    const topic: Topic = { room: name, onMessage, onStatus, status: 'connecting', joinRef: '', queue: [] };
    this.topics.set(name, topic);
    if (this.ws?.readyState === 1) this.sendJoin(topic);
    else this.connect();
    return {
      get status() {
        return topic.status;
      },
      send: (msg) => {
        if (topic.status === 'open') this.push(name, 'broadcast', { type: 'broadcast', event: 'm', payload: msg }, topic.joinRef);
        else if (topic.queue.length < 100) topic.queue.push(msg);
      },
      leave: () => {
        if (topic.status === 'open') this.push(name, 'phx_leave', {}, topic.joinRef);
        this.setStatus(topic, 'closed');
        this.topics.delete(name);
        if (this.topics.size === 0) this.shutdown();
      },
    };
  }

  private connect(): void {
    if (this.ws && this.ws.readyState <= 1) return;
    clearTimeout(this.retry);
    const ws = this.makeSocket(SupabaseHub.socketUrl(this.o.url, this.o.key));
    if (!ws) {
      for (const t of this.topics.values()) this.setStatus(t, 'closed');
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.backoff = 500;
      for (const t of this.topics.values()) this.sendJoin(t);
      clearInterval(this.heartbeat);
      this.heartbeat = setInterval(() => this.push('phoenix', 'heartbeat', {}), this.o.heartbeatMs ?? 25000);
    };
    ws.onmessage = (e) => this.receive(String(e.data));
    ws.onerror = () => ws.close();
    ws.onclose = () => {
      if (this.ws !== ws) return;
      clearInterval(this.heartbeat);
      this.ws = undefined;
      for (const t of this.topics.values()) this.setStatus(t, 'connecting');
      if (this.topics.size > 0) {
        this.retry = setTimeout(() => this.connect(), this.backoff);
        this.backoff = Math.min(this.backoff * 2, 10000);
      }
    };
  }

  private shutdown(): void {
    clearInterval(this.heartbeat);
    clearTimeout(this.retry);
    const ws = this.ws;
    this.ws = undefined;
    ws?.close();
  }

  private sendJoin(t: Topic): void {
    t.joinRef = String(++this.ref);
    this.push(t.room, 'phx_join', { config: { broadcast: { self: false, ack: false }, presence: { enabled: false, key: '' }, private: false } }, t.joinRef, t.joinRef);
  }

  private push(topic: string, event: string, payload: object, joinRef?: string, ref = String(++this.ref)): void {
    if (this.ws?.readyState !== 1) return;
    this.ws.send(JSON.stringify({ topic, event, payload, ref, join_ref: joinRef ?? null }));
  }

  private receive(text: string): void {
    let m: { topic?: string; event?: string; payload?: { status?: string; type?: string; payload?: unknown }; ref?: string | null };
    try {
      m = JSON.parse(text);
    } catch {
      return;
    }
    const t = m.topic ? this.topics.get(m.topic) : undefined;
    if (!t) return;
    if (m.event === 'phx_reply' && m.ref === t.joinRef) {
      if (m.payload?.status === 'ok') {
        this.setStatus(t, 'open');
        const queued = t.queue.splice(0);
        for (const q of queued) this.push(t.room, 'broadcast', { type: 'broadcast', event: 'm', payload: q }, t.joinRef);
      } else {
        this.setStatus(t, 'closed');
      }
    } else if (m.event === 'broadcast' && m.payload?.payload !== undefined) {
      t.onMessage(m.payload.payload);
    } else if (m.event === 'phx_error' || m.event === 'phx_close') {
      // The server dropped this channel: join it again shortly.
      this.setStatus(t, 'connecting');
      setTimeout(() => {
        if (this.topics.get(t.room) === t && this.ws?.readyState === 1) this.sendJoin(t);
      }, 1000);
    }
  }

  private setStatus(t: Topic, s: SignalStatus): void {
    if (t.status === s) return;
    t.status = s;
    t.onStatus?.(s);
  }
}
