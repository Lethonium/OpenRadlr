// The trees of the finished areas in one small file (ground/crowns.bin), for the woods as one sees them from another area. tools/bay-ground.mjs sows
// the areas and writes it; on the page nobody would wait for five areas to be sown.
import { AREA_M, AREAS, areaOf, HALF } from './grid.js';
import { shareAt, tint, tintOf } from './sow.js';

const MAGIC = [79, 66, 67, 49]; // "OBC1"
// What is kept of a tree, each number in whole steps from a lowest value: [bytes, step, lowest].
const FORM = { x: [2, AREA_M / 8191, 0], z: [2, AREA_M / 8191, 0], y: [2, 0.02, -64], v: [1, 1, 0], lot: [1, 1 / 255, 0], s: [1, 1 / 127, 0], yaw: [1, (2 * Math.PI) / 256, 0], g: [1, 1 / 255, 0], k: [1, 0.002, 0.7] };
const WIDTH = Object.values(FORM).reduce((sum, [bytes]) => sum + bytes, 0), TURN = 2 * Math.PI;
const pump = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

/** @param {Record<string, object[]>} woods the trees of each area, as sow.js makes them */
export async function encodeCrowns(woods) {
  const ids = Object.keys(woods), lists = ids.map((id) => { const { x, z } = areaOf(id); return woods[id].map((t) => ({ ...t, ...tint(t.col), x: t.x - x + HALF, z: t.z - z + HALF, yaw: ((t.yaw % TURN) + TURN) % TURN })); }), all = lists.flat(), out = new Uint8Array(1 + ids.length * 3 + all.length * WIDTH); let o = 0;
  out[o++] = ids.length; ids.forEach((id, i) => { out[o++] = AREAS.findIndex((area) => area.id === id); out[o++] = lists[i].length & 255; out[o++] = lists[i].length >> 8; });
  for (const [name, [bytes, step, low]] of Object.entries(FORM)) for (let b = 0; b < bytes; b++) for (const t of all) { const n = Math.round((t[name] - low) / step); out[o++] = (name === 'yaw' ? n % 256 : Math.min(256 ** bytes - 1, Math.max(0, n))) >> (8 * b); }
  const packed = await pump(out, new CompressionStream('gzip')); return Uint8Array.from([...MAGIC, ...packed]);
}
/** @returns {Promise<Record<string, {v: number, x: number, y: number, z: number, s: number, yaw: number, col: number[], lot: number}[]>>} */
export async function decodeCrowns(bytes) {
  const data = MAGIC.every((byte, i) => bytes[i] === byte) ? await pump(bytes.subarray(MAGIC.length), new DecompressionStream('gzip')).catch(() => null) : null; if (!data) throw new Error('not a file of trees');
  let o = 1; const heads = Array.from({ length: data[0] }, () => { const head = { area: AREAS[data[o]], count: data[o + 1] | (data[o + 2] << 8) }; o += 3; return head; }), n = heads.reduce((sum, { count }) => sum + count, 0); if (data.length !== o + n * WIDTH) throw new Error('trees are missing');
  const all = Array.from({ length: n }, () => ({})); for (const [name, [size, step, low]] of Object.entries(FORM)) { for (let i = 0; i < n; i++) { let value = 0; for (let b = 0; b < size; b++) value |= data[o + b * n + i] << (8 * b); all[i][name] = low + value * step; } o += size * n; }
  let at = 0; return Object.fromEntries(heads.map(({ area, count }) => [area.id, all.slice(at, (at += count)).map(({ g, k, ...t }) => ({ ...t, x: t.x + area.x - HALF, z: t.z + area.z - HALF, col: tintOf(g, k) }))]));
}
/** Those of them that stand there on a device with so many plants (veg, core/quality.js). */
export const crownsAt = (trees, veg) => trees.filter(({ lot }) => lot <= shareAt(veg));
