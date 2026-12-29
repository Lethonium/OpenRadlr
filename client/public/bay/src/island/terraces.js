// The olive terraces between the fishing port and the village, on both sides of the climb: strips that follow the slope, each held by a dry-stone wall.
// The land (shape.js) takes its steps from here, and tools/bay-terraces.mjs reads from the same place where the walls run (terraceLines.js).
import { clamp, lerp, makeNoise, smoothstep } from '../core/noise.js';
import { massifHeight } from './massif.js';
import { nearRoad } from './roads.js';
import { roadAsks } from './sketch.js';
import { STEPS_AT } from './terraceLines.js';
const N = makeNoise(512);

/** From one strip to the next (m of height), and the share of it that a strip itself still climbs. */
export const RISE = 1.7, TILT = 0.17;
/** Where they lie: a box, metres along the climb, metres to each side of it, and the lowest ground. */
export const FIELD = Object.freeze({ x0: -1684, x1: -1275, z0: 470, z1: 745, from: 92, to: 462, wide: 78, low: 4.5 });
/** A flight of steps: metres wide, and as far as it is cut into the strip above. */
export const FLIGHT = Object.freeze({ half: 1.1, long: 3.3 });
const SHIFT = 0.1; // the ground's cells are 0.74 m wide: it steps down so far behind the wall's face that no slope of earth comes out in front

// Two corners where nobody works any more: scrub on the strips, walls that have come down.
const WILD = [[-1652, 612, 34], [-1322, 596, 30]];
/** 0 where the strips are looked after, 1 where they have gone wild. */
export const wildness = (x, z) => Math.max(...WILD.map(([a, b, r]) => { const d = Math.hypot(x - a, z - b); return d > r + 30 ? 0 : smoothstep(r + 10, r - 6, d + 9 * N.n2(x * 0.05, z * 0.05 + 7)); }));

/** The even slope that the strips are cut from. */
export const evenSlope = (x, z) => massifHeight(x, z) + roadAsks(x, z).lift;
/** 0...1 how far a place belongs to the terraces; at the road's edge they end. */
export function inTerraces(x, z) {
  if (x < FIELD.x0 || x > FIELD.x1 || z < FIELD.z0 || z > FIELD.z1) return 0; const road = nearRoad(x, z, FIELD.wide + 25, 'climb'); if (!road) return 0;
  const wide = FIELD.wide + 34 * N.n2(road.s * 0.012, x * 0.004 + z * 0.003), { s, d } = road, ends = 26 * N.n2(x * 0.02 + 4, z * 0.02);
  const other = nearRoad(x, z, 22, 'crossing'); return smoothstep(0, 14, wide - d) * smoothstep(0, 16, s - FIELD.from - ends) * smoothstep(0, 16, FIELD.to + ends - s) * smoothstep(4.2, 7.2, d) * smoothstep(FIELD.low, FIELD.low + 1.2, evenSlope(x, z)) * (other ? smoothstep(8, 16, other.d) : 1);
}
/** Which strip a place lies on, counted from the sea: its lower edge is where the even slope reaches strip * RISE. */
export const stripAt = (x, z) => Math.floor((evenSlope(x, z) - SHIFT) / RISE);
/** Height of the strip at a place where the even slope is y high. */
const strip = (k, y) => RISE * (k + 0.5 + TILT * clamp(y / RISE - k - 0.5, -0.5, 0.5));

const flights = STEPS_AT.map(([x, z, dx, dz, k]) => ({ x, z, dx, dz, k }));
/** The land's height h at a place, stepped where the terraces are. y: the even slope there. */
export function terraced(x, z, h, y) {
  const m = inTerraces(x, z); if (!m) return h; let own = strip(Math.floor((y - SHIFT) / RISE), y);
  for (const f of flights) { const a = x - f.x, b = z - f.z, up = a * f.dx + b * f.dz, off = Math.abs(a * f.dz - b * f.dx); if (off > FLIGHT.half || up < -0.6 || up > FLIGHT.long + 0.6) continue; const low = strip(f.k - 1, RISE * f.k), high = strip(f.k, RISE * f.k + 0.4); own = lerp(low, high, clamp(up / FLIGHT.long)); }
  return lerp(h, own, smoothstep(0.25, 0.6, m));
}
/** Height of a wall's foot and of the strip behind it. */
export const wallAt = (k) => ({ foot: strip(k - 1, RISE * k), top: strip(k, RISE * k) });
