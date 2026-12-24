// The island as sketched: its coast and the lie of its land, for every area that is not finished yet. A finished area shapes its own ground.
import { clamp, lerp, makeNoise, smoothstep } from '../core/noise.js';
import { GRID } from './grid.js';
import { roadPull } from './roads.js';
const N = makeNoise(5);
export const SEA_BED = -28;

// The coast clockwise as seen on the map, from the bay's northern corner around the island to its southern one: [x, z].
export const COAST = [[440, -640], [480, -760], [330, -820], [470, -900], [545, -1020], [430, -1070], [250, -1010], [300, -1140], [470, -1240], [400, -1340], [210, -1290], [120, -1330], [190, -1450], [60, -1530], [-60, -1420], [-140, -1300], [-240, -1390], [-300, -1540], [-480, -1610], [-720, -1640], [-900, -1740], [-1130, -1790], [-1380, -1760], [-1560, -1690], [-1700, -1560], [-1880, -1480], [-2070, -1500], [-2220, -1620], [-2420, -1700], [-2640, -1780], [-2850, -1800], [-3000, -1740],
  [-2930, -1620], [-2760, -1520], [-2700, -1400], [-2780, -1270], [-2830, -1110], [-2740, -930], [-2600, -760], [-2640, -560], [-2560, -360], [-2640, -150], [-2720, 60], [-2690, 270], [-2800, 430], [-2920, 580], [-2970, 740], [-2890, 900], [-2780, 1070], [-2620, 1220], [-2420, 1330], [-2200, 1390], [-2060, 1500], [-1900, 1590],
  [-1760, 1500], [-1580, 1540], [-1420, 1660], [-1180, 1720], [-980, 1640], [-780, 1560], [-600, 1610], [-430, 1680], [-280, 1600], [-190, 1470], [-130, 1360], [-20, 1310], [110, 1330], [170, 1440], [230, 1580], [370, 1560], [400, 1400], [300, 1270], [340, 1120], [260, 970], [330, 820], [445, 640]];

// Rounded, and roughened where it does not touch the bay.
const LINE = (() => {
  const out = [], n = COAST.length, at = (i) => COAST[clamp(i, 0, n - 1)];
  for (let i = 0; i < n - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < 8; k++) { const t = k / 8, f = (j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3); out.push([f(0), f(1)]); }
  }
  out.push(COAST[n - 1]);
  return out.map(([x, z]) => { const w = 22 * smoothstep(640, 760, Math.max(Math.abs(x), Math.abs(z))); return [x + w * N.fbm(x * 0.008, z * 0.008, 3), z + w * N.fbm(x * 0.008 + 50, z * 0.008, 3)]; });
})();

function shoreExact(x, z) {
  let best = 1e18, land = false;
  for (let a = 0, b = LINE.length - 1; a < LINE.length; b = a++) {
    const [x1, z1] = LINE[a], [x2, z2] = LINE[b]; if (z1 > z !== z2 > z && x < ((x2 - x1) * (z - z1)) / (z2 - z1) + x1) land = !land;
    if (a === 0) continue; // the closing line runs through the bay and is no coast
    const dx = x2 - x1, dz = z2 - z1, t = clamp(((x - x1) * dx + (z - z1) * dz) / (dx * dx + dz * dz || 1)); best = Math.min(best, (x - x1 - dx * t) ** 2 + (z - z1 - dz * t) ** 2);
  }
  return (land ? 1 : -1) * Math.sqrt(best);
}
// The exact distance is slow, and smooth enough to be read from a grid of 16 m.
const GC = 16, X0 = GRID.x0 - 320, Z0 = GRID.z0 - 320, GW = Math.ceil((GRID.x1 - GRID.x0 + 640) / GC) + 1, GH = Math.ceil((GRID.z1 - GRID.z0 + 640) / GC) + 1; let grid = null;
/** Metres to the sketched coast, above 0 on land. */
export function shoreDist(x, z) {
  if (!grid) { grid = new Float32Array(GW * GH); for (let j = 0; j < GH; j++) for (let i = 0; i < GW; i++) grid[j * GW + i] = shoreExact(X0 + i * GC, Z0 + j * GC); }
  const u = clamp((x - X0) / GC, 0, GW - 1.001), v = clamp((z - Z0) / GC, 0, GH - 1.001), i = u | 0, j = v | 0, f = u - i, g = v - j, k = j * GW + i;
  return lerp(lerp(grid[k], grid[k + 1], f), lerp(grid[k + GW], grid[k + GW + 1], f), g);
}

const hump = (x, z, cx, cz, r, power = 2) => Math.exp(-((Math.hypot(x - cx, z - cz) / r) ** power));

/** The peak: a horn of rock just behind the road's end, with room for a chapel. */
export const SUMMIT = Object.freeze({ x: -1286, z: -1312 });
// The crests that leave it, as [x, z, height]: a long one west with a second horn on it, a short one north-east that breaks off, a spur north, and
// the walkers' way up from the road's end.
const TOP = [SUMMIT.x, SUMMIT.z, 384];
const PATH_UP = [[TOP[0] + 1, TOP[1] + 4, TOP[2]], [-1276, -1277, 370]];
const CRESTS = [[TOP, [-1370, -1306, 348], [-1490, -1262, 326], [-1600, -1190, 374], [-1690, -1165, 322], [-1800, -1050, 262], [-1930, -960, 188], [-2060, -820, 110]],
  [TOP, [-1190, -1336, 338], [-1080, -1300, 318], [-985, -1215, 350], [-900, -1120, 266], [-840, -1000, 190]], [TOP, [-1300, -1400, 296], [-1370, -1510, 190], [-1400, -1600, 110]], PATH_UP];
/** Height of the rock that hangs from the crests: steep below them, easing towards the foot. */
export function crestHeight(x, z) {
  let best = -99;
  for (const line of CRESTS) for (let i = 1, easy = line === PATH_UP; i < line.length; i++) {
    const [ax, az, ah] = line[i - 1], [bx, bz, bh] = line[i], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)), d = Math.max(0, Math.hypot(x - ax - dx * t, z - az - dz * t) - 4), h = lerp(ah, bh, t);
    best = Math.max(best, h - 0.42 * d - (easy ? 0 : 105 * (1 - Math.exp(-d / 75))));
  }
  return best;
}

// The height that the road asks for, and the distance to it, on a grid of 16 m: exact is only needed close by.
const PC = 16, REACH = 960, PX = -2480, PZ = -2230, PW = 181, PH = 281; let pull = null; const asked = { y: 0, near: 0 };
/** roadPull (roads.js), fast. near is REACH or more where the road has no say. The answer is one object, filled anew by the next call. */
export function roadAsks(x, z) {
  const u = (x - PX) / PC, v = (z - PZ) / PC; asked.near = REACH; if (u < 0 || v < 0 || u >= PW - 1 || v >= PH - 1) return asked;
  if (!pull) { pull = new Float32Array(PW * PH * 2); for (let j = 0, k = 0; j < PH; j++) for (let i = 0; i < PW; i++) { const p = roadPull(PX + i * PC, PZ + j * PC); pull[k++] = p.y; pull[k++] = p.near; } }
  const i = u | 0, j = v | 0, f = u - i, g = v - j, k = (j * PW + i) * 2, at = (o) => lerp(lerp(pull[k + o], pull[k + 2 + o], f), lerp(pull[k + PW * 2 + o], pull[k + PW * 2 + 2 + o], f), g);
  asked.y = at(0); asked.near = at(1); const own = smoothstep(110, 80, asked.near); if (own) { const p = roadPull(x, z); asked.y = lerp(asked.y, p.y, own); asked.near = lerp(asked.near, p.near, own); }
  return asked;
}

/** The mountain: rock below its crests, and a broad foot around everything the road climbs over. Far below the ground where it has no say. */
function mountain(x, z, d) {
  const { y, near } = roadAsks(x, z), crest = crestHeight(x, z); if (near >= REACH && crest < 0) return -99;
  const lower = smoothstep(130, 230, y), foot = near < REACH ? y - lerp(0.2, 0.52, lower) * Math.max(0, near - 20) - 40 * lower * smoothstep(60, 200, near) : -99, rock = Math.max(foot, crest); // the sides break off once the road is high
  const wild = (0.3 * smoothstep(35, 70, near) + 0.7 * smoothstep(90, 200, near)) * smoothstep(60, 150, rock); // gullies and ribs, only where nobody rides
  return rock + wild * (58 * (N.ridged(x * 0.0042 + 3, z * 0.0042, 3) - 0.55) + 13 * N.fbm(x * 0.02, z * 0.02, 3)) * smoothstep(0, 200, d);
}

/** Height of the plain land and of the sea bed around it (m). */
export function plainHeight(x, z) {
  const d = shoreDist(x, z) + 14 * N.fbm(x * 0.012, z * 0.012, 3); if (d < 0) return Math.max(SEA_BED, d * 0.3);
  const cape = hump(x, z, -2650, -1500, 620), beach = hump(x, z, -2640, 1180, 520), rough = N.fbm(x * 0.0026, z * 0.0026, 2) + 0.12 * N.fbm(x * 0.014, z * 0.014, 2);
  let h = lerp(3 + 10 * smoothstep(0, 40, d) + 48 * smoothstep(20, 420, d), 3 * smoothstep(0, 40, d) + 4 * smoothstep(20, 120, d) + 40 * smoothstep(150, 600, d), beach);
  h += cape * 52 * smoothstep(0, 70, d) + 26 * rough * smoothstep(30, 350, d) + 34 * hump(x, z, -1280, 120, 620) - 24 * hump(x, z, -170, 960, 260); // the cape's cliffs, the slope the village lies on, and a dip that opens the view of the harbour
  h = Math.max(h, mountain(x, z, d));
  h -= 55 * Math.exp(-(((z + 60 + 0.07 * (x + 2200) + 60 * Math.sin(x * 0.006)) / 60) ** 2)) * smoothstep(-2900, -2600, x) * smoothstep(-1750, -1980, x); // the gorge
  return Math.min(d * lerp(0.48, 1.5, smoothstep(0.35, 0.7, cape)) + 1.5 * Math.max(0, d - 60), Math.max(h, 1.5 + Math.min(14, d * 0.12))); // from the waterline up, no wall at the shore: whoever swims can walk ashore, only the cape has cliffs
}
