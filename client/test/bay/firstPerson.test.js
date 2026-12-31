/** "My view" on the islands: where the eyes of somebody on a bicycle are, and where they look. */
import assert from "node:assert/strict";
import { test } from "node:test";

import * as THREE from "../../public/bay/lib/three.module.min.js";
import { ViewArms } from "../../public/bay/src/assets/character-view.js";
import { B, Motion, sideBone } from "../../public/bay/src/assets/character-rig.js";
import { RIDE_VIEW, teachRide } from "../../public/bay/src/assets/character-ride.js";
import { BIKE } from "../../public/bay/src/bike-model.js";
import { Player } from "../../public/bay/src/player.js";

/** The ride's own pitch for this camera (js/bay/bayView.js). */
const CAM_PITCH = -0.12;
/** Half of what one sees up and down, while nobody rushes. */
const HALF_VIEW = 34;
const degrees = (radians) => (radians * 180) / Math.PI;

/** A person on a bicycle on a slope (radians), looking ahead through their own eyes, once everything has settled. */
function riding(slope, fit = undefined) {
  const object = new THREE.Object3D();
  const head = new THREE.Object3D();
  object.rotation.set(slope, 0, 0, "YXZ");
  head.position.set(0, 1.69, -0.02);
  object.add(head);
  const views = [];
  const rig = { object, head, viewPitch: 0, setState() {}, setView: (view) => views.push(view), setFirstPerson() {}, update() {} };
  const person = Object.assign(Object.create(Player.prototype), {
    rig, W: { waterAt: () => -5, hf: { heightAt: () => 0 }, col: { topAt: () => ({ y: 0 }) }, time: 0 },
    pos: new THREE.Vector3(), eye: new THREE.Vector3(), look: new THREE.Vector3(), yaw: 0, camYaw: 0, camPitch: CAM_PITCH, dist: 4.4, fp: true, speed: 3, mode: "ride",
    bike: { k: 1, pitch: slope, lean: 0, model: fit && { fit }, object, show() {}, state: {} },
  });
  const camera = new THREE.PerspectiveCamera(68, 16 / 9);
  for (let i = 0; i < 240; i++) {
    person.pose(1 / 60);
    person.camera(camera, 1 / 60);
  }
  camera.updateMatrixWorld();
  const look = degrees(Math.asin(camera.getWorldDirection(new THREE.Vector3()).y));
  const place = object.worldToLocal(camera.position.clone());
  return { person, camera, look, place, view: views.at(-1), object };
}

test("on the flat the horizon is well inside the picture", () => {
  const { look } = riding(0);
  assert.ok(look < -10 && look > -18, `looks ${look.toFixed(1)} degrees up`);
});

for (const slope of [-0.15, -0.08, 0.08, 0.15])
  test(`on a slope of ${Math.round(Math.tan(slope) * 100)} % the view tilts with the road`, () => {
    const [flat, here] = [riding(0), riding(slope)];
    assert.ok(Math.abs(here.look - flat.look - degrees(slope)) < 0.5, `${here.look.toFixed(1)} instead of ${(flat.look + degrees(slope)).toFixed(1)}`);
  });

test("the eyes keep their place over the bars, uphill and downhill", () => {
  const flat = riding(0).place;
  for (const slope of [-0.15, 0.15]) assert.ok(riding(slope).place.distanceTo(flat) < 0.02, `${riding(slope).place.distanceTo(flat).toFixed(2)} m off`);
});

test("rushing down a drop the eyes stay with the bicycle and do not float up, which would bring the arms into the picture", () => {
  const { person, object, camera } = riding(0), away = () => object.worldToLocal(camera.position.clone()), flat = away();
  person.bike.pitch = -0.15;
  object.rotation.x = -0.15;
  for (let i = 0; i < 180; i++) {
    person.pos.add(new THREE.Vector3(0, Math.sin(-0.15), -Math.cos(-0.15)).multiplyScalar(14 / 60));
    object.position.copy(person.pos);
    person.pose(1 / 60);
    person.camera(camera, 1 / 60);
    object.updateWorldMatrix(true, true);
    if (i > 60) assert.ok(away().distanceTo(flat) < 0.03, `${away().distanceTo(flat).toFixed(2)} m off after ${i} pictures`);
  }
});

test("on a ship's deck the camera sails along, also when the page draws slowly", () => {
  for (const [dt, step] of [[1 / 60, 10 / 60], [0.1, 10]]) {
    const { person, camera } = riding(0);
    Object.assign(person, { fp: false, wasFp: false, camReady: false, bike: null, distNow: 4, mode: "stand", deck: { solid: () => false } });
    person.W.col.near = () => [];
    for (let t = 0; t < 6; t += dt) person.camera(camera, dt);
    const before = camera.position.clone().sub(person.pos);
    for (let i = 0; i < 30; i++) {
      person.pos.x += step;
      person.camera(camera, dt);
    }
    const off = camera.position.clone().sub(person.pos).distanceTo(before);
    assert.ok(off < 0.05, `${off.toFixed(2)} m behind at ${step} m a picture`);
  }
});

test("the bars are in the picture", () => {
  for (const slope of [-0.15, 0, 0.15]) {
    const { camera, object } = riding(slope);
    const bars = camera.worldToLocal(object.localToWorld(new THREE.Vector3(...BIKE.grip)));
    const below = degrees(Math.atan2(-bars.y, -bars.z));
    assert.ok(below > 20 && below < HALF_VIEW - 2, `${below.toFixed(0)} degrees under the middle`);
  }
});

test("a bump in the road shakes the bicycle, not the view", () => {
  const person = Object.assign(Object.create(Player.prototype), { bike: { k: 1, pitch: 0 }, slope: 0, camReady: true });
  person.bike.pitch = 0.1;
  person.tiltView(1 / 60);
  assert.ok(person.slope > 0 && person.slope < 0.012, `${person.slope}`);
});

test("one's own arms come from outside the picture: no shoulder is ever in it", () => {
  const figure = new Motion();
  teachRide(figure);
  const arms = Object.assign(new ViewArms(figure), RIDE_VIEW);
  figure.set({ mode: "ride", speed: 6, turn: 0, ride: { crank: 1, steer: 0, on: 1, stop: 0, rush: 0.2, pedal: 1, tilt: 0 } });
  for (const slope of [-0.15, 0, 0.15]) {
    const { camera, view, object } = riding(slope);
    Object.assign(arms, view);
    for (let i = 0; i < 60; i++) arms.update(1 / 30, figure.update(1 / 30).fromLocal(), 0, object.quaternion, 0.07);
    for (const side of [1, -1]) {
      const shoulder = camera.worldToLocal(object.localToWorld(arms.out.P[sideBone(side, B.upper)].clone()));
      const below = degrees(Math.atan2(-shoulder.y, -shoulder.z));
      assert.ok(shoulder.z > -0.02 || below > HALF_VIEW + 8, `${below.toFixed(0)} degrees under the middle, ${(-shoulder.z).toFixed(2)} m ahead`);
    }
  }
});
