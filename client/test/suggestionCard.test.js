import test from "node:test";
import assert from "node:assert/strict";
import { setLocale } from "../public/js/i18n/i18n.js";
import { suggestWorkout } from "../public/js/ride/suggestWorkout.js";
import { bindSuggestion, workoutOption } from "../public/js/view/suggestionCard.js";

const today = new Date(2026, 11, 11).getTime();
const first = suggestWorkout([], 200, { goals: [] }, today);

function card() {
  const summary = {}, start = {}, other = {}, started = [];
  const render = bindSuggestion({ summary, start, other, onStart: (workout) => started.push(workout) });
  return { summary, start, other, started, render };
}

test("the alternative survives menu refreshes and only the displayed workout starts", () => {
  const { summary, start, other, started, render } = card();
  render(first, true);
  assert.equal(summary.textContent, "Gentle return · 30 min · easy");
  other.onclick();
  render({ ...first }, true);
  assert.equal(summary.textContent, "Recovery ride · 20 min · easy");
  assert.deepEqual(started, []);
  start.onclick();
  assert.deepEqual(started, [first.alternative]);
});

test("the local suggestion and its alternative remain available without a route", () => {
  const { summary, start, other, render } = card();
  render(first, false);
  assert.equal(start.disabled, true);
  other.onclick();
  assert.equal(summary.textContent, workoutOption(first.alternative, false));
});

test("a rider switch drops the previous rider's choice", () => {
  const { summary, other, render } = card();
  render(first, true);
  other.onclick();
  render(null, false);
  render(first, true);
  assert.equal(summary.textContent, workoutOption(first.workout, false));
});

test("the card and picker use the same translated name, duration and difficulty", () => {
  setLocale("de");
  const { summary, render } = card();
  render(first, true);
  assert.equal(summary.textContent, "Locker rollen · 30 Min. · leicht");
  setLocale("en");
});
