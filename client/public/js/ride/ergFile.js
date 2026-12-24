/**
 * Workout files a rider brings along: `.zwo` (workout.js), and the older course files `.erg` (watts)
 * and `.mrc` (percent of FTP). A course file is a list of "minutes value" points: between two points
 * the target runs in a straight line, and two points at the same time are a step.
 */

import { t } from "../i18n/i18n.js";
import { parseZwo, workoutFromBlocks } from "./workout.js";

/** "5.00 180" or "5,00;180", with whatever some apps add after the numbers (a lap mark). */
const POINT = /^(\d+(?:[.,]\d+)?)(?:\s*;\s*|\s+)(\d+(?:[.,]\d+)?)(?:[\s,;].*)?$/;
/** "5.00,180": commas between the columns. A digit after a further comma may be a decimal comma, so that is no point. */
const COMMA_POINT = /^(\d+(?:\.\d+)?)\s*,\s*(\d+(?:\.\d+)?)(?:[\s;].*|,(?!\s*\d).*)?$/;
const number = (text) => Number(text.replace(",", "."));
const share = (value) => Math.round(value * 1e4) / 1e4;

/** The points of the data section as `{s, power}`, power as a share of FTP. */
function coursePoints(data, scale) {
  const points = [];
  data.split(/\r\n?|\n/).map((line) => line.trim()).filter(Boolean).forEach((line, index) => {
    const match = POINT.exec(line) ?? COMMA_POINT.exec(line);
    if (!match) throw new Error(t("workout.error.badLine", { n: index + 1 }));
    // Whole seconds from the start, not per block, so rounded minutes don't add up to a drift.
    const s = Math.round(number(match[1]) * 60);
    if (points.length && s < points.at(-1).s) throw new Error(t("workout.error.backInTime", { n: index + 1 }));
    points.push({ s, power: share(number(match[2]) * scale) });
  });
  return points;
}

/** Steady blocks and ramps between the points; a step written as several points is one block. */
function courseBlocks(points) {
  const blocks = [];
  for (let i = 1; i < points.length; i += 1) {
    const [{ s, power: from }, { s: end, power: to }] = [points[i - 1], points[i]];
    if (end === s) continue;
    const last = blocks.at(-1);
    if (from !== to) blocks.push({ kind: "ramp", durationS: end - s, from, to });
    else if (last?.kind === "steady" && last.from === from) last.durationS += end - s;
    else blocks.push({ kind: "steady", durationS: end - s, from });
  }
  const [first, last] = [blocks[0], blocks.at(-1)];
  if (first?.kind === "ramp" && first.from < first.to) first.kind = "warmup";
  if (last?.kind === "ramp" && last.from > last.to) last.kind = "cooldown";
  return blocks;
}

function parseCourse(text, { ftp, name, type }) {
  const start = /\[COURSE DATA\]/i.exec(text);
  if (!start) throw new Error(t("workout.error.notWorkout"));
  const header = text.slice(0, start.index);
  if (/^\s*DISTANCE\s/im.test(header)) throw new Error(t("workout.error.roadFile"));
  const units = /^\s*MINUTES\s+(WATTS|PERCENT)/im.exec(header)?.[1].toUpperCase();
  const percent = units ? units === "PERCENT" : type === "mrc";
  const [data] = text.slice(start.index + start[0].length).split(/^\s*\[/m, 1);
  const description = /^\s*DESCRIPTION\s*=(.*)$/im.exec(header)?.[1].trim() ?? "";
  return workoutFromBlocks({ name: name || t("workout.imported"), description, blocks: courseBlocks(coursePoints(data, 1 / (percent ? 100 : ftp))) });
}

/**
 * A workout from the text of a `.zwo`, `.erg` or `.mrc` file; throws with a readable message.
 * Watts are taken relative to `ftp`, the rider's FTP now. A course file is named after `fileName`.
 * @param {string} text
 * @param {{ftp: number, fileName: string}} options
 * @returns {import("./workout.js").Workout}
 */
export function parseWorkoutFile(text, { ftp, fileName }) {
  const [, name, type] = /^(.*?)(?:\.([^.]*))?$/.exec(fileName);
  const kind = type?.toLowerCase();
  if (/<workout_file[\s>]/i.test(text) || kind === "zwo" || kind === "xml") return parseZwo(text);
  return parseCourse(text, { ftp, name: name.trim(), type: kind });
}
