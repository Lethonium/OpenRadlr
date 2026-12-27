/**
 * A summary of every finished ride, kept in the browser (IndexedDB, injected
 * like the autosave) as the base for fitness, FTP and level work (#48). One
 * record per ride under "ride:<id>"; saving the same ride twice replaces it.
 * Later versions add fields without a migration: readers treat missing
 * fields as unknown. See docs/superpowers/specs/2026-10-18-splits-laps-ride-history-design.md.
 */

import { isEstimate } from "../ble/deviceKinds.js";
import { bestEfforts, rideLoad, weightedPower } from "./powerAnalysis.js";

const PREFIX = "ride:";

/** Older records have no device. Only taps and heart-rate estimates are excluded. */
export const countsForProgress = (device) => device !== "paddle" && !isEstimate(device);

/**
 * The record of a ride.
 * @param {{recorder: import("./rideRecorder.js").RideRecorder, splits: object[], splitMode: string, routeId: ?string, measured: boolean, profile: {ftp?: number, weightKg?: number}, test?: ?string, testFtp?: ?number, device?: ?string, look?: ?string}} ride
 */
export function rideRecord({ recorder, splits, splitMode, routeId, measured, profile, test = null, testFtp = null, device = null, look = null }) {
  const first = recorder.samples[0];
  const last = recorder.samples.at(-1);
  const summary = recorder.summary();
  const weighted = weightedPower(recorder.samples, recorder.pauses);
  return {
    version: 2,
    id: String(first.t),
    startedAt: first.t,
    endedAt: last.t,
    routeId: routeId ?? null,
    measured: Boolean(measured),
    // "trainer", "paddle", "hr", "treadmill", "speed" or "sim" (ble/devices.js deviceKind); missing on older records.
    device,
    // The look code the ride was ridden in (profile/riderLook.js); null when the rider never chose one, missing on older records.
    look,
    ftp: profile.ftp ?? null,
    weightKg: profile.weightKg ?? null,
    ...summary,
    curve: bestEfforts(recorder.samples, recorder.pauses),
    weightedPower: weighted,
    load: rideLoad({ weightedPower: weighted, durationS: summary.durationS, ftp: profile.ftp }),
    test,
    // The FTP a finished test found; null when the ramp stopped too short or on older records.
    testFtp,
    splitMode,
    splits,
  };
}

export class RideHistory {
  #reported = false;

  /** @param {{store: {get: Function, put: Function, keys: Function, delete: Function}, log?: (...args: any[]) => void}} options */
  constructor({ store, log = console.warn }) {
    this.store = store;
    this.log = log;
  }

  async #safely(act, fallback) {
    try {
      return await act();
    } catch (error) {
      if (!this.#reported) {
        this.#reported = true;
        this.log("Ride history unavailable:", error); // i18n-ok
      }
      return fallback;
    }
  }

  /** Stores the record; a storage error is logged once and swallowed. */
  save(record) {
    return this.#safely(async () => {
      await this.store.put(PREFIX + record.id, record);
      return true;
    }, false);
  }

  /** Removes one ride; false when the storage failed. */
  delete(id) {
    return this.#safely(async () => {
      await this.store.delete(PREFIX + id);
      return true;
    }, false);
  }

  /** All records, newest first. */
  list() {
    return this.#safely(async () => {
      const keys = (await this.store.keys()).filter((key) => key.startsWith(PREFIX));
      const records = (await Promise.all(keys.map((key) => this.store.get(key)))).filter(Boolean);
      return records.sort((a, b) => b.startedAt - a.startedAt);
    }, []);
  }
}
