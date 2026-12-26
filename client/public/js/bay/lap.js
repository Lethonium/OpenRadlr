/** A closed line of places on the island, measured: where one is after so many metres. x east, z south, y up. */
import { clamp, lerp } from "../../bay/src/core/noise.js";

/** A round turn from place a to place b, about the corner where their roads meet. */
export function corner(a, meet, b) {
  const n = 12;
  return Array.from({ length: n - 1 }, (_, i) => {
    const t = (i + 1) / n;
    const mix = (key) => (1 - t) ** 2 * a[key] + 2 * t * (1 - t) * meet[key] + t ** 2 * b[key];
    return { x: mix("x"), z: mix("z"), get y() { return mix("y"); }, kind: "path" };
  });
}

/**
 * @template {{x: number, z: number, y: number, kind?: string}} P
 * @param {P[]} line the last point is joined to the first
 */
export function measuredLap(line) {
  const along = line.reduce((sum, a, i) => {
    const b = line[(i + 1) % line.length];
    sum.push(sum[i] + Math.hypot(b.x - a.x, b.z - a.z));
    return sum;
  }, [0]);
  const length = along[line.length];

  function pieceAt(s) {
    const at = ((s % length) + length) % length;
    let low = 0;
    let high = line.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (along[middle] <= at) low = middle;
      else high = middle - 1;
    }
    const reach = along[low + 1] - along[low] || 1;
    return { a: line[low], b: line[(low + 1) % line.length], reach, t: clamp((at - along[low]) / reach) };
  }

  return Object.freeze({
    length,
    /** Metres to the first point for which `is` holds. */
    metresTo: (is) => along[line.findIndex(is)],
    /** The place `s` metres along the lap, and the direction of the way there. */
    placeAt(s) {
      const { a, b, reach, t } = pieceAt(s);
      return { x: lerp(a.x, b.x, t), z: lerp(a.z, b.z, t), dx: (b.x - a.x) / reach, dz: (b.z - a.z) / reach, kind: a.kind };
    },
    heightAt(s) {
      const { a, b, t } = pieceAt(s);
      return lerp(a.y, b.y, t);
    },
  });
}
