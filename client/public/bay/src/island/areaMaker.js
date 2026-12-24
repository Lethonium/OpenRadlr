// Everything about an area that needs no graphics card, made beside the page (areaWorker.js): its heights, and for plain land and for the far
// form of the island the ground cut into tiles and what its pictures are drawn from.
import { clamp, makeNoise, smoothstep } from '../core/noise.js';
import { Heightfield } from '../core/heightfield.js';
import { groundTiles, LEVEL_ERR, TILE_M } from '../worlds/bay/terrain-maps.js';
import { laneLines, laneMap, makeLane } from '../worlds/road/make.js';
import { areaHeights } from './areaHeights.js';
import { areaOf, HALF, RES } from './grid.js';
import { FAR } from './ground.js';
import { plainGrass, seaPictures } from './seaMap.js';
import { shoreDist } from './sketch.js';
const N = makeNoise(612), MASK = 320, TROD = 1024;

const nothingGone = () => false;
// Tile sizes and errors (m) of the two forms. The far one lies on a grid of 8 m and is seen from 500 m away and more.
const NEAR = { paths: [], tile: TILE_M, err: LEVEL_ERR, rim: 6 }, DISTANT = { paths: [], tile: 32, err: [0.5, 1, 2, 5], rim: 6 };

// Where there is sand, wood, seagrass and bedded rock on land that nobody has shaped yet: four bytes for each cell.
function plainMask(field) {
  const out = new Uint8Array(MASK * MASK * 4), cell = (2 * field.half) / MASK, at = (i) => (i + 0.5) * cell - field.half;
  for (let j = 0, k = 0; j < MASK; j++) for (let i = 0; i < MASK; i++, k += 4) {
    const x = field.x + at(i), z = field.z + at(j), y = field.heightAt(x, z), beach = smoothstep(620, 460, Math.hypot(x + 2640, z - 1180));
    out[k] = 255 * beach * smoothstep(5, 3, y) * smoothstep(110, 70, Math.abs(shoreDist(x, z)));
    out[k + 2] = 255 * plainGrass(x, z, y);
    out[k + 3] = 255 * smoothstep(-0.15, 0.2, N.fbm(x * 0.004 + 9, z * 0.004, 2)) * clamp(1.6 - y / 100);
  }
  return out;
}
// The heights on fewer lines: enough for pictures, and a quarter of what has to go to the graphics card.
function thin(field) { const n = (field.res >> 1) + 1, step = (2 * field.half) / (n - 1), out = new Float32Array(n * n); for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++) out[k++] = field.heightAt(field.x - field.half + i * step, field.z - field.half + j * step); return out; }

function cut(field, detail, form) {
  const { data, res, cell, x, z } = field, tiles = groundTiles({ R: res, cell, draw: data }, detail, [], nothingGone, { ...form, x, z });
  return tiles.map(({ levels, ...tile }) => ({ ...tile, levels: levels.map((g) => ({ position: g.attributes.position.array, normal: g.attributes.normal.array, index: g.index.array })) }));
}

/**
 * @param {string} id an area, or 'island' for the far form of all of them
 * @param {{readFile?: (id: string) => Promise<Uint8Array>, detail?: number, res?: number}} options detail: the level's (core/quality.js)
 * @returns {Promise<{heights: Float32Array, coarse?: Float32Array, mask?: Uint8Array, trod?: Uint8Array | null, tiles?: object[], lane?: object | null, water: {bed: Uint16Array, sea: Uint16Array} | null}>} trod: what the climb's lane does to the ground's picture, lane: worlds/road/make.js, water: seaMap.js
 */
export async function makeArea(id, { readFile, detail = 1, res = RES }) {
  if (id === 'island') { const heights = await areaHeights(id, { readFile }), field = Heightfield.from({ ...FAR, data: heights }); return { heights, coarse: heights.slice(), mask: plainMask(field), trod: laneMap(FAR.x, FAR.z, 2 * FAR.half, TROD), tiles: cut(field, detail, DISTANT), water: seaPictures(field) }; }
  const area = areaOf(id), heights = await areaHeights(id, { readFile, res }), field = Heightfield.from({ x: area.x, z: area.z, half: HALF, res, data: heights }), water = seaPictures(field); if (area.finished) return { heights, water };
  return { heights, coarse: thin(field), mask: plainMask(field), trod: laneMap(area.x, area.z, 2 * HALF, TROD), tiles: cut(field, detail, { ...NEAR, lanes: laneLines(area) }), lane: makeLane(area, field), water };
}
/** The buffers to hand over with a message. */
export const parcels = ({ heights, coarse, mask, trod, water, lane, tiles = [] }) => [...new Set([heights, coarse, mask, trod, water?.bed, water?.sea, ...[...tiles, ...(lane?.pieces ?? [])].flatMap(({ levels }) => levels.flatMap(Object.values))])].filter(Boolean).map((array) => array.buffer);
