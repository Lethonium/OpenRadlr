import { test } from "node:test";
import assert from "node:assert/strict";
import * as THREE from "../public/js/three.js";
import { compiledLine, newPrograms, programOwner } from "../public/js/bench/shaderNames.js";

test("the programs not seen before are the new ones, and are seen from then on", () => {
  const [a, b, c] = [{ name: "A" }, { name: "B" }, { name: "C" }];
  const seen = new Set([a]);
  assert.deepEqual(newPrograms([a, b, c], seen), [b, c]);
  assert.deepEqual(newPrograms([a, b, c], seen), []);
});

test("a program is named by the layer and mesh whose material uses it", () => {
  const scene = new THREE.Scene();
  const layer = new THREE.Group();
  layer.name = "crops";
  const material = new THREE.MeshBasicMaterial();
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.name = "stalks-near-wheat";
  layer.add(new THREE.Group().add(mesh));
  scene.add(layer);
  const program = { name: "MeshBasicMaterial" };
  const programOf = (m) => (m === material ? program : null);
  assert.equal(programOwner(program, scene, programOf), "crops/stalks-near-wheat");
});

test("a program no mesh in the scene uses goes by its shader's name, or ? without one", () => {
  assert.equal(programOwner({ name: "" }, new THREE.Scene(), () => null), "?");
  assert.equal(programOwner({ name: "ShaderMaterial" }, new THREE.Scene(), () => null), "ShaderMaterial");
});

test("the compiled line names each shader once, where it first came, the first few only", () => {
  const spots = [
    { at: 1170, compiled: [{ at: 1175, name: "crops/stalks" }] },
    { at: 3899, compiled: [{ at: 3910, name: "crops/stalks" }, ...["a", "b", "c", "d", "e", "f"].map((name) => ({ at: 3920, name }))] },
  ];
  assert.equal(compiledLine(spots), "compiled: crops/stalks at 1.2 km · a at 3.9 km · b at 3.9 km · c at 3.9 km · d at 3.9 km · e at 3.9 km · +1");
});

test("no compiles, no line", () => {
  assert.equal(compiledLine([{ compiled: [] }, {}]), null);
});
