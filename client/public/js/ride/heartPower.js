/** Local, per-rider anchors. FTP comes from the current profile, never from the saved calibration. */
export const DEFAULT_ANCHORS = Object.freeze({ rest: 60, threshold: 160 });
export const MAX_HEART_RATE_KEY = "openradlr.maxHeartRate";
export const HEART_POWER_KEY = "openradlr.heartPower";
export const MAX_GAP_MS = 5000;

export function validCalibration({ rest, threshold } = {}) {
  return Number.isFinite(rest) && Number.isFinite(threshold) && rest >= 30 && threshold <= 230 && threshold - rest >= 30;
}

export function savedAnchors(text) {
  try {
    const { rest, threshold } = JSON.parse(text);
    if (validCalibration({ rest, threshold })) return { rest, threshold };
  } catch {
    // Missing or damaged settings start with the same two anchors as a new rider.
  }
  return DEFAULT_ANCHORS;
}

/**
 * One strap sample in, a fresh state out. A five-second exponential average is independent
 * of notification rate. Heart rate follows changes of effort late, so lead the average a
 * little in the direction of the latest sample, by at most five beats. Never extrapolate
 * across a dropout. This is an estimate for steady riding, capped at 150% of FTP.
 */
export function heartPower({ rest, threshold, ftp }, heartRate, at, previous = null) {
  if (!Number.isFinite(heartRate) || heartRate < 30 || heartRate > 230) return null;
  if (!validCalibration({ rest, threshold }) || !Number.isFinite(ftp) || ftp <= 0) return null;
  const elapsed = previous ? at - previous.at : Infinity;
  const bpm = elapsed >= 0 && elapsed <= MAX_GAP_MS ? heartRate + (previous.bpm - heartRate) * Math.exp(-elapsed / 5000) : heartRate;
  const lead = Math.max(-5, Math.min(5, (heartRate - bpm) * 0.5));
  const fraction = Math.max(0, Math.min(1.5, (bpm + lead - rest) / (threshold - rest)));
  return { at, bpm, power: Math.round(ftp * fraction) };
}
