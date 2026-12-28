/**
 * Stills for a cinematic test (filmRun.js, `film: "stills"`): fixed cameras aimed at named places of the world, so a
 * test can look at the village, the cathedral, the castle or a farm wherever they are, not only from the road.
 *
 * A shot is `{name, at, angle, distance, height, look, offset}`:
 * - `at` the place looked at: `"settlement:<id or kind>"`, `"landmark:<id or kind>"`, `"farm:<index>"`,
 *   `"route:<metres>"` (the road there) or `[x, z]`;
 * - the eye stands `distance` metres from it (default 60) toward `angle` degrees (0: +z, 90: +x; on the road, from
 *   the road's direction: 0 is behind, 90 to the right), `height` metres above the ground (default 20), and looks
 *   at the place `look` metres above its ground (default 4), moved by `offset` `[dx, dz]` metres first (on the
 *   road, also `aside` metres to its right);
 * - `ground: {kind, radius}` lays the detailed ground round the target (groundPatches.js).
 */
import { roadFrame } from "../world/roads.js";

/** The place `at` names: `{x, z, heading}` (`heading` radians of the road there, else 0). */
export function placeOf(at, { plan, route }) {
  if (Array.isArray(at)) return { x: at[0], z: at[1], heading: 0 };
  const [kind, key = ""] = String(at).split(":");
  const match = (each) => each.id === key || each.kind === key;
  if (kind === "settlement") {
    const settlement = plan.settlements.find(match);
    if (settlement) return { x: settlement.center[0], z: settlement.center[1], heading: 0 };
  }
  if (kind === "landmark") {
    const landmark = plan.landmarks.find(match);
    if (landmark) return { x: landmark.x, z: landmark.z, heading: 0 };
  }
  if (kind === "farm") {
    const farm = plan.farms[Number(key)];
    if (farm) return { x: farm.x, z: farm.z, heading: 0 };
  }
  if (kind === "route") {
    const { center, forward, right } = roadFrame(route, Number(key));
    return { x: center[0], z: center[2], heading: Math.atan2(forward[0], forward[2]), road: { center, right } };
  }
  throw new Error(`no place "${at}" on this map`); // i18n-ok
}

/** The camera `{eye, target}` of `shot` over ground `heightAt(x, z)`, and the `place` it looks at (target moved). */
export function shotCamera(shot, world, heightAt) {
  const place = placeOf(shot.at, world);
  const { angle = 0, distance = 60, height = 20, look = 4, offset = [0, 0], aside = 0 } = shot;
  const right = place.road?.right ?? [0, 0, 0];
  const tx = place.x + offset[0] + right[0] * aside;
  const tz = place.z + offset[1] + right[2] * aside;
  // On the road, 0° is behind the rider (the camera looks along the road).
  const a = place.heading + (angle * Math.PI) / 180 + (String(shot.at).startsWith("route:") ? Math.PI : 0);
  const ex = tx + Math.sin(a) * distance;
  const ez = tz + Math.cos(a) * distance;
  return { eye: [ex, heightAt(ex, ez) + height, ez], target: [tx, heightAt(tx, tz) + look, tz], place: { ...place, x: tx, z: tz } };
}
