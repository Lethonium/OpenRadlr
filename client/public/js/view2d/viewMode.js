/** The ride's view choice: the 3D world, or one of the two 2D views drawn from it. Pure. */

/** Every view, in the order the view key cycles through them. */
export const VIEW_MODES = Object.freeze(["3d", "map", "side"]);

/** A stored choice as a view: the old "2d" is the map; the Video view (#174, not in the toggle's cycle); anything unknown is 3D. */
export function viewModeOf(saved) {
  if (saved === "2d") return "map";
  if (saved === "video") return "video";
  return VIEW_MODES.includes(saved) ? saved : "3d";
}

/** The view after `mode` among the ones this ride offers (the map always); `mode` itself when it is the only one. */
export function nextViewMode(mode, { has3d, hasSide }) {
  const offered = VIEW_MODES.filter((candidate) => candidate === "map" || (candidate === "3d" && has3d) || (candidate === "side" && hasSide));
  const at = offered.indexOf(mode);
  return offered[(at + 1) % offered.length];
}

/**
 * The view a ride on the Bay Islands shows for `mode` (or a stored choice): the Video on a route with a recording,
 * otherwise 3D. Our map and side view know nothing of the islands' ground.
 */
export function islandViewOf(mode, { hasVideo }) {
  return hasVideo && mode === "video" ? "video" : "3d";
}
