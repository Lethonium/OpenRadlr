/**
 * The line riders follow on The Climb: from the fishing port up the mountain's road, round the turning place at the summit,
 * down the same road and round at the port. `routes/drafts/the-climb.json` is made from this line
 * (tools/bay-routes.mjs). x east, z south, metres.
 */
import { lerp } from "../../bay/src/core/noise.js";
import { CLIMB, TURNS } from "../../bay/src/island/roads.js";
import { measuredLap } from "./lap.js";

/** Radius (m) of the circle ridden on a turning place, and how far beyond the road's end its middle lies. */
const CIRCLE = { r: 6.5, ahead: 9 };

/** Round a turning place: a drop-shaped bend from the road's end back to it, with the traffic (out on the right). */
function bend({ x, z, y, dx, dz }) {
  const end = { x: x - dx * 8.5, z: z - dz * 8.5 };
  const rough = [[-6, 0], [-3, 0], [0, 0.5], [2.4, 2]];
  for (let angle = 140; angle >= -140; angle -= 10) rough.push([CIRCLE.ahead + CIRCLE.r * Math.cos((angle * Math.PI) / 180), CIRCLE.r * Math.sin((angle * Math.PI) / 180)]);
  rough.push([2.4, -2], [0, -0.5], [-3, 0], [-6, 0]);
  let line = rough.flatMap(([a, b], i) => {
    const next = rough[i + 1];
    if (!next) return [[a, b]];
    const steps = Math.max(1, Math.round(Math.hypot(next[0] - a, next[1] - b) / 0.5));
    return Array.from({ length: steps }, (_, k) => [lerp(a, next[0], k / steps), lerp(b, next[1], k / steps)]);
  });
  for (let n = 0; n < 12; n++) line = line.map((p, i) => (i && i < line.length - 1 ? [0, 1].map((j) => (line[i - 1][j] + 2 * p[j] + line[i + 1][j]) / 4) : p));
  // Ahead along the road, and to its right.
  return line.map(([ahead, right]) => ({ x: end.x + dx * ahead - dz * right, z: end.z + dz * ahead + dx * right, y }));
}

const [PORT, SUMMIT] = TURNS;
/** The road without its last metres at either end: the bends begin there. */
const ROAD = CLIMB.points.filter(({ s }) => s > 7 && s < CLIMB.length - 7);
const beside = bend(PORT);
const half = beside.length >> 1;
/** Every lap from the port begins half way round there, and ends there. */
export const FROM_PORT = Object.freeze(beside.slice(half)), TO_PORT = Object.freeze(beside.slice(0, half));
const LINE = [...FROM_PORT, ...ROAD, ...bend(SUMMIT), ...[...ROAD].reverse(), ...TO_PORT];
const LAP = measuredLap(LINE);

/** `top`: half way round at the summit; `square`: at the village square on the way up; `points` as in the route file. */
export const CLIMB_LOOP = Object.freeze({ length: LAP.length, top: LAP.length / 2, square: LAP.metresTo(({ s }) => s >= CLIMB.square), points: LINE });

/** The place `s` metres along the lap, and the direction of the way there. */
export const climbPlaceAt = LAP.placeAt;

/** Height of the road at `s`. */
export const climbHeightAt = LAP.heightAt;
