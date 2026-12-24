// How far people and boats get: anywhere on the island, and out at sea a little way off its coast.
import { GRID, HALF } from './grid.js';
import { shoreDist } from './sketch.js';

/** So far off the coast the open sea begins (m). In the bay it begins in the east, at the islands' back. */
export const OFFSHORE_M = 300;
const EAST = 612, RIM = 10;

/** How far a place is beyond the limit (m, negative inside) and the way back (unit vector): { past, x, z }. */
export function seaLimit(x, z, out = {}) {
  out.past = x - EAST; out.x = -1; out.z = 0;
  const rim = (past, dx, dz) => { if (past > out.past) { out.past = past; out.x = dx; out.z = dz; } };
  rim(GRID.x0 + RIM - x, 1, 0); rim(GRID.z0 + RIM - z, 0, 1); rim(z - GRID.z1 + RIM, 0, -1);
  if (x > -HALF && Math.abs(z) < HALF) return out; // the sketched coast leaves the bay out
  const past = -shoreDist(x, z) - OFFSHORE_M; if (past <= out.past) return out;
  const e = 8, dx = shoreDist(x + e, z) - shoreDist(x - e, z), dz = shoreDist(x, z + e) - shoreDist(x, z - e), l = Math.hypot(dx, dz) || 1; out.past = past; out.x = dx / l; out.z = dz / l; return out;
}
const L = {};
/** Moves a place that is beyond the limit back to it. */
export function boundIsland(p) { for (let i = 0; i < 6; i++) { const { past, x, z } = seaLimit(p.x, p.z, L); if (past <= 0) return; p.x += x * past; p.z += z * past; } }
