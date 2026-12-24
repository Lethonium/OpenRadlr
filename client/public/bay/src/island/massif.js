// The mountain as a bare form, from the sea up to the summit: read from a grid that erosion has shaped (tools/bay-mountain.mjs). The road is traced on
// it (tools/bay-climb.mjs); the land with its rocks (sketch.js) is laid over it.
import { clamp } from '../core/noise.js';
import { MASSIF, MASSIF_ROWS, SUMMIT_AT } from './massifGrid.js';

const { x: X0, z: Z0, cell: CELL, columns: W, rows: H } = MASSIF, grid = new Float32Array(W * H);
MASSIF_ROWS.forEach((row, j) => { let k = j * W, h = 0; for (const v of row) { if (typeof v === 'string') { grid.fill(h / 2, k, k + +v); k += +v; } else grid[k++] = (h += v) / 2; } });

const weights = (t) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];
/** Height of the bare form (m), 0 at the shore. Read with rounded steps between the grid's places, so that the slope has no edges. */
export function massifHeight(x, z) {
  const u = (x - X0) / CELL, v = (z - Z0) / CELL, i = Math.floor(u), j = Math.floor(v); if (i < 1 || j < 1 || i > W - 3 || j > H - 3) return 0;
  const a = weights(u - i), b = weights(v - j); let sum = 0; for (let q = 0; q < 4; q++) { const k = (j + q - 1) * W + i - 1; sum += b[q] * (a[0] * grid[k] + a[1] * grid[k + 1] + a[2] * grid[k + 2] + a[3] * grid[k + 3]); } return sum;
}
/** The highest place of all islands. */
export const SUMMIT = Object.freeze({ x: SUMMIT_AT[0], z: SUMMIT_AT[1], y: Math.round(massifHeight(...SUMMIT_AT)) });
/** What grows, by height: the belts of wood, scrub and bare rock are given on a scale that ends at 375 on the summit. */
export const beltAt = (h) => clamp((h * 375) / SUMMIT.y, 0, 400);
