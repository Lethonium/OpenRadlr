/**
 * Power and heart rate bars on the summary and an opened ride. Each row also
 * gives the zone, range and time so colour is never the only sign.
 */
import { HEART_EDGES } from "../ride/powerAnalysis.js";
import { ZONE_EDGES } from "../ride/workout.js";
import { t } from "../i18n/i18n.js";
import { formatDuration, formatNumber } from "../util/format.js";
import { ZONE_COLORS } from "./workoutView.js";

export function heartZoneCaption(maximum) {
  return t("zones.currentMaximum", { bpm: formatNumber(maximum) });
}

/** The first whole value of the zone above `edge`; the subtraction keeps 0.56 × 200 at 112. */
const firstValue = (edge, ftp) => Math.ceil(edge * ftp - 1e-9);

/**
 * @param {number[]} zones seconds per zone, from timeInZones (ride/powerAnalysis.js)
 * @param {number} maximum FTP or maximum heart rate
 * @param {string} unit
 * @returns {{zone: string, range: string, time: string, length: number, color: string}[]} `length`: the bar, 0–1
 */
export function zoneRows(zones, maximum, unit = "W") {
  const longest = Math.max(...zones);
  const starts = (unit === "bpm" ? HEART_EDGES : ZONE_EDGES).map((edge) => firstValue(edge, maximum));
  return zones.map((seconds, i) => ({
    zone: `Z${i + 1}`,
    range: i === 0 ? `< ${starts[0]} ${unit}` : i === starts.length ? `≥ ${starts[i - 1]} ${unit}` : `${starts[i - 1]}–${starts[i] - 1} ${unit}`,
    time: formatDuration(seconds),
    length: longest > 0 ? seconds / longest : 0,
    color: ZONE_COLORS[i],
  }));
}

/** Fills `list` with the rows; `null` zones hide the section around it. */
export function renderZoneTimes(section, list, zones, maximum, unit = "W") {
  section.hidden = !zones;
  list.replaceChildren(...(zones ? zoneRows(zones, maximum, unit) : []).map(({ zone, range, time, length, color }) => {
    const item = document.createElement("li");
    const cell = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
    const bar = document.createElement("span");
    bar.className = "zone-time-bar";
    bar.style.setProperty("--length", String(length));
    bar.style.setProperty("--zone", color);
    item.append(cell("strong", zone), cell("span", range), bar, cell("strong", time));
    return item;
  }));
}
