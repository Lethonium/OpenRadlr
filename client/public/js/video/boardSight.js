/**
 * Which roadside boards a recorded frame's camera sees (#174): the overlay draws a board's poster only on frames whose
 * camera sees it past the ground and the houses, so a poster never floats over the hill that hides its board.
 */
import { POSTER } from "../view3d/assets/props/billboard.js";
import { labelInSight } from "../view3d/labelSight.js";

/** Boards looked at from this far behind to this far ahead of the camera's road (m). */
export const BOARD_REACH = Object.freeze({ behind: 30, ahead: 300 });

/** The poster's middle and top corners, from the board's base `position` turned by `yaw`. */
function posterPoints({ position: [x, y, z], yaw }) {
  const half = POSTER.width / 2;
  const right = [Math.cos(yaw), -Math.sin(yaw)];
  const top = y + POSTER.lift + POSTER.height;
  return [
    [x, y + POSTER.lift + POSTER.height / 2, z],
    [x - right[0] * half, top, z - right[1] * half],
    [x + right[0] * half, top, z + right[1] * half],
  ];
}

/**
 * The indices of `boards` near the road at `distance` m of which `eye` sees some of the poster. `sight` is the
 * view's `{height, boxes}` (view3d/labelSight.js).
 */
export function seenBoards(eye, distance, boards, route, sight) {
  const seen = [];
  boards.forEach((board, i) => {
    const gap = route.signedGap(distance, board.distance);
    if (gap < -BOARD_REACH.behind || gap > BOARD_REACH.ahead) return;
    if (posterPoints(board).some((point) => labelInSight(eye, point, sight))) seen.push(i);
  });
  return seen;
}
