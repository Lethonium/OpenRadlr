/** What the declared source of a ride's power (`deviceKind` in ble/devices.js) means for the game. */
import { t } from "../i18n/i18n.js";

/** Every estimated source: its badge and what the rider is told about it. */
const ESTIMATES = Object.freeze({
  hr: { badge: "hrPower.badge", note: "hrPower.note" },
  treadmill: { badge: "treadmill.badge", note: "treadmill.note" },
  speed: { badge: "speedSensor.badge", note: "speedSensor.note" },
});

/** Estimated, not measured: marked for others, no races, no progress and no ride files. */
export const isEstimate = (device) => Object.hasOwn(ESTIMATES, device ?? "");

/** The badge others see beside the rider's name; null for measured power. */
export function estimateBadge(device) {
  return isEstimate(device) ? t(ESTIMATES[device].badge) : null;
}

/** The text's key for what a ride with this source can and can't do; null for measured power. */
export const estimateNoteKey = (device) => (isEstimate(device) ? ESTIMATES[device].note : null);
export const estimateNote = (device) => (isEstimate(device) ? t(estimateNoteKey(device)) : null);
