import test from "node:test";
import assert from "node:assert/strict";
import { suggestWorkout, workoutDifficulty } from "../public/js/ride/suggestWorkout.js";
import { PRESET_WORKOUTS, parseZwo, totalDuration } from "../public/js/ride/workout.js";

const day = (d, hour = 12) => new Date(2026, 11, d, hour).getTime();
const now = day(11); // Friday, Monday was the 7th.
const ride = (d, extra = {}) => ({ startedAt: day(d), durationS: 1800, weightedPower: 120, ...extra });
const goal = { kind: "total", metric: "distance", target: 100000, startMs: day(7), endMs: day(20) };
const goals = { goals: [goal], rhythmStartMs: day(7) };
const none = { goals: [] };

test("a hard day yesterday takes priority over catching up with a goal", () => {
  const pick = suggestWorkout([ride(10, { load: 90 })], 200, goals, now);
  assert.equal(pick.workout.name, "Recovery 20");
  assert.equal(workoutDifficulty(pick.workout, pick.fatigued), "easy");
  assert.notEqual(pick.alternative, pick.workout);
  assert.equal(workoutDifficulty(pick.alternative, pick.fatigued), "easy");
});

test("today's load also counts, including several short rides", () => {
  const history = [ride(11, { load: 42 }), ride(11, { load: 43 })];
  assert.equal(suggestWorkout(history, 200, none, now).workout.name, "Recovery 20");
});

test("a long break or no usable rides gives a gentle first ride", () => {
  const history = [ride(-5), ride(10, { device: "paddle" }), ride(9, { kind: "workout" }), ride(12)];
  for (const rides of [[], history]) {
    const pick = suggestWorkout(rides, 200, goals, now);
    assert.equal(totalDuration(pick.workout), 30 * 60);
    assert.equal(workoutDifficulty(pick.workout, pick.fatigued), "easy");
  }
});

test("an easy week so far gets intervals even after hard riding last week", () => {
  const history = Object.freeze([ride(6, { weightedPower: 200 }), ride(8)]);
  const pick = suggestWorkout(history, 200, none, now);
  assert.equal(pick.workout.name, "Sweet Spot 3×8");
  assert.equal(workoutDifficulty(pick.workout, pick.fatigued), "moderate");
});

test("a five minute effort at FTP earlier this week counts as intensity", () => {
  const history = [ride(7, { curve: { 300: 210 } })];
  assert.equal(suggestWorkout(history, 200, none, now).workout.name, "Endurance 45");
  assert.equal(suggestWorkout(history, 250, none, now).workout.name, "Sweet Spot 3×8");
});

test("weighted power is relative to FTP and yesterday crosses the local Monday boundary", () => {
  const history = [ride(6, { weightedPower: 180 })];
  assert.equal(suggestWorkout(history, 200, none, day(7, 23)).workout.name, "Recovery 20");
  assert.equal(suggestWorkout(history, 250, none, day(7, 23)).workout.name, "Sweet Spot 3×8");
});

test("falling behind the pace of a weekly step calls for longer endurance", () => {
  const pick = suggestWorkout([ride(8, { distanceM: 5000 })], 200, goals, now);
  assert.equal(pick.workout.name, "Endurance 60");
  assert.equal(totalDuration(pick.workout), 60 * 60);
  assert.ok(totalDuration(pick.alternative) < totalDuration(pick.workout));
});

test("an open step on pace, a finished goal and a lap goal do not call for extra volume", () => {
  const history = [ride(8, { distanceM: 40000 })];
  for (const g of [goal, { ...goal, endMs: day(10) }, { ...goal, kind: "lap" }]) {
    assert.equal(suggestWorkout(history, 200, { goals: [g] }, now).workout.name, "Sweet Spot 3×8");
  }
});

test("a hard day raises the difficulty of an imported workout with targets relative to FTP", () => {
  const imported = parseZwo('<workout_file><workout><SteadyState Duration="1800" Power="0.90"/></workout></workout_file>');
  const fresh = suggestWorkout([ride(8)], 200, none, now);
  const tired = suggestWorkout([ride(10, { weightedPower: 190 })], 200, none, now);
  assert.equal(workoutDifficulty(imported, fresh.fatigued), "moderate");
  assert.equal(workoutDifficulty(imported, tired.fatigued), "hard");
  assert.equal(workoutDifficulty(PRESET_WORKOUTS.find((w) => w.name === "VO2max 5×3"), false), "hard");
});

test("a long ramp counts what it asks for, not the square of its average", () => {
  const ramp = { segments: [{ durationS: 8000, from: 0, to: 0.75 }] }; // 41.7 points; its average squared gives 31.3
  assert.equal(workoutDifficulty(ramp, false), "moderate");
});

test("free riding adds nothing to a workout's difficulty, as in the builder's load", () => {
  const free = parseZwo('<workout_file><workout><FreeRide Duration="7200"/></workout></workout_file>');
  assert.equal(workoutDifficulty(free, false), "easy");
});

test("the last fourteen local dates include today, ignoring future and simulated records", () => {
  const pick = suggestWorkout([ride(-3), ride(9, { device: "sim" }), ride(12)], 200, none, now);
  assert.equal(pick.workout.name, "Easy spin 30");
  assert.equal(suggestWorkout([ride(-2)], 200, none, now).workout.name, "Sweet Spot 3×8");
});

test("an easy week on the goal calendar never calls for the longer session", () => {
  const state = { goals: [goal], rhythmStartMs: day(7 - 21) };
  const pick = suggestWorkout([ride(8, { distanceM: 5000, weightedPower: 180 })], 200, state, now);
  assert.equal(pick.workout.name, "Endurance 45");
});
