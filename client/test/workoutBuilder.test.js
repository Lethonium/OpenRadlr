import assert from "node:assert/strict";
import { test } from "node:test";
import { parseZwo, plannedLoad, totalDuration, workoutFromBlocks, workoutName } from "../public/js/ride/workout.js";
import { TrainingControl } from "../public/js/ride/trainingControl.js";
import { newBlock, moveBlock, copyBlock, toZwo } from "../public/js/ride/workoutBuilder.js";
import { loadWorkouts, saveWorkout, WORKOUTS_KEY } from "../public/js/profile/workoutLibrary.js";
import { adoptSnapshots } from "../public/js/profile/snapshotSync.js";
import { backupSnapshot } from "../public/js/profile/localData.js";
import { riderStorage } from "../public/js/profile/riderStorage.js";

test("a cadence hint follows each effort into the workout", () => {
  const workout = parseZwo('<workout_file><workout><IntervalsT Repeat="2" OnDuration="15" OffDuration="30" OnPower="1.25" OffPower="0.5" Cadence="95" CadenceResting="70"/></workout></workout_file>');
  assert.deepEqual(workout.segments.map((s) => s.cadence), [95, 70, 95, 70]);
});

test("a free block restores the road until ERG resumes", () => {
  const control = new TrainingControl({ ftp: 220 });
  control.startWorkout(parseZwo('<workout_file><workout><FreeRide Duration="60"/><SteadyState Duration="10" Power="1"/></workout></workout_file>'));
  control.tick(0);
  assert.equal(control.targetWatts(), null);
  assert.deepEqual(control.command(() => ({ grade: 3 })), { grade: 3 });
  control.tick(60);
  assert.deepEqual(control.command(() => ({ grade: 3 })), { power: 220 });
});

const draft = {
  name: 'Ana & <Jo> "90%"',
  description: "Build & recover",
  blocks: [
    newBlock("warmup"),
    { ...newBlock("steady"), from: 211 / 225, cadence: 95 },
    { ...newBlock("intervals"), repeat: 3, cadence: 90, offCadence: 75 },
    newBlock("freeRide"),
    newBlock("cooldown"),
  ],
};

test("export and re-import preserve grouped intervals, ramps, cadence, watts and escaped names", () => {
  const workout = workoutFromBlocks(draft);
  const xml = toZwo(workout);
  assert.match(xml, /Ana &amp; &lt;Jo&gt;/);
  assert.match(xml, /<IntervalsT Repeat="3"/);
  assert.deepEqual(parseZwo(xml), workout);
  assert.equal(workout.segments.length, 10);
  assert.equal(Math.round(workout.segments[1].from * 225), 211);
});

test("a rider can give their workout the same name as a preset or a built-in property", () => {
  for (const name of ["Endurance 45", "constructor"]) assert.equal(workoutName(workoutFromBlocks({ ...draft, name })), name);
});

test("moving and duplicating a block leave the original alone", () => {
  const copy = copyBlock(draft.blocks, 2);
  copy[3].repeat = 5;
  const moved = moveBlock(copy, 3, 0);
  assert.equal(moved[0].repeat, 5);
  assert.equal(moved[3].repeat, 3);
  assert.equal(copy[0].kind, "warmup");
  assert.equal(draft.blocks.length, 5);
});

test("load integrates the squared target including ramps, skipping free time", () => {
  const workout = workoutFromBlocks({ name: "Step", blocks: [
    { kind: "warmup", durationS: 1800, from: 0, to: 1 },
    { kind: "steady", durationS: 1800, from: 1 },
    { kind: "freeRide", durationS: 600 },
  ] });
  assert.equal(plannedLoad(workout), 66.7);
  assert.equal(totalDuration(workout), 4200);
});

test("invalid power, duration and oversized intervals fail before expanding repeats", () => {
  for (const block of [
    { ...newBlock("steady"), from: 3.1 },
    { ...newBlock("steady"), durationS: 0 },
    { ...newBlock("intervals"), repeat: 1e10 },
    { ...newBlock("intervals"), repeat: 251 },
    { ...newBlock("freeRide"), durationS: 21601 },
  ]) assert.throws(() => workoutFromBlocks({ name: "Bad", blocks: [block] }));
});

function memory() {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, value),
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
}

test("workouts are saved and edited for just the active rider", () => {
  let rider = "main";
  const storage = riderStorage(memory(), () => rider);
  saveWorkout(storage, "a", draft, 100);
  saveWorkout(storage, "a", { ...draft, name: "Hill" }, 110);
  assert.deepEqual(loadWorkouts(storage).map((w) => w.name), ["Hill"]);
  rider = "other";
  assert.deepEqual(loadWorkouts(storage), []);
  rider = "main";
  saveWorkout(storage, "a", null, 110);
  assert.deepEqual(loadWorkouts(storage), []);
});

test("an unavailable store cannot silently claim it saved a workout", () => {
  assert.throws(() => saveWorkout(riderStorage(null, () => "main"), "a", draft, 100));
});

test("legacy snapshot workouts merge independent edits and carry deletions over older copies", async () => {
  const storage = memory(), other = memory();
  const snapshot = (source) => ({ settings: { [WORKOUTS_KEY]: source.getItem(WORKOUTS_KEY) } });
  const sync = async (source, target) => adoptSnapshots({ storage: target, now: 500, remotes: [{ snapshot: snapshot(source) }] });
  saveWorkout(storage, "a", draft, 100);
  saveWorkout(other, "b", draft, 200);
  assert.equal(await sync(storage, other), true);
  assert.equal(loadWorkouts(other).length, 2);
  saveWorkout(storage, "a", null, 300);
  await sync(other, storage);
  await sync(storage, other);
  assert.deepEqual(loadWorkouts(other).map((w) => w.id), ["b"]);
  assert.equal(await sync(other, storage), false);
});

test("a backup snapshot leaves custom workouts to the account library", async () => {
  const storage = memory();
  saveWorkout(storage, "a", draft, 100);
  const snapshot = await backupSnapshot({ storage, stores: { ghosts: { keys: async () => [] } }, now: 450 });
  assert.equal(snapshot.settings[WORKOUTS_KEY], undefined);
  assert.notEqual(storage.getItem(WORKOUTS_KEY), null);
});

test("a damaged entry does not overwrite a valid workout or prevent the rest syncing", async () => {
  const storage = memory();
  saveWorkout(storage, "a", draft, 100);
  const xml = toZwo(workoutFromBlocks({ ...draft, name: "Fresh" }));
  const remote = JSON.stringify([{ id: "a", at: 300, xml: "not a workout" }, { id: "b", at: 310, xml }]);
  await adoptSnapshots({ storage, now: 400, remotes: [{ snapshot: { settings: { [WORKOUTS_KEY]: remote } } }] });
  assert.deepEqual(loadWorkouts(storage).map((w) => w.name), [draft.name, "Fresh"]);
});

test("an import cannot request an unbounded number of intervals", () => {
  const xml = '<workout_file><workout><IntervalsT Repeat="1000000000" OnDuration="10" OnPower="1" OffDuration="5" OffPower=".5"/></workout></workout_file>';
  assert.throws(() => parseZwo(xml), /500/);
});
