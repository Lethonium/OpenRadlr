// The port's stonework (stone.js), and the ways down from the road.
import { TURNS } from '../../island/roads.js';
import { fieldWall } from '../bay/buildings-kit.js';
import { cobbles } from '../village/lanes.js';
import { EDGE, LIGHT, MOLE, QUAY_Y as Y, RAMP, SHEDS, SLIP, STEPS } from './plan.js';
import { harbourStone, leave } from './stone.js';

const [CIRCLE] = TURNS, { quayWall, quayFlags, moleStretch, light, slip, hard, form } = harbourStone({ EDGE, LIGHT, MOLE, Y, SHEDS, SLIP, REACH: [11.1, 13.3, 12.3, 0] });
/** The cobbled ramp and the flight of steps from the circle, with walls where it falls away beside them. */
export function waysDown(K, ctx) {
  const H = (x, z) => ctx.heightfield.heightAt(x, z), R = CIRCLE.r + 1.7; cobbles(K, ctx, RAMP.line, RAMP.w, { steps: false }); cobbles(K, ctx, STEPS.line, STEPS.w); K.frame(0, 0, 0, 0, -99);
  for (const [a0, a1] of [[-.66, -.12], [.3, 1.35]]) fieldWall(K, (s) => { const a = a0 + s / R; return [CIRCLE.x + Math.cos(a) * R, CIRCLE.z + Math.sin(a) * R, Math.atan2(-Math.cos(a), -Math.sin(a))]; }, (a1 - a0) * R, () => CIRCLE.y + .62, H, { th: .46 });
  { const [a, b] = RAMP.line, l = Math.hypot(b[0] - a[0], b[1] - a[1]), dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, off = RAMP.w / 2 + .45, yaw = Math.atan2(-dz, dx), at = (u) => [a[0] + dx * u - dz * off, a[1] + dz * u + dx * off]; fieldWall(K, (s) => [...at(3 + s), yaw], l - 6, (s) => { const [x, z] = [a[0] + dx * (3 + s), a[1] + dz * (3 + s)]; return H(x, z) + .5; }, H, { th: .42 }); }
  leave(K);
}
const flags = (i, n) => Array.from({ length: n }, (_, k) => [`quay-flags-${i}-${k}`, 2441 + i * 20 + k * 3, quayFlags, i, k / n, (k + 1) / n]);
export const QUAY_SITES = [...[0, 1, 2, 3].map((i) => [`quay-${i}`, 2401 + i * 7, quayWall, i]), ...flags(0, 2), ...flags(1, 3), ...flags(2, 2), ...[0, 1, 2].map((i) => [`mole-${i}`, 2511 + i * 7, moleStretch, i]), ['harbour-light', 2541, light], ['slip', 2551, slip], ['hard', 2561, hard], ['ways-down', 2571, waysDown]];
/** The mole and the quay as they are seen from another area. */
export const quayForm = form;
