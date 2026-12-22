/** `createVillageBikes`: a settlement's bikes as one merged mesh. */
import assert from "node:assert/strict";
import test from "node:test";
import { createSharedUniforms } from "../public/js/view3d/assets/materials.js";
import { BIKE_FRAMES, createVillageBikes } from "../public/js/view3d/scene/villageBikes.js";

test("a settlement's bikes are one mesh, standing where they were put", () => {
  const owned = [];
  const bikes = createVillageBikes({ own: (r) => (owned.push(r), r), uniforms: createSharedUniforms() });
  const spots = [{ x: 10, y: 2, z: -5, yaw: 0, frame: BIKE_FRAMES[0] }, { x: 40, y: 3, z: 8, yaw: Math.PI / 2, frame: BIKE_FRAMES[1] }];
  const mesh = bikes.mesh(spots, "bikes-a");
  bikes.release();
  assert.equal(mesh.name, "bikes-a");
  mesh.geometry.computeBoundingBox();
  const { min, max } = mesh.geometry.boundingBox;
  assert.ok(min.x > 9 && max.x < 41.5 && min.y >= 1.9 && max.y < 4.5, `${min.x} ${max.x} ${min.y} ${max.y}`);
  assert.ok(owned.includes(mesh.geometry) && owned.includes(mesh.material), "the layer owns what it keeps");
});

test("no bikes, no mesh", () => {
  const bikes = createVillageBikes({ own: (r) => r, uniforms: createSharedUniforms() });
  assert.equal(bikes.mesh([], "none"), null);
  bikes.release();
});
