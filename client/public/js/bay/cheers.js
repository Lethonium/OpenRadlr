/** Which rider a walker's gesture cheers on: everybody once per passing, however often one waves. */
export const AGAIN_MS = 30_000;

export class Cheers {
  #now;
  #last = new Map();

  /** @param {() => number} [now] milliseconds */
  constructor(now = () => performance.now()) {
    this.#now = now;
  }

  /** @param {{id: number, bot: boolean, app?: string} | null} rider from People.riderNear @returns {boolean} whether to send this rider a cheer now */
  due(rider) {
    // Nobody reads a bot's cheers, and those for a rider of another app don't arrive.
    if (!rider || rider.bot || rider.app) return false;
    const now = this.#now();
    if (now - (this.#last.get(rider.id) ?? -Infinity) < AGAIN_MS) return false;
    this.#last.set(rider.id, now);
    return true;
  }
}
