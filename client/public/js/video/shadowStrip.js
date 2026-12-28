/**
 * The road under the Video view's riders (#174): a strip that only catches their shadows (video/overlay.js), so they
 * fall on the recorded road. Built along the route around the shown frame's road, on the drawn asphalt's height.
 */
import { roadFrame } from "../world/roads.js";
import { riddenSurface } from "../view3d/world.js";

/** A little over the asphalt, so the strip never sinks under it. */
const OVER_ROAD_M = 0.03;

/**
 * Two points across the road every `step` metres from `behind` before `centre` to `ahead` after it (on a loop, over
 * its seam; else within the route), and the triangles between them.
 * @returns {{positions: Float32Array, indices: Uint32Array}}
 */
export function roadStrip(route, centre, { behind = 20, ahead = 120, step = 2, halfWidth }) {
  const lift = riddenSurface(route).lift + OVER_ROAD_M;
  const rows = Math.round((behind + ahead) / step) + 1;
  const positions = new Float32Array(rows * 2 * 3);
  for (let i = 0; i < rows; i++) {
    const at = centre - behind + i * step;
    const d = route.loop === false ? Math.min(route.length, Math.max(0, at)) : route.wrap(at);
    const { center, right } = roadFrame(route, d);
    for (const [k, side] of [-1, 1].entries()) {
      const o = (i * 2 + k) * 3;
      positions[o] = center[0] + right[0] * halfWidth * side;
      positions[o + 1] = center[1] + lift;
      positions[o + 2] = center[2] + right[2] * halfWidth * side;
    }
  }
  const indices = new Uint32Array((rows - 1) * 6);
  for (let i = 0; i < rows - 1; i++) {
    const [a, b, c, d] = [2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 3];
    indices.set([a, c, b, b, c, d], i * 6);
  }
  return { positions, indices };
}
