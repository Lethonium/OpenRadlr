import { test } from "node:test";
import assert from "node:assert/strict";
import { beginVariant, benchSpots, benchVariants, currentVariant, finished, recordVariant, resumeRun, startRun } from "../public/js/bench/benchPlan.js";

test("a quick run measures every level with nothing switched off", () => {
  assert.deepEqual(benchVariants("quick", "medium"), [
    { level: "low", off: [] },
    { level: "medium", off: [] },
    { level: "high", off: [] },
    { level: "ultra", off: [] },
  ]);
});

test("a full run adds the reference level once per effect it draws", () => {
  const extra = benchVariants("full", "medium").slice(4);
  assert.deepEqual(extra, [
    { level: "medium", off: ["ssao"] },
    { level: "medium", off: ["bloom"] },
    { level: "medium", off: ["shadows"] },
    { level: "medium", off: ["msaa"] },
    { level: "medium", off: ["preload"] },
    { level: "medium", off: ["impostors"] },
  ]);
});

test("dynamic resolution is never a variant: every run has it off", () => {
  assert.ok(benchVariants("full", "high").every((v) => !v.off.includes("dynres")));
});

test("an unknown reference level is medium", () => {
  assert.deepEqual(benchVariants("full", "nonsense"), benchVariants("full", "medium"));
});

test("the stretches start at 15, 50 and 80 per cent of the route", () => {
  assert.deepEqual(benchSpots(10_000, 120), [1500, 5000, 8000]);
});

test("a stretch near the end starts early enough to be ridden whole", () => {
  assert.deepEqual(benchSpots(500, 120), [75, 250, 380]);
});

test("a route shorter than a stretch starts every stretch at its start", () => {
  assert.deepEqual(benchSpots(80, 120), [0, 0, 0]);
});

const run = () => startRun({ mode: "quick", ref: "medium", route: null, startedAt: "2026-11-29T10:00:00Z" });

test("a new run starts at its first variant", () => {
  assert.deepEqual(currentVariant(run()), { level: "low", off: [] });
  assert.equal(finished(run()), false);
});

test("a recorded variant moves the run to the next", () => {
  const next = recordVariant(beginVariant(run()), { level: "low", off: [], verdict: "60" });
  assert.deepEqual(currentVariant(next), { level: "medium", off: [] });
});

test("a run with every variant recorded is finished", () => {
  let state = run();
  for (let i = 0; i < 4; i += 1) state = recordVariant(beginVariant(state), { ...currentVariant(state) });
  assert.equal(finished(state), true);
  assert.equal(currentVariant(state), null);
});

test("a variant begun but never recorded was lost to a crash and is recorded as such", () => {
  const resumed = resumeRun(beginVariant(run()));
  assert.equal(resumed.results.length, 1);
  assert.equal(resumed.results[0].crashed, true);
  assert.equal(resumed.results[0].level, "low");
  assert.deepEqual(currentVariant(resumed), { level: "medium", off: [] });
});

test("resuming a run between variants changes nothing", () => {
  const state = recordVariant(beginVariant(run()), { level: "low", off: [] });
  assert.deepEqual(resumeRun(state), state);
});

test("the run state survives JSON", () => {
  const state = beginVariant(run());
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});
