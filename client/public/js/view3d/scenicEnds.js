/** Visual-only bends beyond a point-to-point ride. The course and timing stay on the original route. */
import { RouteGeometry } from "../route/geometry.js";
import { RoadIndex, roadFrame, roadHalfWidth, VERGE } from "../world/roads.js";

export function scenicEnds(route) {
  if (route.loop) return [];
  const index = new RoadIndex(route);
  const clearance = 2 * (roadHalfWidth(route.lanes) + VERGE) + 2;
  const ends = [];
  for (const sign of [-1, 1]) {
    const end = sign < 0 ? 0 : route.length;
    const { center, right, forward } = roadFrame(route, end);
    const slope = forward[1] / Math.max(0.01, Math.hypot(forward[0], forward[2]));
    // Follow the tangent before curving away. Try both sides near a hairpin.
    let best = [];
    for (const turn of [1, -1]) {
      const points = [[center[0], -center[2], center[1]]];
      for (let d = 4; d <= 144; d += 4) {
        const angle = turn * Math.min(1.7, Math.max(0, d - 18) / 58);
        const along = sign * 4 * Math.cos(angle);
        const across = 4 * Math.sin(angle);
        const [px, py, h] = points.at(-1);
        // Undo the quarter turn from forward to right and flip world Z to route Y.
        const x = px + along * right[2] + across * right[0];
        const y = py + along * right[0] - across * right[2];
        const near = index.nearest(x, -y, 1, (s) => Math.abs(s.distance - end) > 20);
        if (near?.distance < clearance) break;
        points.push([x, y, h + sign * slope * 4 * Math.max(0, 1 - (d - 4) / 60)]);
      }
      if (points.length > best.length) best = points;
    }
    if (best.length > 1) ends.push(new RouteGeometry({ id: route.id + (sign < 0 ? "-start" : "-finish"), name: route.name, seed: route.seed, lanes: route.lanes, loop: false, points: best }));
  }
  return ends;
}
