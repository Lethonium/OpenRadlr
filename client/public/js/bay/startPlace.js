/**
 * The places a walk can start from, each beside bicycles to take. yaw: where one looks, 0 = north, turning left.
 * at: null is the jetty in the bay, where a walk starts otherwise.
 * @type {readonly {id: string, at: {x: number, z: number, yaw: number} | null}[]}
 */
export const WALK_STARTS = Object.freeze([
  { id: "bay", at: null },
  { id: "port", at: { x: -1622.5, z: 773.5, yaw: 3.44 } },
  { id: "village", at: { x: -1390, z: 411, yaw: 1.5 } },
  { id: "forest", at: { x: -226, z: 1443, yaw: 0.3 } },
  { id: "harbour", at: { x: 1482.6, z: 1129, yaw: 0.1 } },
]);

/** Where the walk from one of them begins; null: at the jetty. */
export const walkStart = (id) => WALK_STARTS.find((start) => start.id === id)?.at ?? null;

/**
 * Takes a walker to one of them; the land there is built first. The bay is also the way out for somebody who is stuck,
 * so its kayak goes back to the jetty.
 * @param {(share: number) => void} [onShare] how much of the land is there, 0 ... 1
 */
export async function travel(world, id, onShare) {
  const at = walkStart(id);
  await world.goTo(at ?? world.def.spawn, onShare);
  if (!at) world.backToJetty();
}

/** The remembered one's id, or the first one's when nothing (or a place that no longer exists) was remembered. */
export const walkStartId = (saved) => WALK_STARTS.find(({ id }) => id === saved)?.id ?? WALK_STARTS[0].id;

/** The islands' grid reaches this far (m) to every side of the bay: GRID in bay/src/island/grid.js. Not imported, because the app must start without bay/ (sw.js). */
const REACH_M = 3200;

/**
 * Where a walk starts when the address names a place on the island, `?at=x,z` in the world's metres. For looking at one part of it.
 * @param {string} search the address's query
 * @returns {{x: number, z: number} | null}
 */
export function startPlace(search) {
  const parts = (new URLSearchParams(search).get("at") ?? "").split(",");
  const [x, z] = parts.map((part) => (part.trim() ? Number(part) : NaN));
  const inside = parts.length === 2 && Math.abs(x) < REACH_M && Math.abs(z) < REACH_M;
  return inside ? { x, z } : null;
}
