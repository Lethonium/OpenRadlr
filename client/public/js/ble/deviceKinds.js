/** What the declared source of a ride's power (`deviceKind` in ble/devices.js) means for the game. */
import { t } from "../i18n/i18n.js";

/** Estimated, not measured: marked for others, no races, no progress and no ride files. */
export const isEstimate = (device) => device === "hr" || device === "treadmill";

/** The badge others see beside the rider's name; null for measured power. */
export function estimateBadge(device) {
  return device === "hr" ? t("hrPower.badge") : device === "treadmill" ? t("treadmill.badge") : null;
}
