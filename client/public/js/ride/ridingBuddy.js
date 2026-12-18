import { t } from "../i18n/i18n.js";
import { weekStart } from "../profile/stats.js";
import { formatNumber } from "../util/format.js";

export const BUDDIES = Object.freeze(["Gus Tailwind", "Penny Farthing", "Sally Sprocket"]); // i18n-ok: cast names

// Calendar days in the rider's time zone, also across a clock change.
function localDay(ms) {
  const date = new Date(ms);
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}

/** Per free ride. Only the chosen name and two coarse numbers leave the device. */
export function ridingBuddy(name, records, nowMs) {
  if (!BUDDIES.includes(name)) return null;
  let last = null;
  let rides = 0;
  for (const record of records) {
    if (record?.kind === "workout" || !Number.isFinite(record?.startedAt) || record.startedAt > nowMs) continue;
    rides++;
    if (!last || record.startedAt > last.startedAt) last = record;
  }
  const days = last ? Math.min(65535, localDay(nowMs) - localDay(last.startedAt)) : null;
  const load = Number.isFinite(last?.load) ? Math.min(65535, Math.max(0, Math.round(last.load))) : 0;
  const hint = { name, days_away: days, recent_load: load };
  const params = { name: name.split(" ")[0] };
  const present = (riders) => riders.some((r) => r.is_buddy && r.is_bot && r.name === name);
  let greeted = false;
  let bests = 0;
  return {
    hint,
    greet(riders) {
      if (greeted || !present(riders)) return null;
      greeted = true;
      const alternate = rides % 2 === 0;
      if (days >= 7) return t(alternate ? "buddy.return" : "buddy.back", { ...params, days: formatNumber(days, 0) });
      if (days === 1 && load >= 80) return t(alternate ? "buddy.recovery" : "buddy.legs", params);
      if (last && last.startedAt < weekStart(nowMs)) return t(alternate ? "buddy.fresh" : "buddy.week", params);
      if (!last) return t("buddy.first", params);
      return t(alternate ? "buddy.together" : "buddy.again", params);
    },
    best(riders) {
      if (!present(riders)) return null;
      return t(bests++ % 2 === 0 ? "buddy.best" : "buddy.faster", params);
    },
  };
}
