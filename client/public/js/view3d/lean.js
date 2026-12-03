/**
 * How far a rider leans into a bend. A bike in a steady turn leans until
 * gravity balances the pull outward: tan(lean) = v² / (g·r) = v²·κ / g. The
 * rider's mass cancels out, so only speed and the bend's curvature count.
 * The lean is eased, so it builds and fades instead of jumping at a corner.
 */

export const LEAN = Object.freeze({
  /** m/s² */
  g: 9.81,
  /** The steepest lean drawn (radians), reached only when fast through a tight corner. */
  max: (35 * Math.PI) / 180,
  /** How fast the lean follows its target, per second (exponential approach). */
  rate: 4,
});

/**
 * The lean (roll, radians) for a speed and a curvature; positive tips the rider to their right.
 * @param {number} speed m/s
 * @param {number} curvature 1/m, positive turning left
 */
export function leanAngle(speed, curvature) {
  if (!Number.isFinite(speed) || !Number.isFinite(curvature) || speed === 0 || curvature === 0) return 0;
  return -Math.sign(curvature) * Math.min(LEAN.max, Math.atan((speed * speed * Math.abs(curvature)) / LEAN.g));
}

/** Each rider's eased lean, by id. */
export class LeanEaser {
  /** @type {Map<unknown, number>} */
  #leans = new Map();

  /** Moves a rider's lean toward `target` over `dt` seconds and returns it; a rider not seen before starts at it. */
  update(id, target, dt) {
    const last = this.#leans.get(id);
    const lean = last === undefined ? target : last + (target - last) * (1 - Math.exp(-LEAN.rate * Math.max(0, dt)));
    this.#leans.set(id, lean);
    return lean;
  }

  /** Drops the riders not in `keep`, so the map doesn't grow with everyone who ever rode past. */
  forget(keep) {
    for (const id of this.#leans.keys()) if (!keep.has(id)) this.#leans.delete(id);
  }
}
