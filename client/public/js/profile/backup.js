/**
 * Backing a rider up to their account and syncing their rides (ADR 0032, phase 2).
 *
 * A rider is linked once: the account service sends a challenge, the rider key
 * signs it, and the service remembers the key under a rider id, which is kept
 * in the rider's own storage. A run then sends the snapshot (profile, goals,
 * progress, settings, best laps; see localData.backupSnapshot) and syncs the rides
 * with every rider of the account, since an account is one person and each of
 * their devices links a rider of its own:
 *
 * - a ride deleted here is deleted at every rider of the account, which remembers
 *   it as deleted (and refuses it from then on);
 * - a ride the account remembers as deleted goes here too, even when it was the
 *   last one: deleted on another device;
 * - a ride the account holds and this device doesn't is fetched into the history;
 * - any other ride of this device is sent to this rider, also one the account
 *   lost without a delete.
 *
 * Before its own snapshot goes, a run takes in the other riders' snapshots
 * (profile, look, goals, progress; see profile/snapshotSync.js), so the one it
 * sends carries what they changed.
 *
 * Only a consenting rider backs up heart rate for rides and splits.
 *
 * Runs never overlap: one asked for while another runs is folded into a single
 * run after it. A run never throws; it says how far it got.
 */

import { linkMessage } from "./riderKey.js";

/** The rider's id at the account service (a rider key). */
export const ACCOUNT_RIDER_KEY = "openradlr.account.rider";
/** When the last complete backup finished, in ms (a rider key). */
export const BACKED_UP_KEY = "openradlr.account.backedUp";
/** The ids of the rides the account holds, as last seen (a rider key): the ride list marks them. */
export const BACKED_UP_RIDES_KEY = "openradlr.account.rides";
/** "1" while the rider consents to backing up their heart rate, as the account last said (a rider key). */
export const HEART_RATE_KEY = "openradlr.account.heartRate";
/** The ids of rides deleted here that the account may still hold (a rider key). */
export const DELETED_RIDES_KEY = "openradlr.account.deletedRides";

const codeOf = (error) => error?.code ?? "failed";

/** A ride as the account keeps it: the record without the heart rate of the ride and of its splits. */
export function withoutHeartRate(record) {
  const without = (item) => {
    const copy = { ...item };
    delete copy.avgHeartRate;
    return copy;
  };
  const ride = without(record);
  delete ride.hr;
  if (Array.isArray(ride.splits)) ride.splits = ride.splits.map(without);
  return ride;
}

export class Backup {
  #running = null;
  #again = false;
  #all = false;

  /**
   * @param {{
   *   account: import("../net/account.js").AccountClient,
   *   storage: Storage,
   *   sign: (message: string, publicKey?: string) => Promise<string | null>,
   *   history: {list: () => Promise<any[]>, save: (record: object) => Promise<unknown>, delete: (id: string) => Promise<boolean>},
   *   snapshot: () => Promise<object>,
   *   now?: () => number,
   *   onRides?: (result: {pulled: number, removed: number}) => void,
   *   adopt?: (remotes: {riderId: string, snapshot: object}[], riders: string[]) => Promise<boolean>,
   *   onSnapshots?: () => void,
   *   syncWorkouts?: () => Promise<boolean>,
   *   onWorkouts?: () => void,
   * }} deps `onRides` hears of a run that fetched rides into the history or deleted some there;
   * `adopt` takes in the other riders' snapshots (profile/snapshotSync.js) and says whether
   * anything here changed, which `onSnapshots` then hears of; `syncWorkouts` syncs the
   * account-level workout library (profile/workoutSync.js) and `onWorkouts` hears of changes.
   */
  constructor({
    account,
    storage,
    sign,
    history,
    snapshot,
    now = Date.now,
    onRides = () => {},
    adopt = async () => false,
    onSnapshots = () => {},
    syncWorkouts = async () => false,
    onWorkouts = () => {},
  }) {
    Object.assign(this, { account, storage, sign, history, snapshot, now, onRides, adopt, onSnapshots, syncWorkouts, onWorkouts });
  }

  /** The rider's id at the service, or null before linking. */
  riderId() {
    return this.storage.getItem(ACCOUNT_RIDER_KEY);
  }

  /** When the last full backup finished (ms), or null. */
  backedUpAt() {
    const value = Number(this.storage.getItem(BACKED_UP_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  }

  /** The ids of the rides the account held after the last run. */
  backedUpRides() {
    return this.#ids(BACKED_UP_RIDES_KEY);
  }

  /** The ids of rides deleted here whose delete at the account is still to go. */
  deletedRides() {
    return this.#ids(DELETED_RIDES_KEY);
  }

  /**
   * Remembers that rides `ids` were deleted here, so the next run deletes them at the account
   * instead of fetching them back. Does nothing for a rider that isn't linked.
   */
  forgetRides(ids) {
    if (!this.riderId()) return;
    this.#store(DELETED_RIDES_KEY, new Set([...this.deletedRides(), ...ids.map(String)]));
  }

  #ids(key) {
    try {
      const ids = JSON.parse(this.storage.getItem(key) ?? "[]");
      return new Set(Array.isArray(ids) ? ids.map(String) : []);
    } catch {
      return new Set();
    }
  }

  /** Whether rides go to the account with their heart rate. */
  heartRate() {
    return this.storage.getItem(HEART_RATE_KEY) === "1";
  }

  /** Mirrors the rider's consent as the account holds it. */
  setHeartRate(on) {
    if (on) this.storage.setItem(HEART_RATE_KEY, "1");
    else this.storage.removeItem(HEART_RATE_KEY);
  }

  #store(key, ids) {
    try {
      this.storage.setItem(key, JSON.stringify([...ids]));
    } catch {
      // Without storage the ride list shows no cloud marks and a delete is only local.
    }
  }

  /** Whether `me` (the signed-in account) holds this rider. */
  linkedTo(me) {
    const id = this.riderId();
    return Boolean(id && me?.riders?.some((rider) => rider.rider_id === id));
  }

  /** Links the rider key to the signed-in account; resolves with the rider's id. */
  async link({ name, publicKey }) {
    if (!publicKey) throw Object.assign(new Error("no_key"), { code: "no_key" });
    const challenge = await this.account.riderChallenge();
    const signature = await this.sign(linkMessage(challenge), publicKey);
    if (!signature) throw Object.assign(new Error("no_key"), { code: "no_key" });
    const riderId = await this.account.linkRider({ publicKey, challenge, signature, name });
    // Linked anew (to this account or moved to another): what was remembered of an account
    // is about that account, and the next run sees this one afresh.
    this.forget();
    this.storage.setItem(ACCOUNT_RIDER_KEY, riderId);
    return riderId;
  }

  /** Forgets the link on this device (signed out, or the account was deleted). */
  forget() {
    this.storage.removeItem(ACCOUNT_RIDER_KEY);
    this.storage.removeItem(BACKED_UP_KEY);
    this.storage.removeItem(BACKED_UP_RIDES_KEY);
    this.storage.removeItem(HEART_RATE_KEY);
    this.storage.removeItem(DELETED_RIDES_KEY);
  }

  /** @returns {Promise<{ok: boolean, rides: number, pulled: number, removed: number, reason?: string}>} */
  run({ all = false } = {}) {
    this.#all ||= all;
    if (this.#running) {
      this.#again = true;
      return this.#running;
    }
    this.#running = (async () => {
      let result;
      do {
        this.#again = false;
        result = await this.#once();
        if (result.pulled || result.removed) this.onRides(result);
      } while (this.#again);
      this.#running = null;
      return result;
    })();
    return this.#running;
  }

  async #once() {
    const riderId = this.riderId();
    const all = this.#all;
    this.#all = false;
    const counts = { rides: 0, pulled: 0, removed: 0 };
    if (!riderId) return { ok: false, ...counts, reason: "not_linked" };
    let failure = null;
    // Only offline and a lost session end a run; anything else is noted and the run goes on.
    const note = (error) => {
      if (codeOf(error) === "offline" || error?.status === 401) throw error;
      failure ??= codeOf(error);
    };
    try {
      // Signed out ends the run; any other failure listing the riders still sends the snapshot.
      const { riders, heartRate } = (await this.#riders(riderId).catch(note)) ?? {};
      // The others' snapshots come in first, so the one sent carries what they changed.
      if (riders) await this.#adoptSnapshots(riders.slice(1), note);
      // A snapshot the account refuses (too large, full) doesn't hold the rides back.
      await this.account.putSnapshot(riderId, await this.snapshot()).catch(note);
      // Workouts live in the account library, not the snapshot; one failed entry doesn't stop the rides.
      let workoutsChanged = false;
      try {
        workoutsChanged = await this.syncWorkouts();
      } catch (error) {
        workoutsChanged = Boolean(error?.changed);
        note(error);
      }
      if (workoutsChanged) this.onWorkouts();
      // Without the account's riders the rides can't be matched up: they wait for the next run.
      if (!riders) return { ok: false, ...counts, reason: failure };
      const { held, gone, complete } = await this.#listed(riders, note);
      const deleted = await this.#deleteAtAccount(riders, held, gone, note);
      const known = this.backedUpRides();
      const local = (await this.history.list()).filter((record) => record?.id !== undefined);
      const here = new Set(local.map((record) => String(record.id)));
      for (const record of local) {
        const id = String(record.id);
        // Opting in refreshes this rider's own uploads, without copying another rider's rides.
        const refresh = all && held.get(id)?.includes(riderId);
        if (deleted.has(id) || (!refresh && (held.has(id) || (!complete && known.has(id))))) continue;
        // Deleted on another device: it goes here too (a failed delete is tried again next run).
        if (gone.has(id)) {
          if (await this.history.delete(id)) counts.removed += 1;
          continue;
        }
        try {
          // Both the account and this device must still allow it when the upload starts.
          await this.account.putRide(riderId, id, heartRate && this.heartRate() && record.kind !== "workout" ? record : withoutHeartRate(record));
          held.set(id, [riderId]);
          counts.rides += 1;
        } catch (error) {
          // One ride the service refuses (too large, say) doesn't stop the others.
          note(error);
        }
      }
      for (const [id, holders] of held) {
        if (here.has(id) || deleted.has(id)) continue;
        try {
          const record = await this.account.ride(holders[0], id);
          // Deleted here while the ride was on its way: it stays deleted.
          if (!isRide(record, id) || this.deletedRides().has(id)) continue;
          if (await this.history.save(record)) counts.pulled += 1;
        } catch (error) {
          note(error);
        }
      }
      // A rider that couldn't be listed may still hold rides marked before: they keep their mark.
      const marked = complete ? held.keys() : new Set([...known, ...held.keys()].filter((id) => !gone.has(id) && !deleted.has(id)));
      this.#store(BACKED_UP_RIDES_KEY, marked);
    } catch (error) {
      return { ok: false, ...counts, reason: codeOf(error) };
    }
    if (failure) return { ok: false, ...counts, reason: failure };
    this.storage.setItem(BACKED_UP_KEY, String(this.now()));
    return { ok: true, ...counts };
  }

  /** The account's riders, this one first; signed out ends the run. */
  async #riders(riderId) {
    const me = await this.account.me();
    if (!me) throw Object.assign(new Error("signed_out"), { code: "signed_out", status: 401 });
    const riders = [riderId, ...(me.riders ?? []).map((rider) => rider.rider_id).filter((id) => id && id !== riderId)];
    const heartRate = me.riders?.find((rider) => rider.rider_id === riderId)?.heart_rate === true;
    return { riders, heartRate };
  }

  /** Takes in the snapshots of `riders` (the account's others); a rider without one is skipped. */
  async #adoptSnapshots(riders, note) {
    const remotes = [];
    for (const rider of riders) {
      try {
        const snapshot = await this.account.snapshot(rider);
        if (snapshot) remotes.push({ riderId: rider, snapshot });
      } catch (error) {
        note(error);
      }
    }
    let changed;
    try {
      changed = await this.adopt(remotes, riders);
    } catch (error) {
      // Storage that refuses part of it: what was written is still read in.
      changed = Boolean(error?.changed);
      note(error);
    }
    if (changed) this.onSnapshots();
  }

  /**
   * Every ride the account holds, by id, with the riders holding it (this rider's own first),
   * and the rides deleted at any of them. A rider that can't be listed is skipped: its rides
   * are neither fetched nor taken for deleted, and `complete` is false.
   */
  async #listed(riders, note) {
    const held = new Map();
    const gone = new Set();
    let complete = true;
    for (const rider of riders) {
      try {
        const { ids, deleted } = await this.account.rides(rider);
        for (const id of ids.map(String)) held.set(id, [...(held.get(id) ?? []), rider]);
        for (const id of deleted.map(String)) gone.add(id);
      } catch (error) {
        note(error);
        complete = false;
      }
    }
    return { held, gone, complete };
  }

  /**
   * Deletes the rides deleted here at every rider of the account, so each remembers them as
   * deleted, and the rides deleted elsewhere at any rider still holding them (an older client
   * sending them again); all leave `held`. Resolves with the ids still deleted here: a delete
   * that failed stays for the next run.
   */
  async #deleteAtAccount(riders, held, gone, note) {
    const done = new Set();
    for (const id of this.deletedRides()) {
      let failed = false;
      for (const rider of riders) {
        try {
          await this.account.deleteRide(rider, id);
        } catch (error) {
          failed = true;
          note(error);
        }
      }
      if (failed) continue;
      held.delete(id);
      done.add(id);
    }
    for (const id of gone) {
      for (const rider of held.get(id) ?? []) await this.account.deleteRide(rider, id).catch(note);
      held.delete(id);
    }
    // Read again: a ride deleted while this ran is kept for the next run.
    const left = new Set([...this.deletedRides()].filter((id) => !done.has(id)));
    this.#store(DELETED_RIDES_KEY, left);
    return new Set([...left, ...done]);
  }
}

/** Whether `record` is a ride record with id `id` (the account's bytes are only trusted so far). */
function isRide(record, id) {
  return record !== null && typeof record === "object" && !Array.isArray(record) && String(record.id) === id && Number.isFinite(record.startedAt);
}
