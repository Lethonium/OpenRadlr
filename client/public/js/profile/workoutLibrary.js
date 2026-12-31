/**
 * A rider's saved workouts (#207). Each id has its own change date, so saving
 * another workout on a second device cannot replace this device's library.
 * The account snapshot already carries rider settings, including this key.
 */
import { parseZwo, workoutFromBlocks } from "../ride/workout.js";
import { toZwo } from "../ride/workoutBuilder.js";

export const WORKOUTS_KEY = "openradlr.workouts";

function entries(text) {
  const library = new Map();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return library;
  }
  for (const entry of Array.isArray(data) ? data : []) {
    if (typeof entry?.id !== "string" || !entry.id || !Number.isFinite(entry.at)) continue;
    if (entry.xml !== null && typeof entry.xml !== "string") continue;
    library.set(entry.id, entry);
  }
  return library;
}

function read(entry) {
  try {
    return { ...parseZwo(entry.xml), id: entry.id };
  } catch {
    return null;
  }
}

export function loadWorkouts(storage) {
  const library = entries(storage.getItem(WORKOUTS_KEY));
  return [...library.values()].filter((entry) => entry.xml !== null).map(read).filter(Boolean);
}

/** Every stored entry keyed by id, tombstones included, for the account sync. */
export function workoutEntries(storage) {
  return entries(storage.getItem(WORKOUTS_KEY));
}

/** Writes one entry as given (no date comparison); true when it changed the local library. */
export function setWorkoutEntry(storage, entry) {
  if (typeof entry?.id !== "string" || !entry.id || !Number.isFinite(entry.at)) return false;
  if (entry.xml !== null && typeof entry.xml !== "string") return false;
  const library = entries(storage.getItem(WORKOUTS_KEY));
  const before = library.get(entry.id);
  if (before && before.at === entry.at && before.xml === entry.xml) return false;
  library.set(entry.id, { id: entry.id, at: entry.at, xml: entry.xml });
  write(storage, library);
  return true;
}

function write(storage, library) {
  const text = JSON.stringify([...library.values()]);
  storage.setItem(WORKOUTS_KEY, text);
  if (storage.getItem(WORKOUTS_KEY) !== text) throw new Error("Storage unavailable");
}

/** A deletion keeps just its id and date to prevent older snapshots bringing the workout back. */
export function saveWorkout(storage, id, draft, now) {
  const library = entries(storage.getItem(WORKOUTS_KEY));
  const xml = draft === null ? null : toZwo(workoutFromBlocks(draft));
  const at = Math.max(now, (library.get(id)?.at ?? 0) + 1);
  library.set(id, { id, at, xml });
  write(storage, library);
}

export function adoptWorkouts(storage, snapshots) {
  const library = entries(storage.getItem(WORKOUTS_KEY));
  let changed = false;
  for (const { snapshot } of snapshots) {
    for (const [id, entry] of entries(snapshot.settings?.[WORKOUTS_KEY])) {
      if (entry.at <= (library.get(id)?.at ?? 0)) continue;
      if (entry.xml !== null && !read(entry)) continue;
      library.set(id, { id, at: entry.at, xml: entry.xml });
      changed = true;
    }
  }
  if (changed) write(storage, library);
  return changed;
}
