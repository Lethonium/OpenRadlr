/**
 * The line riders follow on Over the Bridge: from the fishing port up to the fork below the village, over the high bridge
 * and the ridge into the bay, along its beach and past the jetty, round the outer point, and the same way home.
 * `routes/drafts/over-the-bridge.json` is made from this line (tools/bay-routes.mjs). x east, z south, metres.
 * Where it shares a road with The Climb or The Bay it is exactly on their lines, so riders of all routes fit together.
 */
import { JOIN_Y, JOINED } from "../../bay/src/island/laneLines.js";
import { CLIMB, CROSSING, crossingKind } from "../../bay/src/island/roads.js";
import { FROM_PORT, TO_PORT } from "./climbLoop.js";
import { corner, measuredLap } from "./lap.js";
import { heightAt, LOOP_LENGTH, placeAt } from "./pathLoop.js";

const [FORK] = CROSSING.points;
export const MEET = CROSSING.points.at(-1);
/** The climb's metres at the fork. */
export const FORK_AT = CLIMB.points.reduce((best, p) => (Math.hypot(p.x - FORK.x, p.z - FORK.z) < Math.hypot(best.x - FORK.x, best.z - FORK.z) ? p : best)).s;

/** Where The Bay's loop passes a place, between two distances. */
export const passing = ({ x, z }, from, to) => {
  let best = from;
  const away = (s) => Math.hypot(placeAt(s).x - x, placeAt(s).z - z);
  for (let s = from; s < to; s += 0.25) if (away(s) < away(best)) best = s;
  return best;
};
/** The end of the lane at the beach: on the way out, and on the way home. */
export const BEACH_OUT = passing(MEET, 0, 400), BEACH_HOME = passing(MEET, 1800, 2800);

/** Metres before and after the junction at the beach that the turn takes. */
export const BEACH_CORNER = 6;
/** A place of The Bay's loop. Its height is looked up when somebody asks: all 1,400 of them would hold up every start by half a second. */
function bayPoint(s) {
  let y = null;
  return { ...placeAt(s), get y() { return (y ??= heightAt(s)); } };
}
export const bayPart = (from, to) => Array.from({ length: Math.floor(to - from) + 1 }, (_, i) => bayPoint(from + i));
/** The way out: from the port to just before the junction at the beach. Beyond the bridge it is unpaved and lies on the ground. */
const ROAD = CLIMB.points.filter(({ s }) => s > 7 && s < FORK_AT - 1);
export const TO_BEACH = [...ROAD, ...CROSSING.points.filter(({ s }) => s < CROSSING.length - BEACH_CORNER).map((p, i) => {
  if (p.s < JOINED) return { ...p, y: JOIN_Y[i] };
  return crossingKind(p.s) === "lane" ? { ...p, kind: "path" } : p;
})];

const LANE_END = TO_BEACH.at(-1);
const BAY = bayPart(BEACH_HOME + BEACH_CORNER, LOOP_LENGTH + BEACH_OUT - BEACH_CORNER);

const LAP = measuredLap([...FROM_PORT, ...TO_BEACH, ...corner(LANE_END, MEET, BAY[0]), ...BAY, ...corner(BAY.at(-1), MEET, LANE_END), ...[...TO_BEACH].reverse(), ...TO_PORT]);

/** `fork`, `beach`: metres to the two junctions on the way out; on the way home they are as far before the end. */
export const CROSSING_LOOP = Object.freeze({ length: LAP.length, fork: LAP.metresTo((p) => p.x === FORK.x && p.z === FORK.z), beach: LAP.metresTo((p) => p.x === BAY[0].x && p.z === BAY[0].z) - BEACH_CORNER });
export const crossingPlaceAt = LAP.placeAt;
export const crossingHeightAt = LAP.heightAt;
