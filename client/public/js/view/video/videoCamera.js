/**
 * Where the 3D view's camera stands in video mode (ADR 0030): on the route at
 * my distance, where the filming camera was, so riders drawn with it land on
 * the filmed road. Pure.
 */
import { add, normalize, scale } from "../../view3d/math.js";
import { roadFrame } from "../../view3d/world.js";

const RAD = Math.PI / 180;

/**
 * The share of the picture that shows when it covers a canvas of another
 * shape: `x` and `y` are 1 on the axis that fits and below 1 on the cut one.
 */
export function coverCrop(pictureAspect, canvasAspect) {
  return canvasAspect >= pictureAspect ? { x: 1, y: pictureAspect / canvasAspect } : { x: canvasAspect / pictureAspect, y: 1 };
}

/**
 * @param {object} route RouteGeometry
 * @param {number} distance my route distance in metres
 * @param {{height: number, fov_y: number, pitch: number, yaw: number, lateral: number}} camera the manifest's camera
 * @param {number} canvasAspect width / height of the canvas
 * @param {number} pictureAspect width / height of the footage
 * @returns {{eye: number[], target: number[], fovY: number}} `fovY` in radians, for the canvas
 */
export function videoCameraPose(route, distance, camera, canvasAspect, pictureAspect) {
  const frame = roadFrame(route, distance);
  const eye = add(add(frame.center, scale(frame.right, camera.lateral)), [0, camera.height, 0]);
  // The camera rides with the vehicle: it looks along the road, turned by its mounting offsets.
  const heading = Math.atan2(frame.forward[0], -frame.forward[2]) + camera.yaw * RAD;
  const slope = Math.asin(Math.max(-1, Math.min(1, frame.forward[1]))) + camera.pitch * RAD;
  const look = normalize([Math.sin(heading) * Math.cos(slope), Math.sin(slope), -Math.cos(heading) * Math.cos(slope)]);
  const crop = coverCrop(pictureAspect, canvasAspect);
  const fovY = 2 * Math.atan(Math.tan((camera.fov_y * RAD) / 2) * crop.y);
  return { eye, target: add(eye, look), fovY };
}
