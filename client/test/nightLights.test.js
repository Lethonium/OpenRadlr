import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { QUALITY_LEVELS, qualitySettings } from "../public/js/view3d/quality.js";
import { createLandmarkLayer } from "../public/js/view3d/scene/landmarkLayer.js";
import { HEADLIGHT_MOUNT, createNightLights } from "../public/js/view3d/scene/nightLights.js";
import { BIKE_TYPES, bikeGeometry } from "../public/js/view3d/assets/riders/bicycle.js";
import { createSettlementLayer } from "../public/js/view3d/scene/settlementLayer.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";
import { buildGroundGrids, groundExtent } from "../public/js/view3d/world.js";
import { environmentAt, resolvePreset } from "../public/js/world/daylight.js";
import { planOf, valleyWorld } from "./support/planFixture.js";

const world = valleyWorld();
const plan = planOf(world);
const ground = buildGroundGrids(world.terrain, groundExtent(world.terrain), { season: "summer", long: false, regions: world.regions, masks: plan.masks });
const day = environmentAt(resolvePreset("day"), "summer");
const night = environmentAt(resolvePreset("night"), "summer");
const heads = plan.settlements.flatMap((s) => s.lamps.map(({ x, z, yaw }) => ({ x: x - 1.65 * Math.cos(yaw), z: z + 1.65 * Math.sin(yaw) })));

const make = (level = "high", track = createTracker().track) =>
  createNightLights(plan, { settings: qualitySettings(level), uniforms: createSharedUniforms(), track, ground });
const frameAt = (x, z, extra = {}) => {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(x, 40, z);
  camera.updateMatrixWorld();
  return { dt: 0.016, t: 1, camera, focus: [x, 0, z], ...extra };
};
const options = (level = "high", track = createTracker().track) => ({ season: "summer", settings: qualitySettings(level), uniforms: createSharedUniforms(), track, ground });

test("lamp pools sit under the LED heads", () => {
  const layer = make();
  const pools = layer.object.getObjectByName("lamp-pools");
  const position = pools.geometry.getAttribute("position");
  const count = position.count / heads.length;
  assert.ok(Number.isInteger(count) && count > 4, "one subdivided pool per lamp");
  heads.forEach((lamp, i) => {
    const xs = Array.from({ length: count }, (_, k) => position.getX(i * count + k));
    const zs = Array.from({ length: count }, (_, k) => position.getZ(i * count + k));
    assert.ok(Math.abs((Math.min(...xs) + Math.max(...xs)) / 2 - lamp.x) < 0.01, "centred on x");
    assert.ok(Math.abs((Math.min(...zs) + Math.max(...zs)) / 2 - lamp.z) < 0.01, "centred on z");
    assert.ok(Math.abs(Math.max(...xs) - Math.min(...xs) - 11) < 0.01, "11 m wide");
  });
  layer.setEnvironment(night);
  assert.ok(Math.abs(pools.material.opacity - 0.6) < 0.01, "full strength at night");
  layer.setEnvironment(day);
  assert.equal(pools.material.opacity, 0, "none by day");
  layer.dispose();
});

test("the headlight is on at night at every level and off by day", () => {
  for (const level of QUALITY_LEVELS) {
    const layer = make(level);
    layer.setEnvironment(night);
    assert.ok(layer.headlight.intensity > 0, `${level} lit at night`);
    layer.setEnvironment(day);
    assert.equal(layer.headlight.intensity, 0, `${level} dark by day`);
    layer.dispose();
  }
});

test("the headlight is ahead of every bike's bars and front hub, so my own bike casts no shadow from it", () => {
  for (const type of Object.keys(BIKE_TYPES)) {
    for (const scale of [0.9, 1, 1.1]) {
      const fit = bikeGeometry(type, { scale });
      const bars = [fit.clamp, ...Object.values(fit.grips).flat()].map((p) => p.x);
      assert.ok(Math.max(...bars, fit.front.x) < HEADLIGHT_MOUNT.ahead, `${type} at ${scale}`);
    }
  }
});

test("by day the lamps and the headlight are left out of the lighting, so no fragment pays for them", () => {
  const layer = make("ultra");
  layer.setEnvironment(day);
  assert.ok(layer.lights.length > 0);
  for (const light of [...layer.lights, layer.headlight]) assert.equal(light.visible, false, `${light.name} hidden by day`);
  layer.setEnvironment(night);
  for (const light of [...layer.lights, layer.headlight]) assert.equal(light.visible, true, `${light.name} shown at night`);
  layer.dispose();
});

test("the lights' night state can be shown for a moment, to prepare its shaders, and put back", () => {
  const layer = make("high");
  layer.setEnvironment(day);
  const restore = layer.showNightState();
  assert.ok([...layer.lights, layer.headlight].every((light) => light.visible), "as at night");
  restore();
  assert.ok([...layer.lights, layer.headlight].every((light) => !light.visible), "back to day");
  layer.dispose();
});

test("the headlight points along the heading", () => {
  const layer = make();
  layer.setEnvironment(night);
  layer.update(frameAt(10, 20, { focus: [10, 5, 20], heading: [0, 1] }));
  const { headlight } = layer;
  const [x, y, z] = headlight.position.toArray();
  assert.ok(Math.abs(x - 10) < 1e-6 && Math.abs(y - (5 + HEADLIGHT_MOUNT.height)) < 1e-6 && Math.abs(z - (20 + HEADLIGHT_MOUNT.ahead)) < 1e-6, "on the front of the bike");
  assert.ok(Math.abs(headlight.target.position.x - 10) < 1e-6 && Math.abs(headlight.target.position.z - 45) < 1e-6, "25 m ahead");
  assert.equal(headlight.angle, 0.5);
  assert.equal(headlight.penumbra, 0.6);
  layer.dispose();
});

test("only the nearest lamps get lights", () => {
  const layer = make("high");
  layer.setEnvironment(night);
  const city = plan.settlements.find((s) => s.kind === "city");
  const [cx, cz] = city.center;
  layer.update(frameAt(cx, cz));
  assert.equal(layer.lights.length, qualitySettings("high").lampLights);
  const want = [...heads].sort((a, b) => Math.hypot(a.x - cx, a.z - cz) - Math.hypot(b.x - cx, b.z - cz)).slice(0, layer.lights.length);
  const got = layer.lights.map((light) => `${light.position.x.toFixed(2)},${light.position.z.toFixed(2)}`).sort();
  assert.deepEqual(got, want.map((l) => `${l.x.toFixed(2)},${l.z.toFixed(2)}`).sort());
  for (const light of layer.lights) assert.ok(light.intensity > 0 && light.distance === 22);
  layer.setEnvironment(day);
  for (const light of layer.lights) assert.equal(light.intensity, 0, "dark by day");
  layer.dispose();
});

test("low has no lamp lights and each level has more than the one below", () => {
  assert.equal(make("low").lights.length, 0);
  assert.deepEqual(QUALITY_LEVELS.map((l) => qualitySettings(l).lampLights), [0, 4, 8, 12]);
  assert.deepEqual(QUALITY_LEVELS.map((l) => qualitySettings(l).headlightShadows), [false, false, true, true]);
  assert.equal(make("high").headlight.castShadow, true);
  assert.equal(make("medium").headlight.castShadow, false);
});

test("far towns glow at night", () => {
  const { near, far } = qualitySettings("high").buildings;
  const layer = createSettlementLayer(plan, { ...options(), ground });
  const city = plan.settlements.find((s) => s.kind === "city");
  const entry = layer.settlements.find((s) => s.id === city.id);
  layer.setEnvironment(night);
  layer.update(frameAt(city.center[0] + (near + far) / 2, city.center[1]));
  assert.equal(entry.near.visible, false);
  assert.ok(entry.far.visible && entry.glow.visible, "lit windows show beside the far twin");
  layer.update(frameAt(city.center[0] + far + 1, city.center[1]));
  assert.equal(entry.glow.visible, false, "nothing beyond the reach");
  layer.setEnvironment(day);
  layer.update(frameAt(city.center[0] + (near + far) / 2, city.center[1]));
  assert.equal(entry.glow.visible, false, "dark by day");
  layer.dispose();
});

test("the lighthouse beam turns and shows only at night", () => {
  const layer = createLandmarkLayer(plan, options());
  const light = layer.landmarks.find((l) => l.kind === "lighthouse");
  assert.ok(light.beam, "a beam");
  assert.equal(light.beam.children.length, 2, "two cones");
  layer.setEnvironment(day);
  layer.update(frameAt(light.x + 30, light.z, { t: 1 }));
  assert.equal(light.beam.visible, false);
  layer.setEnvironment(night);
  layer.update(frameAt(light.x + 30, light.z, { t: 1 }));
  assert.equal(light.beam.visible, true);
  const a = light.beam.rotation.y;
  layer.update(frameAt(light.x + 30, light.z, { t: 3.5 }));
  assert.ok(Math.abs(light.beam.rotation.y - a - Math.PI / 2) < 1e-6, "a quarter turn in 2.5 s");
  layer.update(frameAt(light.x + 30, light.z, { t: 11 }));
  assert.ok(Math.abs(Math.cos(light.beam.rotation.y - a) - 1) < 1e-6, "once round in 10 s");
  layer.dispose();
});

test("the lighthouse beam is a faint additive shaft that fades along its length and at its edges", () => {
  const layer = createLandmarkLayer(plan, options());
  const light = layer.landmarks.find((l) => l.kind === "lighthouse");
  const material = light.beam.children[0].material;
  assert.equal(material.isShaderMaterial, true, "a shader fades it");
  assert.equal(material.blending, THREE.AdditiveBlending);
  assert.equal(material.transparent, true);
  assert.equal(material.depthWrite, false);
  assert.equal(material.fog, true, "the shader reads the scene's fog");
  assert.ok(material.uniforms.uOpacity.value <= 0.35, "faint even at the lamp");
  assert.match(material.fragmentShader, /vAlong/, "fades along its length");
  assert.match(material.fragmentShader, /vEdge/, "fades at its edges");
  layer.dispose();
});

test("night lights dispose everything", () => {
  const tracker = createTracker();
  const layer = make("high", tracker.track);
  layer.setEnvironment(night);
  layer.update(frameAt(0, 0));
  layer.dispose();
  assert.equal(tracker.live(), 0);
});

test("the point light sits at the LED above the post base elevation", () => {
  const settlement = { lamps: [{ x: 5, z: 2, yaw: Math.PI / 2 }], ground: [10] };
  const layer = createNightLights({ settlements: [settlement] }, { settings: qualitySettings("high"), track: createTracker().track });
  layer.setEnvironment(night);
  layer.update(frameAt(5, 2));
  assert.deepEqual(layer.lights[0].position.toArray(), [5, 16.35, 3.65]);
  layer.dispose();
});

test("the lamp pool fades smoothly across the road when magnified", () => {
  const layer = make();
  const texture = layer.object.getObjectByName("lamp-pools").material.map;
  assert.equal(texture.magFilter, THREE.LinearFilter);
  layer.dispose();
});
