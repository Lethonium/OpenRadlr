/**
 * The ferry's timetable (#337): where its two boats are, from the seconds into their round, which the server sends
 * (`state.ferry`). The same rules as on the server (server/crates/sim/src/ferry.rs); one file of cases tests both.
 *
 * Side 0 is the harbour where the ferry's line begins, side 1 the one where it ends.
 */

/** There and back, with the time in both harbours (seconds). */
export const ROUND_S = 600;
export const CROSSING_S = 200;
export const BOATS = 2;
/** The second boat is half a round behind, so one leaves each side at the same moment. */
const EVERY_S = ROUND_S / BOATS;
/** From standing to full speed, and back. */
const EASE_S = 30;
/** Share of the way per second at full speed. */
const FULL = 1 / (CROSSING_S - EASE_S);

const mod = (value, by) => ((value % by) + by) % by;

/** How far across a boat is `t` seconds after it left, 0 to 1. */
function shareAt(t) {
  if (t < EASE_S) return (FULL * t * t) / (2 * EASE_S);
  const left = CROSSING_S - t;
  if (left < EASE_S) return 1 - (FULL * left * left) / (2 * EASE_S);
  return FULL * (t - EASE_S / 2);
}

/** @returns {{side: number} | {from: number, share: number}} the harbour a boat lies in, or how far it is on its way from one */
export function boatAt(roundS, boat) {
  const t = mod(roundS - boat * EVERY_S, ROUND_S);
  const from = t < EVERY_S ? 0 : 1;
  const sails = t - from * EVERY_S;
  return sails < CROSSING_S ? { from, share: shareAt(sails) } : { side: 1 - from };
}

/** Seconds until the next departure, the same on both sides. */
export const untilDeparture = (roundS) => EVERY_S - mod(roundS, EVERY_S);

/** Seconds until the first departure for somebody who needs `needS` seconds to the pier's end. */
export function firstReachable(roundS, needS) {
  const next = untilDeparture(roundS);
  return next + Math.ceil(Math.max(0, needS - next) / EVERY_S) * EVERY_S;
}

/** Seconds until the boats at sea land, both at the same moment; 0 while they lie in harbour. */
export const untilLanding = (roundS) => Math.max(0, CROSSING_S - mod(roundS, EVERY_S));
