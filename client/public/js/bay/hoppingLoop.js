/**
 * The line riders follow on Island Hopping: from the fishing port over the high bridge to the bay's beach, past the jetty
 * and over the ridge to the timber bridge, round the west of Forest Island and up through its gorge, over the two stone
 * bridges to Beach Island, once round that, and home along the north coast of Forest Island and through the bay. It goes
 * round both islands the other way than Forest Round and Beach Round, so whoever turns onto those ways finds a route in
 * both directions. `routes/island-hopping.json` is made from it (tools/bay-routes.mjs). x east, z south, metres.
 * On every road that it shares with another route it is exactly on that one's line, so riders of all routes fit together.
 */
import { BEACH_LANE, FOREST_LANE } from "../../bay/src/island/roads.js";
import { LANE_AT, SHORE } from "./beachLoop.js";
import { FROM_PORT, TO_PORT } from "./climbLoop.js";
import { BEACH_CORNER, BEACH_HOME, BEACH_OUT, bayPart, MEET, passing, TO_BEACH } from "./crossingLoop.js";
import { COVE, EAST, PARTS, RING } from "./forestLoop.js";
import { corner, measuredLap } from "./lap.js";
import { LOOP_LENGTH } from "./pathLoop.js";

const { points, bridge, length } = FOREST_LANE;
const [LEAVES] = points, LANDING = points.at(-1);
/** Where The Bay's loop passes the lane's first place: on the way out to the outer point, and on the way back from there. */
export const SOUTH_OUT = passing(LEAVES, BEACH_HOME, 3000), SOUTH_HOME = passing(LEAVES, 3000, LOOP_LENGTH);
/** Metres of a turn before and after the place where two roads meet. */
const CORNER = 7;

const onBridge = (s, bridges) => bridges.some(({ from, to }) => s >= from && s <= to);
/** The places of a lane between its two corners. */
const between = ({ points: all, length: whole }, bridges) => all.filter(({ s }) => s > CORNER && s < whole - CORNER).map((p) => ({ ...p, kind: onBridge(p.s, bridges) ? "deck" : "path" }));
const LANE = between({ points, length }, [bridge]), STONE = between(BEACH_LANE, BEACH_LANE.bridges);
const shore = bayPart(BEACH_HOME + BEACH_CORNER, SOUTH_OUT - CORNER), back = bayPart(SOUTH_HOME + CORNER, LOOP_LENGTH + BEACH_OUT - BEACH_CORNER);

/** So many places (every other metre) of a road are left out on each side of a corner. */
const CUT = 4;
/** At the gorge's north mouth the eastern way runs on from the round; here riders cut across from the one to the other. So many places of both are left out. */
const AT_MOUTH = { ring: 14, east: 17 };
/** Forest Island: round its west and up through the gorge, and later home along its north coast. */
const west = RING.slice(PARTS + AT_MOUTH.ring, -3).reverse(), north = RING.slice(3, PARTS).reverse();
/** Its eastern way from the gorge's mouth to where the lane to the stone bridges leaves it. */
const TAIL = BEACH_LANE.points[0], tailAt = EAST.reduce((best, p, i) => (Math.hypot(p.x - TAIL.x, p.z - TAIL.z) < Math.hypot(EAST[best].x - TAIL.x, EAST[best].z - TAIL.z) ? i : best), 0);
const east = EAST.slice(AT_MOUTH.east, tailAt - CUT + 1), eastHome = EAST.slice(0, tailAt - CUT + 1).reverse().map((p) => ({ ...p }));
/** Where two straight lines meet: on through a and its next place, and back through b and the one after it. */
function crossing([a0, a], [b, b1]) {
  const [ux, uz, vx, vz] = [a.x - a0.x, a.z - a0.z, b1.x - b.x, b1.z - b.z], t = ((b.x - a.x) * vz - (b.z - a.z) * vx) / (ux * vz - uz * vx);
  return { x: a.x + ux * t, z: a.z + uz * t, y: (a.y + b.y) / 2 };
}
const MOUTH_TURN = corner(west.at(-1), crossing(west.slice(-2), east.slice(0, 2)), east[0]);
/** Once round Beach Island, against the clock. */
const isle = [...SHORE.slice(LANE_AT + CUT), ...SHORE.slice(0, LANE_AT - CUT + 1)].reverse(), JOIN = SHORE[LANE_AT];
const stoneHome = [...STONE].reverse().map((p) => ({ ...p }));

const LAP = measuredLap([
  ...FROM_PORT, ...TO_BEACH, ...corner(TO_BEACH.at(-1), MEET, shore[0]), ...shore, ...corner(shore.at(-1), LEAVES, LANE[0]), ...LANE,
  ...corner(LANE.at(-1), LANDING, west[0]), ...west, ...MOUTH_TURN, ...east, ...corner(east.at(-1), TAIL, STONE[0]), ...STONE,
  ...corner(STONE.at(-1), JOIN, isle[0]), ...isle, ...corner(isle.at(-1), JOIN, stoneHome[0]), ...stoneHome,
  ...corner(stoneHome.at(-1), TAIL, eastHome[0]), ...eastHome, ...north, ...corner(north.at(-1), LANDING, LANE.at(-1)),
  ...[...LANE].reverse(), ...corner(LANE[0], LEAVES, back[0]), ...back, ...corner(back.at(-1), MEET, TO_BEACH.at(-1)), ...[...TO_BEACH].reverse(), ...TO_PORT,
]);
const metresTo = ({ x, z }) => LAP.metresTo((p) => p.x === x && p.z === z), exactly = (place) => LAP.metresTo((p) => p === place);

/**
 * Metres to where it turns from one road onto another: `fork` below the village, `beach`, `south` onto the lane, `landing` on Forest Island, its `cove`, the
 * gorge's `mouth`, `tail` onto the lane with the stone bridges, `isle` on Beach Island and `isleHome` where it leaves that again, and home: `tailHome`,
 * `mouthHome`, `leaves` Forest Island, `home` in the bay again. The rest of the way home is the way out the other way round, but for the way down to the quay.
 */
export const HOPPING_LOOP = Object.freeze({
  length: LAP.length, fork: metresTo(TO_BEACH.find(({ s }, i) => i && s < TO_BEACH[i - 1].s)), beach: metresTo(shore[0]) - BEACH_CORNER, south: metresTo(LANE[0]) - CORNER, landing: metresTo(west[0]) - CORNER,
  cove: metresTo(COVE), mouth: exactly(MOUTH_TURN[MOUTH_TURN.length >> 1]), tail: exactly(STONE[0]) - CORNER, isle: exactly(isle[0]) - 2 * CUT, isleHome: exactly(stoneHome[0]) - CORNER,
  tailHome: exactly(eastHome[0]) - 2 * CUT, mouthHome: exactly(eastHome.at(-1)), leaves: exactly(north.at(-1)) + CORNER, home: metresTo(back[0]) - CORNER,
});
export const hoppingPlaceAt = LAP.placeAt;
export const hoppingHeightAt = LAP.heightAt;
