/**
 * The ground under goal boards along a route (#174): the Video view draws goal boards (they are not in the
 * recording) but has no world to stand them on, so the recorder samples the ground where goalBoardSpot puts a board,
 * every few metres, into the track.
 */
import { goalBoardSpot } from "../view3d/boards.js";

/** Metres between two samples. */
export const GOAL_GROUND_STEP_M = 5;

/** The heights (m, to the cm) of the ground under a goal board every `GOAL_GROUND_STEP_M` from the route's start. */
export function sampleGoalGround(route, height) {
  return Array.from({ length: Math.ceil(route.length / GOAL_GROUND_STEP_M) }, (_, i) => Math.round(goalBoardSpot(route, i * GOAL_GROUND_STEP_M, height).position[1] * 100) / 100);
}

/** The ground under a goal board at `distance` m, between the samples (wrapping on a loop, held at a finish). */
export function goalGroundAt(samples, distance, { length, loop = true }) {
  const d = loop ? ((distance % length) + length) % length : Math.min(length, Math.max(0, distance));
  const at = d / GOAL_GROUND_STEP_M;
  const i = Math.floor(at);
  const a = samples[Math.min(i, samples.length - 1)];
  const b = samples[i + 1 < samples.length ? i + 1 : loop ? 0 : samples.length - 1];
  return a + (b - a) * (at - i);
}
