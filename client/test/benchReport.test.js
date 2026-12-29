import { test } from "node:test";
import assert from "node:assert/strict";
import { benchReport, variantCosts, stutterCauses } from "../public/js/bench/benchReport.js";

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
const result = (level, off, over = {}, extra = {}) => ({ level, off, hide: [], pixels: 1, label: off.length ? `${off[0]} off` : null, summary: summary(over), verdict: "60", headroom: 0.49, calls: 180, triangles: 210_000, readyMs: 4200, spots: [], ...extra });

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
  const text = benchReport(header, [{ level: "ultra", off: [], hide: [], pixels: 1, crashed: true }]);
  assert.match(text, /ultra\s+crashed/);
});

test("a variant whose world never got ready says so", () => {
  const text = benchReport(header, [{ level: "high", off: [], hide: [], pixels: 1, timedOut: true, readyMs: 90_000 }]);
  assert.match(text, /high\s+not ready after 90 s/);
});

test("effect costs are what switching each off saves against the reference", () => {
  const results = [result("medium", [], { gpu: 12, p95: 30 }), result("medium", ["ssao"], { gpu: 8.5, p95: 20 }), result("medium", ["bloom"], { gpu: 11, p95: 29 })];
  assert.deepEqual(variantCosts(results, "medium"), [
    { name: "ssao off", gpuMs: 3.5, cpuMs: 0, p95Ms: 10, triangles: 0, calls: 0, stutters: 0, verdict: "60" },
    { name: "bloom off", gpuMs: 1, cpuMs: 0, p95Ms: 1, triangles: 0, calls: 0, stutters: 0, verdict: "60" },
  ]);
});

test("effect costs are sorted, the costliest first", () => {
  const results = [result("medium", [], { gpu: 12 }), result("medium", ["bloom"], { gpu: 11 }), result("medium", ["ssao"], { gpu: 8 })];
  assert.deepEqual(variantCosts(results, "medium").map((c) => c.name), ["ssao off", "bloom off"]);
});

test("there are no effect costs without the reference measured", () => {
  assert.deepEqual(variantCosts([result("medium", ["ssao"])], "medium"), []);
});

test("a full report lists the effects at the reference level", () => {
  const results = [result("medium", [], { gpu: 12 }), result("medium", ["ssao"], { gpu: 8.5 })];
  const text = benchReport({ ...header, mode: "effects", ref: "medium" }, results);
  assert.match(text, /Effects at medium/);
  assert.match(text, /ssao off\s+gpu 3\.5 ms/);
});

test("the effect variants are not listed as levels", () => {
  const results = [result("medium", []), result("medium", ["ssao"])];
  const text = benchReport({ ...header, ref: "medium" }, results);
  assert.equal(text.split("\n").filter((l) => l.startsWith("medium ")).length, 1);
});

test("a variant that failed says why", () => {
  const text = benchReport(header, [{ level: "low", off: [], hide: [], pixels: 1, error: "route default: HTTP 503" }]);
  assert.match(text, /low\s+failed: route default: HTTP 503/);
});

test("a level's second line says what resolution was drawn and how each stretch went", () => {
  const spots = [{ at: 1500, summary: summary({ p95: 17.1, stutters: 0 }) }, { at: 5000, summary: summary({ p95: 40, stutters: 2 }) }];
  const text = benchReport(header, [result("low", [], {}, { drawn: "1280x800", spots })]);
  assert.match(text, /drawn 1280x800 · 1\.5 km p95 17\.1 stut 0 · 5\.0 km p95 40\.0 stut 2/);
});

test("a level's second line says the most memory it held: the JS heap and the GPU's estimate", () => {
  const text = benchReport(header, [result("low", [], {}, { drawn: "1280x800", memory: { heapMb: 212.4, glMb: 388.6 } })]);
  assert.match(text, /drawn 1280x800 · mem JS 212 · GPU 389 MB/);
});

test("an effect variant that crashed is listed under the effects", () => {
  const results = [result("medium", [], { gpu: 12 }), { level: "medium", off: ["ssao"], hide: [], pixels: 1, label: "ssao off", crashed: true }];
  const text = benchReport({ ...header, mode: "effects", ref: "medium" }, results);
  assert.match(text, /\nssao off\s+crashed/);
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

test("a level whose stretches compiled shaders names them", () => {
  const spots = [{ at: 3899, summary: summary({ stutters: 1 }), stutters: [{ tags: ["shaders"] }], compiled: [{ at: 3910, name: "crops/stalks" }] }];
  const text = benchReport(header, [result("low", [], { stutters: 1 }, { spots })]);
  assert.match(text, /\n {8}compiled: crops\/stalks at 3\.9 km/);
});

test("a stopped run says how far it got", () => {
  const text = benchReport({ ...header, stopped: { done: 2, of: 4 } }, [result("low", [])]);
  assert.match(text, /stopped after 2 of 4 variants/);
});

test("the GPU's limits are in the header when known", () => {
  const text = benchReport({ ...header, maxTexture: 4096, highp: false }, []);
  assert.match(text, /max texture 4096 · fragment highp no/);
});

test("a scenery run's costs are what leaving each group out saves", () => {
  const results = [result("medium", [], { gpu: 12 }), { ...result("medium", [], { gpu: 9 }), hide: ["grass"], label: "grass" }];
  const text = benchReport({ ...header, mode: "scenery", ref: "medium" }, results);
  assert.match(text, /Scenery at medium/);
  assert.match(text, /\ngrass\s+gpu 3\.0 ms/);
});

test("fewer pixels is a cost like any other change", () => {
  const results = [result("medium", [], { gpu: 12 }), { ...result("medium", [], { gpu: 6 }), pixels: 0.5, label: "half the pixels" }];
  assert.deepEqual(variantCosts(results, "medium").map((c) => [c.name, c.gpuMs]), [["half the pixels", 6]]);
});

test("a skipped level says why", () => {
  const text = benchReport(header, [result("medium", []), { level: "high", off: [], hide: [], pixels: 1, label: null, skipped: true }]);
  assert.match(text, /\nhigh\s+skipped/);
});

test("a cost line says how many triangles and draw calls the change saved", () => {
  const results = [result("medium", [], { gpu: 12 }, { triangles: 2_210_000, calls: 180 }), { ...result("medium", [], { gpu: 9 }), hide: ["grass"], label: "grass", triangles: 1_400_000, calls: 140 }];
  const text = benchReport({ ...header, mode: "scenery", ref: "medium" }, results);
  assert.match(text, /\ngrass .*tris 810k · calls 40/);
});

test("a cost line says how many stutters the level had with the change", () => {
  const results = [result("low", [], { stutters: 20 }), { ...result("low", [], { stutters: 0 }), hide: ["crowd"], label: "crowd" }];
  const text = benchReport({ ...header, mode: "scenery", ref: "low" }, results);
  assert.match(text, /\ncrowd .*stut 0 →/);
});

test("a level's CPU line says where its main-thread time went", () => {
  const text = benchReport(header, [result("low", [], {}, { cpuParts: { draw: 6, "scene:grass": 1 } })]);
  assert.match(text, /\n {8}cpu draw 6\.0 · scene 1\.0 \(grass 1\.0\)/);
});

test("a run in the menu's drone view says so in its title", () => {
  assert.match(benchReport({ ...header, lens: "drone" }, []).split("\n")[0], /· menu drone view ·/);
  assert.doesNotMatch(benchReport(header, []).split("\n")[0], /drone/);
});

test("a run with the resolution governor on says so in its title", () => {
  assert.match(benchReport({ ...header, dynres: true }, []).split("\n")[0], /· resolution governor on ·/);
});

test("the bay's loading has a line of its own: its longest frame, its stutters and how long the area took", () => {
  const loading = { area: "village", readyMs: 6400, summary: summary({ p95: 18.2, max: 43.6, stutters: 1 }) };
  const text = benchReport(header, [result("mobile", [], {}, { loading })]);
  const line = text.split("\n").find((l) => l.trim().startsWith("loading"));
  assert.equal(line.trim(), "loading village 6.4 s · longest 44 ms · p95 18.2 · stut 1");
});

test("an area that did not come while it was measured is said to be missing", () => {
  const loading = { area: "village", readyMs: null, summary: summary({}) };
  assert.match(benchReport(header, [result("mobile", [], {}, { loading })]), /loading village not there in time/);
});
