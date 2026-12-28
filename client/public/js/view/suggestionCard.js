import { t } from "../i18n/i18n.js";
import { workoutDifficulty } from "../ride/suggestWorkout.js";
import { totalDuration, workoutName } from "../ride/workout.js";
import { formatNumber } from "../util/format.js";

const labels = { easy: "workout.effort.easy", moderate: "workout.effort.moderate", hard: "workout.effort.hard" };

/** The start card and the Training picker describe the same workout the same way. */
export function workoutOption(workout, fatigued) {
  return t("workout.option", {
    name: workoutName(workout),
    min: formatNumber(Math.round(totalDuration(workout) / 60), 0),
    difficulty: t(labels[workoutDifficulty(workout, fatigued)]),
  });
}

/** Keep the alternative through server refreshes, until the suggestion or rider changes. */
export function bindSuggestion({ summary, start, other, onStart }) {
  let pick = null;
  let selected = null;
  const show = () => {
    const text = workoutOption(selected, pick.fatigued);
    if (summary.textContent !== text) summary.textContent = text;
  };
  other.onclick = () => {
    selected = selected === pick.workout ? pick.alternative : pick.workout;
    show();
  };
  start.onclick = () => onStart(selected);
  return (next, canStart) => {
    if (next?.workout !== pick?.workout) selected = next?.workout;
    pick = next;
    start.disabled = !pick || !canStart;
    if (pick) show();
    else summary.textContent = "";
  };
}
