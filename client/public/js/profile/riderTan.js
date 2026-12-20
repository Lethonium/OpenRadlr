/** Cycling tan (#92). Derived from this rider's history, so time off fades it without a stored counter. */
const WEEK_MS = 7 * 86_400_000;
const WEEKS = 6;
const HOURS = [1, 4, 8, 16];

/** Positive steps travel on join. Missing or unknown steps keep the rider's original skin. */
export const validTan = (step) => Number.isInteger(step) && step > 0 && step <= HOURS.length;

/** Hours in the newest week count in full, then 5/6, 4/6, … down to 1/6. Dates are milliseconds. */
export function tanStep(records, now) {
  let seconds = 0;
  for (const ride of records) {
    if (!Number.isFinite(ride?.startedAt) || !Number.isFinite(ride.durationS) || ride.durationS <= 0) continue;
    if (ride.kind === "workout" || ride.device === "paddle") continue;
    const week = Math.floor((now - ride.startedAt) / WEEK_MS);
    if (week >= 0 && week < WEEKS) seconds += ride.durationS * (WEEKS - week) / WEEKS;
  }
  return HOURS.filter((hours) => seconds >= hours * 3600).length;
}

/** Compare at the same instant, even if an older ride aged out while riding. */
export function tanSharpened(records, id, now) {
  return tanStep(records, now) > tanStep(records.filter((r) => r.id !== id), now);
}
