import { test } from "node:test";
import assert from "node:assert/strict";
import { benchReport, effectCosts, stutterCauses } from "../public/js/bench/benchReport.js";

const header = {
  started: "2026-11-29T10:00:00.000Z",
  mode: "full",
  build: "0.2.0 abc1234",
  route: "rolling-hills",
  device: "Mozilla/5.0 (Linux; Android 13)",
  gpu: "Adreno (TM) 618",
  cores: 8,
  memory: "4 GB",
  screen: "1280x800 css, 2x",
  refreshHz: 60,
  gpuTimer: true,
};

const summary = (over) => ({ frames: 1800, p50: 16.7, p95: 17.2, p99: 18.4, max: 24, stutters: 0, over60: 0.01, over30: 0, cpu: 3.1, gpu: 8.2, ...over });
const result = (level, off, over = {}, extra = {}) => ({ level, off, summary: summary(over), verdict: "60", headroom: 0.49, calls: 180, triangles: 210_000, readyMs: 4200, spots: [], ...extra });

test("the report opens with the device and the build", () => {
  const text = benchReport(header, []);
  assert.match(text, /OpenRadlr performance bench · full/);
  assert.match(text, /0\.2\.0 abc1234/);
  assert.match(text, /Adreno \(TM\) 618/);
  assert.match(text, /60 Hz/);
  assert.match(text, /GPU timer yes/);
});

test("each level gets a line with its verdict and frame times", () => {
  const text = benchReport(header, [result("low", [])]);
  const line = text.split("\n").find((l) => l.startsWith("low "));
  assert.ok(line, text);
  assert.match(line, /\b60\b/);
  assert.match(line, /17\.2/);
  assert.match(line, /49%/);
  assert.match(line, /210k/);
});

test("a level without GPU times shows a dash for them", () => {
  const text = benchReport({ ...header, gpuTimer: false }, [result("low", [], { gpu: null })]);
  const line = text.split("\n").find((l) => l.startsWith("low "));
  assert.match(line, / - /);
});

test("a crashed variant says so", () => {
  const text = benchReport(header, [{ level: "ultra", off: [], crashed: true }]);
  assert.match(text, /ultra\s+crashed/);
});

test("a variant whose world never got ready says so", () => {
  const text = benchReport(header, [{ level: "high", off: [], timedOut: true, readyMs: 90_000 }]);
  assert.match(text, /high\s+not ready after 90 s/);
});

test("effect costs are what switching each off saves against the reference", () => {
  const results = [result("medium", [], { gpu: 12, p95: 30 }), result("medium", ["ssao"], { gpu: 8.5, p95: 20 }), result("medium", ["bloom"], { gpu: 11, p95: 29 })];
  assert.deepEqual(effectCosts(results, "medium"), [
    { name: "ssao", gpuMs: 3.5, cpuMs: 0, p95Ms: 10 },
    { name: "bloom", gpuMs: 1, cpuMs: 0, p95Ms: 1 },
  ]);
});

test("effect costs are sorted, the costliest first", () => {
  const results = [result("medium", [], { gpu: 12 }), result("medium", ["bloom"], { gpu: 11 }), result("medium", ["ssao"], { gpu: 8 })];
  assert.deepEqual(effectCosts(results, "medium").map((c) => c.name), ["ssao", "bloom"]);
});

test("there are no effect costs without the reference measured", () => {
  assert.deepEqual(effectCosts([result("medium", ["ssao"])], "medium"), []);
});

test("a full report lists the effects at the reference level", () => {
  const results = [result("medium", [], { gpu: 12 }), result("medium", ["ssao"], { gpu: 8.5 })];
  const text = benchReport({ ...header, ref: "medium" }, results);
  assert.match(text, /Effects at medium/);
  assert.match(text, /ssao\s+gpu 3\.5 ms/);
});

test("the effect variants are not listed as levels", () => {
  const results = [result("medium", []), result("medium", ["ssao"])];
  const text = benchReport({ ...header, ref: "medium" }, results);
  assert.equal(text.split("\n").filter((l) => l.startsWith("medium ")).length, 1);
});

test("a variant that failed says why", () => {
  const text = benchReport(header, [{ level: "low", off: [], error: "route default: HTTP 503" }]);
  assert.match(text, /low\s+failed: route default: HTTP 503/);
});

test("a level's second line says what resolution was drawn and how each stretch went", () => {
  const spots = [{ at: 1500, summary: summary({ p95: 17.1, stutters: 0 }) }, { at: 5000, summary: summary({ p95: 40, stutters: 2 }) }];
  const text = benchReport(header, [result("low", [], {}, { drawn: "1280x800", spots })]);
  assert.match(text, /drawn 1280x800 · 1\.5 km p95 17\.1 stut 0 · 5\.0 km p95 40\.0 stut 2/);
});

test("an effect variant that crashed is listed under the effects", () => {
  const results = [result("medium", [], { gpu: 12 }), { level: "medium", off: ["ssao"], crashed: true }];
  const text = benchReport({ ...header, ref: "medium" }, results);
  assert.match(text, /\nssao\s+crashed/);
});

test("stutter causes are tallied over the stretches, the commonest first", () => {
  const spots = [{ stutters: [{ tags: ["upload"] }, { tags: ["?"] }] }, { stutters: [{ tags: ["upload", "shaders"] }] }];
  assert.equal(stutterCauses(spots), "upload 2 · ? 1 · shaders 1");
});

test("stretches without stutters have no causes", () => {
  assert.equal(stutterCauses([{ stutters: [] }, {}]), null);
});

test("a level with stutters says what the frames before them did", () => {
  const spots = [{ at: 1500, summary: summary({ stutters: 1 }), stutters: [{ tags: ["upload"] }] }];
  const text = benchReport(header, [result("low", [], { stutters: 1 }, { spots })]);
  assert.match(text, /stutters after: upload 1/);
});

test("a stopped run says how far it got", () => {
  const text = benchReport({ ...header, stopped: { done: 2, of: 4 } }, [result("low", [])]);
  assert.match(text, /stopped after 2 of 4 variants/);
});

test("the GPU's limits are in the header when known", () => {
  const text = benchReport({ ...header, maxTexture: 4096, highp: false }, []);
  assert.match(text, /max texture 4096 · fragment highp no/);
});
