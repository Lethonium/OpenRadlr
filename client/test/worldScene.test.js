import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { environmentAt, resolvePreset } from "../public/js/world/daylight.js";
import { createWorldScene } from "../public/js/view3d/scene/worldScene.js";
import { hazeBand, hazeHeight } from "../public/js/view3d/scene/sky.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";
import { qualitySettings } from "../public/js/view3d/quality.js";
import { groundFixture } from "./support/groundFixture.js";
import { planOf, valleyWorld } from "./support/planFixture.js";
import { buildGroundGrids, groundExtent } from "../public/js/view3d/world.js";
import { createImpostorBake } from "../public/js/view3d/bake/impostorBake.js";
import { BakeUnavailable } from "../public/js/view3d/bake/bakeCore.js";
import { fakeRenderer } from "./support/fakeRenderer.js";
import { NATURE } from "../public/js/view3d/assets/nature/index.js";

const day = environmentAt(resolvePreset("day"), "summer");
const night = environmentAt(resolvePreset("night"), "summer");

function make({ quality = "high", season = "summer", tracker = createTracker() } = {}) {
  const world = createWorldScene({ ground: groundFixture(season) }, { settings: qualitySettings(quality), track: tracker.track });
  world.setEnvironment(day);
  return { world, tracker };
}
const camera = () => {
  const cam = new THREE.PerspectiveCamera(60, 1.5, 1, 9000);
  cam.position.set(300, 120, 400);
  cam.updateMatrixWorld();
  return cam;
};
const frame = (extra = {}) => ({ dt: 0.016, t: 1, camera: camera(), focus: [300, 40, 400], ...extra });

test("the tracker counts resources until they are disposed", () => {
  const tracker = createTracker();
  const geometry = tracker.track(new THREE.BufferGeometry());
  const material = tracker.track(new THREE.MeshBasicMaterial());
  assert.equal(tracker.live(), 2);
  geometry.dispose();
  assert.equal(tracker.live(), 1);
  tracker.disposeAll();
  assert.equal(tracker.live(), 0);
  assert.ok(material);
});

test("a world scene holds terrain, sea, sky and the sun", () => {
  const { world } = make();
  for (const name of ["terrain", "sea", "sky", "sun"]) assert.ok(world.scene.getObjectByName(name), name);
  assert.equal(world.sun, world.scene.getObjectByName("sun"));
});

test("the sun's shadow map follows the quality", () => {
  assert.equal(make({ quality: "low" }).world.sun.castShadow, false);
  const { world } = make({ quality: "high" });
  assert.equal(world.sun.castShadow, true);
  assert.equal(world.sun.shadow.mapSize.x, qualitySettings("high").shadowMapSize);
  world.setQuality(qualitySettings("low"));
  assert.equal(world.sun.castShadow, false);
  world.setQuality(qualitySettings("medium"));
  assert.equal(world.sun.shadow.mapSize.x, 1024);
  assert.equal(world.sun.castShadow, true);
});

test("setEnvironment moves the sun", () => {
  const { world } = make();
  world.update(frame());
  const direction = world.sun.position.clone().sub(world.sun.target.position).normalize();
  for (const [k, axis] of ["x", "y", "z"].entries()) assert.ok(Math.abs(direction[axis] - day.sun[k]) < 1e-6, axis);
  const golden = environmentAt(resolvePreset("golden"), "summer");
  world.setEnvironment(golden);
  const moved = world.sun.position.clone().sub(world.sun.target.position).normalize();
  assert.ok(Math.abs(moved.y - golden.sun[1]) < 1e-6);
});

test("at night the moon is the key light", () => {
  const { world } = make();
  world.setEnvironment(night);
  const direction = world.sun.position.clone().sub(world.sun.target.position).normalize();
  assert.ok(direction.y > 0, "light comes from above");
  assert.ok(Math.abs(direction.y - night.moon[1]) < 1e-6);
});

test("the shadow box follows the focus", () => {
  const { world } = make();
  world.update(frame({ focus: [500, 30, -200] }));
  assert.ok(Math.abs(world.sun.target.position.x - 500) < 4 && Math.abs(world.sun.target.position.z + 200) < 4);
});

test("fog and exposure-free light colours come from the environment", () => {
  const { world } = make();
  assert.ok(Math.abs(world.scene.fog.density - day.fogDensity) < 1e-12);
  assert.ok(Math.abs(world.scene.fog.color.r - day.fogColor[0]) < 1e-6);
});

test("the sky and sea follow the camera", () => {
  const { world } = make();
  world.update(frame());
  const sky = world.scene.getObjectByName("sky");
  assert.ok(Math.abs(sky.position.x - 300) < 1e-6 && Math.abs(sky.position.z - 400) < 1e-6);
});

test("a world without ground still has sky and sun", () => {
  const world = createWorldScene({}, { settings: qualitySettings("high"), track: createTracker().track });
  assert.ok(world.scene.getObjectByName("sky"));
  assert.equal(world.scene.getObjectByName("terrain"), undefined);
  world.update(frame());
});

test("disposing the world scene disposes everything it created", () => {
  const { world, tracker } = make();
  assert.ok(tracker.live() > 0);
  world.dispose();
  assert.equal(tracker.live(), 0);
});

test("a new season rebuilds without leaks", () => {
  const tracker = createTracker();
  const first = make({ tracker }).world;
  const one = tracker.live();
  first.dispose();
  assert.equal(tracker.live(), 0);
  make({ tracker, season: "winter" });
  assert.equal(tracker.live(), one);
});

test("the side view draws only the sky, ground and athletes, then restores every layer", () => {
  const { world } = make();
  const layers = world.scene.children.filter((child) => ["sky", "sea", "terrain", "athletes", "riders", "statues", "weather", "nightLights"].includes(child.name));
  const weather = world.scene.getObjectByName("weather");
  weather.visible = false; // hidden by quality before the side view
  const before = layers.map((layer) => layer.visible);
  world.isolateAthlete("me");
  const shown = layers.filter((layer) => layer.visible).map((layer) => layer.name).sort();
  assert.deepEqual(shown, ["athletes", "sea", "sky", "terrain"]);
  world.isolateAthlete(null);
  assert.deepEqual(layers.map((layer) => layer.visible), before);
});

test("a quality change keeps the arches, furniture, cafés and gyms", async () => {
  const { readFileSync } = await import("node:fs");
  const { buildSceneNow } = await import("../public/js/view3d/worldScene.js");
  const file = JSON.parse(readFileSync(new URL("../../routes/rolling-hills.json", import.meta.url)));
  const scene = buildSceneNow(file);
  const world = createWorldScene(scene, { settings: qualitySettings("high"), track: createTracker().track });
  world.setEnvironment(day);
  const counts = () =>
    Object.fromEntries(
      ["arches", "furniture", "venues"].map((name) => {
        let n = 0;
        world.scene.getObjectByName(name).traverse((o) => {
          n += o.isInstancedMesh ? o.count : 1;
        });
        return [name, n];
      }),
    );
  const before = counts();
  for (const name of Object.keys(before)) assert.ok(before[name] > 1, `${name} has something in it`);
  world.setQuality(qualitySettings("low"));
  world.setQuality(qualitySettings("high"));
  assert.deepEqual(counts(), before);
  world.dispose();
});

test("the haze band covers the horizon and thins with elevation", () => {
  for (const thickness of [0.2, 1.4, 3]) {
    assert.equal(hazeBand(0, thickness), 1, "full at the horizon");
    assert.equal(hazeBand(-0.3, thickness), 1, "and below it");
    assert.equal(hazeBand(1, thickness), 0, "none at the zenith");
    let last = 1;
    for (let e = 0; e <= 1; e += 0.02) {
      const band = hazeBand(e, thickness);
      assert.ok(band <= last + 1e-12, "never thicker higher up");
      last = band;
    }
  }
  assert.ok(hazeHeight(3) > hazeHeight(1.4) && hazeHeight(1.4) > hazeHeight(0.2), "thicker fog, taller band");
  assert.ok(hazeBand(0.2, 3) > hazeBand(0.2, 1.4), "so a given elevation is hazier in thick fog");
});

test("the sky takes the scene's fog colour and density from the environment", () => {
  const { world } = make();
  const sky = world.scene.getObjectByName("sky");
  assert.deepEqual(sky.material.uniforms.uFogColor.value.toArray().map((v) => +v.toFixed(5)), [...day.fogColor].map((v) => +v.toFixed(5)));
  assert.equal(sky.material.uniforms.uFogDensity.value, day.fogDensity);
  world.setEnvironment(night);
  assert.equal(sky.material.uniforms.uFogDensity.value, night.fogDensity);
  assert.deepEqual(sky.material.uniforms.uFogColor.value.toArray().map((v) => +v.toFixed(5)), [...night.fogColor].map((v) => +v.toFixed(5)));
  world.update(frame());
  assert.equal(sky.material.uniforms.uFar.value, 9000, "the band reads the lens's far plane");
});

/** A world scene over the valley fixture's plan: towns with lamps, woods, fields and verges. */
let valley = null;
function planned(quality = "high", settings = qualitySettings(quality)) {
  if (!valley) {
    const terrain = valleyWorld();
    const plan = planOf(terrain);
    const ground = buildGroundGrids(terrain.terrain, groundExtent(terrain.terrain), { season: "summer", long: false, regions: terrain.regions, masks: plan.masks });
    valley = { ground, plan, season: "summer" };
  }
  const world = createWorldScene(valley, { settings, track: createTracker().track });
  world.setEnvironment(day);
  return { world };
}

test("a hidden layer is built as an empty stand-in (the bench's cost of each)", () => {
  const shown = planned("medium").world.scene.getObjectByName("forest");
  const hidden = planned("medium", { ...qualitySettings("medium"), hide: ["forest"] }).world.scene.getObjectByName("forest");
  assert.ok(shown.children.length > 0, "the valley has woods");
  assert.equal(hidden.children.length, 0);
});

test("prepare warms the shaders as lit now, then as lit at night, and leaves the lights as they were", async () => {
  const { world } = planned();
  const lamps = () => world.scene.getObjectByName("nightLights").children.filter((c) => c.isLight);
  const seen = [];
  const warm = (scene) => {
    assert.equal(scene, world.scene);
    seen.push(lamps().every((light) => light.visible));
    return Promise.resolve();
  };
  assert.ok(lamps().length > 0, "the valley has lamps");
  await world.prepare(warm);
  assert.deepEqual(seen.slice(0, 1), [false], "the day's state first");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(seen, [false, true], "then the night's, in the background");
  assert.ok(lamps().every((light) => !light.visible), "back to day");
});

test("a scene disposed while warming warms nothing more", async () => {
  const { world } = make({ quality: "high" });
  let calls = 0;
  let release;
  const first = world.prepare(() => {
    calls += 1;
    return new Promise((resolve) => (release = resolve));
  });
  world.dispose();
  release();
  await first;
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls, 1);
});

/** A layer whose matrices were worked out once, where it was built, and are not worked out again each frame. */
function assertStatic(world, name) {
  const layer = world.scene.getObjectByName(name);
  assert.ok(layer, name);
  assert.equal(layer.matrixWorldAutoUpdate, false, `${name} is static`);
  // Three's walk still visits them, but only an object with matrixAutoUpdate recomposes (and so recomputes below it).
  layer.traverse((object) => assert.equal(object.matrixAutoUpdate, false, `${name}: ${object.name || object.type} fixed`));
  // Placed once: every object's world matrix is already its place.
  layer.traverse((object) => {
    const expected = object.parent ? object.parent.matrixWorld.clone().multiply(object.matrix) : object.matrix;
    assert.ok(object.matrixWorld.equals(expected), `${name}: ${object.name || object.type} placed`);
  });
}

test("the static layers do not work out their thousands of matrices every frame", () => {
  const { world } = planned();
  // A scene root that recomposes each frame forces every matrix under it to be worked out again.
  assert.equal(world.scene.matrixAutoUpdate, false, "the scene root stays where it is");
  for (const name of ["forest", "impostors", "roadside", "scrub", "landRows", "fieldEdges", "terrain", "crops", "furniture", "venues", "arches", "islands", "fauna", "grass"]) assertStatic(world, name);
});

test("the road and the rivers are static too", async () => {
  const { readFileSync } = await import("node:fs");
  const { buildSceneNow } = await import("../public/js/view3d/worldScene.js");
  const file = JSON.parse(readFileSync(new URL("../../routes/riverside-flats.json", import.meta.url)));
  const world = createWorldScene(buildSceneNow(file), { settings: qualitySettings("high"), track: createTracker().track });
  for (const name of ["roads", "rivers"]) assertStatic(world, name);
  world.dispose();
});

test("a static layer rebuilt for a new season or level is placed and static too", () => {
  const { world } = planned();
  world.setQuality(qualitySettings("medium"));
  world.setSeason("winter");
  for (const name of ["forest", "roadside", "scrub", "landRows", "fieldEdges"]) assert.equal(world.scene.getObjectByName(name).matrixWorldAutoUpdate, false, name);
});

/** A staged world scene over the valley: one layer built per frame (no time budget). */
function stagedValley(quality = "high", tracker = createTracker()) {
  planned();
  const world = createWorldScene(valley, { settings: qualitySettings(quality), track: tracker.track, stage: { budgetMs: 0, now: () => 0 } });
  world.setEnvironment(day);
  return { world, tracker };
}
const SEASON_LAYERS = ["islands", "forest", "impostors", "crops", "roadside", "landRows", "scrub", "fieldEdges", "settlements", "farms", "landmarks", "fauna", "venues"];
const objectsOf = (world, names) => names.map((name) => world.scene.getObjectByName(name));

test("staged, a new season is built a layer per frame while the old layers stay, then swapped in at once", () => {
  const { world } = stagedValley();
  const before = objectsOf(world, SEASON_LAYERS);
  world.setSeason("winter");
  assert.deepEqual(objectsOf(world, SEASON_LAYERS), before, "nothing changes on the call itself");
  for (let i = 0; i < SEASON_LAYERS.length - 1; i += 1) {
    world.update(frame());
    assert.deepEqual(objectsOf(world, SEASON_LAYERS), before, `still the old world after ${i + 1} frames`);
  }
  world.update(frame());
  const after = objectsOf(world, SEASON_LAYERS);
  after.forEach((object, i) => assert.notEqual(object, before[i], `${SEASON_LAYERS[i]} is new`));
  before.forEach((object) => assert.equal(object.parent, null, "the old ones are gone"));
});

test("staged, each new layer's shaders are warmed, and the swap waits for all of them", async () => {
  const { world } = stagedValley();
  const releases = [];
  const roots = [];
  world.setWarm((root) => {
    roots.push(root);
    return new Promise((resolve) => releases.push(resolve));
  });
  const forest = world.scene.getObjectByName("forest");
  world.setSeason("winter");
  for (let i = 0; i < SEASON_LAYERS.length + 3; i += 1) world.update(frame());
  assert.ok(roots.some((root) => root.name === "forest" && root !== forest), "the new forest was warmed on its own");
  releases.slice(1).forEach((release) => release());
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(world.scene.getObjectByName("forest"), forest, "one layer still compiling holds the swap");
  releases[0]();
  await new Promise((resolve) => setImmediate(resolve));
  assert.notEqual(world.scene.getObjectByName("forest"), forest);
});

test("staged, a change while a rebuild is under way starts it over with the newest settings", () => {
  const { world } = stagedValley("high");
  world.setSeason("winter");
  world.update(frame());
  world.setQuality(qualitySettings("low"));
  for (let i = 0; i < 40; i += 1) world.update(frame());
  const grass = world.scene.getObjectByName("grass");
  const fresh = stagedValley("low").world.scene.getObjectByName("grass");
  assert.equal(grass.children.length, fresh.children.length, "the grass is the low level's");
  assert.equal(world.scene.getObjectByName("forest").matrixWorldAutoUpdate, false);
});

test("staged, a level whose plan is still coming keeps the old layers and builds nothing yet", () => {
  const { world } = stagedValley("high");
  const before = objectsOf(world, [...SEASON_LAYERS, "grass", "riders"]);
  world.setQuality(qualitySettings("low"), { planFollows: true });
  for (let i = 0; i < 40; i += 1) world.update(frame());
  assert.deepEqual(objectsOf(world, [...SEASON_LAYERS, "grass", "riders"]), before);
  assert.equal(world.sun.castShadow, false, "the shadow map follows at once");
});

test("staged, the plan that follows a level builds every layer once, for the new level", () => {
  const { world } = stagedValley("high");
  const before = objectsOf(world, ["forest", "grass", "riders"]);
  world.setQuality(qualitySettings("low"), { planFollows: true });
  world.setSeason("summer", valley.plan);
  for (let i = 0; i < 40; i += 1) world.update(frame());
  objectsOf(world, ["forest", "grass", "riders"]).forEach((object, i) => assert.notEqual(object, before[i]));
  const fresh = stagedValley("low").world.scene.getObjectByName("grass");
  assert.equal(world.scene.getObjectByName("grass").children.length, fresh.children.length, "the grass is the low level's");
});

test("staged, a level whose plan never comes is built when asked to settle", () => {
  const { world } = stagedValley("high");
  const grass = world.scene.getObjectByName("grass");
  world.setQuality(qualitySettings("low"), { planFollows: true });
  world.settleQuality();
  for (let i = 0; i < 40; i += 1) world.update(frame());
  assert.notEqual(world.scene.getObjectByName("grass"), grass);
});

test("staged, the sun's shadow follows a new level at once", () => {
  const { world } = stagedValley("high");
  world.setQuality(qualitySettings("low"));
  assert.equal(world.sun.castShadow, false);
});

test("a staged scene disposed mid-rebuild frees what it had built", () => {
  const tracker = createTracker();
  const { world } = stagedValley("high", tracker);
  world.setSeason("winter");
  world.update(frame());
  world.update(frame());
  world.dispose();
  assert.equal(tracker.live(), 0);
});

test("a staged rebuild says it is under way until it is swapped in", () => {
  const { world } = stagedValley();
  assert.equal(world.rebuilding(), false);
  world.setSeason("winter");
  assert.equal(world.rebuilding(), true);
  for (let i = 0; i < 40; i += 1) world.update(frame());
  assert.equal(world.rebuilding(), false);
});

/** A baker on a fake renderer whose clock moves 1 ms per render; records each bake's options. */
function fakeBaker() {
  const renderer = fakeRenderer();
  const clock = { ms: 0 };
  const render = renderer.render.bind(renderer);
  renderer.render = (scene, camera) => {
    clock.ms += 1;
    render(scene, camera);
  };
  const made = [];
  const make = (options) => {
    made.push(options);
    return createImpostorBake({ renderer, now: () => clock.ms, ...options, grid: 2, tile: 8 });
  };
  return { make, made, now: () => clock.ms };
}

const bakeToEnd = (world, options) => {
  for (let i = 0; i < 100_000 && world.baking(); i += 1) world.stepBake(1000, options);
  assert.equal(world.baking(), false, "the bake finished");
};
const IMPOSTOR_KINDS = ["almond", "birch", "broadleaf", "cypress", "olive", "pine", "poplar", "umbrellaPine"];
/** The far hull groups of the kinds drawn as impostors. */
const farParts = (world) => world.scene.getObjectByName("forest").children.filter((group) => IMPOSTOR_KINDS.some((id) => group.name === `${id}-far`)).length;

test("a world scene bakes its atlas before the impostors show", () => {
  const { world } = planned();
  const baker = fakeBaker();
  const events = [];
  world.setBaker(baker.make, { onEvent: (text) => events.push(text), now: baker.now });
  assert.equal(world.baking(), true);
  assert.equal(baker.made[0].season, "summer");
  assert.ok(baker.made[0].kinds.includes("broadleaf"));
  assert.equal(world.scene.getObjectByName("impostors").children.length, 0, "nothing drawn before the atlas");
  assert.ok(farParts(world) > 0, "the 3D far trees meanwhile");
  bakeToEnd(world, { immediate: true });
  assert.ok(world.scene.getObjectByName("impostors").children.length > 0);
  assert.equal(farParts(world), 0, "the impostor kinds' far hulls are gone");
  assert.match(events.join("\n"), /impostors baked in \d+ ms/);
  world.dispose();
});

test("a new season rebakes the atlas and swaps it with the layer", () => {
  const { world } = planned();
  const baker = fakeBaker();
  world.setBaker(baker.make, { now: baker.now });
  bakeToEnd(world, { immediate: true });
  world.setSeason("winter");
  assert.equal(baker.made.at(-1).season, "winter");
  assert.equal(world.scene.getObjectByName("impostors").children.length, 0, "no summer pictures in winter");
  assert.ok(farParts(world) > 0, "3D far trees until the winter atlas is there");
  bakeToEnd(world);
  assert.ok(world.scene.getObjectByName("impostors").children.length > 0);
  assert.equal(farParts(world), 0);
  world.dispose();
});

const pictureMeshes = (world) => world.scene.getObjectByName("fauna").children.filter((child) => child.name === "fauna-pictures");

test("the animals are baked after the trees into an atlas of their own and show as one picture mesh", () => {
  const { world } = planned();
  const baker = fakeBaker();
  const events = [];
  world.setBaker(baker.make, { onEvent: (text) => events.push(text), now: baker.now });
  assert.equal(baker.made.length, 2, "trees, then animals");
  assert.ok(baker.made[0].kinds.includes("broadleaf"));
  assert.ok(baker.made[1].kinds.every((key) => /^[a-z]+:[0-2]$/.test(key)), baker.made[1].kinds.join());
  assert.equal(baker.made[1].assets("cow:1").options.seed, 2);
  assert.equal(pictureMeshes(world).length, 0, "no pictures before the atlas");
  bakeToEnd(world, { immediate: true });
  assert.equal(pictureMeshes(world).length, 1);
  assert.match(events.join("\n"), /animal pictures baked in \d+ ms/);
  world.dispose();
});

test("a new season bakes the animals again; their pictures wait for it", () => {
  const { world } = planned();
  const baker = fakeBaker();
  world.setBaker(baker.make, { now: baker.now });
  bakeToEnd(world, { immediate: true });
  world.setSeason("winter");
  assert.equal(baker.made.at(-1).season, "winter");
  assert.equal(pictureMeshes(world).length, 0, "no summer pictures in winter");
  bakeToEnd(world);
  assert.equal(pictureMeshes(world).length, 1);
  world.dispose();
});

test("a level with no picture reach bakes no animals and keeps its 3D animals", () => {
  const { world } = planned();
  world.setQuality({ ...qualitySettings("high"), animals: { ...qualitySettings("high").animals, pictureReach: 0 } });
  const baker = fakeBaker();
  world.setBaker(baker.make, { now: baker.now });
  assert.equal(baker.made.filter((options) => options.kinds.every((key) => key.includes(":"))).length, 0);
  bakeToEnd(world, { immediate: true });
  assert.equal(pictureMeshes(world).length, 0);
  world.dispose();
});

test("a device that cannot bake the animals keeps their 3D animals", () => {
  const { world } = planned();
  const events = [];
  const baker = fakeBaker();
  world.setBaker(
    (options) => {
      // The animals' set: its kinds are pictures of animals, not trees.
      if (options.kinds.some((kind) => !(kind in NATURE))) throw new BakeUnavailable(new Error("no render target"));
      return baker.make(options);
    },
    { onEvent: (text) => events.push(text), now: baker.now },
  );
  assert.match(events.join("\n"), /animal pictures unavailable/);
  assert.equal(pictureMeshes(world).length, 0);
  world.dispose();
});

test("after the GPU context comes back the animals' atlas is baked again", () => {
  const { world } = planned();
  const baker = fakeBaker();
  world.setBaker(baker.make, { now: baker.now });
  bakeToEnd(world, { immediate: true });
  world.contextRestored();
  assert.equal(pictureMeshes(world).length, 0, "the lost atlas is not drawn");
  assert.equal(world.baking(), true);
  bakeToEnd(world, { immediate: true });
  assert.equal(pictureMeshes(world).length, 1);
  world.dispose();
});

test("a level with the same tiles keeps its atlas", () => {
  const { world } = planned("medium");
  const baker = fakeBaker();
  world.setBaker(baker.make, { now: baker.now });
  bakeToEnd(world, { immediate: true });
  world.setQuality(qualitySettings("high"));
  assert.equal(baker.made.length, 2, "the trees' and the animals', neither again");
  assert.equal(world.baking(), false);
  assert.ok(world.scene.getObjectByName("impostors").children.length > 0);
  world.dispose();
});

test("without an atlas the forest keeps its 3D far trees", () => {
  const { world } = planned();
  const events = [];
  world.setBaker(
    () => {
      throw new BakeUnavailable(new Error("no render target"));
    },
    { onEvent: (text) => events.push(text) },
  );
  assert.equal(world.baking(), false);
  assert.ok(farParts(world) > 0);
  assert.equal(world.scene.getObjectByName("impostors").children.length, 0);
  assert.match(events.join("\n"), /impostors unavailable/);
  world.setSeason("winter");
  assert.equal(world.baking(), false, "no new try on a device that cannot");
  world.dispose();
});

test("a staged world swaps the baked impostors in with the forest", () => {
  const { world } = stagedValley();
  const baker = fakeBaker();
  world.setBaker(baker.make, { now: baker.now });
  bakeToEnd(world);
  assert.equal(world.rebuilding(), true, "the forest and impostors are rebuilt with the atlas");
  for (let i = 0; i < 10 && world.rebuilding(); i += 1) world.update(frame());
  assert.equal(world.rebuilding(), false);
  assert.ok(world.scene.getObjectByName("impostors").children.length > 0);
  assert.equal(farParts(world), 0);
  world.dispose();
});

test("disposing frees the atlas and any bake under way", () => {
  const tracker = createTracker();
  planned();
  const world = createWorldScene(valley, { settings: qualitySettings("high"), track: tracker.track });
  const baker = fakeBaker();
  world.setBaker(baker.make, { now: baker.now });
  bakeToEnd(world, { immediate: true });
  world.setSeason("winter");
  world.stepBake(1);
  world.dispose();
  assert.equal(tracker.live(), 0);
});

test("a level without impostors bakes none and keeps the 3D far trees", () => {
  const { world } = planned();
  const off = { ...qualitySettings("high"), impostors: { ...qualitySettings("high").impostors, reach: 0 }, animals: { ...qualitySettings("high").animals, pictureReach: 0 } };
  world.setQuality(off);
  const baker = fakeBaker();
  world.setBaker(baker.make, { now: baker.now });
  assert.equal(world.baking(), false);
  assert.equal(baker.made.length, 0);
  world.dispose();
});

test("after the GPU context comes back the woods show 3D far trees and the atlas is baked again", () => {
  const { world } = planned();
  const baker = fakeBaker();
  world.setBaker(baker.make, { now: baker.now });
  bakeToEnd(world, { immediate: true });
  world.contextRestored();
  assert.equal(world.scene.getObjectByName("impostors").children.length, 0, "the lost atlas is not drawn");
  assert.ok(farParts(world) > 0);
  assert.equal(world.baking(), true);
  bakeToEnd(world, { immediate: true });
  assert.ok(world.scene.getObjectByName("impostors").children.length > 0);
  world.dispose();
});

test("a device whose context was lost during a bake tries again once it is back", () => {
  const { world } = planned();
  let fail = true;
  const baker = fakeBaker();
  world.setBaker((options) => {
    if (fail) throw new BakeUnavailable(new Error("WebGL context lost"));
    return baker.make(options);
  }, { now: baker.now });
  assert.equal(world.baking(), false);
  fail = false;
  world.contextRestored();
  assert.equal(world.baking(), true);
  world.dispose();
});

test("a progressive scene shows its ground at once and adds the scenery over the next frames", () => {
  planned();
  const world = createWorldScene(valley, { settings: qualitySettings("low"), track: createTracker().track, stage: { budgetMs: 0, now: () => 0, progressive: true } });
  world.setEnvironment(day);
  for (const name of ["sky", "sea", "terrain", "riders", "nightLights"]) assert.ok(world.scene.getObjectByName(name), `${name} at once`);
  assert.equal(world.scene.getObjectByName("forest").children.length, 0, "no trees yet");
  world.setStatues([]);
  for (let i = 0; i < 40; i += 1) world.update(frame());
  assert.ok(world.scene.getObjectByName("forest").children.length > 0, "the trees came");
  assert.equal(world.scene.getObjectByName("forest").matrixWorldAutoUpdate, false);
});

test("a frame's matrix update walks none of the static layers' objects, and a moved object still follows", () => {
  const { world } = planned();
  const statics = new Set();
  for (const name of ["forest", "roadside", "scrub", "landRows", "fieldEdges"]) world.scene.getObjectByName(name).traverse((o) => statics.add(o));
  const walk = THREE.Object3D.prototype.updateMatrixWorld;
  let walked = 0;
  THREE.Object3D.prototype.updateMatrixWorld = function (force) {
    if (statics.has(this)) walked += 1;
    return walk.call(this, force);
  };
  try {
    // As the renderer does on every frame.
    world.scene.updateMatrixWorld();
    world.scene.updateMatrixWorld();
  } finally {
    THREE.Object3D.prototype.updateMatrixWorld = walk;
  }
  assert.equal(walked, 0, `static objects walked: ${walked}`);
  const sun = world.scene.getObjectByName("sun");
  sun.position.set(12, 34, 56);
  world.scene.updateMatrixWorld();
  assert.deepEqual(new THREE.Vector3().setFromMatrixPosition(sun.matrixWorld).toArray(), [12, 34, 56]);
});

test("a staged scene says when it is rebuilding, until the new layers are in", () => {
  const { world } = stagedValley();
  assert.equal(world.rebuilding(), false);
  world.setSeason("winter");
  assert.equal(world.rebuilding(), true);
  for (let i = 0; i < SEASON_LAYERS.length; i += 1) world.update(frame());
  assert.equal(world.rebuilding(), false);
});

test("the sun's shadow box is the level's own size", () => {
  const { world } = make({ quality: "medium" });
  const lean = createWorldScene({ ground: groundFixture("summer") }, { settings: { ...qualitySettings("medium"), shadowHalf: 80 }, track: createTracker().track });
  lean.setEnvironment(day);
  world.update(frame());
  lean.update(frame());
  assert.equal(world.sun.shadow.camera.right, 130);
  assert.equal(lean.sun.shadow.camera.right, 80);
});

const CACHE = Object.freeze({ step: 20, turn: 0.03 });

test("with a cached shadow map the sun stays where it was placed until the focus has moved a step", () => {
  const world = createWorldScene({ ground: groundFixture("summer") }, { settings: { ...qualitySettings("medium"), shadowCache: CACHE }, track: createTracker().track });
  world.setEnvironment(day);
  world.update(frame({ focus: [300, 40, 400] }));
  assert.equal(world.shadowsDue(), true, "the first frame draws the map");
  const placed = world.sun.target.position.clone();
  world.update(frame({ focus: [310, 40, 400] }));
  world.setEnvironment(day);
  assert.equal(world.shadowsDue(), false);
  assert.ok(world.sun.target.position.equals(placed), "the sun holds still, so the map still fits");
  world.update(frame({ focus: [330, 40, 400] }));
  assert.equal(world.shadowsDue(), true);
  assert.ok(Math.abs(world.sun.target.position.x - 330) < 2, "and moves with the focus when redrawn");
});

test("without a cached shadow map the engine draws the map every frame on its own", () => {
  const { world } = make({ quality: "medium" });
  world.update(frame());
  assert.equal(world.shadowsDue(), false);
});

test("with a cached shadow map nothing that moves casts into it", () => {
  const { world } = planned("medium", { ...qualitySettings("medium"), shadowCache: CACHE });
  world.update(frame());
  for (const name of ["fauna", "crowd", "lemons", "athletes", "riders"]) {
    world.scene.getObjectByName(name)?.traverse((object) => assert.equal(object.castShadow && object.isMesh, false, `${name}: ${object.name} casts`));
  }
});

test("with a cached shadow map a layer swapped in draws the map again", () => {
  const { world } = planned("medium", { ...qualitySettings("medium"), shadowCache: CACHE });
  const baker = fakeBaker();
  world.setBaker(baker.make, { now: baker.now });
  world.update(frame());
  world.update(frame());
  assert.equal(world.shadowsDue(), false, "the map holds while nothing changes");
  bakeToEnd(world, { immediate: true });
  world.update(frame());
  assert.equal(world.shadowsDue(), true, "the baked layers cast into a new map");
});

test("a level with the ground's shade darkens the ground under the trees; one without has none", () => {
  const keys = (world) => world.scene.getObjectByName("terrain").children.find((tile) => tile.name === "terrain-tile").material.userData.hooks.map((hook) => hook.key);
  assert.ok(keys(planned("low", { ...qualitySettings("low"), groundShade: true }).world).includes("groundShade"));
  assert.ok(!keys(planned("low").world).includes("groundShade"));
});

// --- a level built ahead (the start menu builds the ride's) ---------------------------------------

test("a level built ahead is not drawn; asking for it then swaps it in at once", () => {
  const { world } = stagedValley("low");
  const forest = world.scene.getObjectByName("forest");
  const high = qualitySettings("high");
  world.preloadQuality(high);
  for (let i = 0; i < 60; i += 1) world.update(frame());
  assert.equal(world.scene.getObjectByName("forest"), forest, "the low world is still the one drawn");
  assert.equal(world.preloaded(high), true, "built and waiting");
  world.setQuality(high);
  const swapped = world.scene.getObjectByName("forest");
  assert.notEqual(swapped, forest, "in at once, no frame needed");
  assert.equal(forest.parent, null, "the low forest is gone");
  assert.equal(world.rebuilding(), false, "nothing left to build");
  assert.equal(swapped.matrixWorldAutoUpdate, false, "placed and static like any built layer");
});

test("a level built ahead only in part is finished like any rebuild", () => {
  const { world } = stagedValley("low");
  const forest = world.scene.getObjectByName("forest");
  const high = qualitySettings("high");
  world.preloadQuality(high);
  world.update(frame());
  world.update(frame());
  assert.equal(world.preloaded(high), false, "not all built yet");
  world.setQuality(high);
  assert.equal(world.rebuilding(), true);
  for (let i = 0; i < 60; i += 1) world.update(frame());
  assert.equal(world.rebuilding(), false);
  assert.notEqual(world.scene.getObjectByName("forest"), forest);
});

test("asking for another level drops what was built ahead and frees it", () => {
  const tracker = createTracker();
  const { world } = stagedValley("low", tracker);
  world.preloadQuality(qualitySettings("high"));
  for (let i = 0; i < 60; i += 1) world.update(frame());
  world.setQuality(qualitySettings("medium"));
  assert.equal(world.preloaded(qualitySettings("high")), false);
  for (let i = 0; i < 60; i += 1) world.update(frame());
  world.dispose();
  assert.equal(tracker.live(), 0, "nothing of the high build is left");
});

test("building ahead waits for the scene's own rebuild (the menu's scenery comes first)", () => {
  planned();
  const world = createWorldScene(valley, { settings: qualitySettings("low"), track: createTracker().track, stage: { budgetMs: 0, now: () => 0, progressive: true } });
  world.setEnvironment(day);
  world.preloadQuality(qualitySettings("high"));
  world.update(frame());
  assert.equal(world.rebuilding(), true, "the scenery is still coming");
  for (let i = 0; i < 200 && world.rebuilding(); i += 1) world.update(frame());
  assert.ok(world.scene.getObjectByName("forest").children.length > 0, "the menu's own trees came");
  assert.equal(world.preloaded(qualitySettings("high")), false, "the ride's level only starts after");
  for (let i = 0; i < 60; i += 1) world.update(frame());
  assert.equal(world.preloaded(qualitySettings("high")), true);
});

test("a level built ahead with its own plan brings that plan when it is swapped in", () => {
  const { world } = stagedValley("low");
  const high = qualitySettings("high");
  const plan = planOf(valleyWorld());
  world.preloadQuality(high, plan);
  for (let i = 0; i < 60; i += 1) world.update(frame());
  assert.equal(world.preloaded(high, plan), true);
  assert.equal(world.preloaded(high), false, "not for the scene's own plan");
  world.setQuality(high);
  assert.equal(world.rebuilding(), false);
});

test("disposing a scene frees what it was building ahead", () => {
  const tracker = createTracker();
  const { world } = stagedValley("low", tracker);
  world.preloadQuality(qualitySettings("high"));
  world.update(frame());
  world.update(frame());
  world.dispose();
  assert.equal(tracker.live(), 0);
});

test("a layer built ahead gets the bands of the time it is swapped in, also when they were cleared meanwhile", () => {
  const { world } = stagedValley("low");
  const band = { band: { positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]), colors: new Float32Array(9).fill(1) }, glow: 1 };
  world.setHighlights([band]);
  const high = qualitySettings("high");
  world.preloadQuality(high);
  for (let i = 0; i < 60; i += 1) world.update(frame());
  // The ride takes over the menu's island: the picked route's glow goes before the level changes.
  world.setHighlights([]);
  world.setQuality(high);
  const highlight = world.scene.getObjectByName("highlight");
  const meshes = [];
  highlight.traverse((o) => o.isMesh && meshes.push(o));
  assert.deepEqual(meshes, [], "no band left over the road");
});

test("a level switch plants the new level's card trees", () => {
  const { world } = planned("ultra");
  /** The most triangles a near tree of the forest has. */
  const heaviest = () => {
    let worst = 0;
    world.scene.getObjectByName("forest").traverse((object) => {
      if (!object.isGroup || !/-near$/.test(object.name)) return;
      worst = Math.max(worst, object.children.reduce((sum, mesh) => sum + mesh.geometry.attributes.position.count / 3, 0));
    });
    return worst;
  };
  // Ultra's card trees are heavier than any of Medium's (or today's trees).
  assert.ok(heaviest() > 900, `ultra ${heaviest()}`);
  world.setQuality(qualitySettings("medium"));
  assert.ok(heaviest() > 0 && heaviest() <= 900, `medium ${heaviest()}`);
  world.dispose();
});
