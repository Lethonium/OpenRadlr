/** The detailed bikes (bikeModel.js): on the code-built bike's fit, in its colours, fetched by type and swapped by level and distance. */
import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { colour } from "../public/js/view3d/assets/geom.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { createBike } from "../public/js/view3d/assets/riders/bicycle.js";
import { createBikeModel, detailNow, hasBikeModel, loadBikeDetail } from "../public/js/view3d/assets/riders/bikeModel.js";
import { lookOf } from "../public/js/view3d/assets/riders/look.js";
import { qualitySettings } from "../public/js/view3d/quality.js";
import { createRiderLayer } from "../public/js/view3d/scene/riderLayer.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";

const ROAD_ID = Array.from({ length: 200 }, (_, id) => id + 1).find((id) => lookOf(id).bike === "road");
const meshesOf = (object) => {
  const meshes = [];
  object.traverse((child) => child.isMesh && meshes.push(child));
  return meshes;
};
const trianglesOf = (object) => meshesOf(object).reduce((sum, { geometry }) => sum + (geometry.index?.count ?? geometry.attributes.position.count) / 3, 0);
const boxOf = (object) => {
  object.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(object);
};

/** The types a rider can choose: each has meshes. */
const MODELLED = ["road", "gravel", "city", "touring", "sleigh"];
/** Metres a corner of the box may be off: the sleigh's stuffed sack and the gravel bike's bag are shaped anew. */
const ROOM = { road: 0.01, gravel: 0.02, city: 0.02, touring: 0.02, sleigh: 0.04 };
const loadAll = () => Promise.all(MODELLED.flatMap((type) => ["mid", "high"].map((detail) => loadBikeDetail(type, detail))));

// The first tests run before any mesh has arrived: the files are modules, fetched once per process.
test("until its meshes arrive a bike is drawn as built in code, then in place in the detail asked for", async () => {
  const bike = createBike({ type: "touring", detail: "mid" });
  const meshes = meshesOf(bike.object);
  assert.equal(trianglesOf(bike.object), trianglesOf(createBike({ type: "touring" }).object));
  await loadBikeDetail("touring", "mid");
  bike.setDetail("mid");
  assert.deepEqual(meshesOf(bike.object), meshes);
  assert.equal(trianglesOf(bike.object), trianglesOf(createBike({ type: "touring", detail: "mid" }).object));
});

test("a bike waiting for its meshes fills the same space as the one built in code", () => {
  const [waiting, built] = ["mid", "low"].map((detail) => boxOf(createBike({ type: "gravel", detail }).object));
  assert.ok(waiting.min.distanceTo(built.min) < 1e-6 && waiting.max.distanceTo(built.max) < 1e-6);
});

test("until the high detail has arrived a bike is drawn in middle detail", async () => {
  await loadBikeDetail("road", "mid");
  const early = createBike({ detail: "high" });
  assert.equal(trianglesOf(early.object), trianglesOf(createBike({ detail: "mid" }).object));
});

test("meshes that do not come leave the bike built in code, without an error or a second try", async () => {
  let tries = 0;
  const files = { tt: { mid: () => ((tries += 1), Promise.reject(new Error("offline"))) } };
  await loadBikeDetail("tt", "mid", files);
  await loadBikeDetail("tt", "mid", files);
  assert.equal(detailNow("tt", "mid"), "low");
  assert.equal(tries, 1);
});

test("the bikes a rider can choose have meshes, the others are built in code", () => {
  for (const type of MODELLED) assert.ok(hasBikeModel(type, "mid") && hasBikeModel(type, "high"), type);
  for (const type of ["mtb", "tt"]) assert.equal(trianglesOf(createBike({ type, detail: "high" }).object), trianglesOf(createBike({ type }).object));
});

for (const type of MODELLED) {
  test(`each detail of the ${type} bike has more triangles than the one below, within its budget`, async () => {
    await loadAll();
    const [low, mid, high] = ["low", "mid", "high"].map((detail) => trianglesOf(createBike({ type, detail }).object));
    assert.ok(low < mid && mid < 22_000, `low ${low}, mid ${mid}`);
    assert.ok(mid < high && high < 100_000, `high ${high}`);
  });

  for (const detail of ["mid", "high"]) {
    for (const scale of [0.88, 1, 1.12]) {
      test(`a ${detail} ${type} bike fills the code-built one's space at frame scale ${scale}`, async () => {
        await loadAll();
        const [model, built] = [detail, "low"].map((level) => boxOf(createBike({ type, detail: level, scale }).object));
        for (const corner of ["min", "max"]) {
          assert.ok(model[corner].distanceTo(built[corner]) < ROOM[type], `${corner} ${model[corner].toArray()} vs ${built[corner].toArray()}`);
        }
      });
    }

    test(`the ${detail} ${type} bike's wheels turn about their hubs`, async () => {
      await loadAll();
      const bike = createBike({ type, detail });
      for (const wheel of [bike.rearWheel, bike.frontWheel]) {
        // a tyre's knobs stand out of it
        const room = type === "gravel" ? 0.004 : 0.002;
        const { min, max } = new THREE.Box3().setFromBufferAttribute(meshesOf(wheel)[0].geometry.attributes.position);
        for (const edge of [-min.x, max.x, -min.y, max.y]) assert.ok(Math.abs(edge - bike.fit.wheelRadius) < room, `${edge}`);
      }
    });

    test(`the ${detail} ${type} bike's triangles face the way their normals point`, async () => {
      await loadAll();
      const [a, b, c, n] = Array.from({ length: 4 }, () => new THREE.Vector3());
      for (const { geometry } of meshesOf(createBike({ type, detail }).object)) {
        const { index, attributes: { position, normal } } = geometry;
        let wrong = 0;
        for (let i = 0; i < index.count; i += 3) {
          const [p, q, r] = [0, 1, 2].map((k) => index.getX(i + k));
          a.fromBufferAttribute(position, p);
          b.fromBufferAttribute(position, q).sub(a);
          c.fromBufferAttribute(position, r).sub(a);
          b.cross(c).normalize();
          n.fromBufferAttribute(normal, p);
          if (b.dot(n) < -0.1) wrong += 1;
        }
        assert.ok(wrong <= index.count / 3 / 100, `${wrong} of ${index.count / 3}`);
      }
    });
  }
}

for (const type of ["city", "touring"]) {
  for (const detail of ["low", "mid", "high"]) {
    for (const scale of [0.88, 0.94, 1, 1.06, 1.12]) {
      test(`the ${detail} ${type} bike's head lamp is clear of mudguard and basket at frame scale ${scale}`, async () => {
        await loadAll();
        const { object, steer, fit } = createBike({ type, detail, scale });
        object.updateMatrixWorld(true);
        const glass = colour("#fff3c4").toArray().map(Math.fround).join();
        const point = new THREE.Vector3();
        let lens = 0;
        for (const { geometry, matrixWorld } of meshesOf(steer)) {
          const { position, color } = geometry.attributes;
          for (let i = 0; i < position.count; i += 1) {
            if ([color.getX(i), color.getY(i), color.getZ(i)].join() !== glass) continue;
            lens += 1;
            point.fromBufferAttribute(position, i).applyMatrix4(matrixWorld);
            // the guard's crest is 41 mm over the tyre, the lamp's rim 3 mm round its glass
            assert.ok(Math.hypot(point.x - fit.front.x, point.y - fit.front.y) > fit.wheelRadius + 0.045, `over the guard: ${point.toArray()}`);
            assert.ok(point.y < fit.clamp.y - 0.236 - 0.004, `under the basket: ${point.toArray()}`);
          }
        }
        assert.ok(lens > 0);
      });
    }
  }
}

test("a detailed bike wears the rider's frame and trim colours", () => {
  const bike = createBike({ detail: "mid", frame: "#123456", accent: "#fedcba" });
  const [frame] = meshesOf(bike.object);
  const shade = frame.geometry.attributes.color;
  const seen = new Set(Array.from({ length: shade.count }, (_, i) => [shade.getX(i), shade.getY(i), shade.getZ(i)].join()));
  for (const value of ["#123456", "#fedcba"]) assert.ok(seen.has(colour(value).toArray().map(Math.fround).join()), value);
});

test("the touring bike is in leather unless the rider picks other colours", async () => {
  await loadAll();
  const shades = (options) => {
    const { color } = meshesOf(createBike({ type: "touring", detail: "mid", ...options }).object).find((mesh) => mesh.parent.position.y > 0.9).geometry.attributes;
    return new Set(Array.from({ length: color.count }, (_, i) => [color.getX(i), color.getY(i), color.getZ(i)].join()));
  };
  const leather = colour("#7a4524").toArray().map(Math.fround).join();
  assert.ok(shades({}).has(leather));
  assert.ok(!shades({ saddleColor: "#101010" }).has(leather));
});

test("a bike asked for without its type's basket is built in code, without one", async () => {
  await loadAll();
  const bare = { type: "city", basket: false };
  assert.equal(trianglesOf(createBike({ ...bare, detail: "high" }).object), trianglesOf(createBike(bare).object));
});

test("bikes share their wheels, freed with the last of them", () => {
  const owned = [[], []];
  const [first, second] = owned.map((list) => createBike({ detail: "mid", rimColor: "#0a0b0c", own: (resource) => (list.push(resource), resource) }));
  const wheel = meshesOf(first.rearWheel)[0].geometry;
  assert.equal(meshesOf(second.rearWheel)[0].geometry, wheel);
  let freed = 0;
  wheel.addEventListener("dispose", () => (freed += 1));
  for (const resource of owned[0]) resource.dispose();
  assert.equal(freed, 0, "still on the second bike");
  for (const resource of owned[1]) resource.dispose();
  assert.equal(freed, 1);
});

test("swapping the detail keeps the meshes and their pivots", async () => {
  await loadAll();
  const { fit, kit } = createBike();
  const model = createBikeModel(fit, "mid", { frame: "#111111", accent: "#222222", tape: "#333333", saddle: "#333333", bottle: "#444444", rim: "#555555", wall: "black" }, kit);
  const before = meshesOf(model.object);
  const middle = trianglesOf(model.object);
  model.setDetail("high");
  assert.deepEqual(meshesOf(model.object), before);
  assert.ok(trianglesOf(model.object) > middle);
  model.setDetail("mid");
  assert.equal(trianglesOf(model.object), middle);
});

const layerAt = (level) => {
  const tracker = createTracker();
  const layer = createRiderLayer({ settings: qualitySettings(level), uniforms: createSharedUniforms(), track: tracker.track });
  const camera = new THREE.PerspectiveCamera();
  let t = 0;
  const show = (...distances) => layer.update({ dt: 0.1, t: (t += 0.1), camera, riders: distances.map((distance, i) => ({ id: ROAD_ID + i * 1000, lookId: ROAD_ID, me: false, position: [distance, 0, 0], forward: [1, 0, 0], cadence: 80, speed: 8, grade: 0, tint: [0.5, 0.5, 0.5], ghost: false })) });
  return { layer, tracker, show, triangles: (i = 0) => trianglesOf(layer.cyclistOf(ROAD_ID + i * 1000).bike.object) };
};

test("the graphics level picks the bike's detail", async () => {
  await loadAll();
  const counts = ["low", "medium", "high", "ultra"].map((level) => {
    const { show, triangles } = layerAt(level);
    show(5);
    return triangles();
  });
  const scaled = (detail) => trianglesOf(createBike({ detail }).object);
  assert.deepEqual(counts, ["low", "mid", "high", "high"].map(scaled));
});

test("on High a bike farther off is drawn in middle detail until it comes close", async () => {
  await loadAll();
  const { show, triangles } = layerAt("high");
  show(5, 40);
  assert.ok(triangles(1) < triangles(0));
  show(5, 6);
  assert.equal(triangles(1), triangles(0));
});

test("a disposed rider layer leaves none of the shared geometries behind", async () => {
  await loadAll();
  const { layer, tracker, show } = layerAt("high");
  show(5, 40);
  show(40, 5);
  layer.dispose();
  assert.equal(tracker.live(), 0);
});
