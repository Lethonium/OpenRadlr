/** Shared by the riding line and the asphalt between two roads at a junction.
 * Points use the route file's [east, north, elevation] coordinates. */
const CORNER_RADIUS = 15;
export const CORNER_MAX_TANGENT = 40;
export const ARC_SEGMENTS = 16;

/** How much of each road the rounded turn replaces, bounded on short roads. */
export function turnTangent(before, joint, after, incoming, outgoing) {
  const turn = Math.atan2(after[1] - joint[1], after[0] - joint[0]) - Math.atan2(joint[1] - before[1], joint[0] - before[0]);
  const angle = Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
  return angle < 0.07 ? 0 : Math.min(CORNER_MAX_TANGENT, CORNER_RADIUS * Math.tan(angle / 2), incoming / 3, outgoing / 3);
}

/** Quadratic through the two tangent points, bending towards the junction. */
export function turnPoint(back, joint, ahead, t) {
  return [0, 1, 2].map((c) => (1 - t) ** 2 * back[c] + 2 * (1 - t) * t * joint[c] + t * t * ahead[c]);
}
