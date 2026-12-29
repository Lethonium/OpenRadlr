// Dry-stone walls further away: they must not turn from a slab into stones in front of a rider.
import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../../public/bay/lib/three.module.min.js";
import { Levels } from "../../public/bay/src/assets/lod.js";
import { BayKit, fieldWall } from "../../public/bay/src/worlds/bay/buildings-kit.js";

const LONG = 2.4;
const HIGH = 0.5;

function wall() {
  const K = { s: { cols: [] } };
  for (const [i, k] of ["a", "b", "c"].entries()) K[k] = new BayKit(7300 + i).frame(0, 0, 0, 0, -99);
  fieldWall(K, (u) => [u, 0, 0], LONG, () => HIGH, () => -0.3, { th: 0.54, collide: false });
  return ["a", "b", "c"].map((k) => K[k].geometry());
}

/** Area (m²) of the triangles `pick(normal, centre)` chooses. */
function area(geometry, pick) {
  const at = (i) => new THREE.Vector3().fromBufferAttribute(geometry.attributes.position, geometry.index.getX(i));
  let sum = 0;
  for (let i = 0; i < geometry.index.count; i += 3) {
    const [p, q, r] = [at(i), at(i + 1), at(i + 2)];
    const normal = q.clone().sub(p).cross(r.clone().sub(p));
    const size = normal.length() / 2;
    if (size && pick(normal.normalize(), p.add(q).add(r).divideScalar(3))) sum += size;
  }
  return sum;
}

const [near, middle, far] = wall();

test("a wall is closed at both ends, at every distance", () => {
  for (const [name, geometry] of Object.entries({ near, middle, far })) {
    for (const [side, x] of [[-1, 0], [1, LONG]]) {
      const face = area(geometry, (n, c) => n.x * side > 0.95 && Math.abs(c.x - x) < 0.03 && c.y > 0);
      assert.ok(face > 0.12, `${name}, x ${x}: ${face.toFixed(2)} m²`);
    }
  }
});

test("from the middle distance a wall has single cap stones, not one lid", () => {
  const { position, normal } = middle.attributes;
  const tops = new Set();
  for (let i = 0; i < position.count; i += 1) if (normal.getY(i) > 0.6 && position.getY(i) > HIGH - 0.03) tops.add(position.getY(i).toFixed(3));
  assert.ok(tops.size >= 4, `${tops.size} heights`);
});

test("from the middle distance the stones are lit as round ones", () => {
  const { position, normal } = middle.attributes;
  const front = Array.from({ length: position.count }, (_, i) => i).filter((i) => position.getY(i) < HIGH - 0.12 && normal.getZ(i) > 0.3);
  const up = front.filter((i) => normal.getY(i) > 0.2).length;
  const down = front.filter((i) => normal.getY(i) < -0.2).length;
  assert.ok(up > front.length * 0.2 && down > front.length * 0.2, `${up} up, ${down} down of ${front.length}`);
});

/** The level of a wall `metres` away with a phone's detail factor. */
function levelAt(metres, options) {
  const geometries = [near, middle, far];
  const mesh = new THREE.BatchedMesh(1, 20000, 40000, new THREE.MeshBasicMaterial());
  const ids = [geometries.map((g) => mesh.addGeometry(g))];
  mesh.addInstance(ids[0][0]);
  const camera = new THREE.PerspectiveCamera();
  const radius = near.boundingSphere?.radius ?? (near.computeBoundingSphere(), near.boundingSphere.radius);
  camera.position.copy(near.boundingSphere.center).add(new THREE.Vector3(0, 0, metres + radius));
  const levels = new Levels({ camera, quality: { lod: 0.55, lean: true }, renderer: { initTexture() {} } }, mesh, ids, { dist: [17, 52, 150], ...options });
  levels.update(0);
  return levels.lod[0];
}

test("on a phone a wall keeps its stones as far as on a computer, only the finest version is for closer by", () => {
  const steady = [true];
  assert.deepEqual([5, 9, 10, 30, 51, 53].map((m) => levelAt(m, { steady })), [0, 0, 1, 1, 1, 2]);
});

test("other things keep to the phone's shorter distances", () => {
  assert.deepEqual([5, 10, 30].map((m) => levelAt(m, {})), [0, 1, 2]);
});

test("behind the last stones at a wall's end is stone, not the dark of its joints", () => {
  const { position, color } = middle.attributes;
  const dark = Array.from({ length: position.count }, (_, i) => i).filter((i) => color.getX(i) < 0.4);
  assert.ok(dark.length > 0);
  for (const i of dark) assert.ok(position.getX(i) > 0.06 && position.getX(i) < LONG - 0.06, `x ${position.getX(i)}`);
});
