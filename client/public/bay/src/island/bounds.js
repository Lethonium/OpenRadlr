// How far people and boats get: anywhere on the islands and between them, and out at sea a little way off their coasts.
import { GRID } from './grid.js';
import { shoreDist } from './coast.js';

/** So far off every coast the open sea begins (m). */
export const OFFSHORE_M = 500;
const RIM = 10;

/** How far a place is beyond the limit (m, negative inside) and the way back (unit vector): { past, x, z }. */
export function seaLimit(x, z, out = {}) {
  out.past = x - GRID.x1 + RIM; out.x = -1; out.z = 0;
  const rim = (past, dx, dz) => { if (past > out.past) { out.past = past; out.x = dx; out.z = dz; } };
  rim(GRID.x0 + RIM - x, 1, 0); rim(GRID.z0 + RIM - z, 0, 1); rim(z - GRID.z1 + RIM, 0, -1);
  const past = -shoreDist(x, z) - OFFSHORE_M; if (past <= out.past) return out;
  const e = 8, dx = shoreDist(x + e, z) - shoreDist(x - e, z), dz = shoreDist(x, z + e) - shoreDist(x, z - e), l = Math.hypot(dx, dz) || 1; out.past = past; out.x = dx / l; out.z = dz / l; return out;
}
const L = {};
/** Moves a place that is beyond the limit back to it. */
export function boundIsland(p) { for (let i = 0; i < 6; i++) { const { past, x, z } = seaLimit(p.x, p.z, L); if (past <= 0) return; p.x += x * past; p.z += z * past; } }
