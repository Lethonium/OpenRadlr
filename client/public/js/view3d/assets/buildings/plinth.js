/**
 * The grey concrete plinth a village house stands on: the house's floor is level at its door's ground, and the
 * plinth fills down from there to below the lowest corner of its plot, so no house sinks into a slope or floats
 * over one. A plain box, painted, so it merges with the settlement's houses.
 */
import { box, colour } from "../geom.js";

const CONCRETE = colour("#8f8c86");
/** How far the plinth's top stands over the floor's level, metres: a hairline lip under the walls. */
const LIP = 0.05;

/**
 * A box under a `width` x `depth` footprint centred on the origin, from `height` below the floor to `LIP` above it.
 * @param {{width: number, depth: number, height: number}} size metres
 * @returns {import("../../../three.js").BufferGeometry}
 */
export function plinthGeometry({ width, depth, height }) {
  return box(width, height + LIP, depth, CONCRETE, 0, (LIP - height) / 2, 0);
}
