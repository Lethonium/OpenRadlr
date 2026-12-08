import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { NATURE } from "../public/js/view3d/assets/nature/index.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { REACH, cardTreeParts } from "../public/js/view3d/assets/nature/cinematic/cardTree.js";
import { GROWN, growth, grownRules } from "../public/js/view3d/assets/nature/cinematic/derive.js";
import { plantKit } from "../public/js/view3d/assets/nature/cinematic/kit.js";
import { qualitySettings } from "../public/js/view3d/quality.js";

const KINDS = Object.keys(GROWN).filter((id) => grownRules(id));
const BUDGET = { medium: 900, high: 1600, ultra: 2600 };
const triangles = (parts) => parts.reduce((sum, part) => sum + part.geometry.attributes.position.count / 3, 0);
const build = (id, level, season = "summer") => cardTreeParts(id, { season, trees: qualitySettings(level).trees, uniforms: createSharedUniforms() });
const cardPart = (parts) => parts.near.find((part) => part.material.map);

/** What a card tree shows: its wood, and each card's ball of leaves (`REACH` of its size round its centre). */
function shownBox(parts) {
  const box = new THREE.Box3();
  const p = new THREE.Vector3();
  for (const part of parts.near.filter((x) => x !== cardPart(parts))) {
    part.geometry.computeBoundingBox();
    box.union(part.geometry.boundingBox);
  }
  const cards = cardPart(parts)?.geometry.attributes.position;
  for (let i = 0; cards && i < cards.count; i += 6) {
    const centre = new THREE.Vector3();
    for (let k = 0; k < 6; k++) centre.add(p.fromBufferAttribute(cards, i + k));
    centre.divideScalar(6);
    const size = p.fromBufferAttribute(cards, i).distanceTo(centre) / Math.SQRT2;
    box.expandByPoint(centre.clone().addScalar(REACH * size)).expandByPoint(centre.clone().addScalar(-REACH * size));
  }
  return box;
}

/** The grown tree as it reads from afar: its leaves and its trunk (bare twigs past the leaves do not count). */
function grownBox(id) {
  const { grown } = growth(id, "summer");
  const box = new THREE.Box3();
  for (const leaf of grown.leaves) box.expandByPoint(leaf.p);
  for (const branch of grown.branches.filter((b) => b.level === 0)) for (const point of branch.pts) box.expandByPoint(point);
  return box;
}

test("card trees keep each level's triangle budget", () => {
  for (const id of KINDS) for (const level of ["medium", "high", "ultra"]) {
    const n = triangles(build(id, level).near);
    assert.ok(n <= BUDGET[level], `${id} ${level}: ${n}`);
  }
});

test("a card tree is as big as its grown tree", () => {
  for (const id of KINDS) for (const level of ["medium", "ultra"]) {
    const shown = shownBox(build(id, level)).getSize(new THREE.Vector3());
    const grown = grownBox(id).getSize(new THREE.Vector3());
    assert.ok(Math.abs(shown.y / grown.y - 1) < 0.1, `${id} ${level} height ${shown.y} vs ${grown.y}`);
    const [w, g] = [Math.max(shown.x, shown.z), Math.max(grown.x, grown.z)];
    assert.ok(Math.abs(w / g - 1) < 0.1, `${id} ${level} width ${w} vs ${g}`);
  }
});

test("a card tree is built the same every time", () => {
  const [a, b] = [build("olive", "high"), build("olive", "high")];
  assert.deepEqual(a.near.map((part) => [...part.geometry.attributes.position.array]), b.near.map((part) => [...part.geometry.attributes.position.array]));
});

test("far card trees have no cards", () => {
  assert.ok(build("broadleaf", "ultra").far.every((part) => !part.material.map));
});

test("a bare winter tree has wood only", () => {
  const parts = build("broadleaf", "medium", "winter");
  assert.equal(parts.near.length, 1);
  assert.equal(cardPart(parts), undefined);
});

test("cards cut out their leaves and sway in the wind", () => {
  const { material } = cardPart(build("birch", "high"));
  assert.ok(material.alphaTest > 0);
  assert.match(material.userData.hookKey, /\|w0\.02/);
});

test("Low keeps today's trees", () => {
  assert.equal(plantKit(NATURE, qualitySettings("low")), NATURE);
});

test("kinds without a grown tree shape keep today's asset at Ultra", () => {
  const kit = plantKit(NATURE, qualitySettings("ultra"));
  assert.equal(kit.lavender, NATURE.lavender);
  assert.equal(kit.hedge, NATURE.hedge);
  assert.notEqual(kit.broadleaf, NATURE.broadleaf);
});

test("cards lie round the crown: most face away from its middle", () => {
  const { geometry } = cardPart(build("broadleaf", "ultra"));
  const position = geometry.attributes.position, normal = geometry.attributes.normal;
  geometry.computeBoundingBox();
  const middle = geometry.boundingBox.getCenter(new THREE.Vector3());
  const [p, n] = [new THREE.Vector3(), new THREE.Vector3()];
  let outward = 0;
  for (let i = 0; i < position.count; i += 6) if (n.fromBufferAttribute(normal, i).dot(p.fromBufferAttribute(position, i).sub(middle)) > 0) outward += 1;
  // Most, not all: a lobe's cards face away from its own core, some of them past the crown's middle.
  assert.ok(outward / (position.count / 6) > 0.65, `${outward} of ${position.count / 6}`);
});
