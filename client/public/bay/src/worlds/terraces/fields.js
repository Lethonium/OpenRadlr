// What the olive terraces give to the layouts of the two areas that share them: the village's square has their upper part, the port's the lower one.
import { lerp } from '../../core/noise.js';
import { areaOf, HALF } from '../../island/grid.js';
import { HUT, OLIVES, STEPS_AT } from '../../island/terraceLines.js';
import { FLIGHT, inTerraces, wildness } from '../../island/terraces.js';
import { terraceSites } from './walls.js';

/** 0 where olives are looked after: nothing grows there by itself; 1 outside, and in between where the strips have gone wild. */
const left = (x, z, wild) => { const m = inTerraces(x, z); return m ? lerp(1, wild * wildness(x, z), m) : 1; };

/** @param {string} id the area */
export function terracesOf(id) {
  const { z: middle } = areaOf(id), ours = (z) => z >= middle - HALF && z < middle + HALF;
  return {
    wood: (x, z) => left(x, z, 0.3), scrub: (x, z) => left(x, z, 1.25), stony: (x, z) => left(x, z, 0.5),
    sites: terraceSites(ours),
    trees: OLIVES.filter((t) => ours(t[2])).map(([v, x, z, s, yaw]) => ({ v, x, z, s, yaw })),
    free: [...STEPS_AT.filter((f) => ours(f[1])).flatMap(([x, z, dx, dz]) => [0.2, FLIGHT.long].map((u) => ({ x: x + dx * u, z: z + dz * u, r: 1.6 }))), ...(ours(HUT.z) ? [{ x: HUT.x, z: HUT.z, r: 3.4 }] : [])],
    places: ours(HUT.z) ? [{ id: 'olive-hut', x: HUT.x - Math.sin(HUT.yaw) * 4.5 - Math.cos(HUT.yaw) * 3, z: HUT.z - Math.cos(HUT.yaw) * 4.5 + Math.sin(HUT.yaw) * 3, yaw: HUT.yaw }] : [],
  };
}
