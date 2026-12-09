import type { Credits } from '../../src';

/**
 * Who made each built-in game: Arnav and Claude, together. Arnav comes up
 * with, directs, playtests and reviews every game; Claude designs, writes and
 * tests it with him. Arnav prefers the one line to a role-by-role breakdown.
 *
 * Credits are plain data (role + names), the same shape a community game
 * declares, so a new game just adds `credits: gameCredits()` or its own list.
 */
export const ARNAV = 'Arnav';
export const CLAUDE = 'Claude';
/** The role of the one line every built-in game and demo opens its credits with. */
export const MADE_BY = 'Made by';

/** Extra lines for one game, added after the standard one (e.g. 'Based on'). */
export function gameCredits(...extra: Credits): Credits {
  return [{ role: MADE_BY, names: [ARNAV, CLAUDE] }, ...extra];
}

/** Engine showcases and small demos: the same line. */
export function techCredits(...extra: Credits): Credits {
  return gameCredits(...extra);
}
