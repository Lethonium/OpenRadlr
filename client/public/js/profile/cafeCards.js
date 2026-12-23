/** Café stamp cards (#93). A full card owns its reward, so there is no second unlock flag to keep in sync. */
export const CAFE_STAMPS_KEY = "openradlr.cafeStamps";
export const STAMPS_PER_CARD = 5;
export const CAFE_MIN_M = 10_000;
const MAX_STEP_M = 60;
const DAY_MS = 86_400_000;
const rewards = new Map([
  ["valley-cafe", "cafe.valleyCap"],
  ["forge-hut", "cafe.forgePatch"],
  ["hill-cafe", "cafe.hillBottle"],
  ["beach-cafe", "cafe.beachCap"],
]);

/**
 * Only a short move through the same node on two connected roads counts.
 * Offsets run in riding direction even on reversed roads. Use the ride
 * distance at the node, before the first few metres on the next road.
 */
export function crossedCafe(network, before, after, rideDistanceM) {
  if (!network || !before || !after || (before.edge === after.edge && before.dir === after.dir)) return null;
  const incoming = network.edges.get(before.edge);
  const outgoing = network.edges.get(after.edge);
  if (!incoming || !outgoing) return null;
  const end = before.dir === 1 ? incoming.edge.to : incoming.edge.from;
  const start = after.dir === 1 ? outgoing.edge.from : outgoing.edge.to;
  const cafe = network.nodes.get(end);
  if (start !== end || cafe?.kind !== "cafe") return null;

  const step = after.odometer - before.odometer;
  if (!(step > 0 && step <= MAX_STEP_M)) return null;
  // Route walks round edge lengths to metres and cut corners slightly.
  // Off route the server uses the full geometry. Allow for both, but
  // reject moves that don't match the distance actually ridden.
  const left = incoming.length - before.offset;
  if (!(left >= -0.5 && after.offset >= 0 && Math.abs(left + after.offset - step) <= 2)) return null;
  return rideDistanceM - after.offset >= CAFE_MIN_M ? cafe : null;
}

/** Keep at most five distinct UTC days per café, like the daily reset for golden lemons. */
function validStamps(saved) {
  const entries = Object.entries(saved ?? {}).filter(([, days]) => Array.isArray(days));
  return Object.fromEntries(entries.map(([id, days]) => [id, [...new Set(days.filter(Number.isSafeInteger))].slice(0, STAMPS_PER_CARD)]));
}

export function loadCafeStamps(storage) {
  try {
    return validStamps(JSON.parse(storage.getItem(CAFE_STAMPS_KEY) ?? "{}"));
  } catch {
    return {};
  }
}

/** Both devices' stamps, café by café. A day both have counts once, and a full card stays as it is. */
export function mergeCafeStamps(mine, theirs) {
  const merged = { ...mine };
  for (const [id, days] of Object.entries(validStamps(theirs))) {
    const own = Object.hasOwn(mine, id) ? mine[id] : [];
    const added = days.filter((day) => !own.includes(day)).slice(0, STAMPS_PER_CARD - own.length);
    if (added.length) merged[id] = [...own, ...added].sort((a, b) => a - b);
  }
  return merged;
}

export function stampCafe(stamps, id, nowMs) {
  const days = Object.hasOwn(stamps, id) ? stamps[id] : [];
  const day = Math.floor(nowMs / DAY_MS);
  if (days.length >= STAMPS_PER_CARD || days.includes(day)) return null;
  return { ...stamps, [id]: [...days, day] };
}

export function cafeCard(stamps, id) {
  const count = Object.hasOwn(stamps, id) ? stamps[id].length : 0;
  return { count, reward: rewards.get(id) ?? "cafe.patch", unlocked: count === STAMPS_PER_CARD };
}
