/**
 * The line riders follow on Over the Bridge: from the fishing port up to the fork below the village, over the high bridge
 * and the ridge into the bay, along its beach and past the jetty, round the outer point, and the same way home.
 * `routes/drafts/over-the-bridge.json` is made from this line (tools/bay-routes.mjs). x east, z south, metres.
 * Where it shares a road with The Climb or The Bay it is exactly on their lines, so riders of all routes fit together.
 */
import { JOIN_Y, JOINED } from "../../bay/src/island/laneLines.js";
import { CLIMB, CROSSING, crossingKind } from "../../bay/src/island/roads.js";
import { FROM_PORT, TO_PORT } from "./climbLoop.js";
import { measuredLap } from "./lap.js";
import { heightAt, LOOP_LENGTH, placeAt } from "./pathLoop.js";

const [FORK] = CROSSING.points;
const MEET = CROSSING.points.at(-1);
/** The climb's metres at the fork. */
export const FORK_AT = CLIMB.points.reduce((best, p) => (Math.hypot(p.x - FORK.x, p.z - FORK.z) < Math.hypot(best.x - FORK.x, best.z - FORK.z) ? p : best)).s;

/** Where The Bay's loop passes the end of the lane: on the way out, and on the way home. */
const nearest = (from, to) => {
  let best = from;
  const away = (s) => Math.hypot(placeAt(s).x - MEET.x, placeAt(s).z - MEET.z);
  for (let s = from; s < to; s += 0.25) if (away(s) < away(best)) best = s;
  return best;
};
export const BEACH_OUT = nearest(0, 400), BEACH_HOME = nearest(1800, 2800);

/** Metres before and after the junction at the beach that the turn takes. */
const CORNER = 6;
/** A place of The Bay's loop. Its height is looked up when somebody asks: all 1,400 of them would hold up every start by half a second. */
function bayPoint(s) {
  let y = null;
  return { ...placeAt(s), get y() { return (y ??= heightAt(s)); } };
}
const bayPart = (from, to) => Array.from({ length: Math.floor(to - from) + 1 }, (_, i) => bayPoint(from + i));
/** The way out: from the port to just before the junction at the beach. Beyond the bridge it is unpaved and lies on the ground. */
const ROAD = CLIMB.points.filter(({ s }) => s > 7 && s < FORK_AT - 1);
const WAY = [...ROAD, ...CROSSING.points.filter(({ s }) => s < CROSSING.length - CORNER).map((p, i) => {
  if (p.s < JOINED) return { ...p, y: JOIN_Y[i] };
  return crossingKind(p.s) === "lane" ? { ...p, kind: "path" } : p;
})];

/** A round turn between two places, about the corner between them. */
function turn(a, b) {
  const n = 12;
  return Array.from({ length: n - 1 }, (_, i) => {
    const t = (i + 1) / n;
    const mix = (key) => (1 - t) ** 2 * a[key] + 2 * t * (1 - t) * MEET[key] + t ** 2 * b[key];
    return { x: mix("x"), z: mix("z"), get y() { return mix("y"); }, kind: "path" };
  });
}
const LANE_END = WAY.at(-1);
const BAY = bayPart(BEACH_HOME + CORNER, LOOP_LENGTH + BEACH_OUT - CORNER);

const LAP = measuredLap([...FROM_PORT, ...WAY, ...turn(LANE_END, BAY[0]), ...BAY, ...turn(BAY.at(-1), LANE_END), ...[...WAY].reverse(), ...TO_PORT]);

/** `fork`, `beach`: metres to the two junctions on the way out; on the way home they are as far before the end. */
export const CROSSING_LOOP = Object.freeze({ length: LAP.length, fork: LAP.metresTo((p) => p.x === FORK.x && p.z === FORK.z), beach: LAP.metresTo((p) => p.x === BAY[0].x && p.z === BAY[0].z) - CORNER });
export const crossingPlaceAt = LAP.placeAt;
export const crossingHeightAt = LAP.heightAt;
