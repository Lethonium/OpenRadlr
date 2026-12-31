/**
 * The line riders follow on The Climb: from the middle of the fishing port's quay up onto the mountain's road, to the top
 * and once round the summit, down the same road, and behind the port's houses back onto the quay.
 * `routes/the-climb.json` is made from this line (tools/bay-routes.mjs). x east, z south, metres.
 */
import { PORT_DOWN, PORT_JOIN, PORT_LEAVE, PORT_UP, TOP_JOIN, TOP_LEAVE, TOP_ROUND } from "../../bay/src/island/loops.js";
import { CLIMB } from "../../bay/src/island/roads.js";
import { measuredLap } from "./lap.js";

/** A line with the few places around each point where two roads were put together evened out; its ends stay. */
function eased(line, joints, times = 8, reach = 6) {
  const at = joints.map((joint) => line.indexOf(joint));
  let points = line;
  for (let n = 0; n < times; n++) {
    points = points.map((p, i) => {
      if (i === 0 || i === line.length - 1 || at.every((joint) => Math.abs(joint - i) > reach)) return p;
      const [a, b] = [points[i - 1], points[i + 1]];
      return { x: (a.x + 2 * p.x + b.x) / 4, z: (a.z + 2 * p.z + b.z) / 4, y: (a.y + 2 * p.y + b.y) / 4, s: p.s };
    });
  }
  return points;
}
/** The climb's points between two places (metres along it). */
const road = (from, to) => CLIMB.points.filter(({ s }) => s > from && s < to);
/** A loop's points without the metres along the climb, which only the road's own have. */
const bare = (points) => points.map(({ x, z, y }) => ({ x, z, y }));

/** Metres along the climb behind which every way out of the port runs on the road itself. */
export const OUT_OF_PORT = PORT_JOIN + 12;
const up = bare(PORT_UP.points), out = road(PORT_JOIN, OUT_OF_PORT);
const home = road(PORT_LEAVE, OUT_OF_PORT).reverse(), down = bare(PORT_DOWN.points);
/** Every lap from the port begins in the middle of the quay, and ends there. */
export const FROM_PORT = Object.freeze(eased([...up, ...out], [out[0]])), TO_PORT = Object.freeze(eased([...home, ...down], [down[0]]).slice(0, -1));

const HIGH = CLIMB.length - TOP_JOIN - 12;
const on = road(HIGH, CLIMB.length - TOP_LEAVE), around = bare(TOP_ROUND.points), back = road(HIGH, CLIMB.length - TOP_JOIN).reverse();
const TOP = eased([...on, ...around, ...back], [around[0], back[0]]);
const ROAD = road(OUT_OF_PORT, HIGH);
const LAP = measuredLap([...FROM_PORT, ...ROAD, ...TOP, ...[...ROAD].reverse(), ...TO_PORT]);
/** Metres of the lap where it is nearest to a place, between two distances. */
function passing({ x, z }, from, to) {
  let best = from;
  const away = (s) => Math.hypot(LAP.placeAt(s).x - x, LAP.placeAt(s).z - z);
  for (let s = from; s < to; s += 0.5) if (away(s) < away(best)) best = s;
  return best;
}
const { length } = LAP, comes = LAP.metresTo((p) => p === TOP[0]), top = passing(around[0], comes, comes + 60), left = passing(back[0], top + TOP_ROUND.length - 60, top + TOP_ROUND.length + 40);

/**
 * `gate`, `home`: where the ways from the quay and to it meet on the road above the port, going up and coming down; `square`: at the
 * village square on the way up; `turnsOff`: at the place that the way round the summit comes back to; `top`: where it leaves the
 * road's end; `far`: half way round; `left`: back on the road.
 */
export const CLIMB_LOOP = Object.freeze({
  length, gate: passing(out[0], 0, 120), home: passing(out[0], length - 160, length), square: LAP.metresTo(({ s }) => s >= CLIMB.square),
  turnsOff: passing(back[0], comes, comes + 60), top, far: (top + left) / 2, left,
});

/** The place `s` metres along the lap, and the direction of the way there. */
export const climbPlaceAt = LAP.placeAt;

/** Height of the road at `s`. */
export const climbHeightAt = LAP.heightAt;
