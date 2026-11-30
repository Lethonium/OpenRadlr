import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { BufferGeometry, REVISION } from "../public/js/three.js";

const CLIENT = join(dirname(fileURLToPath(import.meta.url)), "..");
const VENDOR = join(CLIENT, "public", "vendor", "three");

test("the vendored Three.js is r170", () => {
  assert.equal(REVISION, "170");
});

test("package.json pins the same Three.js version", () => {
  const pkg = JSON.parse(readFileSync(join(CLIENT, "package.json"), "utf8"));
  assert.equal(pkg.dependencies?.three, "0.170.0");
});

test("Three.js core works in node without a DOM", () => {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferGeometry().attributes.position);
  assert.ok(geometry.isBufferGeometry);
});

test("the vendored Three.js keeps its MIT licence", () => {
  const licence = join(VENDOR, "LICENSE");
  assert.ok(existsSync(licence));
  assert.match(readFileSync(licence, "utf8"), /MIT/);
});

const ADDONS_DIR = join(VENDOR, "addons");
const addonFiles = () =>
  readdirSync(ADDONS_DIR, { recursive: true })
    .filter((name) => name.endsWith(".js"))
    .map((name) => join(ADDONS_DIR, name));
const IMPORT_FROM = /^(?:import|export)\b[^;]*?\bfrom\s*["']([^"']+)["']/gm;

test("every vendored addon resolves its relative imports to vendored files", () => {
  const missing = [];
  for (const file of addonFiles()) {
    for (const match of readFileSync(file, "utf8").matchAll(IMPORT_FROM)) {
      if (!match[1].startsWith(".")) continue;
      if (!existsSync(resolve(dirname(file), match[1]))) missing.push(`${file} -> ${match[1]}`);
    }
  }
  assert.deepEqual(missing, []);
});

test("no vendored addon imports the bare 'three' specifier", () => {
  const bare = addonFiles().filter((file) => /\bfrom\s*["']three["']/.test(readFileSync(file, "utf8")));
  assert.deepEqual(bare, []);
});

test("the post-processing addons load in node", async () => {
  const composer = await import("../public/vendor/three/addons/postprocessing/EffectComposer.js");
  const bloom = await import("../public/vendor/three/addons/postprocessing/UnrealBloomPass.js");
  assert.equal(typeof composer.EffectComposer, "function");
  assert.equal(typeof bloom.UnrealBloomPass, "function");
});

// ---- the bench trial's libraries (@three.ez/instanced-mesh and bvh.js)

const LIBRARY_PATHS = { "@three.ez/instanced-mesh": "instanced-mesh", "bvh.js": "bvh" };

test("package.json pins the InstancedMesh2 trial's libraries to the vendored versions", () => {
  const pkg = JSON.parse(readFileSync(join(CLIENT, "package.json"), "utf8"));
  assert.equal(pkg.dependencies?.["@three.ez/instanced-mesh"], "0.3.16");
  assert.equal(pkg.dependencies?.["bvh.js"], "0.0.13");
});

test("each vendored trial library keeps its MIT licence and has its build", () => {
  for (const folder of Object.values(LIBRARY_PATHS)) {
    assert.match(readFileSync(join(CLIENT, "public", "vendor", folder, "LICENSE"), "utf8"), /MIT/, folder);
    assert.ok(existsSync(join(CLIENT, "public", "vendor", folder, "index.js")), folder);
  }
});

test("each vendored trial library is its package's build with only the bare imports rewritten", async () => {
  const { rewriteBareImports } = await import("../vendor.mjs");
  for (const [name, folder] of Object.entries(LIBRARY_PATHS)) {
    const built = readFileSync(join(CLIENT, "node_modules", name, "build", "index.js"), "utf8");
    const copy = readFileSync(join(CLIENT, "public", "vendor", folder, "index.js"), "utf8");
    assert.equal(copy, rewriteBareImports(built, `${folder}/index.js`), `${name}: run npm run vendor`);
  }
});

test("bare imports of a vendored library point at the vendored copies, relative to it", async () => {
  const { rewriteBareImports } = await import("../vendor.mjs");
  const source = 'import { A } from "three";\nimport { radixSort } from "three/addons/utils/SortUtils.js";\nimport { BVH } from "bvh.js";\nimport { x } from "./own.js";';
  assert.equal(
    rewriteBareImports(source, "instanced-mesh/index.js"),
    'import { A } from "../three/three.module.min.js";\nimport { radixSort } from "../three/addons/utils/SortUtils.js";\nimport { BVH } from "../bvh/index.js";\nimport { x } from "./own.js";',
  );
});

test("the vendored trial libraries import nothing that is not vendored", () => {
  for (const folder of Object.values(LIBRARY_PATHS)) {
    const file = join(CLIENT, "public", "vendor", folder, "index.js");
    for (const match of readFileSync(file, "utf8").matchAll(/\bfrom\s*["']([^"']+)["']/g)) {
      assert.ok(match[1].startsWith("."), `${folder} imports ${match[1]}`);
      assert.ok(existsSync(resolve(dirname(file), match[1])), `${folder} imports ${match[1]}`);
    }
  }
});
