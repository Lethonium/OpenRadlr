/**
 * Road marks the 2D views share: where a lane runs, and the lemons and the draft band drawn on the map. The views
 * bring their own camera (`toScreen` and `scale`).
 */
import { LANE_WIDTH } from "../world/roads.js";

/** Offset of a lane centre from the road's centre line; lane 0 is the leftmost. */
export function laneOffset(lane, lanes) {
  return (lane - (lanes - 1) / 2) * LANE_WIDTH;
}

/** World point (x, y) of a lane at `distance`. */
export function roadPointAt(route, distance, lane) {
  const point = route.positionAt(distance);
  if (lane === null || lane === undefined) return point;
  // The road's direction at this point; the normal is the right-hand side of travel.
  const before = route.positionAt(distance - 2);
  const after = route.positionAt(distance + 2);
  const dx = after.x - before.x;
  const dy = after.y - before.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-9) return point;
  const offset = laneOffset(lane, route.lanes);
  return { x: point.x + (dy / length) * offset, y: point.y - (dx / length) * offset };
}

function strokePath(ctx, camera, points, { color, width, dash = null }) {
  if (!points?.length) return;
  ctx.beginPath();
  points.forEach((point, index) => {
    const screen = camera.toScreen(point);
    if (index === 0) ctx.moveTo(screen.x, screen.y);
    else ctx.lineTo(screen.x, screen.y);
  });
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  if (dash) ctx.setLineDash(dash);
  ctx.stroke();
  if (dash) ctx.setLineDash([]);
}

/** Golden lemons along the road, under the riders, collected ones gone. */
export function drawLemons(ctx, { route, lemons, camera, width, height }) {
  for (const lemon of lemons) {
    if (lemon.collected) continue;
    const screen = camera.toScreen(roadPointAt(route, lemon.distance, lemon.lane));
    if (screen.x < -10 || screen.x > width + 10 || screen.y < -10 || screen.y > height + 10) continue;
    ctx.fillStyle = "#ffcc14";
    ctx.beginPath();
    ctx.ellipse(screen.x, screen.y, 7, 5, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

/** The draft gap, as a soft band from me to the rider ahead (as the lane strip drew it). */
export function drawDraft(ctx, { route, me, draft, camera, colors }) {
  if (!me || !draft || !(draft.gap > 0)) return;
  const steps = Math.max(2, Math.ceil(draft.gap / 2));
  const points = [];
  for (let i = 0; i <= steps; i += 1) points.push(roadPointAt(route, me.distance + (draft.gap * i) / steps, me.lane));
  ctx.globalAlpha = 0.18;
  strokePath(ctx, camera, points, { color: colors.me, width: LANE_WIDTH * 0.8 * camera.scale });
  ctx.globalAlpha = 1;
}
