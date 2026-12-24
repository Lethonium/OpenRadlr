/** The start menu's map for the bay: a picture of its real ground (bay/map.jpg, made by js/bay/bayMap.js) with the route on it. */
import { prepareCanvas } from "./canvas.js";
import { MAP_COLORS, mapFrame } from "./mapPreview.js";

/** The picture's edge in bay metres; the bay's middle is its middle. */
export const PICTURE_M = 1180;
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
 * @returns {{ x: number, y: number, size: number, toScreen: (x: number, z: number) => [number, number] }} canvas pixels
 */
export function pictureFrame(points, width, height) {
  const fit = mapFrame(points, width, height, MARGIN_PX).scale;
  const [minX, maxX, minZ, maxZ] = [0, 1].flatMap((axis) => [Math.min(...points.map((p) => p[axis])), Math.max(...points.map((p) => p[axis]))]);
  const tall = (height - 2 * MARGIN_PX) / Math.max(1, maxZ - minZ);
  const scale = Math.max(fit, Math.min(width / PICTURE_M, tall));
  const size = PICTURE_M * scale;
  // The route in the middle, but no gap beside a picture that could fill it.
  const place = (middle, room) => {
    const at = room / 2 - (middle + PICTURE_M / 2) * scale;
    return size >= room ? Math.min(0, Math.max(room - size, at)) : at;
  };
  const x = place((minX + maxX) / 2, width);
  const y = place((minZ + maxZ) / 2, height);
  return { x, y, size, toScreen: (px, pz) => [x + (px + PICTURE_M / 2) * scale, y + (pz + PICTURE_M / 2) * scale] };
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {{ route: object, picture: HTMLImageElement | null }} options picture: null until it is loaded
 */
export function drawBayPreview(canvas, { route, picture }) {
  const { ctx, width, height } = prepareCanvas(canvas);
  const points = loopPoints(route);
  const { x, y, size, toScreen } = pictureFrame(points, width, height);
  ctx.fillStyle = "#1d5a86";
  ctx.fillRect(0, 0, width, height);
  if (picture) ctx.drawImage(picture, x, y, size, size);
  ctx.beginPath();
  points.forEach(([px, pz], i) => (i === 0 ? ctx.moveTo(...toScreen(px, pz)) : ctx.lineTo(...toScreen(px, pz))));
  ctx.closePath();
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
