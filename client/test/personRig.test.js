import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { createOwner } from "../public/js/view3d/assets/owner.js";
import { bikeGeometry } from "../public/js/view3d/assets/riders/bicycle.js";
import { lookOf } from "../public/js/view3d/assets/riders/look.js";
import { bodyFor, onNormalMap } from "../public/js/view3d/assets/riders/person/body.js";
import { settleOnRig } from "../public/js/view3d/assets/riders/retarget.js";
import { RIG_BONES, T_POSE, createHandsMesh, createRider } from "../public/js/view3d/assets/riders/rider.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";
import { CLIPS } from "../public/js/view3d/clips.js";
import { poseAt } from "../public/js/view3d/riderPose.js";

const uniforms = createSharedUniforms();
const owner = createOwner();
const SIZES = ["woman", "man"].flatMap((body) => [1.5, 1.78, 2.05].flatMap((height) => [45, 70, 120].map((weight) => ({ body, height, weight }))));
const rig = (size) => createRider({ ...lookOf(3), ...size }, { own: owner.own, uniforms });
const named = ({ body, height, weight }) => `${body} ${height} m ${weight} kg`;

/** The skin's points in the model's frame, in the current pose. */
function skinOf({ mesh, object }) {
  object.updateMatrixWorld(true);
  mesh.skeleton.update();
  return Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new THREE.Vector3()));
}
/** The longest any edge of the skin is drawn out, against the standing body; edges under 3 cm, which lie in the folds of armpit and groin, are left out. */
function stretch(rider, still) {
  const now = skinOf(rider);
  const index = rider.mesh.geometry.index.array;
  let most = 0;
  for (let i = 0; i < index.length; i += 3) {
    for (let k = 0; k < 3; k += 1) {
      const [a, b] = [index[i + k], index[i + ((k + 1) % 3)]];
      const rest = still[a].distanceTo(still[b]);
      if (rest > 0.03) most = Math.max(most, now[a].distanceTo(now[b]) / rest);
    }
  }
  return most;
}

test("every body stands on the ground at its full height", () => {
  for (const size of SIZES) {
    const rider = rig(size);
    rider.poseStand(0);
    const heights = skinOf(rider).map((p) => p.y);
    assert.ok(Math.abs(Math.min(...heights)) < 0.006, `${named(size)}: soles at ${Math.min(...heights)}`);
    assert.ok(Math.abs(Math.max(...heights) - size.height) < 0.015, `${named(size)}: crown at ${Math.max(...heights)}`);
  }
});

test("hands reach the grips and feet the pedals, whatever the body and the bike", () => {
  for (const size of SIZES) {
    const rider = rig(size);
    for (const type of ["road", "gravel", "city"]) {
      const scale = Math.min(1.12, Math.max(0.88, size.height / 1.78));
      const fit = bikeGeometry(type, { scale, saddleHeight: rider.saddleFor(bikeGeometry(type, { scale })) });
      for (const grip of Object.keys(fit.grips).filter((name) => name !== "pads")) {
        for (let crank = 0; crank < 6.2; crank += 0.8) {
          rider.poseRide(fit, { crank, grip });
          for (const [i, side] of ["L", "R"].entries()) {
            const hand = rider.boneWorld(`hand_${side}`).distanceTo(fit.grips[grip][i]);
            assert.ok(hand < 0.13, `${named(size)} ${type} ${grip}: wrist ${hand.toFixed(3)} from the grip`);
            const angle = side === "R" ? crank : crank + Math.PI;
            const pedal = new THREE.Vector3(fit.bb.x + Math.cos(angle) * fit.crankLen, fit.bb.y + Math.sin(angle) * fit.crankLen, (side === "R" ? 1 : -1) * fit.q);
            const foot = rider.boneWorld(`foot_${side}`).distanceTo(pedal);
            assert.ok(foot < 0.112 * size.height, `${named(size)} ${type}: ankle ${foot.toFixed(3)} from the pedal`);
          }
        }
      }
    }
  }
});

test("no pose tears the skin", () => {
  for (const size of [SIZES[4], SIZES[13], SIZES[5], SIZES[12]]) {
    const rider = rig(size);
    rider.poseStand(0);
    const still = skinOf(rider);
    const poses = { "T-pose": () => rider.poseJoints(T_POSE) };
    const fit = bikeGeometry("road", { saddleHeight: rider.saddleFor(bikeGeometry("road")) });
    for (const state of [{ grip: "drops", tuck: 1, crank: 0.4 }, { standing: 1, crank: 1.8 }, { grip: "hoods", crank: 4 }]) poses[JSON.stringify(state)] = () => rider.poseRide(fit, state);
    for (const [name, clip] of Object.entries(CLIPS)) for (const at of [0, 0.25, 0.5, 0.75]) poses[`${name} ${at}`] = () => settleOnRig(rider, poseAt(clip, at * clip.loopS));
    for (const [name, pose] of Object.entries(poses)) {
      pose();
      const most = stretch(rider, still);
      assert.ok(most < 3.2, `${named(size)}, ${name}: ${most.toFixed(2)} times`);
    }
  }
});

test("a little more weight changes the body a little", () => {
  const points = (weight) => bodyFor({ body: "man", height: 1.78, weight }).geometry.attributes.position.array;
  for (const weight of [57, 71.3, 100]) {
    const [a, b] = [points(weight - 0.1), points(weight + 0.1)];
    assert.ok(a.every((value, i) => Math.abs(value - b[i]) < 0.001));
  }
});

test("hands close on the bars and open standing", () => {
  const rider = rig(SIZES[4]);
  const fit = bikeGeometry("road", { saddleHeight: rider.saddleFor(bikeGeometry("road")) });
  rider.poseRide(fit, {});
  assert.equal(rider.mesh.morphTargetInfluences[0], 1);
  rider.poseStand(0);
  assert.equal(rider.mesh.morphTargetInfluences[0], 0);
});

test("a normal map that fails to load leaves the plain surface", async () => {
  const given = [];
  await onNormalMap("woman", (texture) => given.push(texture), () => Promise.reject(new Error("offline")));
  assert.deepEqual(given, []);
});

test("a normal map that comes late reaches the rider once, and is loaded once", async () => {
  let loads = 0;
  const texture = new THREE.Texture();
  const load = () => Promise.resolve().then(() => ((loads += 1), texture));
  const given = [];
  await Promise.all([onNormalMap("man", (map) => given.push(map), load), onNormalMap("man", (map) => given.push(map), load)]);
  assert.deepEqual([loads, given.length, given[0]], [1, 2, texture]);
});

test("a rider frees everything it made", () => {
  const tracker = createTracker();
  const own = createOwner(tracker.track);
  createRider(lookOf(2), { own: own.own, uniforms });
  own.disposeAll();
  assert.equal(tracker.live(), 0);
  assert.equal(RIG_BONES.length, 19);
});

test("my own hands alone close round the bar and wear the glove", () => {
  const rider = rig(SIZES[4]);
  const hands = createHandsMesh(rider, owner.own);
  rider.poseRide(bikeGeometry("road", { saddleHeight: rider.saddleFor(bikeGeometry("road")) }), {});
  rider.object.updateMatrixWorld(true);
  rider.mesh.skeleton.update();
  const fingertip = Array.from({ length: hands.geometry.index.count }, (_, i) => hands.geometry.index.getX(i)).reduce((best, i) => {
    const { morphAttributes: { position: [grip] } } = rider.mesh.geometry;
    const moved = Math.hypot(grip.getX(i), grip.getY(i), grip.getZ(i));
    return moved > best.moved ? { i, moved } : best;
  }, { i: 0, moved: 0 }).i;
  const at = (mesh) => mesh.getVertexPosition(fingertip, new THREE.Vector3());
  assert.ok(at(hands).distanceTo(at(rider.mesh)) < 1e-6, "the hands alone are closed like the body's");
});

test("knees, hands and feet that an exercise puts down touch the ground", () => {
  const down = { pushups: ["hand", "foot"], plank: ["foot"], downward_dog: ["foot"], low_lunge: ["foot"], squats: ["foot"], forward_fold: ["foot"] };
  for (const size of [SIZES[4], SIZES[13]]) {
    const rider = rig(size);
    for (const [name, limbs] of Object.entries(down)) {
      settleOnRig(rider, poseAt(CLIPS[name], 0));
      const points = skinOf(rider);
      const { skinIndex, skinWeight } = rider.mesh.geometry.attributes;
      for (const limb of limbs) {
        const lowest = ["L", "R"].map((side) => {
          const bone = RIG_BONES.indexOf(`${limb}_${side}`);
          return Math.min(...points.filter((_, i) => skinIndex.getX(i) === bone && skinWeight.getX(i) > 0.6).map((p) => p.y));
        });
        assert.ok(Math.min(...lowest) < 0.08 && Math.min(...lowest) > -0.015, `${named(size)}, ${name}: ${limb} at ${lowest.map((y) => y.toFixed(3))}`);
      }
    }
  }
});

test("the kit's fourth channel sets the shine, never how see-through a rider is", () => {
  const { material } = rig(SIZES[4]).mesh;
  const shader = { uniforms: {}, vertexShader: "", fragmentShader: THREE.ShaderLib.standard.fragmentShader };
  material.onBeforeCompile(shader);
  const [before, after] = shader.fragmentShader.split("float roughnessFactor");
  assert.ok(before.includes("sampledDiffuseColor") || before.includes("#include <map_fragment>"));
  assert.match(after, /^ = roughness \* sampledDiffuseColor\.a;\s*diffuseColor\.a = opacity;/);
});

test.after(() => owner.disposeAll());
