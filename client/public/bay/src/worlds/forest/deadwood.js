// What a wood is made of besides its trees: every hundred and fifty metres beside the ways something has fallen, been sawn off or come up anew.
import { rng } from '../../core/noise.js';
import { FOREST_EAST, FOREST_ROUND, LANE_HALF, nearRoad } from '../../island/roads.js';
import { inGorge } from '../../island/gorge.js';
import { islandShape } from '../../island/shape.js';
import { areaAt } from '../../island/grid.js';
import { FOOTPATH } from './arch.js';
import { beside, besideEast, COVE_PATH, FOREST_PADS, LOOKOUT_PATH, TOWER_PATH } from './plan.js';
import { fern, stump, trunk } from './plants.js';

const EVERY = 146;
const clear = (x, z, r) => [FOOTPATH, COVE_PATH, LOOKOUT_PATH, TOWER_PATH].every((path) => path.every(([a, b]) => Math.hypot(a - x, b - z) > r)); // beside the footpaths
/** Each with a free place beside the way: where, and which way a trunk lies there. */
const SPOTS = (() => {
  const out = [], all = Math.floor(FOREST_ROUND.length / EVERY); for (let k = 0; k < all + Math.floor(FOREST_EAST.length / EVERY); k++) {
    const r = rng(900 + k); for (let tries = 0; tries < 30; tries++) {
      const s = 30 + (k < all ? k : k - all) * EVERY + r.range(-45, 45), off = (r() < .5 ? -1 : 1) * r.range(6.5, 11), p = k < all ? beside((s + FOREST_ROUND.length) % FOREST_ROUND.length, off) : besideEast(Math.max(0, s), off), h = islandShape(p.x, p.z), at = inGorge(p.x, p.z);
      const uneven = Math.max(...[[2.5, 0], [-2.5, 0], [0, 2.5], [0, -2.5]].map(([a, b]) => Math.abs(islandShape(p.x + a, p.z + b) - h))); if (uneven > 1.3 || h < 4 || (at && at.d < at.wide + 6 && at.s < 850) || nearRoad(p.x, p.z, LANE_HALF + 3.6) || FOREST_PADS.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 16) || !clear(p.x, p.z, 7) || out.some((q) => Math.hypot(q.x - p.x, q.z - p.z) < 60)) continue;
      out.push(Object.freeze({ x: p.x, z: p.z, turn: Math.atan2(p.dx, p.dz) + r.range(-.5, .5), k, area: areaAt(p.x, p.z).id })); break; } }
  return Object.freeze(out);
})();
function spot(K, { heightfield: hf }, { x, z, turn, k }) {
  const g = K.s, r = rng(700 + k), y = hf.heightAt(x, z), c = Math.cos(turn), s = Math.sin(turn), at = (u, v) => [x + s * u + c * v, z + c * u - s * v], on = (u, v, up = 0) => { const [a, b] = at(u, v); return [a, hf.heightAt(a, b) + up, b]; }; K.frame(0, 0, 0, 0, y);
  if (k % 3 !== 1) { // a fallen pine with its plate of roots
    const R = r.range(.17, .27), long = r.range(2.4, 3.4); trunk(g, [on(-long, 0, R * .8), on(-long * .3, .06, R * .72), on(long * .4, -.05, R * .7), on(long, .1, R * .5)], R, R * .6, { stubs: 6, color: k % 2 ? [.3, .25, .2] : undefined }); for (let i = 0; i < 9; i++) { const t = (i / 9) * 6.283, p = on(-long, 0, R * .8), l = R * r.range(2, 3.6); g.log(p, [p[0] - s * .2 + c * Math.cos(t) * l, p[1] + Math.sin(t) * l * .9, p[2] - c * .2 - s * Math.cos(t) * l], R * .33, R * .08, 6, { color: [.2, .16, .125], irr: .16, vary: .15 }); }
    for (let i = 0; i < 4; i++) { const p = on(-long + (i + .5) * long * .5, 0, R * .4); g.box(p[0], p[1], p[2], long * .25, R * 1.1, R, turn - Math.PI / 2); } }
  for (const [u, v] of k % 3 === 1 ? [[0, 0], [1.9, 1.4]] : k % 2 ? [[.8, 1.9]] : []) { const p = on(u, v); stump(g, p[0], p[1], p[2], r.range(.2, .32), r.range(.3, .55)); }
  for (let i = 0; i < 5; i++) { const p = on(r.range(-2.6, 2.6), (i % 2 ? 1 : -1) * r.range(.5, 1.6)); fern(K, p[0], p[1] - .03, p[2], r.range(.55, .95)); } K.frame(0, 0, 0, 0, 0);
}
const mine = (area) => SPOTS.filter((p) => p.area === area);
export const deadwoodSites = (area) => mine(area).map((p) => [`forest-dead-${p.k}`, 5801 + p.k * 7, spot, p]);
export const deadwoodFree = (area) => mine(area).map(({ x, z }) => ({ x, z, r: 2.4, grass: true }));
/** Young pines beside them, where light falls in. */
export const youngTrees = (area) => mine(area).flatMap(({ x, z, k }) => { const r = rng(300 + k); return Array.from({ length: 4 }, () => { const t = r() * 6.283, d = r.range(3.2, 5); return { v: 0, x: x + Math.cos(t) * d, z: z + Math.sin(t) * d, s: r.range(.32, .72), yaw: r() * 6.283 }; }); }).filter(({ x, z }) => !nearRoad(x, z, LANE_HALF + 2.2) && areaAt(x, z).id === area && clear(x, z, 5));
