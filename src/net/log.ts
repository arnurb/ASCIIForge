import type { NetSession } from './session';

type LogWire<A> =
  | { k: 'propose'; a: A }
  | { k: 'commit'; i: number; a: A }
  | { k: 'log'; entries: A[] }
  | { k: 'sync'; have: number }
  | { k: 'app'; body: unknown };

export interface SharedLogOptions<A> {
  /** Host only: refuse a guest's action (an illegal move, or out of turn). */
  validate?: (action: A, index: number) => boolean;
  /** Actions already played, restored after a reload. */
  entries?: A[];
}

/**
 * One ordered list of actions that both players agree on: the backbone of a
 * turn-based (or lockstep) networked game. Both players run the same
 * deterministic rules from the same seed and apply the same actions in the
 * same order, so only actions cross the wire, never game state.
 *
 * The host orders: its own actions commit at once; a guest's action is a
 * proposal the host checks and commits. When either side reloads, the two
 * swap their logs and the shorter one catches up, so a match survives a
 * refresh or a dropped connection.
 */
export class SharedLog<A> {
  readonly entries: A[];
  /** An action joined the log, from either player. */
  onCommit: ((action: A, index: number) => void) | undefined;
  /** A message sent with sendApp() arrived (chat, emotes, rematch offers). */
  onApp: ((body: unknown) => void) | undefined;
  /** Host refused a guest proposal (host side). */
  onReject: ((action: A) => void) | undefined;

  constructor(
    readonly session: NetSession,
    private readonly o: SharedLogOptions<A> = {},
  ) {
    this.entries = [...(o.entries ?? [])];
    session.onMessage = (m) => this.receive(m as LogWire<A>);
    const prev = session.onPeer;
    session.onPeer = (peer, fresh) => {
      if (fresh) session.send({ k: 'log', entries: this.entries } satisfies LogWire<A>);
      prev?.(peer, fresh);
    };
  }

  /** Play an action: committed now on the host, proposed to the host on a guest. */
  submit(action: A): void {
    if (this.session.role === 'host') this.commit(action);
    else this.session.send({ k: 'propose', a: action } satisfies LogWire<A>);
  }

  /** Send a message outside the log (not replayed after a reload). */
  sendApp(body: unknown): void {
    this.session.send({ k: 'app', body } satisfies LogWire<A>);
  }

  private commit(action: A): void {
    const i = this.entries.length;
    this.entries.push(action);
    this.onCommit?.(action, i);
    if (this.session.role === 'host') this.session.send({ k: 'commit', i, a: action } satisfies LogWire<A>);
  }

  private receive(m: LogWire<A>): void {
    if (!m || typeof m !== 'object') return;
    switch (m.k) {
      case 'propose':
        if (this.session.role !== 'host') return;
        if (this.o.validate && !this.o.validate(m.a, this.entries.length)) this.onReject?.(m.a);
        else this.commit(m.a);
        return;
      case 'commit':
        if (this.session.role !== 'guest') return;
        if (m.i === this.entries.length) {
          this.entries.push(m.a);
          this.onCommit?.(m.a, m.i);
        } else if (m.i > this.entries.length) {
          this.session.send({ k: 'sync', have: this.entries.length } satisfies LogWire<A>);
        }
        return;
      case 'sync':
        if (this.session.role === 'host') this.session.send({ k: 'log', entries: this.entries } satisfies LogWire<A>);
        return;
      case 'log':
        // Catch up on whatever the other side has that we lack. If the logs
        // disagree on a shared prefix (should not happen), the host's wins
        // for the entries after ours.
        for (let i = this.entries.length; i < m.entries.length; i++) {
          this.entries.push(m.entries[i]!);
          this.onCommit?.(m.entries[i]!, i);
        }
        return;
      case 'app':
        this.onApp?.(m.body);
        return;
    }
  }
}
