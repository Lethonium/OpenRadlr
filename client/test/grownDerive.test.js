import { test } from "node:test";
import assert from "node:assert/strict";

import { LIGHT, cardLayout, growth, grownRules, sprays, thinned } from "../public/js/view3d/assets/nature/cinematic/derive.js";
import { growTree } from "../public/js/view3d/assets/nature/cinematic/grow.js";
import * as THREE from "../public/js/three.js";

test("only kinds with a grown tree shape have growth rules", () => {
  assert.equal(grownRules("lavender"), null);
  assert.equal(grownRules("hedge"), null);
  assert.equal(grownRules("nothing"), null);
  assert.ok(grownRules("broadleaf").palette);
});

test("a kind grows once per season", () => {
  assert.equal(growth("broadleaf", "summer"), growth("broadleaf", "summer"));
});

test("a growth is the same tree every time", () => {
  const { rules, grown } = growth("birch", "summer");
  const again = growTree(rules, 1, "summer");
  assert.deepEqual([again.branches.length, again.leaves.length], [grown.branches.length, grown.leaves.length]);
});

test("the light version keeps every fifth leaf and flower, grown to cover the same area", () => {
  const { grown } = growth("almond", "spring");
  const blades = grown.leaves.filter((leaf) => !leaf.flower);
  const flowers = grown.leaves.filter((leaf) => leaf.flower);
  assert.ok(flowers.length > 0);
  const light = thinned(grown, LIGHT);
  assert.equal(light.leaves.length, Math.ceil(blades.length / 5) + Math.ceil(flowers.length / 5));
  assert.ok(Math.abs(light.leaves[0].size - blades[0].size * Math.sqrt(5)) < 1e-9);
});

test("the light version leaves out the twigs", () => {
  const { grown } = growth("broadleaf", "summer");
  const light = thinned(grown, LIGHT);
  assert.ok(light.branches.length < grown.branches.length);
  assert.ok(light.branches.every((branch) => branch.level === 0 || branch.radii[0] >= 0.02));
  assert.equal(light.cores, grown.cores);
});

test("winter broadleaf grows bare: wood only", async () => {
  const { grownAsset } = await import("../public/js/view3d/assets/nature/cinematic/kit.js");
  const { object, dispose } = grownAsset("broadleaf").create({ season: "winter", version: "light" });
  assert.equal(object.children.length, 1);
  dispose();
});

test("kinds without a grown tree have no grown asset", async () => {
  const { grownAsset } = await import("../public/js/view3d/assets/nature/cinematic/kit.js");
  assert.equal(grownAsset("lavender"), null);
});

test("every leaf belongs to exactly one spray", () => {
  const { grown } = growth("broadleaf", "summer");
  const seen = new Uint8Array(grown.leaves.length);
  for (const spray of sprays(grown)) for (const i of spray.leaves) seen[i] += 1;
  assert.ok(seen.every((n) => n === 1));
});

test("cards lie over the crown, as many as asked", () => {
  const { grown } = growth("broadleaf", "summer");
  const all = sprays(grown);
  const cards = cardLayout(all, 150);
  assert.equal(cards.length, 150);
  const box = new THREE.Box3();
  for (const leaf of grown.leaves) box.expandByPoint(leaf.p);
  box.expandByScalar(0.5);
  assert.ok(cards.every((card) => box.containsPoint(card.centre) && card.size > 0));
  assert.ok(cards.every((card) => Math.abs(card.out.length() - 1) < 1e-6));
});

test("no more cards than sprays", () => {
  const all = sprays(growth("bush", "summer").grown);
  assert.equal(cardLayout(all, 10_000).length, all.length);
});
