// The coasts of all islands: four large ones, the remains of a crater's rim, and small ones between them. x east, z south, metres.
import { clamp, lerp, makeNoise } from '../core/noise.js';
import { GRID } from './grid.js';
const N = makeNoise(5);

// Each island is a few arms, lines of [x, z, half the width there], melted into one another, and coves cut out of them: [x, z, radius].
export const ISLANDS = Object.freeze([
  { id: 'bay', arms: [[[-300, -330, 330], [-60, -470, 270], [190, -600, 200], [400, -770, 130], [560, -960, 75], [650, -1100, 30]], [[-300, -330, 330], [-400, 0, 300], [-360, 330, 320], [-150, 500, 280], [120, 470, 220], [330, 460, 120], [520, 580, 50]], [[-360, 330, 300], [-440, 720, 240], [-620, 980, 150], [-740, 1130, 70]], [[-300, 640, 220], [-250, 900, 110], [-230, 1010, 60]], [[-400, 60, 300], [-720, 120, 150], [-900, 150, 60]], [[-400, -400, 300], [-660, -600, 160], [-790, -790, 60]], [[-420, 420, 330], [-640, 620, 170]]],
    coves: [[-880, -340, 150], [-340, -970, 190], [30, -930, 120], [60, 880, 170], [-960, 610, 120]] },
  { id: 'mountain', arms: [[[-1950, -900, 600], [-1880, -400, 540], [-1680, 100, 400], [-1450, 430, 320]], [[-1750, -1200, 420], [-1380, -1580, 230], [-1020, -1790, 130], [-720, -1870, 70], [-540, -1850, 35]], [[-2200, -1250, 340], [-2470, -1560, 150], [-2600, -1720, 55]], [[-2250, -600, 380], [-2680, -470, 190], [-2930, -280, 80]], [[-1700, 250, 350], [-1850, 740, 230], [-2060, 1030, 140], [-2290, 1180, 55]], [[-1650, -520, 380], [-1260, -480, 170], [-1060, -380, 90]], [[-1420, 430, 280], [-1170, 720, 130], [-1090, 880, 55]]],
    coves: [[-1230, 80, 210], [-1020, -1050, 270], [-1430, 1020, 180], [-2520, 230, 340], [-2800, -1080, 260]] },
  { id: 'forest', arms: [[[-820, 1880, 70], [-600, 1780, 190], [-240, 1770, 310], [130, 1850, 360], [480, 1780, 290], [690, 1690, 150], [770, 1600, 55]], [[130, 1850, 340], [330, 2160, 230], [560, 2350, 110], [640, 2440, 40]], [[-300, 1740, 260], [-300, 1500, 130], [-270, 1390, 60]]], coves: [[-250, 2200, 210], [830, 1990, 190], [130, 1370, 150], [-560, 1530, 70]] },
  { id: 'beach', arms: [[[1290, 1390, 60], [1440, 1290, 170], [1700, 1110, 270], [1920, 810, 330], [1980, 470, 320], [1880, 140, 250], [1690, -130, 160], [1500, -290, 55]], [[2000, 750, 280], [2290, 860, 150], [2430, 1020, 55]]], coves: [[1400, 590, 330], [2390, 430, 170], [1440, 1010, 80], [2000, -260, 130]] },
]);
// Small ones: [x, z, radius]. Only the first carries a bridge, all others are reached by boat or swimming.
export const ISLETS = Object.freeze([[1050, 1450, 70], [-330, -1810, 45], [-190, -1840, 75], [60, -1800, 40], [620, -1770, 60], [760, -1730, 120], [960, -1670, 50], [1290, -1370, 80], [1390, -1290, 36], [1530, -760, 120], [1500, -590, 40], [1000, 330, 75], [1090, 410, 34], [-3080, -150, 45], [-3110, -60, 28], [-2470, 1290, 60], [-2590, 1360, 34], [-2740, -1800, 50], [-1080, 1990, 40], [-1240, 2070, 80], [800, 2450, 38]]);

/** The larger of two, rounded off where they are less than k apart. */
export const melt = (a, b, k) => { const t = Math.max(k - Math.abs(a - b), 0) / k; return Math.max(a, b) + t * t * k * 0.25; };
/** How far a place is inside an arm (m). */
function inArm(line, x, z) {
  let best = -1e9; for (let i = 1; i < line.length; i++) { const [ax, az, ar] = line[i - 1], [bx, bz, br] = line[i], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)); best = Math.max(best, lerp(ar, br, t) - Math.hypot(x - ax - dx * t, z - az - dz * t)); }
  return best;
}
const found = { d: 0, island: 0 }; // island: its place in ISLANDS, 4 for the small ones
function exact(x0, z0) {
  const wide = 0.0026, fine = 0.009, x = x0 + 85 * N.fbm(x0 * wide, z0 * wide, 2) + 34 * N.fbm(x0 * fine, z0 * fine, 2), z = z0 + 85 * N.fbm(x0 * wide + 40, z0 * wide, 2) + 34 * N.fbm(x0 * fine + 40, z0 * fine, 2); found.d = -1e9;
  ISLANDS.forEach(({ arms, coves }, i) => { let d = -1e9; for (const arm of arms) d = melt(d, inArm(arm, x, z), 90); for (const [cx, cz, r] of coves) d = -melt(-d, r - Math.hypot(x - cx, z - cz), 70); if (d > found.d) { found.d = d; found.island = i; } });
  for (const [cx, cz, r] of ISLETS) { const u = x0 - cx, v = z0 - cz; if (r - Math.hypot(u, v) * 0.6 < found.d) continue; const a = Math.atan2(v, u), d = r * (1 + 0.35 * N.n2(Math.cos(a) * 1.2 + cx, Math.sin(a) * 1.2 + cz)) - Math.hypot(u * 0.8 + v * 0.35, v * 1.1 - u * 0.2); if (d > found.d) { found.d = d; found.island = ISLANDS.length; } }
  return found;
}

// The exact distance is slow, and smooth enough to be read from a grid of 16 m, whose places are worked out when they are first asked for.
export const COAST_M = 16; const X0 = GRID.x0 - 320, Z0 = GRID.z0 - 320, W = Math.ceil((GRID.x1 - GRID.x0 + 640) / COAST_M) + 1, H = Math.ceil((GRID.z1 - GRID.z0 + 640) / COAST_M) + 1, near = new Float32Array(W * H).fill(NaN), whose = new Uint8Array(W * H); let broad = null;
function place(k) { if (near[k] !== near[k]) { const { d, island } = exact(X0 + (k % W) * COAST_M, Z0 + Math.floor(k / W) * COAST_M); near[k] = d; whose[k] = island; } return near[k]; }
/** Metres to the coast, above 0 on land. */
export function shoreDist(x, z) { const u = clamp((x - X0) / COAST_M, 0, W - 1.001), v = clamp((z - Z0) / COAST_M, 0, H - 1.001), i = u | 0, j = v | 0, f = u - i, k = j * W + i; return lerp(lerp(place(k), place(k + 1), f), lerp(place(k + W), place(k + W + 1), f), v - j); }
/** The island a place belongs to, or the nearest one's: 'bay', 'mountain', 'forest', 'beach' or 'islet'. */
export function islandAt(x, z) { const k = clamp(Math.round((z - Z0) / COAST_M), 0, H - 1) * W + clamp(Math.round((x - X0) / COAST_M), 0, W - 1); place(k); return ISLANDS[whose[k]]?.id ?? 'islet'; }
/** The same distance without the coast's small shapes: the mountain hangs on it. */
export function broadShoreDist(x, z) {
  if (!broad) { broad = Float32Array.from(near, (_, k) => place(k)); const R = 4; for (let n = 0; n < 4; n++) for (const step of [1, W]) { const from = broad.slice(); for (let j = R; j < H - R; j++) for (let i = R; i < W - R; i++) { const k = j * W + i; let sum = 0; for (let q = -R; q <= R; q++) sum += from[k + q * step]; broad[k] = sum / (2 * R + 1); } } }
  // read with rounded steps between the lines, so that the slope has no edges
  const u = clamp((x - X0) / COAST_M, 1, W - 3.001), v = clamp((z - Z0) / COAST_M, 1, H - 3.001), i = u | 0, j = v | 0, f = u - i, g = v - j, w = (t) => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6], a = w(f), b = w(g); let sum = 0;
  for (let q = 0; q < 4; q++) for (let p = 0; p < 4; p++) sum += a[p] * b[q] * broad[(j + q - 1) * W + i + p - 1]; return sum;
}
