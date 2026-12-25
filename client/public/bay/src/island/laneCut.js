// The lane over the ridge, cut into the bay's ground. The bay's height file does not have it: where the bay's trees and rocks stand is drawn by lot,
// each lot hangs on the ones before, and a height that differs by a millimetre would move half a wood. So they are drawn on the ground as it was,
// and afterwards the lane is there, and what stood in its way is gone.
import { groundData } from '../worlds/bay/terrain-maps.js';
import { CROSSING, LANE_HALF, nearRoad } from './roads.js';
import { LANE_FREE } from '../worlds/crossing/wayside.js';
import { crossed, LANE_REACH } from './shape.js';

/** @returns {{index: Uint32Array, height: Float32Array}} the heights of a field (the bay's) that the lane changes, by their place in its data */
export function laneCut({ x: X, z: Z, half, res, cell, data }) {
  const seen = new Map(), n = Math.ceil(LANE_REACH / cell) + 2, x0 = X - half, z0 = Z - half;
  for (const p of CROSSING.points) {
    const a = Math.round((p.x - x0) / cell), b = Math.round((p.z - z0) / cell); if (a < -n || b < -n || a > res + n || b > res + n) continue;
    for (let j = Math.max(0, b - n); j <= Math.min(res - 1, b + n); j++) for (let i = Math.max(0, a - n); i <= Math.min(res - 1, a + n); i++) { const k = j * res + i; if (!seen.has(k)) seen.set(k, crossed(x0 + i * cell, z0 + j * cell, data[k])); }
  }
  const changed = [...seen].filter(([k, h]) => Math.fround(h) !== data[k]); return { index: Uint32Array.from(changed, ([k]) => k), height: Float32Array.from(changed, ([, h]) => h) };
}
/** Puts the lane into a field, which remembers what was there. */
export function cutLane(field, { index, height }) { field.cut = { index, after: height, before: Float32Array.from(index, (k) => field.data[k]) }; put(field.data, index, height); return field; }
const put = (data, index, heights) => { for (let i = 0; i < index.length; i++) data[index[i]] = heights[i]; };

let inside = false;
/** Does something at once while the ground is as it was before the lane. */
export function onOldGround(ctx, work) {
  const { cut, data } = ctx.heightfield; if (!cut || inside) return work(); const all = [data, groundData(ctx).open];
  inside = true; for (const d of all) put(d, cut.index, cut.before);
  try { return work(); } finally { inside = false; for (const d of all) put(d, cut.index, cut.after); }
}
/**
 * Of things drawn by lot, those that are not in the lane's way; the ones beside it are set on the new ground. Call it on the old ground.
 * @template {{x: number, z: number, y: number}} T
 * @param {T[]} things
 * @param {(thing: T) => number} room metres each needs from its middle to the lane's edge
 * @returns {T[]}
 */
export function settled(ctx, things, room) {
  if (!ctx.heightfield.cut) return things; const { at } = groundData(ctx);
  return things.filter((o) => { if (LANE_FREE.some((f) => Math.hypot(o.x - f.x, o.z - f.z) < f.r + room(o) - 0.35)) return false; const road = nearRoad(o.x, o.z, LANE_REACH + 6, 'crossing'); if (!road) return true; if (road.d < LANE_HALF + room(o)) return false; const h = at(o.x, o.z); o.y += crossed(o.x, o.z, h) - h; return true; });
}
