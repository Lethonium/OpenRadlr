/**
 * Power curve, weighted power and load from recorded samples.
 * Pure functions over `RideRecorder` samples and pauses; see
 * docs/superpowers/specs/2026-10-19-ftp-estimation-design.md.
 *
 * Each stretch between pauses is resampled to 1 Hz so windows are counted in
 * seconds whatever the sample interval was.
 */

import { ZONE_EDGES, zoneFor } from "./workout.js";

/** Durations of the power curve, in seconds. */
export const CURVE_DURATIONS = [5, 15, 60, 180, 300, 480, 720, 1200, 1800, 3600];
/** Power spikes (a bad sensor reading) count as at most this many watts. */
export const POWER_CAP_W = 2000;
/** A gap between samples longer than this splits the stretch. */
export const MAX_GAP_S = 5;
/** Rolling window of weighted power, in seconds. */
const WEIGHTED_WINDOW_S = 30;

/** Whether the interval between two samples spans a closed pause (as in RideRecorder#spansPause). */
const spansPause = (a, b, pauses) => pauses.some((pause) => pause.to !== null && a.t <= pause.from && b.t >= pause.to);

/** Merged, sorted closed pauses (epoch ms) so overlaps never double-subtract. */
export function mergedClosedPauses(pauses) {
  const valid = (pauses ?? [])
    .filter((p) => Number.isFinite(p?.from) && Number.isFinite(p?.to) && p.to > p.from)
    .sort((a, b) => a.from - b.from);
  const merged = [];
  for (const pause of valid) {
    const prev = merged.at(-1);
    if (prev && pause.from <= prev.to) prev.to = Math.max(prev.to, pause.to);
    else merged.push({ from: pause.from, to: pause.to });
  }
  return merged;
}

/** Milliseconds within `[fromT, toT]` covered by merged closed pauses. */
export function pausedMsBetween(fromT, toT, mergedPauses) {
  let ms = 0;
  for (const pause of mergedPauses) {
    if (pause.to <= fromT) continue;
    if (pause.from >= toT) break;
    ms += Math.min(toT, pause.to) - Math.max(fromT, pause.from);
  }
  return ms;
}

/**
 * Work and average power over measured stretches: intervals spanning a closed
 * pause or an unmeasured gap longer than `MAX_GAP_S` are left out so missing
 * data is never credited at the next reading's watts.
 * @param {{t: number, power?: number}[]} samples
 * @param {{from: number, to: ?number}[]} [pauses]
 * @returns {{joules: number, measuredS: number, avgPower: number}}
 */
export function measuredPowerWork(samples, pauses = []) {
  let joules = 0;
  let measuredS = 0;
  for (let i = 1; i < samples.length; i += 1) {
    const dtS = (samples[i].t - samples[i - 1].t) / 1000;
    if (!spansPause(samples[i - 1], samples[i], pauses) && dtS > 0 && dtS <= MAX_GAP_S) {
      joules += (samples[i].power ?? 0) * dtS;
      measuredS += dtS;
    }
  }
  return { joules, measuredS, avgPower: measuredS > 0 ? Math.round(joules / measuredS) : 0 };
}

/**
 * Seconds ridden in each power zone (1–6), leaving out pauses, gaps and samples without a power;
 * null without an FTP or without any recorded time.
 * @returns {?number[]}
 */
export function timeInZones(samples, pauses, ftp) {
  if (!(ftp > 0)) return null;
  const zones = Array(ZONE_EDGES.length + 1).fill(0);
  for (let i = 1; i < samples.length; i += 1) {
    const [from, to] = [samples[i - 1], samples[i]];
    const dtS = (to.t - from.t) / 1000;
    if (!Number.isFinite(from.power) || !(dtS > 0 && dtS <= MAX_GAP_S) || spansPause(from, to, pauses)) continue;
    zones[zoneFor(from.power / ftp) - 1] += dtS;
  }
  return zones.some((seconds) => seconds > 0) ? zones : null;
}

export const HEART_EDGES = Object.freeze([0.6, 0.7, 0.8, 0.9]);

/** Recorded bpm only. Like power, a sample describes the interval following it. */
export function heartZoneTimes(samples, pauses, max) {
  if (!Number.isInteger(max) || max < 1 || max > 254) return null;
  const zones = Array(HEART_EDGES.length + 1).fill(0);
  for (let i = 1; i < samples.length; i += 1) {
    const [from, to] = [samples[i - 1], samples[i]];
    const dtS = (to.t - from.t) / 1000;
    const bpm = from.heartRate;
    if (!Number.isFinite(bpm) || bpm < 1 || bpm > 254 || !(dtS > 0 && dtS <= MAX_GAP_S) || spansPause(from, to, pauses)) continue;
    zones[HEART_EDGES.filter((edge) => bpm / max >= edge).length] += dtS;
  }
  return zones.some((seconds) => seconds > 0) ? zones : null;
}

/** The samples split at closed pauses and at gaps over MAX_GAP_S. */
function stretches(samples, pauses) {
  const result = [];
  let current = [];
  for (const sample of samples) {
    const last = current.at(-1);
    if (last && (sample.t - last.t > MAX_GAP_S * 1000 || spansPause(last, sample, pauses))) {
      result.push(current);
      current = [];
    }
    current.push(sample);
  }
  if (current.length) result.push(current);
  return result;
}

/** One stretch as 1 Hz watts, holding the last value between samples. */
function resample(stretch) {
  const seconds = Math.floor((stretch.at(-1).t - stretch[0].t) / 1000) + 1;
  const watts = [];
  let next = 0;
  for (let s = 0; s < seconds; s += 1) {
    const t = stretch[0].t + s * 1000;
    while (next + 1 < stretch.length && stretch[next + 1].t <= t) next += 1;
    watts.push(Math.min(POWER_CAP_W, stretch[next].power));
  }
  return watts;
}

/**
 * 1 Hz power in watts for each stretch between pauses.
 * @param {{t: number, power: number}[]} samples
 * @param {{from: number, to: ?number}[]} pauses
 * @returns {number[][]}
 */
export function powerSeries(samples, pauses) {
  return stretches(samples, pauses).map(resample);
}

/** Running totals, so any window sum is two lookups. */
function prefixSums(values) {
  const sums = [0];
  for (const v of values) sums.push(sums.at(-1) + v);
  return sums;
}

/**
 * Best average power for each of `durations` (CURVE_DURATIONS unless given), in whole
 * watts; null when no stretch is that long.
 * @returns {Object<number, ?number>}
 */
export function bestEfforts(samples, pauses, durations = CURVE_DURATIONS) {
  const best = Object.fromEntries(durations.map((d) => [d, null]));
  for (const series of powerSeries(samples, pauses)) {
    const sums = prefixSums(series);
    for (const d of durations) {
      for (let end = d; end <= series.length; end += 1) {
        const mean = (sums[end] - sums[end - d]) / d;
        if (best[d] === null || mean > best[d]) best[d] = mean;
      }
    }
  }
  for (const d of durations) if (best[d] !== null) best[d] = Math.round(best[d]);
  return best;
}

/**
 * Weighted power: the 4th root of the mean 4th power of the 30 s rolling mean,
 * so hard surges count for more than easy riding. Null under 30 s of riding.
 * @returns {?number}
 */
export function weightedPower(samples, pauses) {
  let total = 0;
  let count = 0;
  for (const series of powerSeries(samples, pauses)) {
    const sums = prefixSums(series);
    for (let end = WEIGHTED_WINDOW_S; end <= series.length; end += 1) {
      total += ((sums[end] - sums[end - WEIGHTED_WINDOW_S]) / WEIGHTED_WINDOW_S) ** 4;
      count += 1;
    }
  }
  return count ? Math.round((total / count) ** 0.25) : null;
}

/**
 * How hard a ride was relative to FTP: 100 for an hour at FTP. One decimal; null when an input is missing.
 * @param {{weightedPower: ?number, durationS: ?number, ftp: ?number}} ride
 * @returns {?number}
 */
export function rideLoad({ weightedPower: wp, durationS, ftp }) {
  if (!Number.isFinite(wp) || !Number.isFinite(durationS) || !Number.isFinite(ftp) || ftp === 0) return null;
  return Math.round((durationS / 3600) * (wp / ftp) ** 2 * 1000) / 10;
}
