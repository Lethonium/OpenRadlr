import { test } from "node:test";
import assert from "node:assert/strict";
import { BAY_LOADING, BAY_SPOTS, BEACH_LOADING, BEACH_SPOTS, CLIMB_LOADING, CLIMB_SPOTS, CROSSING_LOADING, CROSSING_SPOTS, FOREST_LOADING, FOREST_SPOTS, HEADLANDS_LOADING, HEADLANDS_SPOTS, HOPPING_LOADING, HOPPING_SPOTS, SCENERY_GROUPS, bayStretches, beginVariant, benchSpots, benchVariants, currentVariant, finished, isBaseline, recordVariant, resumeRun, startRun } from "../public/js/bench/benchPlan.js";
import { areaAt, wantedAreas } from "../public/bay/src/island/grid.js";
import { CLIMB_LOOP, climbPlaceAt } from "../public/js/bay/climbLoop.js";
import { CROSSING_LOOP, crossingPlaceAt } from "../public/js/bay/crossingLoop.js";
import { FOREST_LOOP, forestPlaceAt } from "../public/js/bay/forestLoop.js";
import { BEACH_LOOP, beachPlaceAt } from "../public/js/bay/beachLoop.js";
import { HEADLANDS_LOOP, headlandsPlaceAt } from "../public/js/bay/headlandsLoop.js";
import { HOPPING_LOOP, hoppingPlaceAt } from "../public/js/bay/hoppingLoop.js";
import { placeAt } from "../public/js/bay/pathLoop.js";

const plain = (level) => ({ level, off: [], hide: [], pixels: 1, label: null });

test("a levels run measures the levels from the lowest to the highest asked", () => {
  assert.deepEqual(benchVariants({ mode: "levels", from: "medium", upTo: "high" }), [plain("medium"), plain("high")]);
});

test("a levels run with the range upside down measures the one level", () => {
  assert.deepEqual(benchVariants({ mode: "levels", from: "high", upTo: "medium" }), [plain("high")]);
});

test("an effects run measures the reference, then each effect it draws off, then half its pixels", () => {
  const variants = benchVariants({ mode: "effects", ref: "medium" });
  assert.deepEqual(variants[0], plain("medium"));
  assert.deepEqual(variants.slice(1).map((v) => v.label), ["ssao off", "bloom off", "dof off", "shadows off", "msaa off", "preload off", "impostors off", "shadows every 2nd frame", "bloom at quarter size", "lean shadows (80 m box, no leaf cards)", "75% of the pixels", "60% of the pixels", "a third more pixels", "tree pictures from half the distance", "grass without its outer ring", "sun shadows redrawn every 20 m", "far landscape as a panorama", "ground without its grain", "ground without cloud shadows", "ground without the grass floor shading", "ground lit by Lambert", "ground and sky drawn last", "plain ground (all four)", "sun shadows kept for 4 m", "half the pixels"]);
  assert.deepEqual(variants[1], { level: "medium", off: ["ssao"], hide: [], pixels: 1, label: "ssao off" });
  assert.equal(variants.at(-1).pixels, 0.5);
});

test("dynamic resolution is never a variant: every run has it off", () => {
  assert.ok(benchVariants({ mode: "effects", ref: "high" }).every((v) => !v.off.includes("dynres")));
});

test("a scenery run measures the reference, then the reference with each group of layers left out", () => {
  const variants = benchVariants({ mode: "scenery", ref: "medium" });
  assert.deepEqual(variants[0], plain("medium"));
  assert.equal(variants.length, SCENERY_GROUPS.length + 1);
  assert.deepEqual(variants[1], { level: "medium", off: [], hide: SCENERY_GROUPS[0].layers, pixels: 1, label: SCENERY_GROUPS[0].label });
});

test("the scenery groups leave out every scenery layer once", () => {
  const layers = SCENERY_GROUPS.flatMap((group) => group.layers);
  assert.equal(new Set(layers).size, layers.length);
  assert.ok(layers.includes("grass") && layers.includes("forest") && layers.includes("settlements"));
});

test("an unknown reference level is medium", () => {
  assert.deepEqual(benchVariants({ mode: "effects", ref: "nonsense" }), benchVariants({ mode: "effects", ref: "medium" }));
});

test("only a level as it is counts as a baseline", () => {
  assert.equal(isBaseline(plain("medium")), true);
  assert.equal(isBaseline({ ...plain("medium"), pixels: 0.5 }), false);
  assert.equal(isBaseline({ ...plain("medium"), hide: ["grass"] }), false);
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

const run = (over = {}) => startRun({ mode: "levels", from: "low", upTo: "ultra", ref: "medium", route: null, startedAt: "2026-11-29T10:00:00Z", ...over });
const fast = { summary: { p50: 16.7 } };
const slow = { summary: { p50: 33.3 } };

test("a new run starts at its first variant", () => {
  assert.deepEqual(currentVariant(run()), plain("low"));
  assert.equal(finished(run()), false);
});

test("a recorded variant moves the run to the next", () => {
  const next = recordVariant(beginVariant(run()), { ...plain("low"), ...fast });
  assert.deepEqual(currentVariant(next), plain("medium"));
});

test("a level that cannot hold 60 most of the time skips the levels above it", () => {
  const next = recordVariant(beginVariant(run()), { ...plain("low"), ...slow });
  assert.equal(finished(next), true);
  assert.deepEqual(next.results.slice(1).map((r) => [r.level, r.skipped]), [["medium", true], ["high", true], ["ultra", true]]);
});

test("a level that crashed skips the levels above it", () => {
  const next = recordVariant(beginVariant(run()), { ...plain("low"), crashed: true });
  assert.equal(finished(next), true);
});

test("a slow reference does not skip an effects run's variants", () => {
  const state = run({ mode: "effects" });
  const next = recordVariant(beginVariant(state), { ...currentVariant(state), ...slow });
  assert.equal(next.results.length, 1);
});

test("a run with every variant recorded is finished", () => {
  let state = run();
  for (let i = 0; i < 4; i += 1) state = recordVariant(beginVariant(state), { ...currentVariant(state), ...fast });
  assert.equal(finished(state), true);
  assert.equal(currentVariant(state), null);
});

test("a variant begun but never recorded was lost to a crash and is recorded as such", () => {
  const resumed = resumeRun(beginVariant(run({ mode: "effects" })));
  assert.equal(resumed.results.length, 1);
  assert.equal(resumed.results[0].crashed, true);
  assert.equal(resumed.results[0].level, "medium");
  assert.equal(currentVariant(resumed).label, "ssao off");
});

test("resuming a run between variants changes nothing", () => {
  const state = recordVariant(beginVariant(run()), { ...plain("low"), ...fast });
  assert.deepEqual(resumeRun(state), state);
});

test("the run state survives JSON", () => {
  const state = beginVariant(run({ mode: "scenery" }));
  assert.deepEqual(JSON.parse(JSON.stringify(state)), state);
});

test("an effects run can be limited to some switches", () => {
  assert.deepEqual(benchVariants({ mode: "effects", ref: "medium", only: ["pixels60", "leangrass"] }).map((v) => v.label), [null, "60% of the pixels", "grass without its outer ring", "half the pixels"]);
});

test("a run keeps the reference level its variants are measured at, also for an unknown one", () => {
  for (const ref of ["Medium", "ultr", undefined]) {
    const run = startRun({ mode: "effects", ref, route: null, startedAt: "t" });
    assert.equal(run.ref, run.variants[0].level, String(ref));
    assert.equal(run.ref, "medium");
  }
});

test("named spots replace the shares, clamped to the route", () => {
  assert.deepEqual(benchSpots(10_000, 120, [38, 6138, 9990]), [38, 6138, 9880]);
});

test("a bay run on a computer measures the bay's own levels", () => {
  assert.deepEqual(benchVariants({ mode: "bay" }).map((v) => v.level), ["low", "medium", "high", "ultra"]);
});

test("a bay run on a touch device begins with the drawing made for it, then tries the fuller ones", () => {
  assert.deepEqual(benchVariants({ mode: "bay", touch: true }).map((v) => v.level), ["mobile", "low", "medium"]);
});

test("a bay level out of reach skips the ones above it", () => {
  const run = recordVariant(startRun({ mode: "bay", touch: true, route: "bay", startedAt: "" }), { level: "mobile", crashed: true });
  assert.ok(run.results.slice(1).every((r) => r.skipped));
  assert.equal(finished(run), true);
});

test("the bay's stretches fit on its loop", () => {
  assert.deepEqual(benchSpots(3567, 121, BAY_SPOTS), [...BAY_SPOTS]);
});

test("a bay run rides past its four spots, then once more while the land north of it is taken away and built again", () => {
  assert.deepEqual(bayStretches(3567, 121), [...BAY_SPOTS.map((at) => ({ at, reload: null })), { at: 640, reload: "north-islets" }]);
});

test("a bay run asked for its own places measures those alone", () => {
  assert.deepEqual(bayStretches(3567, 121, [100]), [{ at: 100, reload: null }]);
});

test("where the bay's loading is measured, the area it loads is near enough to be wanted", () => {
  for (let at = BAY_LOADING.at; at < BAY_LOADING.at + 200; at += 10) {
    const { x, z } = placeAt(at);
    assert.ok(wantedAreas(x, z, 0, new Set()).includes(BAY_LOADING.reload), `${x}, ${z}`);
  }
});

test("a run on the climb has its own spots and its own loading stretch", () => {
  assert.deepEqual(bayStretches(CLIMB_LOOP.length, 121, null, "the-climb"), [...CLIMB_SPOTS.map((at) => ({ at, reload: null })), { ...CLIMB_LOADING }]);
});

test("the climb's spots are on different parts of the road, the summit among them", () => {
  const areas = CLIMB_SPOTS.map((at) => climbPlaceAt(at)).map(({ x, z }) => areaAt(x, z).id);
  assert.deepEqual([...new Set(areas)], ["village", "summit", "west-flank"]);
});

test("where the climb's loading is measured, the area it loads is wanted but not under the wheels", () => {
  for (let at = CLIMB_LOADING.at; at < CLIMB_LOADING.at + 200; at += 10) {
    const { x, z } = climbPlaceAt(at);
    assert.ok(wantedAreas(x, z, 0, new Set()).includes(CLIMB_LOADING.reload), `${x}, ${z}`);
    assert.notEqual(areaAt(x, z).id, CLIMB_LOADING.reload);
  }
});

test("a run over the bridge has its own spots: the terraces, the bridge, the ridge, the coast and the way down to the port", () => {
  assert.deepEqual(bayStretches(CROSSING_LOOP.length, 121, null, "over-the-bridge"), [...CROSSING_SPOTS.map((at) => ({ at, reload: null })), { ...CROSSING_LOADING }]);
  const kinds = CROSSING_SPOTS.map((at) => crossingPlaceAt(at)).map(({ x, z }) => areaAt(x, z).id);
  assert.deepEqual([...new Set(kinds)], ["terraces", "village", "bay"]);
});

test("where the loading over the bridge is measured, the port's area is wanted but not under the wheels", () => {
  for (let at = CROSSING_LOADING.at; at < CROSSING_LOADING.at + 200; at += 10) {
    const { x, z } = crossingPlaceAt(at);
    assert.ok(wantedAreas(x, z, 0, new Set()).includes(CROSSING_LOADING.reload), `${x}, ${z}`);
    assert.notEqual(areaAt(x, z).id, CROSSING_LOADING.reload);
  }
});

for (const [id, spots, loading, placeAt, length, seen] of [
  ["forest-round", FOREST_SPOTS, FOREST_LOADING, forestPlaceAt, FOREST_LOOP.length, ["bay-south", "forest"]],
  ["the-headlands", HEADLANDS_SPOTS, HEADLANDS_LOADING, headlandsPlaceAt, HEADLANDS_LOOP.length, ["bay-south", "forest"]],
  ["island-hopping", HOPPING_SPOTS, HOPPING_LOADING, hoppingPlaceAt, HOPPING_LOOP.length, ["village", "bay-south", "harbour", "bay"]],
  ["beach-round", BEACH_SPOTS, BEACH_LOADING, beachPlaceAt, BEACH_LOOP.length, ["harbour", "inner-sea", "beach-north", "beach"]],
]) test(`a run on ${id} has its own spots, and the area it loads is wanted but not under the wheels`, () => {
  assert.deepEqual(bayStretches(length, 121, null, id), [...spots.map((at) => ({ at, reload: null })), { ...loading }]);
  assert.deepEqual([...new Set(spots.map((at) => areaAt(placeAt(at).x, placeAt(at).z).id))], seen);
  for (let at = loading.at; at < loading.at + 200; at += 10) {
    const { x, z } = placeAt(at);
    assert.ok(wantedAreas(x, z, 0, new Set()).includes(loading.reload), `${at}`);
    assert.notEqual(areaAt(x, z).id, loading.reload, `${at}`);
  }
});
