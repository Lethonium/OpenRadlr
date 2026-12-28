import { test } from "node:test";
import assert from "node:assert/strict";
import { t } from "../public/js/i18n/i18n.js";
import { PLANS } from "../public/js/profile/planLibrary.js";
import { createTrainingPlan, PLAN_KEY } from "../public/js/profile/planSchedule.js";
import { eventCountdown, eventHint } from "../public/js/view/planView.js";
import { riderStorage } from "../public/js/profile/riderStorage.js";
import { TrainingControl } from "../public/js/ride/trainingControl.js";
import { PRESET_WORKOUTS, totalDuration } from "../public/js/ride/workout.js";

test("each multi-week plan has a unique id and a translated name", () => {
  assert.ok(PLANS.length >= 3);
  assert.equal(new Set(PLANS.map((plan) => plan.id)).size, PLANS.length);
  for (const { id, nameKey, weeks } of PLANS) {
    assert.match(id, /^[a-z]+$/);
    assert.equal(nameKey, `plans.${id}`);
    assert.notEqual(t(nameKey), nameKey);
    assert.ok(Array.isArray(weeks) && weeks.length > 1);
  }
});

test("every week maps weekdays from 1 to 7 to unambiguous built-in workouts", () => {
  for (const { weeks } of PLANS) {
    for (const week of weeks) {
      assert.ok(Object.keys(week).length);
      for (const [day, name] of Object.entries(week)) {
        assert.match(day, /^[1-7]$/);
        assert.equal(PRESET_WORKOUTS.filter((preset) => preset.name === name).length, 1, name);
      }
    }
  }
});

const march = (day, hour = 12) => new Date(2026, 2, day, hour).getTime();
function setup() {
  const data = new Map();
  const raw = { getItem: (key) => data.get(key) ?? null, setItem: (key, value) => data.set(key, value), removeItem: (key) => data.delete(key) };
  const clock = { now: march(4), rider: "main" };
  const storage = riderStorage(raw, () => clock.rider);
  const load = () => createTrainingPlan({ storage, now: () => clock.now });
  const plan = load();
  plan.start("return");
  const first = plan.read().sessions[0];
  const training = new TrainingControl({ ftp: 260, canControl: false });
  return { plan, load, clock, storage, first, training };
}

test("a missed session moves to Sunday and stays there after reopening the profile", () => {
  const { plan, first, load } = setup();
  assert.ok(first.day < 3);
  assert.equal(plan.move(first, 7), true);
  const moved = load().read().sessions.at(-1);
  assert.equal(moved.day, 7);
  assert.equal(moved.workout, first.workout);
});

test("a move cannot leave this week", () => {
  const { plan, first } = setup();
  for (const day of [0, 8, 2.5]) assert.equal(plan.move(first, day), false);
  assert.deepEqual(plan.read().sessions[0], first);
});

test("Monday brings a new week and an old button can no longer move or start a session", () => {
  const { plan, first, clock, training } = setup();
  clock.now = march(9, 0);
  assert.equal(plan.read().week, 2);
  assert.equal(plan.move(first, 5), false);
  assert.equal(plan.ride(first, training), false);
  assert.equal(training.workout, null);
});

test("the plan keeps a final count without carrying missed sessions into another week", () => {
  const { plan, clock } = setup();
  clock.now = march(30, 0);
  assert.equal(plan.read().finished, true);
  assert.deepEqual(plan.read().sessions, []);
  plan.leave(plan.read());
  assert.equal(plan.read(), null);
});

test("switching riders never exposes another rider's plan", () => {
  const { plan, clock } = setup();
  clock.rider = "other";
  assert.equal(plan.read(), null);
});

test("unreadable or unknown schedules are ignored", () => {
  const { plan, storage } = setup();
  const active = JSON.parse(storage.getItem(PLAN_KEY));
  for (const broken of ["{", JSON.stringify({ ...active, id: "other" }), JSON.stringify({ ...active, startedAt: 1e99 })]) {
    storage.setItem(PLAN_KEY, broken);
    assert.equal(plan.read(), null);
  }
});

test("a blocked write does not pretend to have started a plan", () => {
  const storage = riderStorage(null, () => "main");
  const plan = createTrainingPlan({ storage, now: () => march(4) });
  assert.equal(plan.start("return"), false);
});

test("a planned guided session uses the current FTP and only credits the selected slot", () => {
  const { plan, training, first, load } = setup();
  assert.equal(plan.ride(first, training), true);
  assert.equal(training.workout, first.workout);
  assert.equal(training.targetWatts(), Math.round(first.workout.segments[0].from * 260));
  training.tick(0);
  assert.equal(plan.read().done, 0);
  training.tick(totalDuration(first.workout));
  assert.equal(load().read().done, 1);
  assert.equal(plan.read().sessions[0].done, true);
  assert.equal(plan.move(first, 5), false);
  assert.equal(plan.ride(first, training), false);
});

test("skipping a block leaves the session open even if the player reaches the end", () => {
  const { plan, training, first } = setup();
  plan.ride(first, training);
  training.tick(0);
  training.skipSegment();
  training.tick(totalDuration(first.workout));
  assert.equal(plan.read().done, 0);
});

test("stopping and then riding the same workout outside the plan never checks it off", () => {
  const { plan, training, first } = setup();
  plan.ride(first, training);
  training.stopWorkout();
  training.startWorkout(first.workout);
  training.tick(0);
  training.tick(totalDuration(first.workout));
  assert.equal(plan.read().done, 0);
});

test("a Sunday session ending on Monday still belongs to Sunday", () => {
  const { plan, training, first, clock } = setup();
  clock.now = march(8, 23);
  plan.ride(first, training);
  training.tick(0);
  clock.now = march(9, 0);
  training.tick(totalDuration(first.workout));
  assert.equal(plan.read().done, 1);
  assert.ok(plan.read().sessions.every((session) => !session.done));
});

test("another device replacing a plan during a ride cannot credit the new plan", () => {
  const { plan, training, first, clock } = setup();
  plan.ride(first, training);
  training.tick(0);
  plan.leave(plan.read());
  clock.now++;
  plan.start("return");
  training.tick(totalDuration(first.workout));
  assert.equal(plan.read().done, 0);
});

test("a stale choice cannot replace a current plan without leaving it first", () => {
  const { plan } = setup();
  assert.equal(plan.start("ftp"), false);
  assert.equal(plan.read().plan.id, "return");
});

test("a session never interrupts a running workout", () => {
  const { plan, first, training } = setup();
  const other = PRESET_WORKOUTS.at(-1);
  training.startWorkout(other);
  assert.equal(plan.ride(first, training), false);
  assert.equal(training.workout, other);
});

test("a paused ERG workout earns credit only after riding the full duration", () => {
  const { plan, first } = setup();
  const training = new TrainingControl({ ftp: 230 });
  plan.ride(first, training);
  const duration = totalDuration(first.workout);
  training.tick(0, { cadence: 0 });
  training.tick(duration, { cadence: 90 });
  assert.equal(plan.read().done, 0);
  training.tick(duration * 2, { cadence: 90 });
  assert.equal(plan.read().done, 1);
});

test("a stale leave confirmation cannot delete a replacement from another device", () => {
  const { plan } = setup();
  const old = plan.read();
  plan.leave(old);
  plan.start("climbing");
  assert.equal(plan.leave(old), false);
  assert.equal(plan.read().plan.id, "climbing");
});

// Towards an event: "climbing" has six weeks, plus the easier one the event is in.
function towards(event, { now = march(4), id = "climbing" } = {}) {
  const { load, clock, storage, plan } = setup();
  plan.leave(plan.read());
  clock.now = now;
  const started = plan.start(id, { event });
  return { started, read: () => load().read(), at: (time) => { clock.now = time; return load().read(); }, plan, clock, storage };
}
const day = (month, date) => new Date(2026, month - 1, date, 12).getTime();
const midnight = (month, date) => new Date(2026, month - 1, date).getTime();
const names = ({ sessions }) => sessions.map((s) => `${s.day} ${s.workout.name}`);

test("without an event a plan starts this week and has no easier week added", () => {
  const { plan } = setup();
  const read = plan.read();
  assert.deepEqual([read.week, read.weeks, read.total, read.event, read.startsAt, read.skipped], [1, 4, 9, null, null, 0]);
});

test("with more time than the plan needs it waits, then ends in the event's week", () => {
  const { read, at } = towards("2026-05-16");
  assert.equal(read().startsAt, midnight(3, 30));
  assert.deepEqual(read().sessions, []);
  assert.equal(read().finished, false);
  const first = at(day(3, 30));
  assert.deepEqual([first.week, first.weeks, first.startsAt], [1, 7, null]);
  assert.deepEqual(names(first), ["2 Endurance 45", "4 Sweet Spot 3×8", "7 Endurance 45"]);
  assert.deepEqual(names(at(day(5, 12))), ["2 Endurance 45", "4 Recovery 20"]);
  assert.equal(at(day(5, 18)).finished, true);
});

test("with less time the early weeks are left out and don't count as missed", () => {
  const { read } = towards("2026-03-28");
  const now = read();
  assert.deepEqual([now.skipped, now.week, now.weeks, now.startsAt], [3, 4, 7, null]);
  assert.deepEqual(names(now), ["2 Endurance 45", "7 Endurance 45"]);
  assert.equal(now.total, 2 + 3 + 3 + 2);
});

test("the last week has no session on the event's day or after it", () => {
  assert.deepEqual(names(towards("2026-03-05", { now: march(2) }).read()), ["2 Endurance 45"]);
});

test("an event early in the week makes the week before it the easier one", () => {
  const { at } = towards("2026-03-17");
  assert.deepEqual(names(at(day(3, 10))), ["2 Endurance 45", "4 Recovery 20"]);
  assert.equal(at(day(3, 16)).finished, true);
});

test("a past, too early or unreadable date starts no plan", () => {
  for (const event of ["2026-03-03", "2026-03-04", "2025-05-16", "2026-02-31", "soon", ""]) assert.equal(towards(event).started, false, event);
});

test("no plan starts once the last session's day before the event is over", () => {
  // Friday March 6 has sessions on Tuesday and Thursday.
  const started = (now) => towards("2026-03-06", { now }).started;
  assert.deepEqual([started(march(5)), started(march(6))], [true, false]);
  assert.equal(towards("2026-03-07", { now: march(6) }).started, false);
});

test("a preview says how a date would work out without starting anything", () => {
  const { plan } = setup();
  plan.leave(plan.read());
  assert.deepEqual(plan.preview("climbing", "2026-05-16"), { startsAt: midnight(3, 30), skipped: 0, weeks: 6 });
  assert.deepEqual(plan.preview("climbing", "2026-03-28"), { startsAt: null, skipped: 3, weeks: 6 });
  assert.equal(plan.preview("climbing", "2026-03-04"), null);
  assert.equal(plan.read(), null);
});

test("the days until the event count calendar days, also over a clock change", () => {
  const { read, at } = towards("2026-05-16");
  assert.equal(read().event.daysLeft, 73);
  assert.equal(at(new Date(2026, 4, 15, 23, 59).getTime()).event.daysLeft, 1);
  assert.equal(at(day(5, 16)).event.daysLeft, 0);
});

test("moving and finishing sessions keeps the event", () => {
  const { plan, read } = towards("2026-03-28");
  assert.equal(plan.move(read().sessions[0], 5), true);
  assert.equal(read().event.date, "2026-03-28");
  assert.equal(read().sessions[0].day, 5);
});

test("a damaged event date in a stored plan falls back to a plan without one", () => {
  const { storage, read } = towards("2026-05-16");
  storage.setItem(PLAN_KEY, JSON.stringify({ ...JSON.parse(storage.getItem(PLAN_KEY)), event: "x" }));
  assert.equal(read().event, null);
  assert.equal(read().week, 1);
});

test("the event texts say what happens to the plan and how long is left", () => {
  assert.equal(eventHint(null), "This date is too soon for a plan. Choose a later one.");
  assert.match(eventHint({ startsAt: midnight(3, 30), skipped: 0, weeks: 6 }), /starts on March 30 /);
  assert.match(eventHint({ startsAt: null, skipped: 0, weeks: 6 }), /^Your plan ends/);
  assert.match(eventHint({ startsAt: null, skipped: 1, weeks: 6 }), /all 6 weeks, so your plan leaves out the first one/);
  assert.match(eventHint({ startsAt: null, skipped: 3, weeks: 6 }), /the first 3\./);
  assert.match(eventHint({ startsAt: null, skipped: 6, weeks: 6 }), /only the easier last week/);
  const event = (daysLeft) => eventCountdown({ at: midnight(5, 16), daysLeft });
  assert.deepEqual([event(2), event(1), event(-1), eventCountdown(null)], ["2 days until your event on May 16", "1 day until your event on May 16", "", ""]);
  assert.match(event(0), /today/);
});
