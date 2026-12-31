import assert from "node:assert/strict";
import { test } from "node:test";
import { loadWorkouts, saveWorkout, setWorkoutEntry, WORKOUTS_KEY, workoutEntries } from "../public/js/profile/workoutLibrary.js";
import { syncWorkouts } from "../public/js/profile/workoutSync.js";

function memory() {
  const map = new Map();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => map.set(key, String(value)),
    key: (i) => [...map.keys()][i] ?? null,
    get length() { return map.size; },
  };
}

const xml = (power) =>
  `<workout_file><name>W</name><workout><SteadyState Duration="60" Power="${power}"/></workout></workout_file>`;
const digest = async (text) => text;

function account(entries = []) {
  const stored = new Map(entries.map((entry) => [entry.id, { ...entry }]));
  const state = { stored, puts: [], failures: new Map() };
  return {
    state,
    async workouts() {
      return {
        entries: await Promise.all([...stored.values()].map(async ({ id, at, xml: body }) => ({
          id, at, updated_s: 0, hash: body === null ? null : await digest(body), deleted: body === null,
        }))),
      };
    },
    async workout(id) {
      const entry = stored.get(id);
      if (!entry) throw Object.assign(new Error("not found"), { code: "not_found", status: 404 });
      return { ...entry };
    },
    async putWorkout(id, entry) {
      const failure = state.failures.get(id);
      if (failure) throw failure;
      state.puts.push({ id, ...entry });
      const existing = stored.get(id);
      if (existing && entry.at <= existing.at) return { ...existing };
      const next = { id, at: entry.at, xml: entry.xml };
      stored.set(id, next);
      return { ...next };
    },
  };
}

const puts = (storage, id, at, body) => setWorkoutEntry(storage, { id, at, xml: body });
const entry = (storage, id) => workoutEntries(storage).get(id);

test("a first sync uploads local workouts and pulls the account's others", async () => {
  const storage = memory();
  const service = account([{ id: "b", at: 200, xml: xml("0.5") }]);
  puts(storage, "a", 100, xml("1"));
  assert.equal(await syncWorkouts({ storage, account: service, digest }), true);
  assert.deepEqual(service.state.puts, [{ id: "a", at: 100, xml: xml("1") }]);
  assert.deepEqual([...workoutEntries(storage).keys()].sort(), ["a", "b"]);
  assert.equal(entry(storage, "b").xml, xml("0.5"));
  assert.equal(await syncWorkouts({ storage, account: service, digest }), false);
});

test("newer wins on both sides and a tie keeps the server's copy", async () => {
  const storage = memory();
  const service = account([
    { id: "a", at: 200, xml: xml("0.5") },
    { id: "b", at: 200, xml: xml("0.5") },
    { id: "c", at: 100, xml: xml("0.5") },
  ]);
  puts(storage, "a", 100, xml("1"));
  puts(storage, "b", 300, xml("1"));
  puts(storage, "c", 100, xml("1"));
  await syncWorkouts({ storage, account: service, digest });
  assert.equal(entry(storage, "a").xml, xml("0.5"));
  assert.equal(service.state.stored.get("b").xml, xml("1"));
  assert.equal(entry(storage, "b").xml, xml("1"));
  assert.equal(entry(storage, "c").xml, xml("0.5"));
});

test("tombstones remove workouts and stop older copies coming back", async () => {
  const storage = memory();
  const service = account([
    { id: "d", at: 500, xml: null },
    { id: "e", at: 500, xml: xml("1") },
  ]);
  puts(storage, "d", 100, xml("1"));
  puts(storage, "e", 600, null);
  await syncWorkouts({ storage, account: service, digest });
  assert.equal(entry(storage, "d").xml, null);
  assert.deepEqual(loadWorkouts(storage), []);
  assert.equal(service.state.stored.get("e").xml, null);
  await syncWorkouts({ storage, account: service, digest });
  assert.equal(service.state.stored.get("e").xml, null);
});

test("a damaged server entry is skipped without stopping the rest", async () => {
  const storage = memory();
  const service = account([
    { id: "a", at: 500, xml: "not a workout" },
    { id: "b", at: 500, xml: xml("0.5") },
  ]);
  puts(storage, "a", 100, xml("1"));
  assert.equal(await syncWorkouts({ storage, account: service, digest }), true);
  assert.equal(entry(storage, "a").xml, xml("1"));
  assert.equal(entry(storage, "b").xml, xml("0.5"));
});

test("one refused entry doesn't stop the others and reports the failure", async () => {
  const storage = memory();
  const service = account();
  service.state.failures.set("a", Object.assign(new Error("too big"), { code: "too_big", status: 413 }));
  puts(storage, "a", 100, xml("1"));
  puts(storage, "b", 100, xml("0.5"));
  await assert.rejects(syncWorkouts({ storage, account: service, digest }), (error) => {
    assert.equal(error.code, "too_big");
    assert.equal(error.changed, false);
    return true;
  });
  assert.equal(service.state.stored.get("b").xml, xml("0.5"));
});

test("the stored entry is kept in the library's shape", async () => {
  const storage = memory();
  const service = account();
  await service.putWorkout("a", { at: 100, xml: xml("1") });
  const before = storage.getItem(WORKOUTS_KEY);
  assert.equal(await syncWorkouts({ storage, account: service, digest }), true);
  assert.equal(entry(storage, "a").id, "a");
  assert.deepEqual(Object.keys(entry(storage, "a")), ["id", "at", "xml"]);
  assert.notEqual(storage.getItem(WORKOUTS_KEY), before);
  assert.equal(await syncWorkouts({ storage, account: service, digest }), false);
});

test("a locally saved edit is pushed in the library's canonical XML", async () => {
  const storage = memory();
  const service = account();
  saveWorkout(storage, "a", { name: "Hill", blocks: [{ kind: "steady", durationS: 60, from: 1 }] }, 100);
  await syncWorkouts({ storage, account: service, digest });
  assert.match(service.state.stored.get("a").xml, /<name>Hill<\/name>/);
  assert.equal(loadWorkouts(storage)[0].name, "Hill");
});
