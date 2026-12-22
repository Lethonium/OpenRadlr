import { test } from "node:test";
import assert from "node:assert/strict";

import { applyShape, boneFor, checkHash, mergeWeights, parseMesh, toRig } from "../../tools/person/source.mjs";
import { RIG_BONES } from "../public/js/view3d/assets/riders/rider.js";

const MESH = ["v 0 0 0", "v 1 0 0", "v 1 2 0", "v 0 2 0", "v 9 9 9", "vt 0 0", "vt 1 0", "vt 1 1", "vt 0 1", "g body", "f 1/1 2/2 3/3 4/4", "g helper-skirt", "f 1/1 2/2 3/3 5/4"].join("\n");

test("only the body's faces are kept, with their texture corners", () => {
  const mesh = parseMesh(MESH);
  assert.equal(mesh.points.length, 5);
  assert.deepEqual(mesh.quads, [[[0, 0], [1, 1], [2, 2], [3, 3]]]);
  assert.deepEqual(mesh.uvs[2], [1, 1]);
});

test("a helper group can be read on its own", () => {
  assert.deepEqual([...parseMesh(MESH).groups["helper-skirt"]], [0, 1, 2, 4]);
});

test("a shape moves the points it names by the amount asked", () => {
  const points = [[0, 0, 0], [1, 1, 1]];
  applyShape(points, "# note\n1 0.2 -.4 0\n", 0.5);
  assert.deepEqual(points, [[0, 0, 0], [1.1, 0.8, 1]]);
});

test("MakeHuman's bones fold onto the rig's", () => {
  assert.equal(boneFor("finger3-2.L"), "hand_L");
  assert.equal(boneFor("upperleg02.R"), "thigh_R");
  assert.equal(boneFor("spine05"), "hips");
  assert.equal(boneFor("orbicularis03.L"), "head");
  for (const bone of ["breast.R", "neck02", "toe1-1.L", "shoulder01.R", "jaw"]) assert.ok(RIG_BONES.includes(boneFor(bone)), bone);
});

test("a point's weights are summed per rig bone, at most four, and add up to one", () => {
  const weights = { "finger1-1.L": [[0, 0.3]], "finger2-1.L": [[0, 0.3]], "lowerarm02.L": [[0, 0.2]], "upperarm01.L": [[0, 0.1]], "clavicle.L": [[0, 0.08]], spine01: [[0, 0.02]] };
  const [merged] = mergeWeights(weights, 1);
  assert.equal(merged[0][0], "hand_L");
  assert.equal(merged.length, 4);
  assert.ok(Math.abs(merged.reduce((sum, [, weight]) => sum + weight, 0) - 1) < 1e-6);
});

test("the rig's frame faces +x with the rider's right at +z, soles at 0 and crown at 1", () => {
  const place = toRig(-2, 6);
  assert.deepEqual(place([0, -2, 0]).map((v) => v + 0), [0, 0, 0]);
  assert.deepEqual(place([4, 6, 8]), [1, 1, -0.5]);
});

test("a file that is not the pinned one is refused by name", () => {
  assert.throws(() => checkHash("base.obj", Buffer.from("other"), "00"), /base\.obj/);
});
