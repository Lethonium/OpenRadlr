/**
 * The rider's plan to take a break at a rest spot (#335): what is offered, whether they said yes, and when to stop.
 * Pure: the spot ahead comes in (bay/restSpots.js), no DOM and no network.
 */

/** After one offer the next comes this much later at the earliest (metres ridden): on a short lap not every time round. */
export const REST_EVERY_M = 5000;
/** How the server brakes a rider who pulls over (m/s²), and how late the wish arrives there (seconds). */
const BRAKE = 3;
const LATE_S = 0.25;

/** The metres a rider needs to stop. */
export const stopWithin = (speed) => (speed * speed) / (2 * BRAKE) + speed * LATE_S;

export class RestPlan {
  /** The spot that is offered: `{spot, toGo}`, or null. */
  offer = null;
  /** Whether the rider wants to stop there. */
  chosen = false;
  /** Metres ridden when the last offer was seen last. */
  #seenAt = -Infinity;

  /**
   * @param {{ahead: {spot: string, toGo: number} | null, ridden: number, speed: number}} now ahead: null where nobody may stop
   * @returns {string | null} the spot to pull over for, once
   */
  update({ ahead, ridden, speed }) {
    const goesOn = ahead && this.offer?.spot === ahead.spot;
    if (!ahead || (!goesOn && ridden - this.#seenAt < REST_EVERY_M)) {
      this.offer = null;
      this.chosen = false;
      return null;
    }
    this.offer = ahead;
    this.#seenAt = ridden;
    if (!this.chosen || ahead.toGo > stopWithin(speed)) return null;
    this.offer = null;
    this.chosen = false;
    return ahead.spot;
  }

  /** One of the two buttons: take the break, or ride on. @returns {boolean} whether there was something to choose */
  choose(stop) {
    if (!this.offer) return false;
    this.chosen = stop;
    return true;
  }

  /** The key: the other of the two. */
  toggle() {
    return this.choose(!this.chosen);
  }
}
