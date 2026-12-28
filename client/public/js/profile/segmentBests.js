/** Personal bests in seconds, scoped to the active rider. */
export const SEGMENT_BESTS_KEY = "openradlr.segmentBests";

/** Fold one device's results into another's. Older snapshots have no segment bests. */
export function mergeSegmentBests(bests, times) {
  if (!times || typeof times !== "object" || Array.isArray(times)) return false;
  let changed = false;
  for (const [id, seconds] of Object.entries(times)) {
    if (!/^.+:(climb|sprint):\d+(\.\d+)?:\d+(\.\d+)?$/.test(id) || !Number.isFinite(seconds) || seconds <= 0) continue;
    if (bests[id] <= seconds) continue;
    bests[id] = seconds;
    changed = true;
  }
  return changed;
}

export function loadSegmentBests(storage) {
  const bests = {};
  const text = storage.getItem(SEGMENT_BESTS_KEY);
  try {
    mergeSegmentBests(bests, JSON.parse(text));
  } catch {
    // A damaged entry can be replaced by the next best.
  }
  return bests;
}

/** Re-read at each finish so a sync during the ride counts. Null for a first, undefined for an unmeasured ride or storage failure. */
export function recordSegment(storage, id, seconds, { measured }) {
  if (!measured) return undefined;
  try {
    const bests = loadSegmentBests(storage);
    const previous = bests[id] ?? null;
    if (mergeSegmentBests(bests, { [id]: seconds })) storage.setItem(SEGMENT_BESTS_KEY, JSON.stringify(bests));
    return previous;
  } catch {
    return undefined;
  }
}
