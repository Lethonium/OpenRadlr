/**
 * Whether the training is building up, and whether the rider is tired: the load of the rides
 * (`load` of a ride record, 100 points for an hour at FTP) as two running averages per day.
 * **Fitness** is the usual load over about six weeks, **fatigue** the load over about a week.
 * Pure; the clock comes in as `nowMs`. Days are local calendar days.
 */

import { countsForProgress } from "../ride/rideHistory.js";
import { rideLoad } from "../ride/powerAnalysis.js";

const FITNESS_DAYS = 42;
const FATIGUE_DAYS = 7;
/** What the chart shows at most. */
const SHOWN_DAYS = 84;
/** The first days are no usual load yet: one ride would be all of both averages. */
const SETTLE_DAYS = 7;
/** Enough to chart: this many days since the first ride, and this many rides within the fitness span. */
const MIN_DAYS = 21;
const MIN_RIDES = 3;
/** Fatigue as a share of fitness: above it, or below, the rider is … */
const TIRED = 1.3;
const FRESH = 0.8;
const RESTING = 0.4;

/** Local midnight `days` calendar days from the day `ms` is in. */
function dayStart(ms, days = 0) {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days).getTime();
}

const loadOf = (record) => record.load ?? rideLoad(record);

/** A ride whose power says something about training: not estimated from heart rate, paddled or simulated. */
export const trainsRider = (record, nowMs) =>
  record.kind !== "workout" && record.device !== "sim" && countsForProgress(record.device) && record.startedAt <= nowMs;

const counts = (record, nowMs) => trainsRider(record, nowMs) && Number.isFinite(loadOf(record));

/** A running average over about `span` days; from the first day on it is the average of the days so far, not one that climbs from zero. */
function runningAverage(span) {
  let sum = 0;
  let weight = 0;
  return (value) => {
    sum += (value - sum) / span;
    weight += (1 - weight) / span;
    return sum / weight;
  };
}

function stateOf({ fitness, fatigue }) {
  const share = fatigue / fitness;
  if (share > TIRED) return "tired";
  if (share < RESTING) return "resting";
  return share < FRESH ? "fresh" : "steady";
}

/**
 * Fitness and fatigue at the end of each day up to today, oldest first, and today's state;
 * null while there is too little history. `records` are RideHistory.list() in any order.
 * @returns {?{days: {t: number, fitness: number, fatigue: number}[], state: "tired" | "steady" | "fresh" | "resting"}}
 */
export function trainingForm(records, nowMs) {
  const rides = records.filter((record) => counts(record, nowMs));
  const today = dayStart(nowMs);
  if (rides.filter((ride) => ride.startedAt >= dayStart(today, -FITNESS_DAYS)).length < MIN_RIDES) return null;
  const loads = new Map();
  for (const ride of rides) {
    const day = dayStart(ride.startedAt);
    loads.set(day, (loads.get(day) ?? 0) + loadOf(ride));
  }
  const first = Math.min(...loads.keys());
  if (first > dayStart(today, -MIN_DAYS)) return null;
  const fitness = runningAverage(FITNESS_DAYS);
  const fatigue = runningAverage(FATIGUE_DAYS);
  const days = [];
  for (let t = first; t <= today; t = dayStart(t, 1)) {
    const load = loads.get(t) ?? 0;
    days.push({ t, fitness: fitness(load), fatigue: fatigue(load) });
  }
  const shown = days.slice(SETTLE_DAYS).slice(-SHOWN_DAYS);
  return { days: shown, state: stateOf(shown.at(-1)) };
}
