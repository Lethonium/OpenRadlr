// Heights as files: made ahead by tools/bay-ground.mjs, read by the page's worker. Steps of 1/32768 m; each value is stored as its difference to
// what its neighbours on the left and above lead to expect, its three bytes apart, and the whole thing packed.
import { AREA_M, GRID, RES, sampleAt } from './grid.js';
import { islandShape } from './shape.js';

// So fine because where trees and rocks stand is drawn by lot, and each lot hangs on the ones before: a millimetre moves half a wood.
export const STEP = 1 / 32768, LOWEST = -64;
/** The whole island on a grid of 8 m, for the far form. */
export const FAR_M = 8, FAR_RES = (3 * AREA_M) / FAR_M + 1;
const MAGIC = [79, 66, 71, 50], HEAD = MAGIC.length + 2, TOP = 2 ** 24 - 1, BYTES = 3; // "OBG2", then the number of lines

const steps = (height) => Math.min(TOP, Math.max(0, Math.round((height - LOWEST) / STEP)));
/** A height as the file keeps it. Heights computed on the device are rounded the same way, so borders agree. */
export const roundHeight = (height) => steps(height) * STEP + LOWEST;

const pump = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

/** @returns {Promise<Uint8Array>} the file of res x res heights */
export async function encodeHeights(heights, res) {
  const n = res * res, planes = new Uint8Array(n * BYTES), v = Int32Array.from(heights, steps);
  for (let j = 0, k = 0; j < res; j++) for (let i = 0; i < res; i++, k++) {
    const left = i ? v[k - 1] : 0, above = j ? v[k - res] : 0, both = i && j ? v[k - res - 1] : 0, d = ((v[k] - left - above + both) << 8) >> 8, z = (d << 1) ^ (d >> 31);
    for (let b = 0; b < BYTES; b++) planes[b * n + k] = z >> (8 * b);
  }
  const packed = await pump(planes, new CompressionStream('gzip')), out = new Uint8Array(HEAD + packed.length);
  out.set(MAGIC); out[4] = res & 255; out[5] = res >> 8; out.set(packed, HEAD); return out;
}

/** @returns {Promise<{res: number, heights: Float32Array}>} */
export async function decodeHeights(bytes) {
  const res = bytes[4] | (bytes[5] << 8), n = res * res;
  const planes = MAGIC.every((byte, i) => bytes[i] === byte) ? await pump(bytes.subarray(HEAD), new DecompressionStream('gzip')).catch(() => null) : null;
  if (planes?.length !== n * BYTES || !n) throw new Error('not a height file');
  const v = new Int32Array(n), heights = new Float32Array(n);
  for (let j = 0, k = 0; j < res; j++) for (let i = 0; i < res; i++, k++) {
    const z = planes[k] | (planes[n + k] << 8) | (planes[2 * n + k] << 16), d = (z >> 1) ^ -(z & 1);
    v[k] = (d + (i ? v[k - 1] : 0) + (j ? v[k - res] : 0) - (i && j ? v[k - res - 1] : 0)) & TOP; heights[k] = v[k] * STEP + LOWEST;
  }
  return { res, heights };
}

const sample = (res, x, z) => { const out = new Float32Array(res * res); for (let j = 0, k = 0; j < res; j++) for (let i = 0; i < res; i++) out[k++] = roundHeight(islandShape(x(i), z(j))); return out; };
/** An area's heights, computed: res x res lines from corner to corner. */
export const sampleArea = (area, res = RES) => sample(res, (i) => area.x + sampleAt(i, res), (j) => area.z + sampleAt(j, res));
export const sampleIsland = () => sample(FAR_RES, (i) => GRID.x0 + i * FAR_M, (j) => GRID.z0 + j * FAR_M);
