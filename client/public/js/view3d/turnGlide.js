/**
 * Riders gliding over where the lines of two routes meet. Each route has its own line through a junction, up to a few
 * metres from the other's, so a rider who turns onto another route (or is shown on mine, ADR 0063) would jump
 * sideways. They start from where they were drawn and ease over to the new line.
 */
const GLIDE_S = 2;
/** A smaller step isn't seen; a longer one is no turn (a race's start line, a new ride). */
const STEP_M = [0.3, 8];

export class TurnGlide {
  /** By rider: their route, where and when they were drawn last, and the step being eased (`since` when). */
  #riders = new Map();

  /**
   * `placed` as it is, or moved back towards the line its rider came from.
   * @template {{rider: {id: number, route?: string | null, speed?: number}, position: number[], forward: number[]}} P
   * @param {P} placed
   * @param {number} timeS
   * @returns {P}
   */
  place(placed, timeS) {
    const { rider, position, forward } = placed;
    const route = rider.route ?? null;
    const last = this.#riders.get(rider.id);
    if (!last) {
      this.#riders.set(rider.id, { route, timeS, drawn: [...position], step: [0, 0, 0], since: -Infinity });
      return placed;
    }
    if (last.route !== route) {
      // Where they would be drawn now had they ridden straight on.
      const ridden = (rider.speed ?? 0) * (timeS - last.timeS);
      const step = position.map((to, i) => last.drawn[i] + forward[i] * ridden - to);
      const long = Math.hypot(...step);
      last.step = step;
      last.since = long >= STEP_M[0] && long <= STEP_M[1] ? timeS : -Infinity;
      last.route = route;
    }
    last.timeS = timeS;
    const u = (timeS - last.since) / GLIDE_S;
    const left = u >= 1 ? 0 : 1 - u * u * (3 - 2 * u);
    for (let i = 0; i < 3; i++) last.drawn[i] = position[i] + last.step[i] * left;
    return left > 0 ? { ...placed, position: [...last.drawn] } : placed;
  }

  /** Forgets every rider not in `present`. */
  forget(present) {
    for (const id of this.#riders.keys()) if (!present.has(id)) this.#riders.delete(id);
  }
}
