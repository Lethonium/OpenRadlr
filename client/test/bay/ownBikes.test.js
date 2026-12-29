import assert from "node:assert/strict";
import { describe, test } from "node:test";

import * as THREE from "../../public/bay/lib/three.module.min.js";
import { B, Motion, sideBone } from "../../public/bay/src/assets/character-rig.js";
import { teachRide } from "../../public/bay/src/assets/character-ride.js";
import { BIKE, createBike, eyeBack } from "../../public/bay/src/bike-model.js";
import { bikeKey, makeBike, ownBikesLoaded } from "../../public/js/bay/bikes.js";
import { createOwnBike, OWN_BIKES } from "../../public/js/bay/ownBikes.js";
import { LOOK_SLOTS } from "../../public/js/profile/riderLook.js";

const world = () => ({ quality: { detail: 1 }, uniforms: { uNight: { value: 0 } } });
const ctx = world();
const own = (bike, more, at = ctx) => createOwnBike(at, { bike, frame: "#c8102e", trim: "#ffffff", ...more });
const meshes = (object) => {
  const found = [];
  object.updateMatrixWorld(true);
  object.traverse((child) => child.isMesh && found.push(child));
  return found;
};
const boxOf = (object) => {
  object.updateWorldMatrix(true, true);
  return new THREE.Box3().setFromObject(object, true);
};

test("every bike a rider can pick has a shape on the islands", () => {
  assert.deepEqual([...OWN_BIKES, "touring"].sort(), LOOK_SLOTS.bike.options.map(({ id }) => id).sort());
});

for (const kind of OWN_BIKES)
  describe(`the ${kind} bike`, () => {
    const bike = own(kind);
    bike.set(0, 0, 0, 0);

    test("stands on the ground, with its wheels where the rail puts them", () => {
      const box = boxOf(bike.wf);
      const rear = boxOf(bike.wr);
      assert.ok(Math.abs(box.min.y) < 0.012 && Math.abs(rear.min.y) < 0.012, `${box.min.y} ${rear.min.y}`);
      const middle = (box.getCenter(new THREE.Vector3()).z + rear.getCenter(new THREE.Vector3()).z) / 2;
      assert.ok(Math.abs(middle - (BIKE.zf + BIKE.zr) / 2) < 0.01, `${middle}`);
      assert.ok(box.min.z < rear.min.z, "the front wheel is ahead (-z)");
    });

    test("the hands lie on the bars", () => {
      const grip = new THREE.Vector3(...bike.fit.grip);
      let nearest = Infinity;
      bike.object.updateMatrixWorld(true);
      for (const mesh of meshes(bike.front)) {
        const at = new THREE.Vector3();
        const { position } = mesh.geometry.attributes;
        for (let i = 0; i < position.count; i++) nearest = Math.min(nearest, at.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld).distanceTo(grip));
      }
      assert.ok(nearest < 0.035, `${nearest}`);
    });

    test("the pedals are where the feet go", () => {
      for (const crank of [0, 1, 2.5, 4]) {
        bike.set(0, crank, 0, 0);
        bike.object.updateMatrixWorld(true);
        const { bb, crank: arm, pedal } = bike.fit;
        for (const [i, side] of [1, -1].entries()) {
          const a = crank + (side > 0 ? 0 : Math.PI);
          const at = bike.ped[i].getWorldPosition(new THREE.Vector3());
          assert.ok(at.distanceTo(new THREE.Vector3(side * pedal, bb[1] + Math.cos(a) * arm, bb[2] - Math.sin(a) * arm)) < 1e-6, `crank ${crank}`);
        }
      }
    });

    test("the far bike is as long as the near one and stands with it", () => {
      const near = boxOf(bike.near);
      const far = boxOf(bike.far);
      assert.ok(Math.abs(near.min.z - far.min.z) < 0.06 && Math.abs(near.min.y - far.min.y) < 0.02, `${near.min.z} ${far.min.z}`);
    });

    test("hands reach the bars and feet the pedals, all the way round and with the bars turned", () => {
      const figure = new Motion();
      teachRide(figure);
      const bars = new THREE.Vector3(...bike.fit.grip);
      figure.set({ mode: "ride", speed: 6, turn: 0, ride: null });
      for (let i = 0; i < 90; i++) {
        const steer = i > 45 ? 0.12 : 0;
        figure.s.ride = { crank: i * 0.14, steer, on: 1, stop: 0, rush: (i % 30) / 30, pedal: 1, tilt: 0, fit: bike.fit };
        figure.update(1 / 30);
        const pose = figure.poses.ride;
        assert.ok(pose.miss < 0.012, `misses by ${pose.miss.toFixed(3)} at ${i}`);
        if (!steer) for (const side of [1, -1]) assert.ok(pose.P[sideBone(side, B.hand)].distanceTo(bars.clone().setX(side * bars.x)) < 0.14, "a hand at the bar");
      }
    });
  });

test("bikes of one kind share their shapes and have colours of their own", () => {
  const [red, blue] = [own("road"), own("road", { frame: "#0b3d91" })];
  assert.deepEqual(meshes(red.object).map((mesh) => mesh.geometry), meshes(blue.object).map((mesh) => mesh.geometry));
  assert.equal(`#${blue.mat.paint.value.getHexString()}`, "#0b3d91");
  assert.equal(`#${red.mat.paint.value.getHexString()}`, "#c8102e");
});

test("the frame takes the rider's colour", () => {
  const flags = new Set(meshes(own("gravel").object).flatMap(({ geometry }) => { const { aM } = geometry.attributes; return Array.from({ length: aM.count }, (_, i) => aM.getZ(i)); }));
  assert.ok(flags.has(-1) && flags.has(-2), "frame and trim are left to the material");
});

test("the touring bike shares its shapes too", () => {
  const [red, blue] = ["#c8102e", "#0b3d91"].map((paint) => createBike(ctx, paint));
  assert.deepEqual(meshes(red.object).map((mesh) => mesh.geometry), meshes(blue.object).map((mesh) => mesh.geometry));
});

test("another world gets shapes of its own: a phone gives them back once they are on the graphics card", () => {
  for (const make of [(at) => own("road", {}, at), (at) => createBike(at, "#c8102e")]) {
    const [first, second] = [make(ctx), make(world())].map((bike) => meshes(bike.object).map((mesh) => mesh.geometry));
    assert.ok(!second.some((geometry) => first.includes(geometry)));
  }
});

test("until our bikes are there everybody rides the touring bike", async () => {
  const figure = { bike: "road", frame: "#c8102e", trim: "#ffffff" };
  const before = bikeKey(figure);
  assert.equal(makeBike(ctx, figure).kind, "touring");
  await ownBikesLoaded();
  assert.equal(makeBike(ctx, figure).kind, "road");
  assert.notEqual(bikeKey(figure), before);
  assert.equal(makeBike(ctx, { ...figure, bike: "touring" }).kind, "touring");
});

// Where the head of the man and of the woman is on each bicycle: how far ahead of the middle, and how high (metres).
const HEADS = { road: [0.294, 1.532], gravel: [0.179, 1.561], city: [0.004, 1.676], sleigh: [0.205, 1.533], touring: [0.02, 1.691] };

test("riding in first person, one sees the bars of every bicycle", () => {
  for (const [kind, [ahead, up]] of Object.entries(HEADS)) {
    const grip = kind === "touring" ? BIKE.grip : own(kind).fit.grip;
    const back = eyeBack(grip, ahead, up);
    const below = (Math.atan2(up - grip[1], -grip[2] - ahead + back) * 180) / Math.PI;
    assert.ok(below < 54 && below > 45, `${kind}: ${below.toFixed(1)} degrees down`);
    assert.ok(back >= 0.03 && back < 0.32, `${kind}: ${back.toFixed(2)} m behind the eyes`);
  }
});
