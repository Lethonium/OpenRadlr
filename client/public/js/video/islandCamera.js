/**
 * The camera of a recording on the Bay Islands: where the ride's chase camera (bay/bayView.js, bay/src/player.js) comes to
 * rest behind a rider, without its easing, so that a place on the path always gives the same picture.
 */

/** Metres behind the rider, over the wheels, to their right; how far down it looks (radians). */
const CHASE = Object.freeze({ behind: 5.4, up: 1.45, right: 0.35, pitch: -0.12 });
/** The vertical field of view (degrees), as at a rider's usual speed there. */
export const ISLAND_FOV = 65;
/** The camera turns with the path's direction over this many metres before and after the rider. */
const TURN_M = 7;
/** The least height over the ground where it is (m). */
const OVER_GROUND_M = 0.6;
/** How far ahead of the eye the target is (m). */
const LOOK_M = 12;

const mean = (list) => list.reduce((sum, v) => sum + v, 0) / list.length;
const WINDOW = Array.from({ length: 9 }, (_, i) => (i - 4) / 4);

/**
 * @param {import("../bay/ways.js").Way} way
 * @param {number} s metres along it
 * @param {{lane: number, groundAt: (x: number, z: number, near: number) => number}} options near: the way's own height there
 * @returns {{eye: number[], target: number[]}} x east, y up, z south
 */
export function islandCamera(way, s, { lane, groundAt }) {
  const near = WINDOW.map((k) => way.placeAt(way.wrap(s + k * TURN_M)));
  // The mean of the places, not the one place: the way is made of short straight pieces.
  const half = Math.floor(near.length / 2);
  const [from, to] = [near.slice(0, half + 1), near.slice(half)].map((part) => [mean(part.map((p) => p.x)), mean(part.map((p) => p.z))]);
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]) || 1;
  const [dx, dz] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length];
  const { x, z } = way.placeAt(s);
  const aside = way.aside(lane, s) + CHASE.right;
  const height = mean(WINDOW.map((k) => way.heightAt(way.wrap(s + k * 2))));
  const [cos, sin] = [Math.cos(CHASE.pitch), Math.sin(CHASE.pitch)];
  const look = [x - dz * aside, height + CHASE.up, z + dx * aside];
  const eye = [look[0] - dx * cos * CHASE.behind, look[1] - sin * CHASE.behind, look[2] - dz * cos * CHASE.behind];
  eye[1] = Math.max(eye[1], groundAt(eye[0], eye[2], way.heightAt(way.wrap(s - CHASE.behind))) + OVER_GROUND_M);
  return { eye, target: [eye[0] + dx * cos * LOOK_M, eye[1] + sin * LOOK_M, eye[2] + dz * cos * LOOK_M] };
}
