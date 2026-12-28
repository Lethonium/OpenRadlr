/** Low's grass: strips of many blades, two triangles each, cut out in the shader. */
import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { bladesPerMetre, createGrassRing, ringSet } from "../public/js/view3d/assets/nature/grass.js";
import { GRASS_VERTEX_BLADE, stripVertex } from "../public/js/view3d/assets/nature/grassShader.js";
import { bladePicture } from "../public/js/view3d/assets/nature/bladePicture.js";
import { qualitySettings } from "../public/js/view3d/quality.js";
import { createTracker } from "../public/js/view3d/scene/tracker.js";

/** Roots everywhere in the ring, the same on every run. */
const spread = () => {
  let n = 1;
  return () => (n = (n * 16807) % 2147483647) / 2147483647;
};
const ringOf = (ring) => {
  const texture = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  return createGrassRing({ ring: ringSet([ring])[0], world: 100, res: 2, heightTex: texture, colorTex: texture, uniforms: createSharedUniforms(), random: spread(), track: createTracker().track });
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

test("a strip's blades come from a picture: its shader works out no blade per pixel", () => {
  const { fragmentShader, uniforms } = compiled(strip);
  assert.equal(uniforms.uBladeMap.value.isTexture, true);
  assert.doesNotMatch(fragmentShader.slice(0, fragmentShader.indexOf("discard")), /for \(|sin\(|pow\(/);
});

const covered = ({ data, width, height }, from = 0, to = 1) => {
  let [on, all] = [0, 0];
  for (let y = Math.floor(from * height); y < Math.max(Math.ceil(to * height), Math.floor(from * height) + 1); y += 1) {
    for (let x = 0; x < width; x += 1, all += 1) on += data[(y * width + x) * 4 + 3] > 127 ? 1 : 0;
  }
  return on / all;
};

test("the blade picture is closed at the ground and open at the tips", () => {
  const [full] = bladePicture();
  assert.ok(covered(full, 0, 0.1) > 0.9, `${covered(full, 0, 0.1)} at the ground`);
  assert.ok(covered(full, 0.85, 1) < 0.35, `${covered(full, 0.85, 1)} at the tips`);
});

test("the blade picture's smaller copies cover no less than the full one, so far grass does not thin out", () => {
  const [full, ...smaller] = bladePicture();
  assert.equal(smaller.at(-1).width, 1);
  for (const copy of smaller) assert.ok(covered(copy) >= covered(full) * 0.9, `${copy.width} px: ${covered(copy)} against ${covered(full)}`);
});

test("a strip stands still: its direction comes from its root, not from where the camera is", () => {
  const turn = stripVertex(GRASS_VERTEX_BLADE).split(";").filter((line) => /\bang\b\s*=/.test(line));
  assert.equal(turn.length, 1);
  assert.doesNotMatch(turn[0], /uCam|away/);
});

test("a ring of strips is one draw: its few triangles cost less than draw calls for squares of it", () => {
  for (const ring of qualitySettings("low").grassRings) assert.equal(ringOf(ring).object.children.length, 1, `${ring.r} m`);
  assert.ok(ringOf({ r: 8, dens: 6, w: 0.1, segs: 2 }).object.children.length > 1, "single blades have triangles worth leaving out");
});

test("the blade picture is painted once, however many rings wear it", () => {
  assert.equal(bladePicture(), bladePicture());
});
