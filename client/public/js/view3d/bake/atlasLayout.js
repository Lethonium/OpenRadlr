/**
 * Where each kind's pictures go in the impostor atlas: a square block of
 * grid × grid tiles per kind, blocks packed in rows. Not rounded up to powers
 * of two: WebGL2 mipmaps any size, and rounding would nearly double the memory
 * of most layouts.
 */

/**
 * @param {string[]} kinds
 * @param {{grid: number, tile: number, max?: number}} options `tile` px per picture, `max` px per atlas side
 * @returns {{width: number, height: number, grid: number, tile: number, kinds: Map<string, {index: number, x: number, y: number, size: number}>}}
 */
export function atlasLayout(kinds, { grid, tile, max = 4096 }) {
  const size = grid * tile;
  // Blocks per row: whichever gives the smallest atlas, then the squarer, then the wider one.
  let best = null;
  for (let perRow = 1; perRow <= Math.min(kinds.length, Math.floor(max / size)); perRow += 1) {
    const width = perRow * size;
    const height = Math.ceil(kinds.length / perRow) * size;
    if (height > max) continue;
    const rank = [width * height, Math.max(width, height), height];
    const first = best ? rank.findIndex((r, i) => r !== best.rank[i]) : -1;
    const better = !best || (first >= 0 && rank[first] < best.rank[first]);
    if (better) best = { perRow, width, height, rank };
  }
  if (!best) throw new Error(`${kinds.length} kinds of ${grid}×${grid} tiles of ${tile} px: the atlas does not fit in ${max} px`);
  const { perRow, width, height } = best;
  const map = new Map();
  kinds.forEach((kind, index) => {
    map.set(kind, { index, x: (index % perRow) * size, y: Math.floor(index / perRow) * size, size });
  });
  return { width, height, grid, tile, kinds: map };
}
