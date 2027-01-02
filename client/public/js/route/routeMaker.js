/**
 * A route from a distance and an amount of climbing (#264): a loop on no real map, saved and ridden like
 * an imported one (ADR 0048). Pure: the same numbers and seed always give the same road.
 *
 * The loop is a circle with a few seeded bulges, so it never crosses itself. Its hills are waves over the
 * whole lap, so the finish line has no step; climbing grows linearly with their height, so it is met exactly.
 */
import { detectClimbs, measure, simplify, steepestGrade } from "./gpxImport.js";
import { seededRandom } from "../world/noise.js";

export const LENGTH_KM = Object.freeze({ min: 3, max: 100 });
/** Metres of climbing per kilometre a loop can hold without walls: half of it goes down again. */
const CLIMB_PER_KM = 30;
/** Below the 12 % an imported track may have, with room for rounding. */
const MAX_GRADE = 0.105;
const SPACING_M = 10;
const LOWEST_M = 20;

/** The most climbing (m) offered for a loop this long. */
export const maxClimb = (lengthKm) => Math.round(lengthKm * CLIMB_PER_KM);

/** Seeded waves over one lap: their sum at `at` (0–1). */
function waves(random, counts, weight) {
  const parts = counts.map((count) => ({ count, height: weight(count) * (0.6 + 0.4 * random()), phase: 2 * Math.PI * random() }));
  return (at) => parts.reduce((sum, { count, height, phase }) => sum + height * Math.sin(2 * Math.PI * count * at + phase), 0);
}

/** An even walk around the loop: `count` points, `lengthM` in all. */
function loopPoints(random, count, lengthM) {
  const bulge = waves(random, [2, 3, 4, 5], (k) => 0.42 / k);
  const fine = Array.from({ length: count * 4 }, (_, i) => {
    const angle = (2 * Math.PI * i) / (count * 4);
    const radius = 1 + bulge(i / (count * 4));
    return { x: radius * Math.cos(angle), y: radius * Math.sin(angle) };
  });
  const along = [0];
  for (let i = 1; i <= fine.length; i += 1) {
    const [a, b] = [fine[i - 1], fine[i % fine.length]];
    along.push(along[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
  }
  const total = along.at(-1);
  const scale = lengthM / total;
  let next = 1;
  return Array.from({ length: count }, (_, i) => {
    const at = (total * i) / count;
    while (along[next] < at) next += 1;
    const [a, b] = [fine[next - 1], fine[next % fine.length]];
    const t = (at - along[next - 1]) / (along[next] - along[next - 1]);
    return { x: (a.x + (b.x - a.x) * t) * scale, y: (a.y + (b.y - a.y) * t) * scale };
  });
}

/** The road with `hills` waves of climbing on it, `climbM` in all. */
function raise(points, random, hills, climbM) {
  const counts = [...new Set([1, Math.ceil(hills / 2), hills])];
  const height = waves(random, counts, (k) => (k === hills ? 1 : 0.5));
  const raw = points.map((_, i) => height(i / points.length));
  const climb = raw.reduce((sum, value, i) => sum + Math.max(0, raw[(i + 1) % raw.length] - value), 0);
  const scale = climb > 0 ? climbM / climb : 0;
  const lowest = Math.min(...raw.map((value) => value * scale));
  return points.map((point, i) => ({ ...point, elevation: raw[i] * scale - lowest + LOWEST_M }));
}

/**
 * @param {{id: string, name: string, lengthKm: number, climbM: number, seed: number}} options
 * @returns {{route: object, report: {length: number, climb: number, steepest: {grade: number}}}}
 */
export function makeRoute({ id, name, lengthKm, climbM, seed }) {
  const lengthM = lengthKm * 1000;
  const flat = loopPoints(seededRandom(seed), Math.round(lengthM / SPACING_M), lengthM);
  // As many hills as this climbing allows without walls; the seed picks from there down to one long climb.
  let hills = 1 + Math.floor(seededRandom(seed + 1)() * Math.min(12, lengthKm / 1.5));
  let smooth;
  do {
    smooth = raise(flat, seededRandom(seed + 2), hills, climbM);
    hills -= 1;
  } while (hills > 0 && Math.abs(steepestGrade([...smooth, smooth[0]]).grade) > MAX_GRADE);

  // The start sits at (0, 0), like every route's.
  const start = smooth[0];
  const points = simplify(smooth.map((node) => ({ ...node, x: node.x - start.x, y: node.y - start.y })), { horizontal: 0.5, vertical: 0.1 });
  const { length, climb } = measure(points, true);
  const climbs = detectClimbs(smooth).map((found) => ({ type: "climb", distance: Math.round(found.distance), length: Math.round(found.length) }));
  return {
    route: {
      id, name, loop: true, lanes: 4, seed,
      points: points.map((node) => [node.x, node.y, node.elevation].map((value) => Number(value.toFixed(1)))),
      markers: [{ type: "start_finish", distance: 0 }, ...climbs],
    },
    report: { length, climb, steepest: steepestGrade([...points, points[0]]) },
  };
}
