import type { Credits } from '../../src';

/**
 * Who made each built-in game. Arnav comes up with and directs every game,
 * shapes its design through feedback, playtests it and reviews every change
 * before it ships; Claude designs and writes it and tests it (automated tests
 * plus solvers and bots that prove levels can be beaten).
 *
 * Credits are plain data (role + names), the same shape a community game
 * declares, so a new game just adds `credits: gameCredits()` or its own list.
 */
export const ARNAV = 'Arnav';
export const CLAUDE = 'Claude';

/** Extra lines for one game, added after the standard ones (e.g. 'Story source'). */
export function gameCredits(...extra: Credits): Credits {
  return [
    { role: 'Concept', names: [ARNAV] },
    { role: 'Design', names: [ARNAV, CLAUDE] },
    { role: 'Code', names: [CLAUDE] },
    { role: 'Testing', names: [CLAUDE, ARNAV] },
    { role: 'Review', names: [ARNAV] },
    ...extra,
  ];
}

/** Engine showcases and small demos: built by Claude, reviewed by Arnav. */
export function techCredits(...extra: Credits): Credits {
  return [
    { role: 'Concept', names: [ARNAV] },
    { role: 'Design', names: [CLAUDE] },
    { role: 'Code', names: [CLAUDE] },
    { role: 'Testing', names: [CLAUDE] },
    { role: 'Review', names: [ARNAV] },
    ...extra,
  ];
}
