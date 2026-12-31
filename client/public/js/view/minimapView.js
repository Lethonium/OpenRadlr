import { soloRiders, vehicleMarkers } from "../ride/vehicle.js";
import { prepareCanvas, riderColor } from "./canvas.js";
import { drawFerry } from "./ferryView.js";

/** Top-down map of the route with all riders. */

/**
 * Whether the mini map lies over the view. Until the rider switches it on or off (View > Mini map) it belongs to the
 * Broadcast layout on wide screens, which shows everything; over the map view it would say the same twice.
 * @param {{ choice: string | null, layout: string, mode: string, wide?: boolean, studio?: boolean }} ride
 */
export function showsMinimap({ choice, layout, mode, wide = false, studio = false }) {
  if (studio || mode === "map") return false;
  return choice === "on" || (choice !== "off" && wide && layout === "broadcast");
}

export function minimapTransform(bounds, width, height, padding = 12) {
  const spanX = Math.max(1, bounds.maxX - bounds.minX);
  const spanY = Math.max(1, bounds.maxY - bounds.minY);
  const scale = Math.min((width - 2 * padding) / spanX, (height - 2 * padding) / spanY);
  const offsetX = (width - spanX * scale) / 2;
  const offsetY = (height - spanY * scale) / 2;
  return ({ x, y }) => ({
    x: offsetX + (x - bounds.minX) * scale,
    // Screen y grows downwards; map north up.
    y: height - (offsetY + (y - bounds.minY) * scale),
  });
}

/** What the mini map shows: my route, and on the ferry its way across too (`crossing`, from ferryMarks.js). */
export function minimapBounds(route, crossing) {
  if (!crossing) return route.bounds;
  const { minX, maxX, minY, maxY } = route.bounds;
  const [xs, ys] = [0, 1].map((axis) => crossing.lines.flat().map((point) => point[axis]));
  return { minX: Math.min(minX, ...xs), maxX: Math.max(maxX, ...xs), minY: Math.min(minY, ...ys), maxY: Math.max(maxY, ...ys) };
}

/** Where a rider's dot is: on board with the boat, else on the route. */
export const minimapPlace = ({ distance, ferry }, route, crossing) => crossing?.boats[ferry?.boat] ?? route.positionAt(distance);

/**
 * Dots for the minimap, mine last: each solo rider, and one larger dot per
 * vehicle at its captain with the vehicle's label.
 * @returns {{rider: object, radius: number, label: string|null, mine: boolean}[]}
 */
export function minimapDots(riders, myId) {
  const solo = soloRiders(riders).map((rider) => ({ rider, radius: rider.id === myId ? 6 : 3.5, label: null, mine: rider.id === myId }));
  const vehicles = vehicleMarkers(riders, myId).map((m) => ({ rider: m.rider, radius: m.mine ? 8 : 6, label: m.label, mine: m.mine }));
  return [...solo, ...vehicles].sort((a, b) => a.mine - b.mine);
}

export function drawMinimap(canvas, view) {
  const { ctx, width, height } = prepareCanvas(canvas);
  paintMinimap(ctx, width, height, view);
}

/** The minimap on a prepared 2D context of `width` × `height` CSS pixels. */
export function paintMinimap(ctx, width, height, { route, riders, myId, colors, crossing = null }) {
  const project = minimapTransform(minimapBounds(route, crossing), width, height);

  ctx.beginPath();
  route.nodes.forEach((node, index) => {
    const p = project(node);
    if (index === 0) ctx.moveTo(p.x, p.y);
    else ctx.lineTo(p.x, p.y);
  });
  // Light on the dark glass, as the profile of the road ahead.
  ctx.strokeStyle = "rgba(255, 255, 255, 0.7)";
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  ctx.stroke();

  if (crossing) drawFerry(ctx, crossing, project);
  else {
    const start = project(route.positionAt(0));
    ctx.fillStyle = colors.text;
    ctx.fillRect(start.x - 1, start.y - 6, 2, 12);
  }

  for (const { rider, radius, label, mine } of minimapDots(riders, myId)) {
    const p = project(minimapPlace(rider, route, crossing));
    ctx.beginPath();
    ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
    ctx.fillStyle = riderColor(rider, myId, colors);
    ctx.fill();
    if (mine) {
      ctx.strokeStyle = colors.text;
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    if (label) {
      ctx.font = "10px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = colors.text;
      ctx.fillText(label, p.x, p.y - radius - 3);
    }
  }
}
