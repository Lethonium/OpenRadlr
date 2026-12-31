import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { boatAt, firstReachable, untilDeparture, untilLanding } from "../public/js/ride/ferryTimetable.js";

/** The server's test reads the same file (server/crates/server/tests/ferry_timetable.rs). */
const CASES = JSON.parse(readFileSync(new URL("ferryTimetable.json", import.meta.url), "utf8"));

for (const [roundS, boat, side, from, share] of CASES) {
  test(`boat ${boat} at ${roundS} s`, () => {
    const at = boatAt(roundS, boat);
    if (side !== null) return assert.deepEqual(at, { side });
    assert.equal(at.from, from);
    assert.ok(Math.abs(at.share - share) < 1e-6, `${at.share}`);
  });
}

test("the round begins again after ten minutes", () => assert.deepEqual(boatAt(650, 0), boatAt(50, 0)));

test("there are never two boats in one harbour", () => {
  for (let t = 0; t < 600; t += 0.5) {
    const [a, b] = [boatAt(t, 0), boatAt(t, 1)];
    assert.ok(a.side === undefined || a.side !== b.side, `${t} s`);
  }
});

test("a boat sets off and arrives gently", () => {
  const metres = (t) => boatAt(t, 0).share * 2000;
  assert.ok(metres(1) < 1);
  assert.ok(2000 - metres(199) < 1);
});

test("a boat leaves every five minutes", () => assert.deepEqual([0, 0.5, 299, 300.5].map(untilDeparture), [300, 299.5, 1, 299.5]));

test("who needs longer than is left takes the next boat", () => assert.deepEqual([firstReachable(170, 100), firstReachable(250, 100)], [130, 350]));

test("a boat at sea lands 200 s after it left", () => assert.deepEqual([0.5, 150, 420].map(untilLanding), [199.5, 50, 80]));

test("a boat that is there does not land any more", () => assert.equal(untilLanding(250), 0));
