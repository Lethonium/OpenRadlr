import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../../public/bay/lib/three.module.min.js";
import { readGround } from "./land.js";
import { makeArea } from "../../public/bay/src/island/areaMaker.js";
import { COLLIDER, ROCK, SHRUB, TREE, unpack } from "../../public/bay/src/island/packed.js";
import { rockBatch, rockSet, moreRocks } from "../../public/bay/src/worlds/bay/terrain-rocks.js";
import { Colliders } from "../../public/bay/src/player.js";
import { farWood } from "../../public/bay/src/worlds/bay/vegetation-far.js";
import { moreWood, nearWood } from "../../public/bay/src/worlds/bay/vegetation-forest.js";
import { SPECS } from "../../public/bay/src/worlds/bay/vegetation-pines.js";

const TRIES = 3, LONGEST_MS = 15;
const ctx = { quality: { lod: 1, lean: false }, camera: new THREE.PerspectiveCamera() };
const mats = { mat: new THREE.MeshBasicMaterial(), uFr: { value: 0 } };
const frame = { R: 5, near: [[0, 0], [1, 0], [1, 1], [0.5, 1], [0.2, 1], [0, 1]], far: [[0, 0], [1, 0], [1, 1], [0, 1]] };
const pictures = { mat: new THREE.MeshBasicMaterial(), uOpen: { value: 0 }, pics: { frames: Array(SPECS.length + 12).fill(frame) } };
const someTree = { v: 0, x: 0, y: 0, z: 0, s: 1, yaw: 0, col: [1, 1, 1], w: 2 };
const wood = nearWood(ctx, [someTree], () => new THREE.BoxGeometry(), mats, 70);

/** Runs work to its end. @returns {[any, number]} its result and its longest step (ms) */
function run(steps) {
  for (let longest = 0; ;) {
    const start = performance.now(), { done, value } = steps.next();
    longest = Math.max(longest, performance.now() - start);
    if (done) return [value, longest];
  }
}
/** The longest step in the best of a few tries: what the work needs, not what else the machine does. */
const longestStep = (work) => Math.min(...Array.from({ length: TRIES }, () => run(work())[1]));

const made = await makeArea("village", { readFile: readGround });
const [trees] = run(unpack(made.trees, TREE)), [shrubs] = run(unpack(made.shrubs, SHRUB)), [rocks] = run(unpack(made.rocks, ROCK));
const [things] = run(unpack(made.colliders, COLLIDER));
const boulders = rockBatch(ctx, rocks.slice(0, 1), rockSet(), mats.mat);

for (const [name, work] of Object.entries({
  "reading what the worker has made": function* () { for (const [list, form] of [[made.trees, TREE], [made.shrubs, SHRUB], [made.colliders, COLLIDER]]) yield* unpack(list, form); },
  "the near trees": () => moreWood(ctx, trees, wood, mats, 70),
  "trees and shrubs from afar": () => farWood(ctx, trees, shrubs, pictures, 70, 46),
  "sorting what one bumps into": () => Colliders.sorted(things),
  "the rocks": () => moreRocks(ctx, rocks, boulders),
})) {
  test(`the steps of building an area are small: ${name}`, () => {
    const longest = longestStep(work);
    assert.ok(longest <= LONGEST_MS, `${longest.toFixed(1)} ms`);
  });
}

test("another area draws the bay's shapes and leaves them when it goes", () => {
  const [more] = run(moreWood(ctx, trees, wood, mats, 70));
  assert.equal(more.geometry, wood.geometry);
  let gone = false;
  wood.geometry.addEventListener("dispose", () => (gone = true));
  more.dispose();
  assert.equal(gone, false);
});

test("what the worker packs comes out the same", () => {
  const [again] = run(unpack(made.colliders, COLLIDER));
  assert.equal(again.length, made.colliders.count);
  assert.ok(again.every((c) => (c.kind === "cyl" ? c.r > 0 : c.hx > 0 && c.hz > 0)));
  assert.ok(trees.every((t) => t.v < SPECS.length && t.s > 0.4 && t.col.length === 3) && shrubs.every((s) => s.kind && s.s > 0));
});

test("what one bumps into in an area comes and goes at once", () => {
  const colliders = new Colliders(things), [sorted] = run(Colliders.sorted(things));
  const longest = longestStep(function* () { colliders.addAll("village", sorted); yield; colliders.removeAll("village"); });
  assert.ok(longest <= 2, `${longest.toFixed(1)} ms`);
});
