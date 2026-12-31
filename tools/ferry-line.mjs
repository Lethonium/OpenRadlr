/**
 * Where the ferry between the bay and Beach Island sails, and the ways down to it (#337); bay-routes.mjs writes them into the
 * map, client/test/bay/ferryLine.test.js holds them against the islands as they are built. x east, z south, metres.
 *
 * Each side has one berth, and the boat lies in it as it will leave. So it comes in past the berth and turns through a half
 * circle into it: to the left at the jetty, to the right at the mole. At sea the boats keep to the right of a middle line.
 */
import { through } from "../client/public/bay/src/core/line.js";
import { deckOf } from "../client/public/bay/src/worlds/bay/decks.js";
import { JETTY, onJetty } from "../client/public/bay/src/worlds/bay/layout.js";
import { LIGHT, MOLE, QUAY_Y } from "../client/public/bay/src/worlds/harbour/plan.js";
import { beachHeightAt, beachPlaceAt } from "../client/public/js/bay/beachLoop.js";
import { heightAt, placeAt } from "../client/public/js/bay/pathLoop.js";

const { asin, atan2, cos, hypot, PI, sign, sin, sqrt } = Math;
const add = ([x, z], [dx, dz], by = 1) => [x + dx * by, z + dz * by];
const between = (a, b) => [b[0] - a[0], b[1] - a[1]];
const unit = ([x, z]) => [x / hypot(x, z), z / hypot(x, z)];
/** To the right of a direction. */
const right = ([dx, dz]) => [-dz, dx];

/** The smallest circle a boat turns in, and how far it keeps to the right of the middle. */
const TURN_M = 12;
const ASIDE_M = 10;
/** Metres between the points of a bend. */
const STEP_M = 2;

/** An arc round `c` from `from` over `angle` radians (above 0: to the right), its last point included. */
function arc(c, from, angle) {
  const [dx, dz] = between(c, from), r = hypot(dx, dz), n = Math.max(1, Math.ceil((Math.abs(angle) * r) / STEP_M)), a = atan2(dz, dx);
  return Array.from({ length: n + 1 }, (_, i) => [c[0] + r * cos(a + (angle * i) / n), c[1] + r * sin(a + (angle * i) / n)]);
}
/** The angle from one direction to another, above 0 to the right. */
const angleOf = (u, v) => atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]);

/** A line through corners, each rounded with its own radius: [x, z, radius]. */
function rounded(corners) {
  return corners.flatMap(([x, z, r], i) => {
    if (!r) return [[x, z]];
    const u = unit(between(corners[i - 1], [x, z])), v = unit(between([x, z], corners[i + 1])), angle = angleOf(u, v);
    const from = add([x, z], u, -r * Math.tan(Math.abs(angle) / 2));
    return arc(add(from, right(u), sign(angle) * r), from, angle);
  });
}

/** From a place at sea into a berth: straight on to the turning circle and round it. side: 1 turns right, -1 left. */
function into({ at, bow }, side, from) {
  const c = add(at, right(bow), side * TURN_M), to = between(from, c), far = hypot(...to), off = -side * asin(TURN_M / far), [ux, uz] = unit(to);
  const u = [ux * cos(off) - uz * sin(off), ux * sin(off) + uz * cos(off)], begin = add(from, u, sqrt(far ** 2 - TURN_M ** 2));
  let angle = angleOf(u, bow);
  if (sign(angle) !== side) angle += side * 2 * PI;
  return [...arc(c, begin, angle).slice(0, -1), at];
}

/** Across the jetty's head, clear of the old ship at its side. */
const JETTY_BERTH = { at: Object.values(onJetty(39, 3)), bow: [cos(JETTY.yaw), -sin(JETTY.yaw)] };
/** Outside the boulders at the mole's foot. */
const MOLE_BERTH = { at: [1497.3, 1045.4], bow: unit(between(MOLE.line.at(-2), MOLE.line.at(-1))) };
/** The middle line: off the jetty, the bend round the bay's cape, off the mole. */
const [OFF_JETTY, CAPE, OFF_MOLE] = [[20, 153], [684, 248], [1290, 822]];
const [EAST, SOUTH] = [unit(between(OFF_JETTY, CAPE)), unit(between(CAPE, OFF_MOLE))], ROUND_CAPE = unit(add(right(EAST), right(SOUTH)));

/** The boats' way there and back, from berth to berth. */
export const FERRY_LINES = [
  [
    ...rounded([JETTY_BERTH.at, [...add(JETTY_BERTH.at, JETTY_BERTH.bow, 24), 40], [...add(OFF_JETTY, right(EAST), ASIDE_M), 200], [...add(CAPE, ROUND_CAPE, ASIDE_M), 150], add(OFF_MOLE, right(SOUTH), ASIDE_M)]),
    ...into(MOLE_BERTH, 1, add(OFF_MOLE, right(SOUTH), ASIDE_M)),
  ],
  [
    ...rounded([MOLE_BERTH.at, [...add(MOLE_BERTH.at, MOLE_BERTH.bow, 40), 40], [...add(OFF_MOLE, right(SOUTH), -ASIDE_M), 200], [...add(CAPE, ROUND_CAPE, -ASIDE_M), 150], add(OFF_JETTY, right(EAST), -ASIDE_M)]),
    ...into(JETTY_BERTH, -1, add(OFF_JETTY, right(EAST), -ASIDE_M)),
  ],
];

/** Metres along the path from its place at the jetty to where the way down leaves it. */
export const JETTY_TURN_M = 13;

/** The way down to the jetty, without its first point on the road: along the path, over the boardwalk and out on the jetty. */
export function pierToJetty() {
  const path = [4, 8, JETTY_TURN_M].map((s) => ({ ...placeAt(s), y: heightAt(s) })), { points } = deckOf("ferry");
  return [...path, ...points.filter((_, i) => i % 4 === 0 && i < points.length - 2), points.at(-1), { ...onJetty(26, -0.1), y: JETTY.deckY }, { ...onJetty(30), y: JETTY.deckY }].map(({ x, z, y }) => ({ x, z, y }));
}

/** Metres along the way from its place in the harbour to the top of the ramp. */
export const RAMP_TURN_M = 1.6;

/** The same line `aside` metres to the right. */
const beside = (line, aside) => line.map((p, i) => add(p, right(unit(between(line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]))), aside));

/** The way out on the mole, along its harbour side as its lamps stand on the other one, without its first point on the road: down the cobbled ramp, along the quay between the hall and the bollards, round the corner. */
export function pierToMole() {
  const road = beachPlaceAt(RAMP_TURN_M), top = beachHeightAt(RAMP_TURN_M), foot = 1105.6, side = 1.9;
  const down = [[road.x, road.z], [road.x, road.z - side], [1441.7, 1108.2]];
  const out = [[1441.8, foot], [1444.6, 1103.3], [1452, 1103], [1480, 1103], [1488, 1102.2], [1496, 1100.2], [1512, 1099.3], [1524, 1099.1], [1528, 1099.1], [1529.9, 1096.6], [1529.8, 1090], ...beside(MOLE.line, -0.6).slice(1, -1)];
  const [tip, before] = [MOLE.line.at(-1), MOLE.line.at(-2)], end = add(add([LIGHT.x, LIGHT.z], unit(between(tip, before)), 4), right(unit(between(before, tip))), -0.6);
  const slope = (z) => QUAY_Y + ((top - QUAY_Y) * Math.max(0, z - 1106)) / (road.z - side - 1106);
  return [...down.map(([x, z]) => ({ x, z, y: Math.min(top, slope(z)) })), ...through([...out, end], 2).map(([x, z]) => ({ x, z, y: slope(z) }))].map((p) => (p.z < 1106 ? { ...p, y: QUAY_Y } : p));
}
