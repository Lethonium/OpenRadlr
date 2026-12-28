/**
 * The Training page's workout picker: a list of rows (workouts, the FTP test,
 * import) and a detail for the selected row. The pure helpers decide what to
 * show; `renderWorkoutRows` writes the list with textContent only.
 */

import { t } from "../i18n/i18n.js";
import { totalDuration, workoutName, workoutDescription } from "../ride/workout.js";
import { workoutDifficulty } from "../ride/suggestWorkout.js";

/** The same words as the start menu's suggestion card. */
const DIFFICULTY_KEYS = { easy: "workout.effort.easy", moderate: "workout.effort.moderate", hard: "workout.effort.hard" };

export const FTP_ROW = "ftp-test";
export const IMPORT_ROW = "import";
export const NEW_ROW = "new";

/** Which row is picked: the given id when it is the FTP row or a valid index, else the first workout. */
export function resolvePick(workouts, selectedId) {
  if (selectedId === FTP_ROW) return FTP_ROW;
  const index = Number(selectedId);
  if (String(selectedId) !== "" && Number.isInteger(index) && index >= 0 && index < workouts.length) return String(index);
  return "0";
}

/**
 * One row per workout, then the FTP test, then import (never selected).
 * `fatigued` (from suggestWorkout) rates the workouts harder, as the suggestion card does.
 */
export function pickerRows(workouts, selectedId, { fatigued = false } = {}) {
  const picked = resolvePick(workouts, selectedId);
  const workoutRows = workouts.map((workout, index) => ({
    id: String(index),
    name: workoutName(workout),
    minutes: Math.round(totalDuration(workout) / 60),
    difficulty: t(DIFFICULTY_KEYS[workoutDifficulty(workout, fatigued)]),
    selected: picked === String(index),
  }));
  return [
    ...workoutRows,
    { id: FTP_ROW, name: t("ftp.ramp.name"), minutes: null, selected: picked === FTP_ROW },
    { id: NEW_ROW, name: t("builder.new"), minutes: null, selected: false },
    { id: IMPORT_ROW, name: t("drawer.importWorkout"), minutes: null, selected: false },
  ];
}

/** The start menu's rows: the rider's saved workouts, each opening in the builder. */
export function ownRows(workouts) {
  return workouts.map((workout) => ({ id: workout.id, name: workoutName(workout), minutes: Math.round(totalDuration(workout) / 60) }));
}

/** The detail of the picked row: a workout's summary and description, or the FTP test. */
export function pickerDetail(workouts, selectedId) {
  const picked = resolvePick(workouts, selectedId);
  if (picked === FTP_ROW) return { kind: "ftp" };
  const workout = workouts[Number(picked)];
  const peak = Math.round(100 * Math.max(...workout.segments.map((s) => Math.max(s.from, s.to))));
  const minutes = Math.round(totalDuration(workout) / 60);
  return {
    kind: "workout",
    workout,
    name: workoutName(workout),
    summary: t("workout.picker.summary", { min: minutes, peak }),
    description: workoutDescription(workout) || "",
  };
}

/**
 * The footer's start label on the Training page; null where no start button applies.
 * `canTest` is false where the FTP test can't measure (power estimated from heart rate).
 */
export function startLabel({ page, selectedId, workouts, busy, studio, canTest = true }) {
  if (page !== "training" || busy || studio) return null;
  const picked = resolvePick(workouts, selectedId);
  if (picked === FTP_ROW) return canTest ? t("workout.picker.startFtp") : null;
  return t("workout.picker.start", { name: workoutName(workouts[Number(picked)]) });
}

/**
 * Draws the rows into `listEl`, one button each. A tap reports the row id and
 * starts nothing; the caller decides what a pick means.
 * @param {HTMLElement} listEl
 * @param {{id: string, name: string, minutes: number | null, selected?: boolean}[]} rows without `selected`, a row is a plain button
 * @param {{onPick: (id: string) => void, doc?: Document}} options
 */
export function renderWorkoutRows(listEl, rows, { onPick, doc = document }) {
  const buttons = rows.map((row) => {
    const button = doc.createElement("button");
    button.type = "button";
    button.className = "m-wrow";
    button.dataset.row = row.id;
    if (row.selected !== undefined) button.setAttribute("aria-pressed", String(row.selected));
    const name = doc.createElement("span");
    name.textContent = row.name;
    button.append(name);
    if (row.minutes !== null) {
      const minutes = doc.createElement("span");
      minutes.className = "m-wmin";
      minutes.textContent = [t("workout.minutes", { n: row.minutes }), row.difficulty].filter(Boolean).join(" · ");
      button.append(minutes);
    }
    button.addEventListener("click", () => onPick(row.id));
    return button;
  });
  listEl.replaceChildren(...buttons);
}

/** Focuses the row with `id`; `fallback` when it is gone. New rows drop the focus the old ones had. */
export function focusWorkoutRow(listEl, id, fallback) {
  ([...listEl.children].find((row) => row.dataset.row === id) ?? fallback).focus();
}
