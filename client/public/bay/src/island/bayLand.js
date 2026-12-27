// The bay's ground as it is now. Its height file holds the ground that the bay came with, because where its trees and rocks stand is drawn by lot, each
// lot hangs on the ones before, and a height that differs by a millimetre would move half a wood. So they are drawn on that ground. Afterwards the
// island's own form is there beyond the bay (shape.js) with what grows on it, and the lanes over the ridges, and what stood in their way is gone.
import { groundData } from '../worlds/bay/terrain-maps.js';
import { LANE_FREE } from '../worlds/crossing/wayside.js';
import { LANE_HALF, LANES, nearRoad } from './roads.js';
import { BANK_REACH, crossed, reshaped, rimAt } from './shape.js';

/** @returns {Float32Array} the heights as they are now, for the field (the bay's) that it came with */
export function newLand({ x: X, z: Z, half, res, cell, data }) {
  const out = data.slice(), x0 = X - half, z0 = Z - half, n = Math.ceil(BANK_REACH / cell) + 2, seen = new Uint8Array(res * res);
  for (let j = 0, k = 0; j < res; j++) for (let i = 0; i < res; i++, k++) out[k] = reshaped(x0 + i * cell, z0 + j * cell, data[k]);
  for (const { points } of LANES) for (const p of points) {
    const a = Math.round((p.x - x0) / cell), b = Math.round((p.z - z0) / cell); if (a < -n || b < -n || a > res + n || b > res + n) continue;
    for (let j = Math.max(0, b - n); j <= Math.min(res - 1, b + n); j++) for (let i = Math.max(0, a - n); i <= Math.min(res - 1, a + n); i++) { const k = j * res + i; if (!seen[k]) { seen[k] = 1; out[k] = crossed(x0 + i * cell, z0 + j * cell, out[k]); } }
  }
  return out;
}

let inside = false;
/** Does something at once while the ground is as the bay came. field.first: those heights, for a field that holds the new ones. */
export function onOldGround(ctx, work) {
  const { first, data } = ctx.heightfield; if (!first || inside) return work(); const { open } = groundData(ctx), now = [data.slice(), open.slice()];
  for (let k = 0; k < data.length; k++) if (first[k] !== data[k]) open[k] = data[k] = first[k];
  inside = true; try { return work(); } finally { inside = false; data.set(now[0]); open.set(now[1]); }
}
/**
 * Of things drawn by lot, those that still have their place: none where the island's own form has begun, nor in a lane's way. The others are set on
 * the new ground. Call it on the old ground.
 * @template {{x: number, z: number, y: number}} T
 * @param {T[]} things
 * @param {(thing: T) => number} room metres each needs from its middle to the lane's edge
 * @returns {T[]}
 */
export function settled(ctx, things, room) {
  if (!ctx.heightfield.first) return things; const { at } = groundData(ctx);
  return things.filter((o) => {
    const own = rimAt(o.x, o.z); if (own >= RIM || LANE_FREE.some((f) => Math.hypot(o.x - f.x, o.z - f.z) < f.r + room(o) - 0.35)) return false;
    const road = nearRoad(o.x, o.z, BANK_REACH + 6, 'lanes'); if (!road && !own) return true; if (road && road.d < LANE_HALF + room(o)) return false;
    const h = at(o.x, o.z), y = crossed(o.x, o.z, reshaped(o.x, o.z, h)); if (h > 0 && y < 1) return false; o.y += y - h; return true;
  });
}
/** From here on (rimAt) the plants and rocks are the island's (worlds/bay/rim.js). */
export const RIM = 0.5;
