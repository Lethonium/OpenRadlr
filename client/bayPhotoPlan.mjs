// Which squares of the Bay Islands are photographed for the 2D map (bayPhotos.mjs): all that a rider can see from a
// road there. Pure.

/** As far as a very wide screen (21:9) shows of the map, whichever way it is turned (metres). */
export const PHOTO_REACH_M = 125;
const STEP_M = 8;

/** A point every few metres along a road's line. */
function* along(points) {
  for (let i = 0; i + 1 < points.length; i++) {
    const [[ax, ay], [bx, by]] = [points[i], points[i + 1]];
    const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / STEP_M));
    for (let k = 0; k <= steps; k++) yield [ax + ((bx - ax) * k) / steps, -(ay + ((by - ay) * k) / steps)];
  }
}

/**
 * @param {{points: number[][]}[]} roads the edges of a map's road network: [x east, y north, height]
 * @returns {[number, number][]} the squares within reach of a road: [tx east, tz south], sorted
 */
export function tilesAlong(roads, { sizeM, reachM }) {
  const seen = new Map();
  const near = (t, v) => Math.max(t * sizeM, Math.min(v, (t + 1) * sizeM));
  for (const { points } of roads) {
    for (const [x, z] of along(points)) {
      for (let tx = Math.floor((x - reachM) / sizeM); tx <= Math.floor((x + reachM) / sizeM); tx++) {
        for (let tz = Math.floor((z - reachM) / sizeM); tz <= Math.floor((z + reachM) / sizeM); tz++) {
          if (Math.hypot(near(tx, x) - x, near(tz, z) - z) <= reachM) seen.set(`${tx},${tz}`, [tx, tz]);
        }
      }
    }
  }
  return [...seen.values()].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** The squares as runs from west to east, by row: `{ [tz]: [[first tx, last tx], ...] }`. */
export function rowsOf(tiles) {
  const rows = {};
  for (const [tx, tz] of [...tiles].sort((a, b) => a[1] - b[1] || a[0] - b[0])) {
    const row = (rows[tz] ??= []);
    if (row.length && row.at(-1)[1] === tx - 1) row.at(-1)[1] = tx;
    else row.push([tx, tx]);
  }
  return rows;
}
