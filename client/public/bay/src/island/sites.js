// What people have built in an area, as plain arrays: made in the worker, the page only hands them to the graphics card.
import { DataUtils } from '../../lib/three.module.min.js';
import { siteLevels } from '../worlds/bay/buildings-levels.js';
import { site } from '../worlds/bay/buildings-parts.js';

// What a corner's material and light are (buildings-kit.js) is as good in half floats: a building is a third lighter then, on the way to the page and on the graphics card.
const HALVES = new Set(['glow', 'aux']), halves = (array) => { const out = new Uint16Array(array.length); for (let i = 0; i < out.length; i++) if (array[i]) out[i] = DataUtils.toHalfFloat(array[i]); return out; };
const arrays = (g) => ({ ...Object.fromEntries(Object.entries(g.attributes).map(([name, { array, itemSize, normalized }]) => [name, HALVES.has(name) ? { array: halves(array), itemSize, normalized, half: true } : { array, itemSize, normalized }])), index: { array: g.index.array } });

/**
 * @param {import('./areaLayout.js').AreaLayout} layout
 * @param {import('../core/heightfield.js').Heightfield} heightfield the area's
 * @param {number} detail the level's (core/quality.js)
 * @returns {{sites: {name: string, levels: object[], sphere: number[], door?: {x: number, z: number}, walled: boolean}[], colliders: object[], seats: object[], lamps: object[]}} levels: fine to coarse, the same object where two are the same; door: the ground before a house's; walled: it has a dry-stone wall, whose stones must not appear late (Levels: steady)
 */
export function makeSites(layout, heightfield, detail) {
  const ctx = { layout, heightfield, quality: { detail } }, out = { sites: [], colliders: [], seats: [], lamps: [] };
  for (const [name, seed, build, ...args] of layout.sites) {
    const K = site(ctx, name, seed); build(K, ctx, ...args); const levels = siteLevels(K); out.colliders.push(...K.s.cols); out.seats.push(...K.s.seats); out.lamps.push(...K.s.lamps); if (!levels) continue;
    const made = new Map(levels.map((g) => [g, arrays(g)])), { center, radius } = levels[0].boundingSphere; out.sites.push({ name, levels: levels.map((g) => made.get(g)), sphere: [center.x, center.y, center.z, radius], door: K.door, walled: !!K.walled });
  }
  return out;
}
