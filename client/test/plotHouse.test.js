import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { triangleCount } from "../public/js/view3d/assets/geom.js";
import { fitHouse } from "../public/js/view3d/assets/buildings/cinematic/kit.js";
import { HOUSE_STYLES } from "../public/js/view3d/assets/buildings/house.js";
import { DOOR_LEAF, QUOINS, tileRect } from "../public/js/view3d/assets/buildings/facades.js";
import { plotHouse } from "../public/js/view3d/assets/buildings/plotHouse.js";

const PLOT = { width: 13, depth: 11 };
const fits = HOUSE_STYLES.flatMap((style) => [1, 2, 3, 4, 5, 6].map((seed) => ({ style, seed, fit: fitHouse(style, PLOT, seed * 7919) })));
const boxOf = (list) => list.reduce((box, { geometry }) => box.union(new THREE.Box3().setFromBufferAttribute(geometry.attributes.position)), new THREE.Box3());

test("a plot's light house is Cinematic's house on that plot: same walls, roofs and height", () => {
  for (const { style, seed, fit } of fits) {
    const shell = boxOf([{ geometry: fit.shell }]);
    const { near, far } = plotHouse(fit.plan);
    const box = boxOf(near);
    // A porch stands out in front of the shell's walls.
    for (const axis of ["x", "z"]) for (const end of ["min", "max"]) assert.ok(Math.abs(box[end][axis] - shell[end][axis]) < 1.3, `${style} ${seed} ${end}.${axis}: ${box[end][axis]} for ${shell[end][axis]}`);
    // From afar the sheds are left out, never the body.
    const { main } = fit.plan;
    assert.ok(boxOf(far).containsBox(new THREE.Box3(new THREE.Vector3(main.x - main.w / 2, main.base, main.z - main.d / 2), new THREE.Vector3(main.x + main.w / 2, main.H, main.z + main.d / 2))), `${style} ${seed} far`);
    assert.ok(Math.abs(boxOf(near).max.y - shell.max.y) < 0.5, `${style} ${seed} height`);
  }
});

test("a light house is cheap: a painted panel per window, not a built one", () => {
  const triangles = fits.map(({ fit }) => triangleCount(plotHouse(fit.plan).near[0].geometry));
  assert.ok(triangles.reduce((a, b) => a + b) / triangles.length < 260, `${triangles}`);
  assert.ok(Math.max(...triangles) < 500, `${triangles}`);
  for (const { fit } of fits) assert.ok(triangleCount(plotHouse(fit.plan).far[0].geometry) < 110);
});

test("the windows that glow at night are the ones Cinematic lights", () => {
  for (const { fit } of fits) {
    const lit = [...fit.plan.openings.values()].flat().filter((o) => o.light > 0).length;
    const { glows } = plotHouse(fit.plan);
    assert.equal(glows.reduce((sum, g) => sum + triangleCount(g), 0), lit * 2);
  }
});

test("a light house's walls look outward", () => {
  for (const { style, seed, fit } of fits) {
    const { position, normal } = plotHouse(fit.plan).near[0].geometry.attributes;
    for (const wall of fit.plan.walls) {
      const corner = wall.P(-wall.L / 2, wall.block.base);
      const facing = [];
      for (let i = 0; i < position.count; i += 1) {
        if (corner.distanceTo(new THREE.Vector3().fromBufferAttribute(position, i)) < 0.001) facing.push(wall.n.dot(new THREE.Vector3().fromBufferAttribute(normal, i)));
      }
      assert.ok(facing.some((d) => d > 0.99), `${style} ${seed} ${wall.block.kind} ${wall.side}: ${facing}`);
    }
  }
});

test("winter lays snow on a light house's roofs", () => {
  const { fit } = fits[0];
  const white = (season) => {
    const { color, normal } = plotHouse(fit.plan, { season }).near[0].geometry.attributes;
    let n = 0;
    for (let i = 0; i < color.count; i += 1) if (normal.getY(i) > 0.3 && color.getX(i) > 0.8 && color.getZ(i) > 0.8) n += 1;
    return n;
  };
  assert.ok(white("winter") > white("summer"));
});

/** The triangles of a part wearing a repeating `tile`, or reading the atlas inside `rect`. */
const wearing = (geometry, tile) => Array.from(geometry.attributes.facadeTile.array).filter((t) => t === tile).length / 3;

test("a house whose style has corner stones shows them, two strips a wall; a timber house has none", () => {
  const strips = (style) => wearing(plotHouse(fits.find((f) => f.style === style).fit.plan).near[0].geometry, QUOINS.tile);
  assert.ok(strips("cottage") >= 8);
  assert.equal(strips("timber"), 0);
});

test("the door has the colour of Cinematic's door", () => {
  const { fit } = fits[0];
  const { u0, v0, u1, v1 } = tileRect(DOOR_LEAF);
  const { uv, color, facadeTile } = plotHouse(fit.plan).near[0].geometry.attributes;
  const { door } = fit.plan.colours;
  const at = Array.from({ length: uv.count }, (_, i) => i).filter((i) => facadeTile.getX(i) === 0 && uv.getX(i) > u0 && uv.getX(i) < u1 && uv.getY(i) >= v0 - 1e-6 && uv.getY(i) < v1);
  assert.ok(at.length > 0, "a door panel");
  for (const i of at) assert.ok(Math.abs(color.getX(i) - door.r) < 1e-5 && Math.abs(color.getZ(i) - door.b) < 1e-5);
});
