// Everything about an area that needs no graphics card, made beside the page (areaWorker.js): its heights, and for plain land and for the far
// form of the island the ground cut into tiles and what its pictures are drawn from.
import { clamp, makeNoise, smoothstep } from '../core/noise.js';
import { Heightfield } from '../core/heightfield.js';
import { groundTiles, LEVEL_ERR, TILE_M } from '../worlds/bay/terrain-maps.js';
import { rockColliders } from '../worlds/bay/terrain-rocks.js';
import { trunks } from '../worlds/bay/vegetation-pines.js';
import { laneLines, laneMap, makeLane } from '../worlds/road/make.js';
import { areaHeights } from './areaHeights.js';
import { areaAt, areaOf, HALF, RES } from './grid.js';
import { crownsAt, decodeCrowns } from './crowns.js';
import { FAR } from './ground.js';
import { LAYOUTS } from './layouts.js';
import { newLand } from './bayLand.js';
import { COLLIDER, pack, ROCK, SHRUB, TREE } from './packed.js';
import { nearRoad } from './roads.js';
import { plainGrass, seaPictures } from './seaMap.js';
import { makeSites } from './sites.js';
import { islandAt, shoreDist } from './coast.js';
import { sowArea } from './sow.js';
import { sowRim } from '../worlds/bay/rim.js';
const N = makeNoise(612), MASK = 320, TROD = 1024, SOLID_ROCKS = 900;

const nothingGone = () => false;
// Tile sizes and errors (m) of the two forms. The far one lies on a grid of 8 m and is seen from 500 m away and more.
const NEAR = { paths: [], tile: TILE_M, err: LEVEL_ERR, rim: 6 }, DISTANT = { paths: [], tile: 32, err: [0.5, 1, 2, 5], rim: 6 };

// Where there is sand, wood, seagrass and bedded rock on land that nobody has shaped yet: four bytes for each cell.
function plainMask(field) {
  const out = new Uint8Array(MASK * MASK * 4), cell = (2 * field.half) / MASK, at = (i) => (i + 0.5) * cell - field.half;
  for (let j = 0, k = 0; j < MASK; j++) for (let i = 0; i < MASK; i++, k += 4) {
    const x = field.x + at(i), z = field.z + at(j), y = field.heightAt(x, z), beach = islandAt(x, z) === 'beach' ? 1 : 0;
    out[k] = 255 * beach * smoothstep(5, 3, y) * smoothstep(110, 70, Math.abs(shoreDist(x, z)));
    out[k + 2] = 255 * plainGrass(x, z, y);
    out[k + 3] = 255 * smoothstep(-0.15, 0.2, N.fbm(x * 0.004 + 9, z * 0.004, 2)) * clamp(1.6 - y / 100);
  }
  return out;
}
const put = (out, k, layout, x, z, y) => { out[k] = 255 * layout.stony(x, z, y); out[k + 1] = 255 * layout.wood(x, z, y); out[k + 2] = 255 * plainGrass(x, z, y) * layout.green(x, z, y); out[k + 3] = 255 * layout.sandy(x, z, y); };
// The same for a finished area: how stony it is, its own wood and grass, and where sand lies; its rock is grey, without the shore's tan beds.
function ownMask(field, layout) {
  const out = new Uint8Array(MASK * MASK * 4), cell = (2 * field.half) / MASK, at = (i) => (i + 0.5) * cell - field.half;
  for (let j = 0, k = 0; j < MASK; j++) for (let i = 0; i < MASK; i++, k += 4) { const x = field.x + at(i), z = field.z + at(j); put(out, k, layout, x, z, field.heightAt(x, z)); }
  return out;
}
// The far form's: every finished area with its own, and marked as such in the lane's picture. The bay is never seen from afar.
function farMask(field, trod) {
  const out = plainMask(field), cell = (2 * field.half) / MASK, px = (2 * field.half) / TROD, layoutAt = (x, z) => LAYOUTS[areaAt(x, z)?.id];
  for (let j = 0, k = 0; j < MASK; j++) for (let i = 0; i < MASK; i++, k += 4) { const x = field.x + (i + 0.5) * cell - field.half, z = field.z + (j + 0.5) * cell - field.half, layout = layoutAt(x, z); if (layout) put(out, k, layout, x, z, field.heightAt(x, z)); }
  for (let j = 0, k = 3; j < TROD; j++) for (let i = 0; i < TROD; i++, k += 4) if (layoutAt(field.x + (i + 0.5) * px - field.half, field.z + (j + 0.5) * px - field.half)) trod[k] = 255;
  return out;
}
/** The woods from afar, area by area; without the file there are none. */
async function farCrowns(readFile, veg) { try { return Object.fromEntries(Object.entries(await decodeCrowns(await readFile('crowns'))).map(([id, trees]) => [id, pack(crownsAt(trees, veg), TREE)])); } catch (error) { console.warn(`woods from afar: ${error.message}`); return {}; } }
// What feet have done to the ground around its houses, drawn into the lane's picture.
function tread(map, layout, x0, z0, size, n) {
  const all = [layout.trod ?? []].flat(); if (!all.length) return map; const out = map ?? new Uint8Array(n * n * 4), px = size / n, a = (v, from) => Math.max(0, Math.floor((v - from + size / 2) / px)), b = (v, from) => Math.min(n, Math.ceil((v - from + size / 2) / px));
  for (const trod of all) for (let j = a(trod.z - trod.r, z0); j < b(trod.z + trod.r, z0); j++) for (let i = a(trod.x - trod.r, x0); i < b(trod.x + trod.r, x0); i++) { const k = (j * n + i) * 4; out[k] = Math.max(out[k], 255 * 0.85 * trod.at(x0 - size / 2 + (i + 0.5) * px, z0 - size / 2 + (j + 0.5) * px)); }
  return out;
}
// Its plants, rocks and buildings, packed for the way to the page.
function ownThings(field, layout, detail, veg) {
  const { trees, shrubs, rocks } = sowArea(layout, field, { veg, detail }), { sites, colliders, seats, lamps } = makeSites(layout, field, detail);
  // of the rocks only so many can be bumped into: the big ones, and those beside the road first
  const worth = (c) => (c.hx + c.hz) / (1 + (nearRoad(c.x, c.z, 200)?.d ?? 200) / 40), solid = rockColliders(rocks, { at: (x, z) => field.heightAt(x, z) }, Infinity).sort((a, b) => worth(b) - worth(a)).slice(0, SOLID_ROCKS);
  return { trees: pack(trees, TREE), shrubs: pack(shrubs, SHRUB), rocks: pack(rocks, ROCK), colliders: pack([...trunks(trees), ...solid, ...colliders], COLLIDER), sites, seats, lamps };
}
// The heights on fewer lines: enough for pictures, and a quarter of what has to go to the graphics card.
function thin(field) { const n = (field.res >> 1) + 1, step = (2 * field.half) / (n - 1), out = new Float32Array(n * n); for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++) out[k++] = field.heightAt(field.x - field.half + i * step, field.z - field.half + j * step); return out; }

function cut(field, detail, form) {
  const { data, res, cell, x, z } = field, tiles = groundTiles({ R: res, cell, draw: data }, detail, [], nothingGone, { ...form, x, z });
  return tiles.map(({ levels, ...tile }) => ({ ...tile, levels: levels.map((g) => ({ position: g.attributes.position.array, normal: g.attributes.normal.array, index: g.index.array })) }));
}

// The bay is built in its own way (worlds/bay/); it only needs its ground, and what the island put around it.
function ownBay(area, first, options) { const field = Heightfield.from({ x: area.x, z: area.z, half: HALF, res: first.res, data: newLand(first) }), { trees, shrubs, rocks } = sowRim(field, options); return { heights: field.data, first: first.data, water: seaPictures(field), lane: makeLane(area, field), trees: pack(trees, TREE), shrubs: pack(shrubs, SHRUB), rocks: pack(rocks, ROCK) }; }

/**
 * @param {string} id an area, or 'island' for the far form of all of them
 * @param {{readFile?: (id: string) => Promise<Uint8Array>, detail?: number, veg?: number, res?: number}} options detail and veg: the level's (core/quality.js)
 * @returns {Promise<{heights: Float32Array, coarse?: Float32Array, mask?: Uint8Array, trod?: Uint8Array | null, tiles?: object[], lane?: object | null, water: {bed: Uint16Array, sea: Uint16Array} | null}>} trod: what the roads do to the ground's picture, lane: worlds/road/make.js, water: seaMap.js. A finished area also has its trees, shrubs, rocks and colliders (packed.js), its sites (sites.js), seats and lamps; the bay its heights, those it came with (first: bayLand.js), its water, the walls beside its lane, and what grows around it
 */
export async function makeArea(id, { readFile, detail = 1, veg = 1, res = RES }) {
  if (id === 'island') { const heights = await areaHeights(id, { readFile }), field = Heightfield.from({ ...FAR, data: heights }), trod = laneMap(FAR.x, FAR.z, 2 * FAR.half, TROD); return { heights, coarse: heights.slice(), mask: farMask(field, trod), trod, crowns: await farCrowns(readFile, veg), tiles: cut(field, detail, DISTANT), water: seaPictures(field) }; }
  const area = areaOf(id), heights = await areaHeights(id, { readFile, res }), field = Heightfield.from({ x: area.x, z: area.z, half: HALF, res, data: heights }), layout = LAYOUTS[id]; if (area.finished && !layout) return ownBay(area, field, { detail, veg });
  const water = seaPictures(field);
  return { ...(layout ? ownThings(field, layout, detail, veg) : null), heights, coarse: thin(field), mask: layout ? ownMask(field, layout) : plainMask(field), trod: tread(laneMap(area.x, area.z, 2 * HALF, TROD), layout ?? {}, area.x, area.z, 2 * HALF, TROD), tiles: cut(field, detail, { ...NEAR, lanes: laneLines(area), edges: layout?.edges }), lane: makeLane(area, field), water };
}
/** The buffers to hand over with a message. */
export const parcels = ({ heights, coarse, mask, trod, water, lane, tiles = [], trees, shrubs, rocks, colliders, sites = [], crowns = {}, first }) => [...new Set([first, ...Object.values(crowns).map(({ data }) => data), heights, coarse, mask, trod, water?.bed, water?.sea, ...[trees, shrubs, rocks, colliders].map((list) => list?.data), ...[...tiles, ...(lane?.pieces ?? [])].flatMap(({ levels }) => levels.flatMap(Object.values)), ...sites.flatMap(({ levels }) => levels.filter(Boolean).flatMap((g) => Object.values(g).map(({ array }) => array)))])].filter(Boolean).map((array) => array.buffer);
