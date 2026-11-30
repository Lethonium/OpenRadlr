// What importing InstancedMesh2 does to Three's shader chunks (it patches them for the whole page) and whether our
// material hooks (materials.js `addHook`, impostorDither) still apply to the materials it draws. No WebGL: the
// chunk text and the compile hook are checked without a renderer.
import { test } from "node:test";
import assert from "node:assert/strict";

import * as THREE from "../public/js/three.js";
import { addHook, createSharedUniforms, heightFog, windify } from "../public/js/view3d/assets/materials.js";
import { impostorDither } from "../public/js/view3d/bake/impostorMaterial.js";
import { installCanvasGrade } from "../public/js/view3d/engine/canvasGrade.js";

// The chunks as Three has them, before the library is loaded (the module's top level runs once per process).
installCanvasGrade();
const before = { ...THREE.ShaderChunk };
const lib = await import("../public/js/instancedMesh2.js");
const chunks = THREE.ShaderChunk;

const changed = () => Object.keys(before).filter((key) => before[key] !== chunks[key]);
const normal = (text) => text.replaceAll("\r", "").replace(/\s+/g, " ").trim();

test("loading the library changes only the chunks it is documented to patch", () => {
  assert.deepEqual(changed().sort(), ["batching_pars_vertex", "batching_vertex", "color_pars_vertex", "defaultnormal_vertex", "morphinstance_vertex", "project_vertex", "skinning_pars_vertex", "worldpos_vertex"]);
});

test("the library's patches of the position chunks only widen the instancing condition", () => {
  for (const key of ["project_vertex", "worldpos_vertex", "defaultnormal_vertex"]) {
    assert.equal(chunks[key], before[key].replace("#ifdef USE_INSTANCING", "#if defined USE_INSTANCING || defined USE_INSTANCING_INDIRECT"), key);
  }
});

test("the library's additions to the other vertex chunks sit behind defines only it sets", () => {
  for (const key of ["batching_pars_vertex", "color_pars_vertex", "batching_vertex"]) {
    assert.ok(chunks[key].startsWith(before[key]), `${key} keeps Three's text`);
    const added = chunks[key].slice(before[key].length).trim();
    assert.match(added, /^#include <instanced(_color)?_(pars_)?vertex>$/, key);
  }
  assert.match(chunks.instanced_pars_vertex, /^#ifdef USE_INSTANCING_INDIRECT/);
  assert.match(chunks.instanced_vertex, /^#ifdef USE_INSTANCING_INDIRECT/);
  assert.match(chunks.instanced_color_pars_vertex, /^#ifdef USE_INSTANCING_COLOR_INDIRECT/);
  assert.match(chunks.instanced_color_vertex, /^#ifdef USE_INSTANCING_COLOR_INDIRECT/);
});

test("skinned meshes still get Three's bone lookup: the library's chunk only adds an instancing branch", () => {
  const withoutInstancing = chunks.skinning_pars_vertex
    .replace(/#ifdef USE_INSTANCING_SKINNING\s+uniform int bonesPerInstance;\s+#endif/, "")
    .replace(/#ifdef USE_INSTANCING_SKINNING\s+int j = \( bonesPerInstance[^\n]*\s+#else\s+(int j = int\( i \) \* 4;)\s+#endif/, "$1");
  assert.equal(normal(withoutInstancing), normal(before.skinning_pars_vertex));
});

test("only the instanced morph chunk's instance index changes, which no mesh here uses", () => {
  assert.equal(chunks.morphinstance_vertex, before.morphinstance_vertex.replaceAll("gl_InstanceID", "instanceIndex"));
  assert.match(before.morphinstance_vertex, /^#ifdef USE_INSTANCING_MORPH/);
});

test("the canvas grade's chunks are untouched by the library", () => {
  for (const key of ["tonemapping_pars_fragment", "colorspace_fragment"]) assert.equal(chunks[key], before[key], key);
  assert.ok(chunks.colorspace_fragment.includes("openradlr canvas grade"));
});

/** A shader template with its `#include`s expanded, as Three's program builder does. */
const expand = (source) => source.replace(/^[ \t]*#include +<([\w\d./]+)>/gm, (_match, name) => expand(chunks[name] ?? ""));

test("the vertex shaders our hooks edit still hold the tokens they replace, and the instance matrix is read after its declaration", () => {
  for (const name of ["meshstandard_vert", "meshdepth_vert"]) {
    const template = THREE.ShaderLib[name === "meshdepth_vert" ? "depth" : "standard"].vertexShader;
    assert.ok(template.includes("#include <project_vertex>"), name);
    const shader = expand(template);
    assert.ok(shader.indexOf("mat4 instanceMatrix = getInstancedMatrix()") > 0, `${name} reads the matrix texture`);
    assert.ok(shader.indexOf("mat4 instanceMatrix = getInstancedMatrix()") < shader.indexOf("mvPosition = instanceMatrix * mvPosition"), name);
  }
  assert.ok(THREE.ShaderLib.standard.vertexShader.includes("#include <begin_vertex>"));
  assert.ok(THREE.ShaderLib.standard.fragmentShader.includes("#include <clipping_planes_fragment>"));
});

/** What three hands onBeforeCompile (vertex and fragment sources from the standard shader). */
const shaderOf = () => ({
  defines: {},
  uniforms: {},
  vertexShader: THREE.ShaderLib.standard.vertexShader,
  fragmentShader: THREE.ShaderLib.standard.fragmentShader,
});
/** A renderer as far as InstancedMesh2 patches a material: the properties lookup. */
const fakeRenderer = () => ({ properties: { get: () => ({}) } });

/** A material compiled as an InstancedMesh2 draws it: patched, its compile hook run on a shader, unpatched. */
function compiledOnInstancedMesh2(material) {
  const mesh = new lib.InstancedMesh2(new THREE.BoxGeometry(), material, { capacity: 4 });
  const renderer = fakeRenderer();
  const shader = shaderOf();
  const key = [];
  mesh.patchMaterial(renderer, material);
  material.onBeforeCompile(shader, renderer);
  key.push(material.customProgramCacheKey());
  mesh.unpatchMaterial(renderer, material);
  return { mesh, shader, key: key[0] };
}

test("a hooked material's own hooks run when an InstancedMesh2 compiles it, which also sets its instancing define", () => {
  const uniforms = createSharedUniforms();
  const material = addHook(new THREE.MeshStandardMaterial(), heightFog(uniforms));
  windify(material, 0.01, uniforms);
  impostorDither(material, { near: 100, band: 0.1 });
  const { shader } = compiledOnInstancedMesh2(material);
  assert.ok(shader.uniforms.uHFBase, "height fog");
  assert.ok(shader.uniforms.uWind, "wind");
  assert.ok(shader.uniforms.impostorNear, "dither");
  assert.ok(shader.vertexShader.includes("vImpostorDistance = distance("), "the dither's vertex code was inserted");
  assert.equal(shader.defines.USE_INSTANCING_INDIRECT, "");
  assert.ok(shader.uniforms.matricesTexture, "the matrices texture");
});

test("the library's compile key extends the material's own, and unpatching restores the material", () => {
  const material = addHook(new THREE.MeshStandardMaterial(), heightFog(createSharedUniforms()));
  const hook = material.onBeforeCompile;
  const keyFn = material.customProgramCacheKey;
  const { key } = compiledOnInstancedMesh2(material);
  assert.match(key, /^ez_/);
  assert.ok(key.endsWith(keyFn()), "the hooks' key is in the library's");
  assert.equal(material.onBeforeCompile, hook);
  assert.equal(material.customProgramCacheKey, keyFn);
});

test("a hooked material used by a plain InstancedMesh compiles as before: no indirect define", () => {
  const material = addHook(new THREE.MeshStandardMaterial(), heightFog(createSharedUniforms()));
  const shader = shaderOf();
  material.onBeforeCompile(shader);
  assert.equal(shader.defines.USE_INSTANCING_INDIRECT, undefined);
  assert.equal(shader.uniforms.matricesTexture, undefined);
});
