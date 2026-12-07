import { createPeer } from '../platform/net';
import { makePeerId } from './code';
import type { SignalHub, SignalRoom, SignalStatus } from './hub';

export type NetRole = 'host' | 'guest';

/**
 * - connecting: reaching the signaling hub
 * - waiting: host is in the room, no guest yet; guest is knocking
 * - connected: both players are here and messages flow
 * - peer-away: the other player has gone quiet (closed the tab, lost wifi);
 *   their seat is kept and play resumes when they come back
 * - full: (guest) the room already has two players
 * - closed: close() was called, or the hub is unreachable
 */
export type NetStatus = 'connecting' | 'waiting' | 'connected' | 'peer-away' | 'full' | 'closed';

/** How messages travel right now: through the hub, or on a direct WebRTC data channel. */
export type NetTransport = 'relay' | 'p2p';

export interface NetPeer {
  id: string;
  name: string;
}

export interface NetSessionOptions {
  hub: SignalHub;
  /** Game id; rooms are `${game}:${code}`, so two games never share a room. */
  game: string;
  /** The join code. The host makes one with makeJoinCode(). */
  code: string;
  role: NetRole;
  /** This player's display name. */
  name: string;
  /**
   * Stable id for this player in this match. Keep it (localStorage) and pass
   * it again after a reload, and the host gives the same seat back.
   */
  peerId?: string;
  /** Host only: data the guest receives on joining, such as the match seed. */
  meta?: unknown;
  /** Random floats for ids. Default Math.random. */
  random?: () => number;
  /**
   * Make a WebRTC connection for a direct link. Default: the browser's, where
   * there is one. Pass null to always relay through the hub.
   */
  rtc?: ((config: RTCConfiguration) => RTCPeerConnection | undefined) | null;
  /** STUN/TURN servers for WebRTC. Default: a public STUN server. */
  iceServers?: RTCIceServer[];
  /** Ping period in ms while connected. Default 2000. */
  pingMs?: number;
  /** Silence (ms) after which the peer counts as away. Default 7000. */
  awayMs?: number;
  /** Resend period for unacknowledged messages, ms. Default 1000. */
  resendMs?: number;
  /** Clock in ms. Default Date.now. */
  now?: () => number;
}

/** Wire messages. `inst` is a per-page-load id, so a reload is told apart from a lost packet. */
type Wire =
  | { t: 'hello'; from: string; inst: string; role: NetRole; name: string }
  | { t: 'welcome'; from: string; to: string; inst: string; name: string; meta: unknown }
  | { t: 'full'; from: string; to: string }
  | { t: 'd'; from: string; to: string; inst: string; seq: number; body: unknown }
  | { t: 'ack'; from: string; to: string; inst: string; seq: number }
  | { t: 'ping'; from: string; to: string; inst: string }
  | { t: 'bye'; from: string; to: string }
  | { t: 'rtc'; from: string; to: string; inst: string; sdp?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit };

const DEFAULT_ICE: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];

/**
 * A two-player connection: one host, one guest, meeting in a room named by a
 * join code. On top of the hub it gives:
 *
 * - a handshake (hello / welcome) that seats exactly one guest, and seats the
 *   same guest again if they reload or reconnect (same peerId);
 * - reliable, ordered delivery: every message has a sequence number, is
 *   resent until acknowledged, and is delivered once, in order;
 * - presence: pings, and a 'peer-away' status when the other side goes quiet;
 * - an upgrade to a direct WebRTC data channel when one can be opened, with
 *   the hub as the fallback relay. The game sees the same send()/onMessage
 *   either way.
 *
 * When either side reloads (a new instance), both reset their sequence
 * numbers and onPeer fires with fresh = true, so the game can resync its own
 * state (SharedLog does this for action logs).
 */
export class NetSession {
  readonly role: NetRole;
  readonly code: string;
  readonly id: string;
  readonly name: string;
  /** Guest: what the host sent on welcome. Host: its own meta. */
  meta: unknown;
  status: NetStatus = 'connecting';
  transport: NetTransport = 'relay';
  peer: NetPeer | undefined;
  /** Status of the hub connection, for a status line. */
  signal: SignalStatus = 'connecting';

  onStatus: ((s: NetStatus) => void) | undefined;
  onMessage: ((body: unknown) => void) | undefined;
  /** The other player joined, or came back. fresh: they (or we) reloaded, so resync. */
  onPeer: ((peer: NetPeer, fresh: boolean) => void) | undefined;
  onTransport: ((t: NetTransport) => void) | undefined;

  private readonly inst: string;
  private readonly room: SignalRoom;
  private peerInst = '';
  private outSeq = 0;
  private inSeq = 0;
  private readonly outbox = new Map<number, unknown>();
  private readonly early = new Map<number, unknown>();
  private lastHeard = 0;
  private readonly timer: ReturnType<typeof setInterval>;
  private lastPing = 0;
  private lastResend = 0;
  private lastHello = 0;
  private readonly now: () => number;
  private readonly o: NetSessionOptions;
  private pc: RTCPeerConnection | undefined;
  private dc: RTCDataChannel | undefined;
  private pendingIce: RTCIceCandidateInit[] = [];

  constructor(o: NetSessionOptions) {
    this.o = o;
    const random = o.random ?? Math.random;
    this.role = o.role;
    this.code = o.code;
    this.name = o.name;
    this.meta = o.role === 'host' ? o.meta : undefined;
    this.id = o.peerId ?? makePeerId(random);
    this.inst = makePeerId(random);
    this.now = o.now ?? Date.now;
    this.room = o.hub.join(`${o.game}:${o.code}`, (m) => this.receive(m as Wire), (s) => this.signalStatus(s));
    this.timer = setInterval(() => this.tick(), 250);
  }

  /** Send a JSON-safe message to the other player. Queued while they are away; delivered once, in order. */
  send(body: unknown): void {
    const seq = ++this.outSeq;
    this.outbox.set(seq, body);
    if (this.peer) this.wire({ t: 'd', from: this.id, to: this.peer.id, inst: this.inst, seq, body });
  }

  /** Messages sent but not yet acknowledged. */
  get pending(): number {
    return this.outbox.size;
  }

  close(): void {
    if (this.status === 'closed') return;
    if (this.peer) this.wire({ t: 'bye', from: this.id, to: this.peer.id });
    clearInterval(this.timer);
    this.closeRtc();
    this.room.leave();
    this.setStatus('closed');
  }

  /** Run timers now (tests drive time with a fake clock). */
  tick(): void {
    if (this.status === 'closed') return;
    const t = this.now();
    if (!this.peer) {
      if (t - this.lastHello >= (this.o.resendMs ?? 1000) && this.signal === 'open') this.hello();
      return;
    }
    if (t - this.lastPing >= (this.o.pingMs ?? 2000)) {
      this.lastPing = t;
      this.wire({ t: 'ping', from: this.id, to: this.peer.id, inst: this.inst });
    }
    if (t - this.lastResend >= (this.o.resendMs ?? 1000)) {
      this.lastResend = t;
      for (const [seq, body] of this.outbox) this.wire({ t: 'd', from: this.id, to: this.peer.id, inst: this.inst, seq, body });
    }
    const away = t - this.lastHeard > (this.o.awayMs ?? 7000);
    if (away && this.status === 'connected') this.setStatus('peer-away');
  }

  private hello(): void {
    this.lastHello = this.now();
    this.room.send({ t: 'hello', from: this.id, inst: this.inst, role: this.role, name: this.name } satisfies Wire);
  }

  private signalStatus(s: SignalStatus): void {
    this.signal = s;
    if (this.status === 'closed') return;
    if (s === 'open') {
      if (!this.peer) this.setStatus('waiting');
      this.hello();
    } else if (s === 'closed' && !this.peer) {
      this.setStatus('closed');
    }
  }

  private wire(m: Wire): void {
    if (this.dc?.readyState === 'open' && m.t !== 'hello' && m.t !== 'rtc') {
      try {
        this.dc.send(JSON.stringify(m));
        return;
      } catch {
        /* fall back to the relay */
      }
    }
    this.room.send(m);
  }

  private receive(m: Wire): void {
    if (!m || typeof m !== 'object' || this.status === 'closed' || m.from === this.id) return;
    if (m.t === 'hello') return this.onHello(m);
    if ('to' in m && m.to !== this.id) return;
    if (m.t === 'welcome') return this.onWelcome(m);
    if (m.t === 'full') {
      if (!this.peer) this.setStatus('full');
      return;
    }
    if (!this.peer || m.from !== this.peer.id) return;
    if (m.t === 'bye') {
      this.lastHeard = -Infinity;
      this.setStatus('peer-away');
      return;
    }
    if ('inst' in m && m.inst !== this.peerInst) return; // from a previous page load
    this.heard();
    if (m.t === 'd') {
      if (m.seq === this.inSeq + 1) {
        this.inSeq++;
        this.onMessage?.(m.body);
        while (this.early.has(this.inSeq + 1)) {
          const body = this.early.get(++this.inSeq);
          this.early.delete(this.inSeq);
          this.onMessage?.(body);
        }
      } else if (m.seq > this.inSeq + 1) {
        this.early.set(m.seq, m.body);
      }
      this.wire({ t: 'ack', from: this.id, to: m.from, inst: this.inst, seq: this.inSeq });
    } else if (m.t === 'ack') {
      for (const seq of this.outbox.keys()) if (seq <= m.seq) this.outbox.delete(seq);
    } else if (m.t === 'rtc') {
      void this.onRtc(m);
    }
  }

  private onHello(m: Extract<Wire, { t: 'hello' }>): void {
    if (m.role === this.role) return;
    if (this.role === 'host') {
      if (this.peer && this.peer.id !== m.from) {
        this.room.send({ t: 'full', from: this.id, to: m.from } satisfies Wire);
        return;
      }
      this.seat({ id: m.from, name: m.name }, m.inst);
      this.room.send({ t: 'welcome', from: this.id, to: m.from, inst: this.inst, name: this.name, meta: this.meta } satisfies Wire);
      if (this.o.rtc !== null && this.transport === 'relay' && !this.pc) this.startRtc();
    } else if (!this.peer || m.inst !== this.peerInst) {
      // The host arrived after us, or reloaded: knock again.
      this.hello();
    }
  }

  private onWelcome(m: Extract<Wire, { t: 'welcome' }>): void {
    if (this.role !== 'guest') return;
    if (this.peer && this.peer.id !== m.from) return;
    this.meta = m.meta;
    this.seat({ id: m.from, name: m.name }, m.inst);
  }

  /** Seat the other player, or note that they came back. */
  private seat(peer: NetPeer, inst: string): void {
    const fresh = inst !== this.peerInst;
    if (fresh) {
      // A new page on their side (or the first contact): restart both streams.
      const firstContact = this.peerInst === '';
      this.peerInst = inst;
      this.inSeq = 0;
      this.early.clear();
      if (!firstContact) {
        this.outSeq = 0;
        this.outbox.clear();
      }
      this.closeRtc();
    }
    this.peer = peer;
    this.heard(fresh);
    if (fresh) this.onPeer?.(peer, true);
    // Flush anything sent before they arrived.
    for (const [seq, body] of this.outbox) this.wire({ t: 'd', from: this.id, to: peer.id, inst: this.inst, seq, body });
  }

  /** Any message from the peer. quiet: the caller reports their return itself. */
  private heard(quiet = false): void {
    this.lastHeard = this.now();
    if (this.status !== 'connected') {
      const back = this.status === 'peer-away' && !quiet;
      this.setStatus('connected');
      if (back && this.peer) this.onPeer?.(this.peer, false);
    }
  }

  private setStatus(s: NetStatus): void {
    if (this.status === s) return;
    this.status = s;
    this.onStatus?.(s);
  }

  // --- WebRTC upgrade. Any failure leaves the session on the relay. ---

  private makePc(): RTCPeerConnection | undefined {
    const make = this.o.rtc === undefined ? createPeer : this.o.rtc;
    if (!make) return undefined;
    let pc: RTCPeerConnection | undefined;
    try {
      pc = make({ iceServers: this.o.iceServers ?? DEFAULT_ICE });
    } catch {
      return undefined;
    }
    if (!pc) return undefined;
    this.pc = pc;
    pc.onicecandidate = (e) => {
      if (e.candidate && this.peer) this.room.send({ t: 'rtc', from: this.id, to: this.peer.id, inst: this.inst, ice: e.candidate.toJSON() } satisfies Wire);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.useRelay();
    };
    return pc;
  }

  private startRtc(): void {
    const pc = this.makePc();
    if (!pc) return;
    try {
      this.wireDc(pc.createDataChannel('forge', { ordered: true }));
      void pc
        .createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .then(() => {
          if (this.peer && pc.localDescription) this.room.send({ t: 'rtc', from: this.id, to: this.peer.id, inst: this.inst, sdp: pc.localDescription.toJSON() } satisfies Wire);
        })
        .catch(() => this.closeRtc());
    } catch {
      this.closeRtc();
    }
  }

  private async onRtc(m: Extract<Wire, { t: 'rtc' }>): Promise<void> {
    try {
      if (m.sdp?.type === 'offer') {
        this.closeRtc();
        const pc = this.makePc();
        if (!pc) return;
        pc.ondatachannel = (e) => this.wireDc(e.channel);
        await pc.setRemoteDescription(m.sdp);
        await this.flushIce();
        await pc.setLocalDescription(await pc.createAnswer());
        if (this.peer && pc.localDescription) this.room.send({ t: 'rtc', from: this.id, to: this.peer.id, inst: this.inst, sdp: pc.localDescription.toJSON() } satisfies Wire);
      } else if (m.sdp?.type === 'answer' && this.pc) {
        await this.pc.setRemoteDescription(m.sdp);
        await this.flushIce();
      } else if (m.ice) {
        if (this.pc?.remoteDescription) await this.pc.addIceCandidate(m.ice);
        else this.pendingIce.push(m.ice);
      }
    } catch {
      this.closeRtc();
    }
  }

  private async flushIce(): Promise<void> {
    const list = this.pendingIce.splice(0);
    for (const c of list) await this.pc?.addIceCandidate(c).catch(() => undefined);
  }

  private wireDc(dc: RTCDataChannel): void {
    this.dc = dc;
    dc.onopen = () => {
      if (this.dc !== dc) return;
      this.transport = 'p2p';
      this.onTransport?.('p2p');
    };
    dc.onmessage = (e: MessageEvent) => {
      try {
        this.receive(JSON.parse(String(e.data)) as Wire);
      } catch {
        /* not ours */
      }
    };
    dc.onclose = () => {
      if (this.dc === dc) this.useRelay();
    };
  }

  private useRelay(): void {
    this.dc = undefined;
    if (this.transport !== 'relay') {
      this.transport = 'relay';
      this.onTransport?.('relay');
    }
  }

  private closeRtc(): void {
    const { pc, dc } = this;
    this.pc = undefined;
    this.pendingIce = [];
    this.useRelay();
    try {
      dc?.close();
      pc?.close();
    } catch {
      /* already closed */
    }
  }
}
