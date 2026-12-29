// What one hears of the land where one stands: how far the water is and in which direction, what its edge is made of, and how close the trees stand.
// The bay's layout answers for the ground that is still as the bay came; everywhere else the ground itself is asked.
import * as BAY from '../worlds/bay/layout.js';
import { islandAt, shoreDist } from './coast.js';
import { areaAt } from './grid.js';
import { LAYOUTS } from './layouts.js';
import { rimAt } from './shape.js';

const RINGS = [3, 6, 10, 16, 24, 34, 46, 60, 80, 105, 130], WAYS = 16, FAR = RINGS.at(-1), E = 16;
const isBay = (x, z) => areaAt(x, z)?.id === 'bay' && rimAt(x, z) === 0;

/**
 * @typedef {object} Heard
 * @property {number} c metres to the water, below 0 out on it
 * @property {number} nx the way inland from the water's nearest edge
 * @property {number} nz
 * @property {number} sx that edge
 * @property {number} sz
 * @property {number} sand 0...1 how much of it is sand
 * @property {number} pebble 0...1 or pebbles
 * @property {number} wood 0...1 how close the trees stand here
 * @property {number} birds 0...1 how much of a wood it is in which birds sing
 * @property {number} grass 0...1 how much lives on the sea bed below
 *
 * @param {{heightAt: (x: number, z: number) => number}} ground
 */
export function hearing(ground) {
  const h = (x, z) => ground.heightAt(x, z), layoutAt = (x, z) => LAYOUTS[areaAt(x, z)?.id];

  /** Looks around, ring by ring, for the nearest place where land and water meet. */
  function around(x, z, g = {}) {
    const dry = h(x, z) >= 0, side = dry ? 1 : -1; let best = 1e9, from = 0;
    for (const ring of RINGS) {
      for (let i = 0; i < WAYS; i++) {
        const a = (i / WAYS) * 6.28319, dx = Math.cos(a), dz = Math.sin(a); if (h(x + dx * ring, z + dz * ring) >= 0 === dry) continue;
        let near = from, far = ring; for (let k = 0; k < 6; k++) { const d = (near + far) / 2; if (h(x + dx * d, z + dz * d) >= 0 === dry) near = d; else far = d; }
        if (far < best) { best = far; g.nx = -dx * side; g.nz = -dz * side; }
      }
      if (best < 1e9) break; from = ring;
    }
    if (best === 1e9) {
      best = Math.max(FAR, side * shoreDist(x, z)); const dx = shoreDist(x + E, z) - shoreDist(x - E, z), dz = shoreDist(x, z + E) - shoreDist(x, z - E), l = Math.hypot(dx, dz) || 1; g.nx = dx / l; g.nz = dz / l;
    }
    g.c = side * best; g.sx = x - g.nx * g.c; g.sz = z - g.nz * g.c;
    g.sand = Math.abs(g.c) < FAR ? layoutAt(g.sx, g.sz)?.sandy(g.sx, g.sz, 0) ?? 0 : 0; g.pebble = 0; g.wood = dry ? wood(x, z) : 0; g.birds = g.wood && islandAt(x, z) === 'forest' ? g.wood : 0; g.grass = dry ? 0 : 1 - g.sand; return g;
  }
  function inBay(x, z, g) {
    const e = 4, raw = BAY.coastRaw(x, z), dx = BAY.coastRaw(x + e, z) - BAY.coastRaw(x - e, z), dz = BAY.coastRaw(x, z + e) - BAY.coastRaw(x, z - e), n = Math.hypot(dx, dz) || 1;
    g.c = BAY.coast(x, z); g.nx = dx / n; g.nz = dz / n; g.sx = x - g.nx * raw; g.sz = z - g.nz * raw; if (Math.abs(raw) < FAR && !isBay(g.sx, g.sz)) return around(x, z, g); // its own edge is no longer there
    g.sand = BAY.sandy(g.sx, g.sz); g.pebble = BAY.pebbly(g.sx, g.sz); g.wood = raw > 4 ? BAY.wood(x, z, h(x, z)) : 0; g.birds = 0; g.grass = raw < 0 ? Math.max(BAY.seagrass(x, z), 1 - BAY.sandy(x, z)) : 0; return g;
  }
  /** Metres to the water, roughly. */
  const shore = (x, z) => (isBay(x, z) ? BAY.coastRaw(x, z) : shoreDist(x, z));
  /** 0...1 how close the trees stand at a place. */
  function wood(x, z) { if (isBay(x, z)) return BAY.wood(x, z, 12); const y = h(x, z); return y < 1 ? 0 : Math.min(1, layoutAt(x, z)?.wood(x, z, y) ?? 0); }
  /** 0...1 how much the ground is sand. */
  const sandy = (x, z) => (isBay(x, z) ? BAY.sandy(x, z) : layoutAt(x, z)?.sandy(x, z, h(x, z)) ?? 0);

  /** @returns {Heard} what one hears at a place, written into g */
  const look = (x, z, g = {}) => (isBay(x, z) ? inBay(x, z, g) : around(x, z, g));
  return { look, around, shore, wood, sandy };
}
