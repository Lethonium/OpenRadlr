// Heights as files: made ahead by tools/bay-ground.mjs, read by the page's worker. Each value is stored as its difference
// to what its neighbours on the left and above lead to expect, its three bytes apart, and the whole thing packed.
import { GRID, RES, sampleAt } from './grid.js';
import { firstShape, islandShape } from './shape.js';

// Heights come in steps of 2^-fineness m. The bay's are so fine because where its trees and rocks stand is drawn by lot, and each lot hangs on
// the ones before: a millimetre moves half a wood. Elsewhere every cell draws its own lots, and coarser steps make a quarter of the file.
// Fine steps end at 448 m, coarse ones far above the summit.
const FINE = 15, COARSE = 8, LOWEST = -64;
/** The fineness that an area ('island' for all of them) is kept with. */
export const finenessOf = (id) => (id === 'bay' ? FINE : COARSE);
/** The whole island on a grid of 8 m, for the far form. */
export const FAR_M = 8, FAR_RES = (GRID.x1 - GRID.x0) / FAR_M + 1;
const MAGIC = [79, 66, 71, 51], HEAD = MAGIC.length + 3, TOP = 2 ** 24 - 1, BYTES = 3; // "OBG3", then the number of lines and the fineness

const steps = (height, fineness) => Math.min(TOP, Math.max(0, Math.round((height - LOWEST) * 2 ** fineness)));
/** A height as the file keeps it. Heights computed on the device are rounded the same way, so borders agree (to 2 mm where the fineness changes). */
export const roundHeight = (height, fineness = FINE) => steps(height, fineness) / 2 ** fineness + LOWEST;

const pump = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

/** @returns {Promise<Uint8Array>} the file of res x res heights */
export async function encodeHeights(heights, res, fineness = FINE) {
  const n = res * res, planes = new Uint8Array(n * BYTES), v = Int32Array.from(heights, (height) => steps(height, fineness));
  for (let j = 0, k = 0; j < res; j++) for (let i = 0; i < res; i++, k++) {
    const left = i ? v[k - 1] : 0, above = j ? v[k - res] : 0, both = i && j ? v[k - res - 1] : 0, d = ((v[k] - left - above + both) << 8) >> 8, z = (d << 1) ^ (d >> 31);
    for (let b = 0; b < BYTES; b++) planes[b * n + k] = z >> (8 * b);
  }
  const packed = await pump(planes, new CompressionStream('gzip')), out = new Uint8Array(HEAD + packed.length);
  out.set(MAGIC); out[4] = res & 255; out[5] = res >> 8; out[6] = fineness; out.set(packed, HEAD); return out;
}

/** @returns {Promise<{res: number, heights: Float32Array}>} */
export async function decodeHeights(bytes) {
  const res = bytes[4] | (bytes[5] << 8), n = res * res, step = 2 ** -bytes[6];
  const planes = MAGIC.every((byte, i) => bytes[i] === byte) ? await pump(bytes.subarray(HEAD), new DecompressionStream('gzip')).catch(() => null) : null;
  if (planes?.length !== n * BYTES || !n) throw new Error('not a height file');
  const v = new Int32Array(n), heights = new Float32Array(n);
  for (let j = 0, k = 0; j < res; j++) for (let i = 0; i < res; i++, k++) {
    const z = planes[k] | (planes[n + k] << 8) | (planes[2 * n + k] << 16), d = (z >> 1) ^ -(z & 1);
    v[k] = (d + (i ? v[k - 1] : 0) + (j ? v[k - res] : 0) - (i && j ? v[k - res - 1] : 0)) & TOP; heights[k] = v[k] * step + LOWEST;
  }
  return { res, heights };
}

const sample = (res, fineness, x, z, shape = islandShape) => { const out = new Float32Array(res * res); for (let j = 0, k = 0; j < res; j++) for (let i = 0; i < res; i++) out[k++] = roundHeight(shape(x(i), z(j)), fineness); return out; };
/** An area's heights, computed: res x res lines from corner to corner. The bay's are those it came with; the island's form beyond it and the lane are put in later (bayLand.js). */
export const sampleArea = (area, res = RES) => sample(res, finenessOf(area.id), (i) => area.x + sampleAt(i, res), (j) => area.z + sampleAt(j, res), area.id === 'bay' ? firstShape : islandShape);
export const sampleIsland = () => sample(FAR_RES, COARSE, (i) => GRID.x0 + i * FAR_M, (j) => GRID.z0 + j * FAR_M);
