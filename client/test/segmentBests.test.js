import { test } from "node:test";
import assert from "node:assert/strict";
import { loadSegmentBests, recordSegment } from "../public/js/profile/segmentBests.js";
import { segmentLine } from "../public/js/view/hud.js";

const sprint = { id: "road:sprint:100:320", type: "sprint", name: "Yaiza", startM: 100 };
const climb = { id: "road:climb:3000:600", type: "climb", startM: 3000 };

test("the next effort reads the previous best from storage, keeping only improvements", () => {
  const entries = new Map();
  const open = () => ({ getItem: (key) => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value) });
  assert.equal(recordSegment(open(), sprint.id, 30), null);
  assert.equal(recordSegment(open(), sprint.id, 33), 30);
  assert.equal(recordSegment(open(), sprint.id, 29.6), 30);
  assert.equal(recordSegment(open(), climb.id, 80), null);
  assert.deepEqual(loadSegmentBests(open()), { [sprint.id]: 29.6, [climb.id]: 80 });
});

test("a full store still allows the ticker to show the time without promising a best", () => {
  const storage = { getItem: () => "{", setItem() { throw new Error("full"); } };
  assert.equal(segmentLine(sprint, 26, recordSegment(storage, sprint.id, 26)), "Yaiza · 26.0 s · not saved");
});

test("the ticker distinguishes a best, a tie and time off the best", () => {
  assert.equal(segmentLine(sprint, 26.2, null), "Yaiza · 26.2 s · New personal best!");
  assert.equal(segmentLine(sprint, 25.7, 26.2), "Yaiza · 25.7 s · New personal best!");
  assert.equal(segmentLine(sprint, 26.2, 26.2), "Yaiza · 26.2 s · Matched your best");
  assert.equal(segmentLine(climb, 402, 390), "KOM 3.00 km · 6:42 · 12.0 s off your best");
});
