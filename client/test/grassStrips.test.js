/** Low's grass: strips of many blades, two triangles each, cut out in the shader. */
import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { bladesPerMetre, createGrassRing, ringSet } from "../public/js/view3d/assets/nature/grass.js";
import { qualitySettings } from "../public/js/view3d/quality.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";

const ringOf = (ring) => {
  const texture = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  return createGrassRing({ ring: ringSet([ring])[0], world: 100, res: 2, heightTex: texture, colorTex: texture, uniforms: createSharedUniforms(), random: () => 0.5, track: createTracker().track });
};
const compiled = (ring) => {
  const shader = { uniforms: {}, vertexShader: "#include <beginnormal_vertex>", fragmentShader: "#include <color_fragment>" };
  ringOf(ring).object.children[0].material.onBeforeCompile(shader);
  return shader;
};
const strip = { r: 4, dens: 1, w: 0.7, segs: 1, blades: 11 };

test("a strip of grass is two triangles, as wide at its top as at its foot", () => {
  const { geometry } = ringOf(strip).object.children[0];
  assert.equal(geometry.index.count, 6);
  const xs = Array.from({ length: 4 }, (_, i) => geometry.attributes.position.getX(i));
  assert.deepEqual([Math.min(...xs), Math.max(...xs)], [-0.5, 0.5]);
});

test("only strips cut their blades out in the shader: single blades never discard", () => {
  assert.match(compiled(strip).fragmentShader, /discard/);
  assert.doesNotMatch(compiled({ r: 4, dens: 1, w: 0.1, segs: 2 }).fragmentShader, /discard/);
});

test("Low has as many blades close to the rider as Medium", () => {
  const near = (level) => bladesPerMetre(qualitySettings(level).grassRings[0]);
  assert.ok(near("low") >= near("medium"), `${near("low")} against ${near("medium")}`);
});
