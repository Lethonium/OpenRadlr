import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { createOwner } from "../public/js/view3d/assets/owner.js";
import { RIG_BONES, create, createHandsMesh, createRider, meta } from "../public/js/view3d/assets/riders/rider.js";
import { lookOf } from "../public/js/view3d/assets/riders/look.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";

const STAND_HEIGHT = 1.78;

/** A look of the plan's reference rider (1.78 m, 70 kg), the id only picks colours. */
const look = (changes = {}) => ({ ...lookOf(1), height: STAND_HEIGHT, weight: 70, ...changes });
const v = (x, y, z = 0) => new THREE.Vector3(x, y, z);

/**
 * The contact points of the reference's `geometryFor("road", { scale: 1 })`, as plain data: a 1.78 m rider's bike,
 * with the saddle at the height the rider's own `saddleFor` gives (bisected for a 30 degree knee bend).
 */
const SADDLE_HEIGHT = 0.6641;
function roadFit() {
  const bb = v(0, 0.266);
  const sd = v(-0.28402, 0.95882);
  return {
    T: { grip: "hoods" },
    bb,
    sd,
    saddle: bb.clone().addScaledVector(sd, SADDLE_HEIGHT),
    grips: {
      tops: [v(0.46842, 0.87361, -0.12), v(0.46842, 0.87361, 0.12)],
      hoods: [v(0.54342, 0.89861, -0.21), v(0.54342, 0.89861, 0.21)],
      drops: [v(0.47842, 0.75861, -0.215), v(0.47842, 0.75861, 0.215)],
    },
    crankLen: 0.1725,
    q: 0.105,
  };
}

/** Where a bone's own y axis, `length` metres along it, ends: the ball of a foot, the palm of a hand. */
function along(rig, name, length) {
  rig.object.updateMatrixWorld(true);
  const bone = rig.mesh.skeleton.bones.find((one) => one.name === name);
  const axis = v(0, 1, 0).transformDirection(bone.matrixWorld);
  return rig.boneWorld(name, v(0, 0, 0)).addScaledVector(axis, length);
}

/** Every `step`th skinned vertex of the rider in world space. */
function skinnedPoints(rig, step = 7) {
  rig.object.updateMatrixWorld(true);
  rig.mesh.skeleton.update();
  const points = [];
  const position = rig.mesh.geometry.attributes.position;
  for (let i = 0; i < position.count; i += step) points.push(rig.mesh.getVertexPosition(i, v(0, 0, 0)).applyMatrix4(rig.mesh.matrixWorld));
  return points;
}

const build = (made = look(), owner = createOwner()) => createRider(made, { own: owner.own, uniforms: createSharedUniforms() });

test("the rig has the 19 bones of the reference", () => {
  assert.equal(RIG_BONES.length, 19);
  const rig = build(lookOf(1));
  assert.deepEqual(rig.mesh.skeleton.bones.map((bone) => bone.name), [...RIG_BONES]);
});

test("a standing rider stands on the ground at full height", () => {
  const rig = build();
  rig.poseStand(0);
  const heights = skinnedPoints(rig).map((point) => point.y);
  assert.ok(Math.min(...heights) > -0.02 && Math.min(...heights) < 0.03, `lowest ${Math.min(...heights)}`);
  assert.ok(Math.abs(Math.max(...heights) - STAND_HEIGHT) < 0.03 * STAND_HEIGHT, `highest ${Math.max(...heights)}`);
  assert.equal(rig.height, STAND_HEIGHT);
  assert.ok(rig.eyeHeight > 0.9 * STAND_HEIGHT && rig.eyeHeight < STAND_HEIGHT);
});

test("a heavier rider is wider at the waist", () => {
  const hipWidth = (weight) => {
    const rig = build(look({ weight }));
    rig.poseStand(0);
    const points = skinnedPoints(rig, 1);
    const skinIndex = rig.mesh.geometry.attributes.skinIndex;
    const skinWeight = rig.mesh.geometry.attributes.skinWeight;
    const hips = RIG_BONES.indexOf("hips");
    const hipY = 0.53 * STAND_HEIGHT;
    // the hips ring: vertices the hips bone moves most, near hip height (the hanging arms are out of it)
    const ring = points.filter((point, i) => Math.abs(point.y - hipY) < 0.05 && skinIndex.getX(i) === hips && skinWeight.getX(i) >= 0.5);
    assert.ok(ring.length > 20, `ring of ${ring.length}`);
    return Math.max(...ring.map((point) => Math.abs(point.z)));
  };
  assert.ok(hipWidth(110) > hipWidth(60) * 1.15);
});

test("the saddle height leaves a soft knee at the bottom of the stroke", () => {
  const rig = build();
  const fit = roadFit();
  fit.saddle = fit.bb.clone().addScaledVector(fit.sd, rig.saddleFor(fit));
  rig.poseRide(fit, { crank: -Math.PI / 2 });
  const [hip, knee, ankle] = ["thigh_R", "shin_R", "foot_R"].map((name) => rig.boneWorld(name, v(0, 0, 0)));
  const bend = THREE.MathUtils.radToDeg(knee.clone().sub(hip).angleTo(ankle.clone().sub(knee)));
  assert.ok(bend > 25 && bend < 42, `${bend.toFixed(0)} degrees`);
});

test("riding puts the feet on the pedals and the hands on the grips", () => {
  const rig = build();
  const fit = roadFit();
  const crank = 0.6;
  const { pitchL, pitchR } = rig.poseRide(fit, { crank });
  assert.ok(Number.isFinite(pitchL) && Number.isFinite(pitchR));
  const pedal = v(fit.bb.x + Math.cos(crank) * fit.crankLen, fit.bb.y + Math.sin(crank) * fit.crankLen, fit.q);
  const ball = along(rig, "foot_R", 0.1717);
  assert.ok(ball.distanceTo(pedal) < 0.04, `foot ${ball.distanceTo(pedal)} from the pedal`);
  const palm = along(rig, "hand_R", 0.083);
  assert.ok(palm.distanceTo(fit.grips.hoods[1]) < 0.05, `hand ${palm.distanceTo(fit.grips.hoods[1])} from the grip`);
  assert.ok(rig.boneWorld("hand_L", v(0, 0, 0)).z < 0 && rig.boneWorld("hand_R", v(0, 0, 0)).z > 0);
});

test("the head position follows the pose", () => {
  const rig = build();
  rig.poseStand(0);
  const standing = rig.headPos(v(0, 0, 0)).clone();
  rig.poseRide(roadFit(), { crank: 0 });
  const riding = rig.headPos(v(0, 0, 0));
  assert.ok(standing.y > riding.y && riding.x > standing.x);
});

test("dispose frees what the rider made", () => {
  const tracker = createTracker();
  const made = [];
  const owner = createOwner((resource) => tracker.track((made.push(resource), resource)));
  const rig = build(look({ glasses: true }), owner);
  rig.poseStand(0);
  assert.ok(made.some((one) => one.isBufferGeometry) && made.some((one) => one.isMaterial) && made.some((one) => one.isTexture));
  assert.ok(tracker.live() > 0);
  owner.disposeAll();
  assert.equal(tracker.live(), 0);
});

test("the workbench pair describes and builds the rider", () => {
  assert.equal(meta.id, "rider");
  assert.equal(meta.category, "Creatures");
  const tracker = createTracker();
  const built = create({ track: tracker.track, pose: "wave" });
  assert.ok(built.object.isObject3D);
  built.update(0.1, 0.1);
  built.dispose();
  assert.equal(tracker.live(), 0);
});

test("a heavier rider grows a belly, not a hump", () => {
  const depth = (weight) => {
    const rig = build(look({ weight }));
    rig.poseStand(0);
    const chestY = 0.62 * STAND_HEIGHT;
    const xs = skinnedPoints(rig, 1).filter((point) => Math.abs(point.y - chestY) < 0.05 && Math.abs(point.z) < 0.05).map((point) => point.x);
    return { front: Math.max(...xs), back: Math.min(...xs) };
  };
  const light = depth(70);
  const heavy = depth(120);
  const forward = heavy.front - light.front;
  const backward = light.back - heavy.back;
  assert.ok(forward > 0.02, `belly grows ${forward.toFixed(3)} m`);
  assert.ok(backward < forward * 0.5, `back grows ${backward.toFixed(3)} m, belly ${forward.toFixed(3)} m`);
});

test("hands glide between grips: halfway is halfway", () => {
  const rig = build();
  const fit = roadFit();
  const palmAt = (state) => {
    rig.poseRide(fit, { crank: 0.6, ...state });
    return along(rig, "hand_R", 0.083).clone();
  };
  const hoods = palmAt({ grip: "hoods" });
  const drops = palmAt({ grip: "drops" });
  const half = palmAt({ grip: "drops", gripFrom: "hoods", gripMix: 0.5 });
  assert.ok(half.distanceTo(hoods.clone().lerp(drops, 0.5)) < 0.01, `${half.distanceTo(hoods.clone().lerp(drops, 0.5))}`);
});

test("a tucked rider gets lower", () => {
  const rig = build();
  const fit = roadFit();
  rig.poseRide(fit, { crank: 0.6, grip: "drops" });
  const upright = rig.boneWorld("head", v(0, 0, 0)).y;
  rig.poseRide(fit, { crank: 0.6, grip: "drops", tuck: 1 });
  assert.ok(rig.boneWorld("head", v(0, 0, 0)).y < upright - 0.02);
});

test("without the new inputs the pose is as before", () => {
  const rig = build();
  const fit = roadFit();
  rig.poseRide(fit, { crank: 0.6 });
  const before = rig.boneWorld("head", v(0, 0, 0)).clone();
  rig.poseRide(fit, { crank: 0.6, tuck: 0, gripMix: 1, counterRoll: 0 });
  assert.ok(rig.boneWorld("head", v(0, 0, 0)).distanceTo(before) < 1e-9);
});

test("the hands mesh keeps only forearm and hand triangles", () => {
  const rider = build();
  const hands = createHandsMesh(rider);
  const wanted = new Set(["forearm_L", "hand_L", "forearm_R", "hand_R"].map((name) => RIG_BONES.indexOf(name)));
  const { skinIndex, skinWeight } = hands.geometry.attributes;
  const index = hands.geometry.index.array;
  assert.ok(index.length > 0, "some triangles stay");
  const bodyTriangles = (rider.mesh.geometry.index?.count ?? rider.mesh.geometry.attributes.position.count) / 3;
  // Each triangle is there twice (both ways round), see the next test.
  assert.ok(index.length / 6 < bodyTriangles / 4, `${index.length / 6} of ${bodyTriangles}`);
  for (const v of index) {
    let best = 0;
    for (let k = 1; k < 4; k++) if (skinWeight.getComponent(v, k) > skinWeight.getComponent(v, best)) best = k;
    assert.ok(wanted.has(skinIndex.getComponent(v, best)), `vertex ${v}`);
  }
  assert.equal(hands.skeleton, rider.mesh.skeleton);
});

test("the hands mesh has an inside, so a cut sleeve never shows through", () => {
  const hands = createHandsMesh(build());
  const index = hands.geometry.index.array;
  const faces = new Set();
  for (let i = 0; i < index.length; i += 3) faces.add(`${index[i]},${index[i + 1]},${index[i + 2]}`);
  for (let i = 0; i < index.length; i += 3) assert.ok(faces.has(`${index[i + 2]},${index[i + 1]},${index[i]}`), `triangle ${i / 3} has no back`);
});

test("the workbench's T-pose holds both arms level", () => {
  const bench = create({ pose: "tpose" });
  bench.object.updateMatrixWorld(true);
  const height = (name) => bench.object.getObjectByName(name).getWorldPosition(new THREE.Vector3()).y;
  for (const side of ["L", "R"]) assert.ok(Math.abs(height(`hand_${side}`) - height(`upperArm_${side}`)) < 0.06);
  bench.dispose();
});

test("the workbench stands the rider beside a bike, both on the ground", () => {
  const bench = create({ pose: "beside" });
  bench.object.updateMatrixWorld(true);
  const bike = bench.object.getObjectByName("bike");
  assert.ok(bike, "a bike");
  assert.ok(Math.abs(new THREE.Box3().setFromObject(bike).min.y) < 0.02);
  assert.ok(bike.position.z < -0.4, "to the rider's left");
  bench.dispose();
});
