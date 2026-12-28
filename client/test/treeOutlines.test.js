import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import * as THREE from "../public/js/three.js";
import { NATURE } from "../public/js/view3d/assets/nature/index.js";
import { OUTLINES } from "../public/js/view3d/assets/nature/outlines.js";
import { SPECIES } from "../public/js/view3d/assets/nature/cinematic/species.js";
import { crownReach } from "../public/js/view3d/assets/nature/cinematic/kit.js";

/** The size of the box round a plant's near parts: `[across, up]`. */
function sizeOf(id, detail) {
  const box = new THREE.Box3();
  for (const { geometry } of NATURE[id].parts({ season: "summer", detail }).near) box.union(new THREE.Box3().setFromBufferAttribute(geometry.attributes.position));
  const size = box.getSize(new THREE.Vector3());
  return [(size.x + size.z) / 2, size.y];
}

for (const detail of [true, false]) {
  test(`every tree is as tall and as wide as Cinematic's (${detail ? "Medium to Ultra" : "Low"})`, () => {
    for (const id of ["broadleaf", "poplar", "birch", "cypress", "olive", "almond", "umbrellaPine", "bush", "pine"]) {
      const [across, up] = sizeOf(id, detail);
      const { width, height } = OUTLINES[id];
      assert.ok(Math.abs(up / height - 1) < 0.15, `${id} stands ${up.toFixed(1)} m, Cinematic's ${height}`);
      // A slim column's leaf cards reach past it by part of a card.
      assert.ok(Math.abs(across - width) < Math.max(0.2 * width, 1), `${id} is ${across.toFixed(1)} m wide, Cinematic's ${width}`);
    }
  });
}

test("the outlines are the grown trees' own (make trees)", () => {
  execFileSync(process.execPath, [fileURLToPath(new URL("../../tools/trees/outlines.mjs", import.meta.url)), "--check"]);
});

test("every grown species has an outline and a crown to keep off the houses", () => {
  for (const id of Object.keys(SPECIES)) {
    if (!NATURE[id] || !crownReach(id)) continue;
    assert.ok(OUTLINES[id], id);
  }
});
