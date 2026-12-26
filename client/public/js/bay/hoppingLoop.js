/**
 * The line riders follow on Island Hopping: from the fishing port over the high bridge to the bay's beach, past the jetty
 * and over the ridge to the timber bridge, round the west of Forest Island and up through its gorge, and the same roads
 * home. It goes round the other way than Forest Round, so whoever turns onto that way finds a route in both directions.
 * `routes/drafts/island-hopping.json` is made from it (tools/bay-routes.mjs). x east, z south, metres.
 * On every road that it shares with another route it is exactly on that one's line, so riders of all routes fit together.
 */
import { FOREST_LANE } from "../../bay/src/island/roads.js";
import { FROM_PORT, TO_PORT } from "./climbLoop.js";
import { BEACH_CORNER, BEACH_HOME, BEACH_OUT, bayPart, MEET, passing, TO_BEACH } from "./crossingLoop.js";
import { COVE, MOUTH, RING } from "./forestLoop.js";
import { corner, measuredLap } from "./lap.js";
import { LOOP_LENGTH } from "./pathLoop.js";

const { points, bridge, length } = FOREST_LANE;
const [LEAVES] = points, LANDING = points.at(-1);
/** Where The Bay's loop passes the lane's first place: on the way out to the outer point, and on the way back from there. */
export const SOUTH_OUT = passing(LEAVES, BEACH_HOME, 3000), SOUTH_HOME = passing(LEAVES, 3000, LOOP_LENGTH);
/** Metres of a turn before and after the place where two roads meet. */
const CORNER = 7;

const kindAt = (s) => (s >= bridge.from && s <= bridge.to ? "deck" : "path");
const LANE = points.filter(({ s }) => s > CORNER && s < length - CORNER).map((p) => ({ ...p, kind: kindAt(p.s) }));
const round = [...RING.slice(3, -3)].reverse();
const shore = bayPart(BEACH_HOME + BEACH_CORNER, SOUTH_OUT - CORNER), back = bayPart(SOUTH_HOME + CORNER, LOOP_LENGTH + BEACH_OUT - BEACH_CORNER);

const LAP = measuredLap([
  ...FROM_PORT, ...TO_BEACH, ...corner(TO_BEACH.at(-1), MEET, shore[0]), ...shore, ...corner(shore.at(-1), LEAVES, LANE[0]), ...LANE,
  ...corner(LANE.at(-1), LANDING, round[0]), ...round, ...corner(round.at(-1), LANDING, LANE.at(-1)),
  ...[...LANE].reverse(), ...corner(LANE[0], LEAVES, back[0]), ...back, ...corner(back.at(-1), MEET, TO_BEACH.at(-1)), ...[...TO_BEACH].reverse(), ...TO_PORT,
]);
const metresTo = ({ x, z }) => LAP.metresTo((p) => p.x === x && p.z === z);

/**
 * Metres to where it turns from one road onto another: `fork` below the village, `beach`, `south` onto the lane, `landing` on Forest Island, and home:
 * `cove`, the gorge's `mouth`, `leaves` the island, `home` in the bay again. The rest of the way home is as long as the way out.
 */
export const HOPPING_LOOP = Object.freeze({
  length: LAP.length, fork: metresTo(TO_BEACH.find(({ s }, i) => i && s < TO_BEACH[i - 1].s)), beach: metresTo(shore[0]) - BEACH_CORNER, south: metresTo(LANE[0]) - CORNER, landing: metresTo(round[0]) - CORNER,
  cove: metresTo(COVE), mouth: metresTo(MOUTH), leaves: metresTo(round.at(-1)) + CORNER, home: metresTo(back[0]) - CORNER,
});
export const hoppingPlaceAt = LAP.placeAt;
export const hoppingHeightAt = LAP.heightAt;
