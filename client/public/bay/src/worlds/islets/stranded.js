// The wooden ship on the shallows between the two islets in the southwest: the bay's old wreck, larger, as boats.js draws it.
import { WRECK_LOCAL } from '../bay/boats-wreck.js';
import { STRANDED } from './plan.js';

/** @returns {{at: typeof STRANDED, walls: object[]}} where it lies, and its sides for swimmers (as player.js wants them) */
export function strandedShip() {
  const { x, y, z, yaw, size } = STRANDED, c = Math.cos(yaw), s = Math.sin(yaw);
  return { at: STRANDED, walls: WRECK_LOCAL.walls.map((w) => ({ ...w, x: x + size * (w.x * c + w.z * s), y: y + size * w.y, z: z + size * (w.z * c - w.x * s), hx: size * w.hx, hy: size * w.hy, hz: size * w.hz, yaw: w.yaw + yaw })) };
}
