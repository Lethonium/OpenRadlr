/**
 * Time in power zones as six bars, on the ride summary and an opened ride: each row names its zone
 * and watts and says the time, so the colour is never the only sign.
 */
import { ZONE_EDGES } from "../ride/workout.js";
import { formatDuration } from "../util/format.js";
import { ZONE_COLORS } from "./workoutView.js";

/** The first whole watt of the zone above `edge`; the subtraction keeps 0.56 × 200 at 112. */
const firstWatt = (edge, ftp) => Math.ceil(edge * ftp - 1e-9);

/**
 * @param {number[]} zones seconds per zone, from timeInZones (ride/powerAnalysis.js)
 * @param {number} ftp
 * @returns {{zone: string, range: string, time: string, length: number, color: string}[]} `length`: the bar, 0–1
 */
export function zoneRows(zones, ftp) {
  const longest = Math.max(...zones);
  const starts = ZONE_EDGES.map((edge) => firstWatt(edge, ftp));
  return zones.map((seconds, i) => ({
    zone: `Z${i + 1}`,
    range: i === 0 ? `< ${starts[0]} W` : i === starts.length ? `≥ ${starts[i - 1]} W` : `${starts[i - 1]}–${starts[i] - 1} W`,
    time: formatDuration(seconds),
    length: longest > 0 ? seconds / longest : 0,
    color: ZONE_COLORS[i],
  }));
}

/** Fills `list` with the rows; `null` zones hide the section around it. */
export function renderZoneTimes(section, list, zones, ftp) {
  section.hidden = !zones;
  list.replaceChildren(...(zones ? zoneRows(zones, ftp) : []).map(({ zone, range, time, length, color }) => {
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
