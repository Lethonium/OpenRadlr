// The harbour's stonework (worlds/port/stone.js), the low wall between the riders' way and the quay, and the ways on foot that lead down through it.
import { fieldWall, lampPost } from '../bay/buildings-kit.js';
import { harbourStone, leave } from '../port/stone.js';
import { cobbles } from '../village/lanes.js';
import { EDGE, LIGHT, MOLE, QUAY_Y as Y, RAMPS, REACH, SHEDS, SLIP, STAIRS, wallAt, wayAt, WALLS } from './plan.js';

const { quayWall, quayFlags, moleStretch, light, slip, hard, form } = harbourStone({ EDGE, LIGHT, MOLE, Y, REACH, SHEDS, SLIP, straight: true, inland: 7 });
const HIGH = 0.46;

/** A piece of the wall: knee-high from the saddle, higher from the quay below. */
function wall(K, { heightfield: hf }, from, to) {
  K.frame(0, 0, 0, 0, -99); const n = Math.max(1, Math.round((to - from) / 12)), l = (to - from) / n;
  for (let i = 0; i < n; i++) { const a = from + i * l, [x0, z0] = wallAt(a), [x1, z1] = wallAt(a + l), L = Math.hypot(x1 - x0, z1 - z0); fieldWall(K, (u) => wallAt(a + (u / L) * l), L, (u) => wayAt(a + (u / L) * l).y + HIGH, (x, z) => Math.min(hf.heightAt(x, z), hf.heightAt(x, z - .7)), { th: .44 }); }
  leave(K);
}
/** Cobbles or steps down to the water, between low walls where they stand out from the bank. */
function down(K, ctx, { line, w, y }, steps) {
  cobbles(K, ctx, line, w, { steps }); K.frame(0, 0, 0, 0, -99); const [a, b] = line, l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, H = (x, z) => ctx.heightfield.heightAt(x, z), from = steps ? 1 : 1.2;
  for (const e of [-1, 1]) { const off = e * (w / 2 + .24); fieldWall(K, (u) => [a[0] + dx * (from + u) - dz * off, a[1] + dz * (from + u) + dx * off, Math.atan2(-dz, dx)], l - from, (u) => Math.max(y + .3, H(a[0] + dx * (from + u), a[1] + dz * (from + u)) + (steps ? .42 : .3)), (x, z) => Math.min(H(x, z), H(x - dz * e * .5, z + dx * e * .5)), { th: .38 }); }
  leave(K);
}
/** Lamps along the wall, on the quay's side. */
function lamps(K, { heightfield: hf }) { K.frame(0, 0, 0, 0, 0); for (const s of [-34, -14, 12, 36, 60, 88]) { const [x, z] = wallAt(s, -3.4); lampPost(K.s, x, hf.heightAt(x, z), z, 1.5, 3.1); } }
const flags = (i, n) => Array.from({ length: n }, (_, k) => [`harbour-quay-flags-${i}-${k}`, 4240 + i * 20 + k * 3, quayFlags, i, k / n, (k + 1) / n]);
export const QUAY_SITES = [
  ...EDGE.slice(1).map((_, i) => [`harbour-quay-${i}`, 4201 + i * 7, quayWall, i]), ...flags(1, 3), ...flags(2, 3), ...flags(3, 3), ...MOLE.line.slice(1).map((_, i) => [`harbour-mole-${i}`, 4321 + i * 7, moleStretch, i]), ['beach-harbour-light', 4351, light], ['harbour-slip', 4361, slip], ['harbour-hard', 4371, hard],
  ...WALLS.map(([a, b], i) => [`harbour-wall-${i}`, 4401 + i * 7, wall, a, b]), ...RAMPS.map((way, i) => [`harbour-ramp-${i}`, 4441 + i * 7, down, way, false]), ...STAIRS.map((way, i) => [`harbour-stairs-${i}`, 4461 + i * 7, down, way, true]), ['harbour-lamps', 4481, lamps],
];
/** The mole and the quay as they are seen from another area. */
export const quayForm = form;
