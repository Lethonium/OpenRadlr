/** The start menu's map for the bay's island: a picture of its real ground with the route on it. */
import { prepareCanvas, traceRoute } from "./canvas.js";
import { MAP_COLORS, mapFrame } from "./mapPreview.js";
import { drawFerry } from "./ferryView.js";

/** The picture's edge in bay metres; the bay's middle is its middle. */
export const PICTURE_M = 1180;
/** The picture for a route: its middle and its edge in metres. */
const BAY = Object.freeze({ src: "bay/map.jpg", x: 0, z: 0, size: PICTURE_M });
const BAY_ISLAND = Object.freeze({ src: "bay/bay-island.jpg", x: 0, z: 36, size: 2960 });
const ISLAND = Object.freeze({ src: "bay/island.jpg", x: -1900, z: -310, size: 3840 });
const CROSSING = Object.freeze({ src: "bay/crossing.jpg", x: -560, z: 280, size: 2700 });
const FOREST = Object.freeze({ src: "bay/forest.jpg", x: -45, z: 1920, size: 1760 });
const HOPPING = Object.freeze({ src: "bay/hopping.jpg", x: 330, z: 620, size: 4700 });
const BEACH = Object.freeze({ src: "bay/beach.jpg", x: 1840, z: 520, size: 2160 });
/** All four islands, further out than `HOPPING`. */
const TOUR = Object.freeze({ src: "bay/tour.jpg", x: 48, z: 475, size: 5600 });
const PICTURES = { bay: BAY, "over-the-bridge": CROSSING, "forest-round": FOREST, "beach-round": BEACH, "island-hopping": HOPPING, "grand-tour": TOUR };
/** The walk's maps, one for each island and at the end the one of all of them; the first that shows the land around the walker is taken. */
export const WALK_PICTURES = Object.freeze([BAY_ISLAND, FOREST, BEACH, ISLAND, HOPPING]);
export const pictureOf = (routeId) => PICTURES[routeId] ?? ISLAND;
const STEP_M = 8;
const MARGIN_PX = 20;

/** The route as world [x, z] points, once around. */
function loopPoints(route) {
  const points = [];
  for (let d = 0; d < route.length; d += STEP_M) {
    const { x, y } = route.positionAt(d);
    points.push([x, -y]);
  }
  return points;
}

/**
 * Where the picture goes: the whole route in view, and the picture out to both sides where there is room for it.
 * @param {[number, number][]} points the route
 * @param {{x: number, z: number, size: number}} picture what the picture shows (pictureOf)
 * @returns {{ x: number, y: number, size: number, toScreen: (x: number, z: number) => [number, number] }} canvas pixels
 */
export function pictureFrame(points, width, height, picture = BAY) {
  const [left, top] = [picture.x - picture.size / 2, picture.z - picture.size / 2];
  const fit = mapFrame(points, width, height, MARGIN_PX).scale;
  const [minX, maxX, minZ, maxZ] = [0, 1].flatMap((axis) => [Math.min(...points.map((p) => p[axis])), Math.max(...points.map((p) => p[axis]))]);
  const tall = (height - 2 * MARGIN_PX) / Math.max(1, maxZ - minZ);
  const scale = Math.max(fit, Math.min(width / picture.size, tall));
  const size = picture.size * scale;
  // The route in the middle, but no gap beside a picture that could fill it.
  const place = (middle, edge, room) => {
    const at = room / 2 - (middle - edge) * scale;
    return size >= room ? Math.min(0, Math.max(room - size, at)) : at;
  };
  const x = place((minX + maxX) / 2, left, width);
  const y = place((minZ + maxZ) / 2, top, height);
  return { x, y, size, toScreen: (px, pz) => [x + (px - left) * scale, y + (pz - top) * scale] };
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ route: object, picture: HTMLImageElement | null, ferry?: object | null }} options picture: null until it is loaded; ferry: from ferryMarks.js
 */
export function drawBayPreview(canvas, { route, picture, ferry = null }) {
  const { ctx, width, height } = prepareCanvas(canvas);
  const points = loopPoints(route);
  const { x, y, size, toScreen } = pictureFrame(points, width, height, pictureOf(route.id));
  ctx.fillStyle = "#1d5a86";
  ctx.fillRect(0, 0, width, height);
  if (picture) ctx.drawImage(picture, x, y, size, size);
  const project = ({ x: px, y: py }) => {
    const [sx, sy] = toScreen(px, -py);
    return { x: sx, y: sy };
  };
  if (ferry) drawFerry(ctx, ferry, project);
  traceRoute(ctx, route, project);
  ctx.lineJoin = "round";
  for (const [colour, wide] of [["rgba(15, 18, 22, 0.65)", 7], [MAP_COLORS.accent, 4]]) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = wide;
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.arc(...toScreen(...points[0]), 6, 0, Math.PI * 2);
  ctx.fillStyle = MAP_COLORS.start;
  ctx.fill();
  ctx.strokeStyle = "#0f1216";
  ctx.lineWidth = 2;
  ctx.stroke();
}
