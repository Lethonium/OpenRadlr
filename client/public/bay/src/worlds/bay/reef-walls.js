// The walls that people have built into the sea, for what grows on them: the piers of the stone bridges, which know their own shape, and the sides of
// every other solid box that goes down into the water (quays, moles, the feet of the timber bridge).
import { STONE_BRIDGES } from '../crossing/arches.js';
import { HIGH_BRIDGE } from '../crossing/bridge.js';

/**
 * @typedef {object} Wall from one end to the other, with the open water right of the way
 * @property {number[]} from [x, z] @property {number[]} to
 * @property {number} low @property {number} high
 * @property {(y: number) => number} [out] metres that it leans out at a height
 * @property {(place: {x: number, y: number, z: number, nx: number, nz: number}) => boolean} [hidden] whether something else stands before a place on it
 */
const inside = (box, { x, y, z, nx, nz }) => { const dx = x + nx * 0.1 - box.x, dz = z + nz * 0.1 - box.z, c = Math.cos(box.yaw), s = Math.sin(box.yaw); return Math.abs(y - box.y) < box.hy && Math.abs(dx * c - dz * s) < box.hx && Math.abs(dx * s + dz * c) < box.hz; };

/** The four sides of each box. @returns {Wall[]} */
export function sidesOf(boxes) {
  return boxes.flatMap((box) => {
    const { hx, hz } = box, c = Math.cos(box.yaw), s = Math.sin(box.yaw), corners = [[-hx, -hz], [-hx, hz], [hx, hz], [hx, -hz]].map(([x, z]) => [box.x + x * c + z * s, box.z - x * s + z * c]), hidden = (place) => boxes.some((other) => other !== box && inside(other, place));
    return corners.map((from, k) => ({ from, to: corners[(k + 1) % 4], low: box.y - box.hy, high: box.y + box.hy, hidden }));
  });
}

let piers = null; // of the stone bridges
/** @param {(x: number, z: number) => object[]} near what is solid at a place @returns {Wall[]} the walls that may reach into a square */
export function wallsNear(x0, z0, size, near) {
  piers ??= [HIGH_BRIDGE, ...STONE_BRIDGES].flatMap((bridge) => bridge.walls()); const own = piers.filter(({ from: [x, z] }) => x > x0 - 9 && x < x0 + size + 9 && z > z0 - 9 && z < z0 + size + 9), found = new Set();
  for (let z = 1; z < size; z += 3.25) for (let x = 1; x < size; x += 3.25) for (const c of near(x0 + x, z0 + z)) if (c.kind === 'obb' && c.hy > 1.5 && c.y - c.hy < -1.6 && !own.some(({ from }) => Math.hypot(from[0] - c.x, from[1] - c.z) < 7)) found.add(c);
  return [...own, ...sidesOf([...found])];
}
