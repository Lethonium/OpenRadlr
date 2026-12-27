/**
 * The files of a past ride, made again from its ride stream (ride/rideStream.js) with the
 * recorder's own exporters, under the rules of the finish screen: no files for phone
 * paddles or estimated power, no GPX for the studio (it has no positions), the studio's FIT marked indoor.
 */

import { isEstimate } from "../ble/deviceKinds.js";
import { measuredPowerWork, mergedClosedPauses, pausedMsBetween } from "../ride/powerAnalysis.js";
import { RideRecorder, rideFileName } from "../ride/rideRecorder.js";
import { routeName } from "./profilePage.js";

const TYPES = { fit: "application/vnd.ant.fit", tcx: "application/vnd.garmin.tcx+xml", gpx: "application/gpx+xml" };

/** Recomputes split duration/power/speed from the stream while keeping the saved lap boundaries. */
function refreshSplits(splits, samples, pauses) {
  if (!splits.length || samples.length < 2) return splits;
  const closed = mergedClosedPauses(pauses);
  return splits.map((split) => {
    const { startIndex, endIndex } = split;
    if (!Number.isInteger(startIndex) || !Number.isInteger(endIndex) || startIndex < 0 || endIndex >= samples.length || endIndex < startIndex) {
      return split;
    }
    const first = samples[startIndex];
    const last = samples[endIndex];
    const pausedMs = pausedMsBetween(first.t, last.t, closed);
    const durationS = Math.max(0, last.t - first.t - pausedMs) / 1000;
    const distanceM = last.distance - first.distance;
    const { joules, measuredS } = measuredPowerWork(samples.slice(startIndex, endIndex + 1), closed);
    return {
      ...split,
      startT: first.t,
      endT: last.t,
      durationS,
      distanceM,
      avgSpeed: durationS > 0 ? distanceM / durationS : 0,
      avgPower: measuredS > 0 ? joules / measuredS : 0,
    };
  });
}

/** The formats a ride record offers, in the order the finish screen shows them. */
export function rideFileFormats(record) {
  if (record.kind === "workout" || record.device === "paddle" || isEstimate(record.device)) return [];
  return record.routeId === null || record.routeId === undefined ? ["fit", "tcx"] : ["fit", "tcx", "gpx"];
}

/**
 * One file of a ride: `{bytes, type, name}`.
 * @param {"fit" | "tcx" | "gpx"} format
 * @param {object} record the ride's history record
 * @param {{samples: object[], pauses?: object[], intervalMs?: number}} recording its stream, decoded
 * @param {{id: string, name: string}[]} routes the server's routes, for the ride's name
 */
export function rideFile(format, record, recording, routes) {
  if (!rideFileFormats(record).includes(format)) throw new Error(`this ride has no ${format} file`); // i18n-ok
  const recorder = RideRecorder.from(recording);
  const studio = record.routeId === null || record.routeId === undefined;
  const splits = refreshSplits(record.splits ?? [], recorder.samples, recorder.pauses);
  const name = `OpenRadlr · ${routeName(record.routeId, routes)}`;
  const bytes =
    format === "fit"
      ? recorder.toFit({ indoor: studio, splits })
      : new TextEncoder().encode(format === "tcx" ? recorder.toTcx({ name, splits }) : recorder.toGpx({ name }));
  // The studio's rides have no route; the finish names their files after the studio's id.
  return { bytes, type: TYPES[format], name: rideFileName(record.startedAt, record.routeId ?? "spin-studio", format) };
}
