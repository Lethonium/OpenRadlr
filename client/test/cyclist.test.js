import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { createOwner } from "../public/js/view3d/assets/owner.js";
import { BIKE_TYPES, bikeGeometry, createBike, createSimpleBike } from "../public/js/view3d/assets/riders/bicycle.js";
import { createCyclist } from "../public/js/view3d/assets/riders/cyclist.js";
import { RIDERS } from "../public/js/view3d/assets/riders/index.js";
import { lookOf } from "../public/js/view3d/assets/riders/look.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";
import { WORKBENCH_ASSETS } from "../public/js/workbenchState.js";

const TAU = Math.PI * 2;
/** Where the foot's ball is on its bone, as the rig measures contact. */
const BALL = 0.1717;
const uniforms = createSharedUniforms();
const build = (id, seed = id) => {
  const tracker = createTracker();
  const owner = createOwner(tracker.track);
  return { cyclist: createCyclist(lookOf(id), { own: owner.own, uniforms, seed }), tracker, owner };
};
const state = (extra) => ({ cadence: 90, speed: 8, grade: 0, t: 0, near: true, ...extra });
const wrap = (angle) => ((angle % TAU) + TAU + Math.PI) % TAU - Math.PI;
const bone = (cyclist, name) => {
  let found;
  cyclist.rider.object.traverse((child) => {
    if (child.isBone && child.name === name) found = child;
  });
  return found;
};

test("both wheels touch the ground", () => {
  for (const type of Object.keys(BIKE_TYPES)) {
    const fit = bikeGeometry(type, { scale: 1 });
    assert.ok(Math.abs(fit.rear.y - fit.wheelRadius) <= 0.005, `${type} rear`);
    assert.ok(Math.abs(fit.front.y - fit.wheelRadius) <= 0.005, `${type} front`);
  }
});

test("cadence turns the cranks", () => {
  const { cyclist } = build(3);
  const before = cyclist.crank;
  cyclist.ride(0.5, state());
  const turned = ((before - cyclist.crank) % TAU + TAU) % TAU;
  assert.ok(Math.abs(wrap(turned - (90 / 60) * TAU * 0.5)) < 1e-6, `turned ${turned}`);
});

test("a stopped rider holds the pedals level with the feet on them", () => {
  const { cyclist } = build(3);
  for (let i = 0; i < 60; i += 1) cyclist.ride(0.1, state({ cadence: 0, speed: 0 }));
  assert.ok(Math.abs(Math.sin(cyclist.crank)) < 0.05, `crank ${cyclist.crank}`);
  cyclist.object.updateMatrixWorld(true);
  const ball = new THREE.Vector3(0, BALL, 0).applyMatrix4(bone(cyclist, "foot_R").matrixWorld);
  const pedal = cyclist.bike.pedals[1].getWorldPosition(new THREE.Vector3());
  assert.ok(ball.distanceTo(pedal) < 0.04, `foot ${ball.distanceTo(pedal)} from the pedal`);
});

test("on a steep climb or descent the wheels stay on the slope", () => {
  for (const grade of [12, -12]) {
    const { cyclist } = build(5);
    cyclist.ride(0.1, state({ grade }));
    cyclist.object.rotation.z = Math.atan(grade / 100);
    cyclist.object.updateMatrixWorld(true);
    const slope = new THREE.Matrix4().copy(cyclist.object.matrixWorld).invert();
    for (const wheel of [cyclist.bike.rearWheel, cyclist.bike.frontWheel]) {
      let lowest = Infinity;
      wheel.traverse((child) => {
        if (!child.isMesh) return;
        const position = child.geometry.attributes.position;
        const point = new THREE.Vector3();
        for (let i = 0; i < position.count; i += 1) {
          point.fromBufferAttribute(position, i).applyMatrix4(child.matrixWorld).applyMatrix4(slope);
          lowest = Math.min(lowest, point.y);
        }
      });
      assert.ok(Math.abs(lowest) < 0.02, `grade ${grade}: wheel bottom ${lowest} above the slope line`);
    }
    const hips = cyclist.rider.boneWorld("hips");
    cyclist.rider.object.localToWorld(hips);
    const saddle = cyclist.bike.object.localToWorld(cyclist.bike.fit.saddle.clone());
    assert.ok(hips.y > saddle.y, `grade ${grade}: hips ${hips.y} over the saddle ${saddle.y}`);
  }
});

test("standing is the same for the same seed", () => {
  const trace = (seed) => {
    const { cyclist } = build(2, seed);
    const out = [];
    for (let i = 0; i < 400; i += 1) {
      cyclist.ride(0.05, state({ cadence: 70, grade: 9, t: i * 0.05 }));
      out.push(cyclist.standing);
    }
    return out;
  };
  const first = trace(7);
  assert.deepEqual(trace(7), first);
  assert.ok(Math.max(...first) > 0.5, "the seeded rider does stand now and then");
});

test("far riders skip the body", () => {
  const { cyclist } = build(4);
  cyclist.ride(0.1, state());
  const matrices = () => bone(cyclist, "thigh_R").matrix.toArray().concat(bone(cyclist, "hand_L").matrix.toArray());
  const before = matrices();
  const crank = cyclist.crank;
  cyclist.ride(0.1, state({ near: false }));
  assert.deepEqual(matrices(), before);
  assert.notEqual(cyclist.crank, crank);
});

test("a full cyclist stays within its mesh budget", () => {
  for (let id = 1; id <= 5; id += 1) {
    const { cyclist } = build(id);
    let meshes = 0;
    cyclist.object.traverse((child) => {
      if (child.isMesh) meshes += 1;
    });
    assert.ok(meshes <= 14, `look ${id} has ${meshes} meshes`);
  }
});

test("the bike exposes the wheels, the steering and the pedals", () => {
  const owner = createOwner();
  const bike = createBike({ type: "city", own: owner.own, uniforms });
  bike.setSteer(0.2);
  bike.setWheels(10);
  bike.setCrank(1, 0.1, 0.2);
  assert.equal(bike.pedals.length, 2);
  assert.ok(Math.abs(bike.crank.rotation.z - 1) < 1e-9);
});

test("everything a cyclist made is freed with its owner", () => {
  const { owner, tracker } = build(6);
  assert.ok(tracker.live() > 0);
  owner.disposeAll();
  assert.equal(tracker.live(), 0);
});

test("the workbench lists the rider and the cyclist", () => {
  for (const id of ["rider", "cyclist"]) {
    assert.equal(WORKBENCH_ASSETS[id], RIDERS[id]);
    assert.equal(WORKBENCH_ASSETS[id].meta.id, id);
  }
});

test("the lights glow fully until told otherwise, and setLights dims them", () => {
  const { cyclist } = build(3);
  assert.equal(cyclist.lights, 1);
  cyclist.setLights(0.25);
  assert.equal(cyclist.lights, 0.25);
  cyclist.setLights(5);
  assert.equal(cyclist.lights, 1);
});

const trianglesOf = (object) => {
  let count = 0;
  object.traverse((mesh) => {
    if (mesh.isMesh) count += (mesh.geometry.index ? mesh.geometry.index.count : mesh.geometry.attributes.position.count) / 3;
  });
  return count;
};

for (const type of Object.keys(BIKE_TYPES)) {
  test(`a simple ${type} bike stands on the full bike's wheels at under an eighth of its triangles`, () => {
    const simple = createSimpleBike({ type });
    const full = createBike({ type });
    for (const bike of [simple, full]) bike.object.updateMatrixWorld(true);
    const bottom = (object) => new THREE.Box3().setFromObject(object).min.y;
    assert.ok(Math.abs(bottom(simple.object) - bottom(full.object)) < 0.01, "on the ground");
    const length = (object) => new THREE.Box3().setFromObject(object).getSize(new THREE.Vector3()).x;
    assert.ok(Math.abs(length(simple.object) - length(full.object)) < 0.15, "as long");
    assert.ok(trianglesOf(simple.object) * 8 < trianglesOf(full.object), `${trianglesOf(simple.object)} vs ${trianglesOf(full.object)}`);
  });
}

const onBike = (bike, seed = 3) => createCyclist({ ...lookOf(1), bike }, { uniforms, seed });
const tiltOf = (cyclist) => cyclist.object.children[0];
/** The largest bike rock over one crank turn after `warm` seconds of riding as `extra`. */
function maxRock(cyclist, extra, warm = 6) {
  const dt = 0.02;
  for (let t = 0; t < warm; t += dt) cyclist.ride(dt, state({ t, ...extra }));
  let most = 0;
  for (let t = 0; t < 60 / (extra.cadence ?? 90); t += dt) {
    cyclist.ride(dt, state({ t: warm + t, ...extra }));
    most = Math.max(most, Math.abs(tiltOf(cyclist).rotation.x));
  }
  return most;
}

test("hard efforts rock the bike while seated", () => {
  assert.ok(Math.abs(maxRock(onBike("road"), { power: 400 }) - 0.035) < 0.003);
});

test("an easy effort keeps the bike still", () => {
  assert.ok(maxRock(onBike("road"), { power: 150 }) < 1e-9);
});

test("a road rider changes hands from time to time", () => {
  const cyclist = onBike("road");
  const used = new Set();
  for (let i = 0; i < 600 * 10; i += 1) {
    cyclist.ride(0.1, state({ t: i * 0.1, power: 200, near: false }));
    used.add(cyclist.grip);
  }
  assert.ok(used.size >= 2, [...used].join());
});

test("a time-trial rider stays on the aero bars", () => {
  const cyclist = onBike("tt");
  const used = new Set();
  for (let i = 0; i < 600 * 10; i += 1) {
    cyclist.ride(0.1, state({ t: i * 0.1, power: 200, near: false }));
    used.add(cyclist.grip);
  }
  assert.deepEqual([...used], ["aero"]);
});

test("at speed a road rider tucks on the drops", () => {
  const cyclist = onBike("road");
  for (let i = 0; i < 300; i += 1) cyclist.ride(0.1, state({ t: i * 0.1, speed: 13, power: 250, near: false }));
  assert.equal(cyclist.grip, "drops");
  assert.ok(cyclist.tuck > 0.95);
});

test("the hand changes are the same for the same seed", () => {
  const trace = () => {
    const cyclist = onBike("road", 11);
    const out = [];
    for (let i = 0; i < 3000; i += 1) {
      cyclist.ride(0.1, state({ t: i * 0.1, power: 180, near: false }));
      out.push(cyclist.grip);
    }
    return out;
  };
  assert.deepEqual(trace(), trace());
});

test("a hand change waits for the hands to finish the one under way", () => {
  const cyclist = onBike("road", 5);
  // Just under the tuck: the hands change freely, and one step faster tips the tuck over.
  let i = 0;
  for (; i < 300; i += 1) cyclist.ride(0.1, state({ t: i * 0.1, speed: 11.2, power: 50, near: false }));
  const before = cyclist.grip;
  for (; cyclist.grip === before || cyclist.grip === "drops"; i += 1) {
    assert.ok(i < 20000, "no hand change happened");
    cyclist.ride(0.1, state({ t: i * 0.1, speed: 11.2, power: 50, near: false }));
  }
  const gliding = cyclist.grip;
  cyclist.ride(0.1, state({ t: i * 0.1, speed: 14, power: 50, near: false }));
  assert.ok(cyclist.tuck > 0.5);
  assert.equal(cyclist.grip, gliding, "mid-glide the hands keep their way");
  for (let k = 1; k <= 6; k += 1) cyclist.ride(0.1, state({ t: (i + k) * 0.1, speed: 14, power: 50, near: false }));
  assert.equal(cyclist.grip, "drops");
});

test("the workbench cyclist draws a look's bike, as the 2D sprite jobs pass it", () => {
  const length = (options) => {
    const made = RIDERS.cyclist.create({ ...options, speed: 0 });
    const size = new THREE.Box3().setFromObject(made.object).getSize(new THREE.Vector3());
    made.dispose();
    return size.x;
  };
  assert.ok(length({ bike: "sleigh" }) > length({ bike: "road" }) + 0.3);
});

test("a towed sleigh stays upright while the bike leans into a bend", () => {
  const cyclist = createCyclist({ ...lookOf(1), bike: "road", trailer: "sleigh" }, { uniforms, seed: 3 });
  // As the rider layer turns it: heading +x, rolled 0.3 rad to the right.
  cyclist.object.quaternion.setFromEuler(new THREE.Euler(0.3, 0, 0, "YZX"));
  cyclist.ride(0.05, state({ heading: 0, lean: 0.3 }));
  cyclist.object.updateMatrixWorld(true);
  const up = new THREE.Vector3().setFromMatrixColumn(cyclist.trailer.matrixWorld, 1).normalize();
  assert.ok(up.distanceTo(new THREE.Vector3(0, 1, 0)) < 1e-6, `${up.toArray()}`);
});
