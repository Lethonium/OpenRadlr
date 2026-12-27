/**
 * Numbers for the profile page from the ride history: totals per week, month
 * and all rides, the last weeks one by one, the best powers and how the FTP moved. Pure; the clock comes in as `nowMs`.
 * Weeks start on Monday 00:00 local time.
 */

import { estimateFtp } from "../ride/ftpEstimate.js";
import { trainsRider } from "./trainingForm.js";

/** What the best powers are taken from: long enough to hold a hard day, short enough to be today's legs. */
const BEST_POWER_DAYS = 90;

/** Monday 00:00 local time of the week `nowMs` is in. */
export function weekStart(nowMs) {
  const date = new Date(nowMs);
  date.setHours(0, 0, 0, 0);
  // Stepping by calendar days keeps a DST week at 7 local days.
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return date.getTime();
}

/** The first of the month `nowMs` is in, 00:00 local time. */
export function monthStart(nowMs) {
  const date = new Date(nowMs);
  return new Date(date.getFullYear(), date.getMonth(), 1).getTime();
}

const finite = (value) => (Number.isFinite(value) ? value : 0);

function totals(records) {
  const sum = { rides: 0, distanceM: 0, durationS: 0, elevationGainM: 0 };
  for (const record of records) {
    sum.rides += 1;
    sum.distanceM += finite(record.distanceM);
    sum.durationS += finite(record.durationS);
    sum.elevationGainM += finite(record.elevationGainM);
  }
  return sum;
}

/** Totals of this week, this month and all rides (workouts left out). */
export function periodTotals(records, nowMs) {
  // Yoga and bodyweight workouts share the history; they are no rides.
  const rides = records.filter((record) => record.kind !== "workout");
  const week = weekStart(nowMs);
  const month = monthStart(nowMs);
  return {
    week: totals(rides.filter((record) => record.startedAt >= week)),
    month: totals(rides.filter((record) => record.startedAt >= month)),
    all: totals(rides),
  };
}

/**
 * What was ridden in each of the last `count` weeks (workouts left out), oldest first; the last one is this week.
 * @returns {{t: number, rides: number, distanceM: number, durationS: number, elevationGainM: number}[]} `t` is the week's Monday
 */
export function weeklyVolume(records, nowMs, count = 12) {
  const rides = records.filter((record) => record.kind !== "workout" && record.startedAt <= nowMs);
  const monday = new Date(weekStart(nowMs));
  const start = (back) => new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() - 7 * back).getTime();
  return Array.from({ length: count }, (_, i) => {
    const [from, to] = [start(count - 1 - i), start(count - 2 - i)];
    return { t: from, ...totals(rides.filter((record) => record.startedAt >= from && record.startedAt < to)) };
  });
}

/** The average of the weeks before this one, from the first with a ride on; null when there is none. */
export function usualWeek(weeks) {
  const first = weeks.findIndex((week) => week.rides > 0);
  const before = first < 0 ? [] : weeks.slice(first, -1);
  if (!before.length) return null;
  const average = (key) => before.reduce((sum, week) => sum + week[key], 0) / before.length;
  return { durationS: average("durationS"), distanceM: average("distanceM") };
}

/**
 * The best power for each duration over the last 90 days, and when it was ridden. Only measured watts count.
 * @returns {?{curve: Object<number, number>, days: Object<number, number>}}
 */
export function bestPowers(records, nowMs) {
  const since = nowMs - BEST_POWER_DAYS * 86_400_000;
  const curve = {};
  const days = {};
  for (const record of records) {
    if (!trainsRider(record, nowMs) || record.startedAt < since) continue;
    for (const [seconds, watts] of Object.entries(record.curve ?? {})) {
      if (!Number.isFinite(watts) || watts <= (curve[seconds] ?? 0)) continue;
      curve[seconds] = watts;
      days[seconds] = record.startedAt;
    }
  }
  return Object.keys(curve).length ? { curve, days } : null;
}

/** The end of the week `t` is in: next Monday 00:00 local, minus 1 ms. */
function weekEnd(t) {
  const date = new Date(weekStart(t));
  date.setDate(date.getDate() + 7);
  return date.getTime() - 1;
}

/**
 * The FTP each ride was ridden with (tests marked), and the FTP estimated from
 * the rides at the end of every week that has one; both oldest first. A week
 * without a measured hard effort has `ftp: null`, a gap rather than a zero.
 */
export function ftpSeries(records, nowMs) {
  const oldestFirst = [...records].sort((a, b) => a.startedAt - b.startedAt);
  const set = oldestFirst
    .filter((record) => Number.isFinite(record.ftp))
    .map((record) => ({ t: record.startedAt, ftp: record.ftp, test: Boolean(record.test) }));
  const weeks = [...new Set(oldestFirst.map((record) => weekEnd(record.startedAt)))];
  const estimated = weeks.map((end) => {
    const t = Math.min(end, nowMs);
    const sofar = oldestFirst.filter((record) => record.startedAt <= t);
    return { t, ftp: estimateFtp(sofar, t)?.ftp ?? null };
  });
  return { set, estimated };
}

/** Whether there is enough to chart: FTP points in at least two different weeks. */
export function hasFtpChart({ set, estimated }) {
  const weeks = new Set([...set, ...estimated].filter((point) => Number.isFinite(point.ftp)).map((point) => weekStart(point.t)));
  return weeks.size >= 2;
}
