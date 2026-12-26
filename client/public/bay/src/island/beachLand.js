// The lie of the land on Beach Island: a long sandy bay in the west with its dunes, low flats in the east and south, and a rounded, wooded ridge between them.
// x east, z south, metres.
import { clamp, lerp, makeNoise, smoothstep } from '../core/noise.js';
import { broadShoreDist } from './coast.js';
const N = makeNoise(1207);
const END = 60; // over this many metres a beach goes over into the rocks at its ends

/** A smooth line through some places, one every few metres. */
function curve(places, step = 6) {
  const out = [], at = (i) => places[clamp(i, 0, places.length - 1)];
  for (let i = 0; i < places.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], n = Math.ceil(Math.hypot(c[0] - b[0], c[1] - b[1]) / step);
    for (let k = 0; k < n; k++) { const t = k / n; out.push([0, 1].map((j) => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3))); }
  }
  out.push(places.at(-1)); return out;
}
/** A beach by its waterline, the sea on its right. wide: the dry sand (m), dunes: how far behind it they reach, high: the foremost row's crest. */
function sands({ line, wide, dunes, high }) {
  const points = curve(line), s = [0]; for (let i = 1; i < points.length; i++) s.push(s[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  const xs = points.map(([x]) => x), zs = points.map(([, z]) => z), reach = wide + dunes + 60;
  return Object.freeze({ points, s, length: s.at(-1), wide, dunes, high, x0: Math.min(...xs) - reach, x1: Math.max(...xs) + reach, z0: Math.min(...zs) - reach, z1: Math.max(...zs) + reach });
}
/** The long beach, from the northern headland to the harbour's; the small one north of it; the cove in the south-east and the lagoon behind its spit. */
export const SANDS = Object.freeze([
  { line: [[1652, 366], [1690, 384], [1738, 424], [1779, 482], [1802, 548], [1800, 618], [1774, 686], [1730, 748], [1678, 800], [1628, 850], [1590, 908], [1568, 968], [1562, 1012]], wide: 44, dunes: 95, high: 4.6 },
  { line: [[1537, -36], [1556, 24], [1590, 84], [1630, 136], [1660, 190], [1666, 236]], wide: 26, dunes: 40, high: 3 },
  { line: [[2186, 1092], [2194, 1040], [2206, 990], [2230, 962], [2256, 966], [2272, 1000], [2284, 1050], [2290, 1088]], wide: 20, dunes: 26, high: 2.4 },
].map(sands));

const found = { d: 0, s: 0, own: 0, beach: null };
/**
 * The beach that has most say at a place, or null: d metres inland of its waterline (below 0 in the sea), s along it, own 0...1 how much the place
 * belongs to it, less towards its ends, far out and behind its dunes. The same object every time.
 */
export function nearSand(x, z) {
  found.own = 0;
  for (const beach of SANDS) {
    if (x < beach.x0 || x > beach.x1 || z < beach.z0 || z > beach.z1) continue; const { points, s, wide, dunes, length } = beach; let best = 1e9, along = 0, side = 1;
    for (let i = 1; i < points.length; i++) {
      const [ax, az] = points[i - 1], [bx, bz] = points[i], dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)), u = x - ax - dx * t, v = z - az - dz * t, q = u * u + v * v;
      if (q < best) { best = q; along = s[i - 1] + (s[i] - s[i - 1]) * t; side = dz * u - dx * v; }
    }
    const d = Math.sqrt(best) * Math.sign(side || 1), own = smoothstep(0, END, along) * smoothstep(length, length - END, along) * (d < 0 ? smoothstep(-130, -60, d) : smoothstep(wide + dunes + 50, wide + dunes * 0.55, d));
    if (own > found.own) { found.own = own; found.d = d; found.s = along; found.beach = beach; }
  }
  return found.own > 0 ? found : null;
}

/** The beach's own height d metres inland and s along it. */
function sandHeight(x, z, { d, s, beach: { wide, dunes, high } }) {
  if (d < 0) return Math.max(-14, d * 0.041 - 0.0006 * d * d); // so shallow that one wades out far
  const berm = 1.9 * smoothstep(0, wide * 0.62, d) + 0.25 * smoothstep(wide * 0.62, wide, d);
  const edge = d - wide - 5 * N.n2(s * 0.024, 3.1) - 3 * N.n2(s * 0.09, 7.7); if (edge < 0) return berm;
  // The foremost row, broken here and there where people and the wind get through; behind it a hollow, then older dunes, lower and wider.
  const gap = smoothstep(-0.42, 0.05, N.fbm(s * 0.021, 1.4, 2)), front = high * gap * smoothstep(0, 13, edge) * smoothstep(34, 15, edge) * (0.8 + 0.5 * N.n2(s * 0.05, 9));
  const old = smoothstep(18, 46, edge) * (1.3 + 3.6 * smoothstep(0.38, 0, Math.abs(N.fbm(x * 0.0125 + 4, z * 0.0125, 2))) * (0.7 + N.n2(x * 0.02, z * 0.02 + 5)) * smoothstep(dunes + 30, dunes * 0.6, edge));
  return berm + front + old + 0.35 * N.n2(x * 0.11, z * 0.11) * smoothstep(0, 10, edge);
}

/** Low, nearly level land: [x, z, radius, height]. */
export const FLATS = Object.freeze([[2105, 478, 92, 1.5], [2262, 770, 118, 7.5], [1448, 1185, 78, 5]]);

/** Height of the land and of the sea bed; d: metres to the coast, above 0 on land; bed: the sea bed as it is elsewhere. */
export function beachHeight(x, z, d, bed) {
  const sand = nearSand(x, z), own = sand ? sand.own : 0, s = own ? sandHeight(x, z, sand) : 0; if (own === 1) return s;
  let h = bed;
  if (d >= 0) {
    const broad = N.fbm(x * 0.0031 + 7, z * 0.0031, 2), valley = 1 - smoothstep(0, 0.42, Math.abs(N.fbm(x * 0.0031, z * 0.0031 + 2, 2))), up = smoothstep(62, 280, broadShoreDist(x, z));
    h = 1.6 + 3.6 * smoothstep(4, 46, d) + 3.4 * N.fbm(x * 0.012, z * 0.012, 3) * smoothstep(12, 60, d) + up * (58 + 40 * broad - 15 * valley + 5 * N.fbm(x * 0.02, z * 0.02, 3));
    for (const [fx, fz, r, y] of FLATS) { const q = Math.hypot(x - fx, z - fz) / r + 0.22 * N.fbm(x * 0.013 + 3, z * 0.013, 2); if (q < 2.1) h = lerp(y + (h - y) * 0.12, h, smoothstep(0.75, 2.1, q)); }
    h = Math.min(Math.max(h, Math.min(1.4, d * 0.12)), d * 0.48 + 1.9 * Math.max(0, d - 45));
  }
  return own ? lerp(h, s, own) : h;
}

/** Sand that covers the ground elsewhere: x, z, how far and how much. Before the beach bar, where the long beach ends in rocks, and as pale mud round the salt pans. */
const BLOWN = [[1664, 347, 26, 1], [2128, 466, 47, 0.8]];
/** 0...1 how much the ground is sand: the beaches and the sea bed before them, and their dunes up to where the land begins to rise. */
export function sandy(x, z, h) {
  let blown = 0; for (const [px, pz, r, much] of BLOWN) { const q = Math.hypot(x - px, z - pz); if (q < r * 1.4) blown = Math.max(blown, much * smoothstep(r * 1.15, r * 0.8, q + 6 * N.n2(x * 0.05, z * 0.05))); }
  const sand = nearSand(x, z); if (!sand) return blown; const { d, own, beach: { wide, dunes } } = sand;
  return Math.max(blown, smoothstep(0.12, 0.45, own) * smoothstep(wide + dunes + 18, wide + dunes * 0.7, d + 14 * N.fbm(x * 0.03, z * 0.03, 2)) * smoothstep(13, 9, h));
}

/** Where the two stone bridges stand, a rocky sill joins the islands under the water: old people waded over at the lowest tides. */
const SILLS = [[[868, 1536], [990, 1452]], [[1124, 1414], [1212, 1408]]];
/** The sea bed there (m), far below everything elsewhere. */
export function sill(x, z) {
  if (x < 780 || x > 1300 || z < 1330 || z > 1620) return -1e3; let q = 1e9;
  for (const [[ax, az], [bx, bz]] of SILLS) { const dx = bx - ax, dz = bz - az, t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)); q = Math.min(q, Math.hypot(x - ax - dx * t, z - az - dz * t)); }
  return -5.2 + 2.6 * N.fbm(x * 0.045, z * 0.045 + 6, 3) - 0.13 * Math.max(0, q - 9 - 9 * N.n2(x * 0.03, z * 0.03));
}
