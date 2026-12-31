/** The road under the riders in the Video view, by the world the recording shows. */
import { bikeOnRoad, roadHalfWidth } from "../world/roads.js";
import { riddenSurface } from "../view3d/world.js";

/** @typedef {{bikeAt: (distance: number, lane: number) => {position: number[], forward: number[], curvature?: number}, strip: object}} VideoRoad strip: how `roadStrip` (video/shadowStrip.js) lays the shadows' strip */

/** @returns {VideoRoad} */
export function mainRoad(route) {
  const surface = riddenSurface(route);
  return { bikeAt: (distance, lane) => bikeOnRoad(route, distance, lane, surface), strip: { halfWidth: roadHalfWidth(route.lanes) } };
}

/**
 * The road of a track: on the Bay Islands their own path with the ground the recorder measured (`track.ground`), whose
 * numbers load only then.
 * @returns {Promise<VideoRoad>}
 */
export async function roadOfTrack(track, route) {
  if (!track.ground) return mainRoad(route);
  const [{ islandRoad }, { wayOf }] = await Promise.all([import("./islandRoad.js"), import("../bay/ways.js")]);
  return islandRoad(wayOf(route.id), route, track.ground);
}
