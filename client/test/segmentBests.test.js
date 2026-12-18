import { test } from "node:test";
import assert from "node:assert/strict";
import { PaddleTrainer, SimulatedTrainer, hasRealPowerSource } from "../public/js/ble/devices.js";
import { loadSegmentBests, recordSegment } from "../public/js/profile/segmentBests.js";
import { segmentLine } from "../public/js/view/hud.js";
import { fakeScheduler } from "./helpers.js";

const sprint = { id: "road:sprint:100:320", type: "sprint", name: "Yaiza", startM: 100 };
const climb = { id: "road:climb:3000:600", type: "climb", startM: 3000 };

test("the next effort reads the previous best from storage, keeping only improvements", () => {
  const entries = new Map();
  const open = () => ({ getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) });
  assert.equal(recordSegment(open(), sprint.id, 30, { measured: true }), null);
  assert.equal(recordSegment(open(), sprint.id, 33, { measured: true }), 30);
  assert.equal(recordSegment(open(), sprint.id, 29.6, { measured: true }), 30);
  assert.equal(recordSegment(open(), climb.id, 80, { measured: true }), null);
  assert.deepEqual(loadSegmentBests(open()), { [sprint.id]: 29.6, [climb.id]: 80 });
});

for (const [source, Trainer] of [["the simulator", SimulatedTrainer], ["phone paddles", PaddleTrainer]]) {
  test(`a ride with ${source} shows a time without setting or replacing a measured best`, () => {
    const measured = hasRealPowerSource(new Trainer(fakeScheduler()));
    let data = JSON.stringify({ [sprint.id]: 30 });
    const storage = { getItem: () => data, setItem: (_, value) => { data = value; } };
    const previous = recordSegment(storage, sprint.id, 20, { measured });
    recordSegment(storage, climb.id, 50, { measured });
    assert.deepEqual(loadSegmentBests(storage), { [sprint.id]: 30 });
    assert.equal(segmentLine(sprint, 20, previous), "Yaiza · 20.0 s · not saved");
  });
}

test("a full store still allows the ticker to show the time without promising a best", () => {
  const storage = { getItem: () => "{", setItem() { throw new Error("full"); } };
  assert.equal(segmentLine(sprint, 26, recordSegment(storage, sprint.id, 26, { measured: true })), "Yaiza · 26.0 s · not saved");
});

test("the ticker distinguishes a best, a tie and time off the best", () => {
  assert.equal(segmentLine(sprint, 26.2, null), "Yaiza · 26.2 s · New personal best!");
  assert.equal(segmentLine(sprint, 25.7, 26.2), "Yaiza · 25.7 s · New personal best!");
  assert.equal(segmentLine(sprint, 26.2, 26.2), "Yaiza · 26.2 s · Matched your best");
  assert.equal(segmentLine(climb, 402, 390), "KOM 3.00 km · 6:42 · 12.0 s off your best");
});
