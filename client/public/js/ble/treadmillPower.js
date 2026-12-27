/**
 * Cycling watts for a run or walk on a treadmill (#45): the power that takes the same oxygen on a bike.
 *
 * From the ACSM metabolic equations (Guidelines for Exercise Testing and Prescription), VO2 in ml/kg/min,
 * S the belt speed in m/min and G the incline as a fraction:
 *   walking      VO2 = 3.5 + 0.1 S + 1.8 S G
 *   running      VO2 = 3.5 + 0.2 S + 0.9 S G
 *   leg cycling  VO2 = 7 + 10.8 W / kg
 * An estimate for a steady effort of an average runner; it knows nothing of form or of holding the rails.
 */

/** Between these speeds people change from walking to running: the two equations are blended. */
const WALK_UP_TO_KMH = 7;
const RUN_FROM_KMH = 8;
/** Below this the belt counts as stopped. */
const STOPPED_KMH = 0.5;

/**
 * @param {{speedKmh: number, inclinePercent?: number, weightKg: number}} effort
 * @returns {number} watts, 0 with the belt stopped
 */
export function treadmillPower({ speedKmh, inclinePercent = 0, weightKg }) {
  if (!(speedKmh >= STOPPED_KMH) || !(weightKg > 0)) return 0;
  const s = (speedKmh * 1000) / 60;
  const g = inclinePercent / 100;
  const walking = 3.5 + 0.1 * s + 1.8 * s * g;
  const running = 3.5 + 0.2 * s + 0.9 * s * g;
  const run = Math.min(1, Math.max(0, (speedKmh - WALK_UP_TO_KMH) / (RUN_FROM_KMH - WALK_UP_TO_KMH)));
  const vo2 = walking + (running - walking) * run;
  return Math.max(0, Math.round(((vo2 - 7) / 10.8) * weightKg));
}
