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
 * - a ride deleted here is deleted at every rider that holds it;
 * - a ride the account holds and this device doesn't is fetched into the history;
 * - a ride the account held before and no longer does was deleted on another
 *   device, so it goes here too (unless the account holds no rides at all, which
 *   looks like a lost backup rather than a delete);
 * - any other ride of this device is sent to this rider.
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
/** The ids of rides deleted here that the account may still hold (a rider key). */
export const DELETED_RIDES_KEY = "openradlr.account.deletedRides";

const codeOf = (error) => error?.code ?? "failed";

export class Backup {
  #running = null;
  #again = false;

  /**
   * @param {{
   *   account: import("../net/account.js").AccountClient,
   *   storage: Storage,
   *   sign: (message: string, publicKey?: string) => Promise<string | null>,
   *   history: {list: () => Promise<any[]>, save: (record: object) => Promise<unknown>, delete: (id: string) => Promise<boolean>},
   *   snapshot: () => Promise<object>,
   *   now?: () => number,
   *   onRides?: (result: {pulled: number, removed: number}) => void,
   * }} deps `onRides` hears of a run that fetched rides into the history or deleted some there.
   */
  constructor({ account, storage, sign, history, snapshot, now = Date.now, onRides = () => {} }) {
    Object.assign(this, { account, storage, sign, history, snapshot, now, onRides });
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
    this.storage.setItem(ACCOUNT_RIDER_KEY, riderId);
    return riderId;
  }

  /** Forgets the link on this device (signed out, or the account was deleted). */
  forget() {
    this.storage.removeItem(ACCOUNT_RIDER_KEY);
    this.storage.removeItem(BACKED_UP_KEY);
    this.storage.removeItem(BACKED_UP_RIDES_KEY);
    this.storage.removeItem(DELETED_RIDES_KEY);
  }

  /** @returns {Promise<{ok: boolean, rides: number, pulled: number, removed: number, reason?: string}>} */
  run() {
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
    const counts = { rides: 0, pulled: 0, removed: 0 };
    if (!riderId) return { ok: false, ...counts, reason: "not_linked" };
    let failure = null;
    // Only offline and a lost session end a run; anything else is noted and the run goes on.
    const note = (error) => {
      if (codeOf(error) === "offline" || error?.status === 401) throw error;
      failure ??= codeOf(error);
    };
    try {
      // A snapshot the account refuses (too large, full) doesn't hold the rides back.
      await this.account.putSnapshot(riderId, await this.snapshot()).catch(note);
      const held = await this.#held(riderId);
      const known = this.backedUpRides();
      const deleted = await this.#deleteAtAccount(held, note);
      const local = (await this.history.list()).filter((record) => record?.id !== undefined);
      const here = new Set(local.map((record) => String(record.id)));
      // An account holding nothing at all, after it held rides, more likely lost its backup.
      const trustGone = held.size > 0;
      for (const record of local) {
        const id = String(record.id);
        if (held.has(id) || deleted.has(id)) continue;
        if (known.has(id) && trustGone) {
          if (await this.history.delete(id)) counts.removed += 1;
          continue;
        }
        try {
          await this.account.putRide(riderId, id, record);
          held.set(id, [riderId]);
          counts.rides += 1;
        } catch (error) {
          // One ride the service refuses (too large, say) doesn't stop the others.
          note(error);
        }
      }
      for (const [id, riders] of held) {
        if (here.has(id) || deleted.has(id)) continue;
        try {
          const record = await this.account.ride(riders[0], id);
          if (!isRide(record, id)) continue;
          await this.history.save(record);
          counts.pulled += 1;
        } catch (error) {
          note(error);
        }
      }
      this.#store(BACKED_UP_RIDES_KEY, held.keys());
    } catch (error) {
      return { ok: false, ...counts, reason: codeOf(error) };
    }
    if (failure) return { ok: false, ...counts, reason: failure };
    this.storage.setItem(BACKED_UP_KEY, String(this.now()));
    return { ok: true, ...counts };
  }

  /** Every ride the account holds, by id, with the riders holding it (this rider's own first). */
  async #held(riderId) {
    const me = await this.account.me();
    if (!me) throw Object.assign(new Error("signed_out"), { code: "signed_out", status: 401 });
    const riders = [riderId, ...(me.riders ?? []).map((rider) => rider.rider_id).filter((id) => id && id !== riderId)];
    const held = new Map();
    for (const rider of riders) {
      for (const id of (await this.account.rideIds(rider)).map(String)) held.set(id, [...(held.get(id) ?? []), rider]);
    }
    return held;
  }

  /**
   * Deletes the rides deleted here at every rider that holds them; they leave `held`. Resolves
   * with the ids still deleted here: a delete that failed stays for the next run.
   */
  async #deleteAtAccount(held, note) {
    const gone = new Set();
    for (const id of this.deletedRides()) {
      let failed = false;
      for (const rider of held.get(id) ?? []) {
        try {
          await this.account.deleteRide(rider, id);
        } catch (error) {
          failed = true;
          note(error);
        }
      }
      if (failed) continue;
      held.delete(id);
      gone.add(id);
    }
    // Read again: a ride deleted while this ran is kept for the next run.
    const left = new Set([...this.deletedRides()].filter((id) => !gone.has(id)));
    this.#store(DELETED_RIDES_KEY, left);
    return new Set([...left, ...gone]);
  }
}

/** Whether `record` is a ride record with id `id` (the account's bytes are only trusted so far). */
function isRide(record, id) {
  return record !== null && typeof record === "object" && !Array.isArray(record) && String(record.id) === id && Number.isFinite(record.startedAt);
}
