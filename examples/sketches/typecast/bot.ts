import { CARDS, type Duel, type DuelAction, LANES, type Player, whyNot } from './rules';

/**
 * The practice opponent: a greedy player that picks its next action from
 * what is on the board. Returns 'end' when it has nothing better to do.
 */
export function botAction(d: Duel, p: Player): DuelAction {
  const me = d.sides[p];
  const foe = d.sides[p === 0 ? 1 : 0];
  const foeP: Player = p === 0 ? 1 : 0;
  let best: { a: DuelAction; score: number } | undefined;
  const consider = (a: DuelAction, score: number) => {
    if (score > 0 && !whyNot(d, a) && (!best || score > best.score)) best = { a, score };
  };
  me.hand.forEach((id, hand) => {
    const c = CARDS[id];
    if (c.cost > me.ink) return;
    if (c.kind === 'unit') {
      for (let lane = 0; lane < LANES; lane++) {
        if (me.lanes[lane]) continue;
        const facing = foe.lanes[lane];
        let score = 10 + c.cost * 3;
        if (facing) {
          // Block a threat, best with a unit that survives the hit.
          score += facing.atk * 2 + ((c.hp ?? 0) > facing.atk ? 4 : 0) + ((c.atk ?? 0) >= facing.hp ? 4 : 0);
        } else if (c.keywords?.includes('wall')) {
          score -= 8;
        }
        consider({ k: 'play', p, hand, lane }, score);
      }
    } else if (id === 'smudge') {
      for (let lane = 0; lane < LANES; lane++) {
        const u = foe.lanes[lane];
        if (u) consider({ k: 'play', p, hand, target: { p: foeP, lane } }, (u.hp <= 3 ? 12 + u.atk * 3 : 3) + (u.atk >= 4 ? 4 : 0));
      }
    } else if (id === 'blot') {
      const hits = foe.lanes.filter((u) => u).length;
      const kills = foe.lanes.filter((u) => u && u.hp <= 2).length;
      consider({ k: 'play', p, hand }, hits >= 2 ? 8 + kills * 8 : 0);
    } else if (id === 'redraft') {
      consider({ k: 'play', p, hand }, me.hand.length <= 3 && me.deck.length > 2 ? 9 : 2);
    } else if (id === 'bookmark') {
      consider({ k: 'play', p, hand }, me.hp <= 12 ? 14 : 0);
    }
  });
  return best?.a ?? { k: 'end', p };
}

/** Let the bot play its whole turn (headless tests). */
export function botTurn(d: Duel, p: Player, apply: (a: DuelAction) => void): void {
  for (let i = 0; i < 20 && d.active === p && d.winner === -1; i++) {
    const a = botAction(d, p);
    apply(a);
    if (a.k === 'end') break;
  }
}
