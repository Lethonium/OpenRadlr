/**
 * The road under the riders in the Video view on the Bay Islands: the route's way (bay/ways.js, plain numbers without
 * the islands' engine) and the ground under it as the recorder measured it. In metres of our route; x east, y up,
 * z south, as the recorded cameras.
 */

/** Metres between two measured places. */
export const ISLAND_GROUND_STEP_M = 1;
/** So far beyond the outer lanes the shadows' strip reaches (m): riders lean, and their shadows fall to the side. */
const BESIDE_M = 1.2;
/** So far apart the places whose directions give a bend (m). */
const BEND_M = 3;
/** From a bike's middle to its axles (m), for its slope. */
const AXLE_M = 0.5;
/** The shadows' strip over the ground (m), so that it never sinks under it. */
const OVER_GROUND_M = 0.03;

const cm = (v) => Math.round(v * 100) / 100;

/** The places across the ridden path that are measured: a little to the left of the first lane, to the right of the last. */
const sides = (way, lanes, s) => [way.aside(0, s) - BESIDE_M, way.aside(lanes - 1, s) + BESIDE_M];

/** The direction of the way, evened out as the islands' riders have it (bay/rail.js). */
function headingAt(way, s) {
  const [a, b] = [way.placeAt(s - 1.6), way.placeAt(s + 1.6)];
  const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  return [(b.x - a.x) / length, (b.z - a.z) / length];
}

/** The point `aside` metres to the right of the way. */
function beside(way, s, aside) {
  const { x, z } = way.placeAt(s);
  const [dx, dz] = headingAt(way, s);
  return [x - dz * aside, z + dx * aside];
}

/**
 * The drawn ground across the path, every `ISLAND_GROUND_STEP_M` of the route: [left, middle, right] heights in metres.
 * @param {import("../bay/ways.js").Way} way
 * @param {{length: number, lanes: number}} route
 * @param {(x: number, z: number, near: number, kind?: string) => number} height near: the way's own height there; kind: "deck" on a boardwalk
 */
export function sampleIslandGround(way, route, height) {
  return Array.from({ length: Math.ceil(route.length / ISLAND_GROUND_STEP_M) }, (_, i) => {
    const s = (i * ISLAND_GROUND_STEP_M * way.length) / route.length;
    const [left, right] = sides(way, route.lanes, s);
    return [left, (left + right) / 2, right].map((aside) => cm(height(...beside(way, s, aside), way.heightAt(s), way.placeAt(s).kind)));
  });
}

/**
 * @param {import("../bay/ways.js").Way} way
 * @param {{length: number, lanes: number, wrap: (d: number) => number}} route
 * @param {number[][]} ground from `sampleIslandGround`
 * @returns {import("./roads.js").VideoRoad}
 */
export function islandRoad(way, route, ground) {
  const along = (distance) => (route.wrap(distance) * way.length) / route.length;
  const across = (distance, k) => {
    const at = route.wrap(distance) / ISLAND_GROUND_STEP_M;
    const i = Math.floor(at);
    // The last piece of the lap is shorter than a step.
    const share = i + 1 < ground.length ? at - i : (at - i) / (route.length / ISLAND_GROUND_STEP_M - i);
    const [a, b] = [ground[i], ground[(i + 1) % ground.length]];
    return a[k] + (b[k] - a[k]) * share;
  };
  /** The ground at `share` of the way across, 0 left to 1 right. */
  const heightAt = (distance, share) => {
    const k = share < 0.5 ? 0 : 1;
    const [a, b] = [across(distance, k), across(distance, k + 1)];
    return a + (b - a) * (share * 2 - k);
  };
  return {
    /** Where a bike stands, as `bikeOnRoad` (world/roads.js) says it for the Main Island. */
    bikeAt(distance, lane) {
      const s = along(distance);
      const aside = way.aside(lane, s);
      const [left, right] = sides(way, route.lanes, s);
      const share = (aside - left) / (right - left);
      const [x, z] = beside(way, s, aside);
      const [dx, dz] = headingAt(way, s);
      const [rear, front] = [-AXLE_M, AXLE_M].map((off) => heightAt(distance + off, share));
      const [a, b] = [headingAt(way, s - BEND_M), headingAt(way, s + BEND_M)];
      const run = Math.hypot(2 * AXLE_M, front - rear);
      return {
        position: [x, (rear + front) / 2, z],
        forward: [(dx * 2 * AXLE_M) / run, (front - rear) / run, (dz * 2 * AXLE_M) / run],
        // South is +z: turning left goes from east to north, against the axes' own sense.
        curvature: -Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]) / (2 * BEND_M),
      };
    },
    strip: {
      /** The left and the right edge of the shadows' strip. */
      row(distance) {
        const s = along(distance);
        return sides(way, route.lanes, s).map((aside, i) => {
          const [x, z] = beside(way, s, aside);
          return [x, across(distance, i * 2) + OVER_GROUND_M, z];
        });
      },
    },
  };
}
