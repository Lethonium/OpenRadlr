/**
 * Syncing a rider's custom workouts with the account's library (ADR 0060): an entry's
 * change date decides which copy wins, a tie keeps the server's copy, and `xml: null`
 * is a tombstone that stops older devices bringing a deleted workout back.
 *
 * Pure over the injected rider storage and account client. Never throws for one bad
 * entry: it finishes the rest and throws the first failure with `changed` attached.
 */

import { parseZwo } from "../ride/workout.js";
import { setWorkoutEntry, workoutEntries } from "./workoutLibrary.js";

const encoder = new TextEncoder();

async function sha256Hex(text) {
  const digest = await globalThis.crypto.subtle.digest("SHA-256", encoder.encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

function valid(entry) {
  if (typeof entry?.id !== "string" || !entry.id || !Number.isFinite(entry.at)) return false;
  if (entry.xml === null) return true;
  if (typeof entry.xml !== "string") return false;
  try {
    parseZwo(entry.xml);
    return true;
  } catch {
    return false;
  }
}

/**
 * @param {{storage: Storage, account: import("../net/account.js").AccountClient, digest?: (xml: string) => Promise<string>}} options
 * @returns {Promise<boolean>} whether the local library changed
 */
export async function syncWorkouts({ storage, account, digest = sha256Hex }) {
  let changed = false;
  let failure = null;
  const fatal = (error) => error?.code === "offline" || error?.status === 401;
  const fail = (error) => {
    failure ??= error;
    if (fatal(error)) {
      error.changed = changed;
      throw error;
    }
  };
  const write = (entry) => {
    try {
      if (setWorkoutEntry(storage, entry)) changed = true;
    } catch (error) {
      fail(error);
    }
  };

  let listed;
  try {
    listed = (await account.workouts()).entries;
  } catch (error) {
    error.changed = changed;
    throw error;
  }
  const remote = new Map((Array.isArray(listed) ? listed : []).map((entry) => [String(entry.id), entry]));
  const local = workoutEntries(storage);

  const pull = async (id) => {
    try {
      const entry = await account.workout(id);
      if (valid({ id, at: entry?.at, xml: entry?.xml })) write({ id, at: entry.at, xml: entry.xml });
    } catch (error) {
      fail(error);
    }
  };
  const push = async (id, entry) => {
    try {
      const stored = await account.putWorkout(id, { at: entry.at, xml: entry.xml });
      if (valid({ id, at: stored?.at, xml: stored?.xml })) write({ id, at: stored.at, xml: stored.xml });
    } catch (error) {
      fail(error);
    }
  };

  for (const id of new Set([...local.keys(), ...remote.keys()])) {
    const here = local.get(id);
    const there = remote.get(id);
    if (!there) {
      await push(id, here);
      continue;
    }
    const gone = there.deleted === true || there.hash === null;
    if (!here) {
      if (gone) write({ id, at: there.at, xml: null });
      else await pull(id);
      continue;
    }
    if (here.at > there.at) {
      await push(id, here);
      continue;
    }
    if (there.at > here.at) {
      if (gone) write({ id, at: there.at, xml: null });
      else await pull(id);
      continue;
    }
    // The same date: the server keeps its copy, so this device takes it too.
    if (gone) {
      if (here.xml !== null) write({ id, at: there.at, xml: null });
      continue;
    }
    if (here.xml === null) {
      await pull(id);
      continue;
    }
    try {
      if ((await digest(here.xml)) !== there.hash) await pull(id);
    } catch (error) {
      fail(error);
    }
  }
  if (failure) {
    failure.changed = changed;
    throw failure;
  }
  return changed;
}
