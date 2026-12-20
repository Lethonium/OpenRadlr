/** Today's ERG suggestion (#213). Only the active rider's local summaries and goals are needed. */
import { goalWeek } from "../profile/seasonGoals.js";
import { weekStart } from "../profile/stats.js";
import { rideLoad } from "./powerAnalysis.js";
import { PRESET_WORKOUTS } from "./workout.js";

const preset = (name) => PRESET_WORKOUTS.find((workout) => workout.name === name);
const recovery = preset("Recovery 20");
const gentle = preset("Easy spin 30"); // i18n-ok
const endurance = preset("Endurance 45");
const longer = preset("Endurance 60");
const intervals = preset("Sweet Spot 3×8"); // i18n-ok

// Use local calendar days, including a short or long day at a clock change.
function shiftDays(ms, offset) {
  const date = new Date(ms);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + offset).getTime();
}

function behindPace({ goals, rhythmStartMs }, records, nowMs, monday) {
  return goals.some((goal) => {
    if (goal.kind === "lap" || goal.startMs > nowMs || goal.endMs < nowMs) return false;
    const week = goalWeek(goal, { records, rhythmStartMs, nowMs });
    if (week.recovery || week.reached || week.done || !week.step) return false;
    // An unfinished step on Monday morning isn't behind. Count only the part of the week in the goal.
    const start = Math.max(monday, goal.startMs);
    const end = Math.min(shiftDays(monday, 7), goal.endMs + 1);
    return week.soFar < week.step * (nowMs - start) / (end - start);
  });
}

/**
 * Pick two different workouts, in priority order. History is RideHistory.list() in any order,
 * goals is the loadGoals() state, ftp is in watts and nowMs is injected epoch time.
 */
export function suggestWorkout(history, ftp, goals, nowMs) {
  const rides = history.filter((r) =>
    Number.isFinite(r?.startedAt) && r.startedAt <= nowMs && r.kind !== "workout" && r.device !== "paddle" && r.device !== "sim");
  const yesterday = shiftDays(nowMs, -1);
  const fortnightStart = shiftDays(nowMs, -13); // today and the preceding 13 local dates
  const monday = weekStart(nowMs);
  const intense = (ride) => ftp > 0 && (ride.weightedPower >= 0.85 * ftp || ride.curve?.[300] >= ftp);
  const recent = rides.filter((r) => r.startedAt >= yesterday);
  const load = recent.reduce((sum, r) => sum + (r.load ?? rideLoad({ ...r, ftp }) ?? 0), 0);
  if (load >= 75 || recent.some(intense)) return { workout: recovery, alternative: gentle, fatigued: true };
  if (!rides.some((r) => r.startedAt >= fortnightStart)) return { workout: gentle, alternative: recovery, fatigued: false };
  if (behindPace(goals, rides, nowMs, monday)) return { workout: longer, alternative: endurance, fatigued: false };
  if (!rides.some((r) => r.startedAt >= monday && intense(r))) return { workout: intervals, alternative: endurance, fatigued: false };
  return { workout: endurance, alternative: gentle, fatigued: false };
}

/** Presets and imports already express every power target as a fraction of the rider's FTP. */
export function workoutDifficulty(workout, fatigued) {
  let peak = 0;
  let load = 0;
  for (const { from, to, durationS } of workout.segments) {
    peak = Math.max(peak, from, to);
    // Same scale as rideLoad (100 for one hour at FTP), using each block's mean target.
    load += ((from + to) / 2) ** 2 * durationS / 36;
  }
  if (peak > 1 || load >= 75 || (fatigued && (peak >= 0.85 || load >= 45))) return "hard";
  if (peak > 0.75 || load >= 40 || (fatigued && peak > 0.6)) return "moderate";
  return "easy";
}
