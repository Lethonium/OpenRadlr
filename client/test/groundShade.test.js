import { test } from "node:test";
import assert from "node:assert/strict";
import { CROWNS, SPREAD, bakeGroundShade, shadeCasters } from "../public/js/view3d/scene/groundShade.js";

const box = { x0: 0, z0: 0, width: 400, depth: 200 };
const at = (shade, x, z) => shade.data[Math.floor((z - shade.z0) / shade.cell) * shade.columns + Math.floor((x - shade.x0) / shade.cell)] / 255;

test("the ground under a crown is darker, and plain away from it", () => {
  const shade = bakeGroundShade(box, [[100, 100, 4, 0.4]]);
  assert.ok(Math.abs(at(shade, 100, 100) - 0.6) < 0.03, `${at(shade, 100, 100)}`);
  assert.equal(at(shade, 300, 50), 1);
});

test("the darkening fades out towards the crown's edge", () => {
  const shade = bakeGroundShade(box, [[100, 100, 8, 0.4]], { cell: 1 });
  assert.ok(at(shade, 100, 100) < at(shade, 104, 100));
  assert.ok(at(shade, 104, 100) < at(shade, 107.5, 100));
  assert.equal(at(shade, 109, 100), 1);
});

test("overlapping crowns darken more, but never to black", () => {
  const one = bakeGroundShade(box, [[100, 100, 4, 0.4]]);
  const many = bakeGroundShade(box, Array.from({ length: 10 }, () => [100, 100, 4, 0.4]));
  assert.ok(at(many, 100, 100) < at(one, 100, 100));
  assert.ok(at(many, 100, 100) >= 0.35, "a floor under the thickest wood");
});

test("the texture is as fine as it may be within its size limit", () => {
  assert.equal(bakeGroundShade(box, [], { cell: 2 }).columns, 200);
  const big = bakeGroundShade({ x0: 0, z0: 0, width: 20000, depth: 8000 }, [], { cell: 2, maxTexels: 2048 });
  assert.ok(big.columns <= 2048 && big.rows <= 2048);
  assert.ok(big.cell * big.columns >= 20000 && big.cell * big.rows >= 8000, "covers the box");
});

test("the plan's trees, verge plants and orchard rows cast round their kind's crown, scaled; unknown kinds none", () => {
  const plan = {
    trees: { broadleaf: Float32Array.of(10, 0, 20, 0, 1.5), unknownThing: Float32Array.of(0, 0, 0, 0, 1) },
    roadside: { bush: Float32Array.of(30, 0, 40, 0, 1) },
    landRows: { olive: Float32Array.of(50, 0, 60, 0, 1, 51, 0, 61, 0, 2) },
  };
  const casters = shadeCasters(plan);
  assert.equal(casters.length, 4);
  assert.deepEqual(casters[0], [10, 20, CROWNS.broadleaf.radius * SPREAD * 1.5, CROWNS.broadleaf.strength]);
  assert.deepEqual(casters.at(-1), [51, 61, CROWNS.olive.radius * SPREAD * 2, CROWNS.olive.strength]);
});

test("the shade window is baked round the focus, sharp, and only again once the focus has moved a step", async () => {
  const { createShadeWindow } = await import("../public/js/view3d/scene/groundShade.js");
  const window = createShadeWindow([[1000, 2000, 3, 0.4], [5000, 5000, 3, 0.4]], { size: 512, cell: 0.5, step: 128 });
  assert.equal(window.update([1000, 0, 2000]), true, "the first focus bakes");
  const [x0, z0, width, depth] = window.box.toArray();
  assert.ok(x0 < 1000 && x0 + width > 1000 && z0 < 2000 && z0 + depth > 2000, "round the focus");
  assert.equal(width, 512);
  const { data, width: columns } = window.texture.image;
  const texel = (x, z) => data[Math.floor((z - z0) / 0.5) * columns + Math.floor((x - x0) / 0.5)] / 255;
  assert.ok(texel(1000, 2000) < 0.7, "dark under the crown");
  assert.equal(texel(1010, 2000), 1);
  assert.equal(window.update([1100, 0, 2000]), false, "within the step");
  assert.equal(window.update([1130, 0, 2000]), true);
});

test("the ground's shade darkens the colour after the other hooks have set it, so a paint over the ground keeps it", async () => {
  const THREE = await import("../public/js/three.js");
  const { addHook, landPaint } = await import("../public/js/view3d/assets/materials.js");
  const { createShadeWindow, groundShadeHook } = await import("../public/js/view3d/scene/groundShade.js");
  const material = new THREE.MeshStandardMaterial();
  // In the terrain's order: the paint first, the shade last.
  addHook(material, landPaint({ texture: new THREE.Texture(), x0: 0, z0: 0, width: 1, depth: 1 }));
  addHook(material, groundShadeHook(createShadeWindow([])));
  const shader = { uniforms: {}, vertexShader: "#include <project_vertex>", fragmentShader: "#include <color_fragment>\n#include <emissivemap_fragment>" };
  material.onBeforeCompile(shader);
  const fragment = shader.fragmentShader;
  assert.ok(fragment.indexOf("groundShade(vGSW)") > fragment.lastIndexOf("diffuseColor.rgb = mix(diffuseColor.rgb, lp.rgb, la)"), "after the paint");
});

test("buildings cast contact shade on the village ground", () => {
  const settlement = { plots: [{ x: 5, z: 10, width: 10, depth: 8 }] };
  const [[x, z, radius]] = shadeCasters({ settlements: [settlement] });
  assert.deepEqual([x, z], [5, 10]);
  assert.ok(radius >= 6);
});
