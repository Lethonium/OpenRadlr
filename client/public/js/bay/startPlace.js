/** Where a walk starts when the address names a place on the island, `?at=x,z` in the world's metres. For looking at one part of it. */
import { GRID } from "../../bay/src/island/grid.js";

/**
 * @param {string} search the address's query
 * @returns {{x: number, z: number} | null}
 */
export function startPlace(search) {
  const parts = (new URLSearchParams(search).get("at") ?? "").split(",");
  const [x, z] = parts.map((part) => (part.trim() ? Number(part) : NaN));
  const inside = parts.length === 2 && x > GRID.x0 && x < GRID.x1 && z > GRID.z0 && z < GRID.z1;
  return inside ? { x, z } : null;
}
