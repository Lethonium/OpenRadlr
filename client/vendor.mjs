// Copies Three.js from node_modules into public/vendor, pinned and with its
// licence, so the client loads it as a plain file (no CDN, no build step, and
// the CSP's `script-src 'self'` stays as it is).
//
// Three.js addons import the bare specifier `three`, which a page without an
// import map cannot resolve, so the copies we take get that import rewritten to
// a relative path to the vendored core. The list holds the addons the new world needs.
//
//   npm install three@<version>
//   npm run vendor
//
// The bench trial's libraries (@three.ez/instanced-mesh and its bvh.js) are copied the same way.
// test/vendorThree.test.js fails when the copy and package.json drift apart.
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SOURCE = join(HERE, "node_modules", "three");
const TARGET = join(HERE, "public", "vendor", "three");
const CORE = "three.module.min.js";

/** Addons to copy, relative to `three/examples/jsm`: the post chain and geometry merging. */
export const ADDONS = Object.freeze([
  "postprocessing/EffectComposer.js",
  "postprocessing/RenderPass.js",
  "postprocessing/ShaderPass.js",
  "postprocessing/MaskPass.js",
  "postprocessing/Pass.js",
  "postprocessing/UnrealBloomPass.js",
  "postprocessing/OutputPass.js",
  "shaders/CopyShader.js",
  "shaders/LuminosityHighPassShader.js",
  "shaders/OutputShader.js",
  "utils/BufferGeometryUtils.js",
  // InstancedMesh2 sorts its instances with it.
  "utils/SortUtils.js",
]);

/** Where each trial library's `build/index.js` goes, relative to public/vendor, with the package it comes from. */
export const LIBRARIES = Object.freeze([
  { name: "@three.ez/instanced-mesh", target: "instanced-mesh" },
  { name: "bvh.js", target: "bvh" },
]);

/**
 * An addon's source with its `from 'three'` imports pointed at the vendored core.
 * @param {string} source
 * @param {string} file path relative to the vendor folder, e.g. "addons/controls/OrbitControls.js"
 * @returns {string}
 */
export function rewriteThreeImports(source, file) {
  const relative = posix.relative(posix.dirname(file), CORE);
  const specifier = relative.startsWith(".") ? relative : `./${relative}`;
  return source.replace(/(\bfrom\s*)(["'])three\2/g, (_match, lead, quote) => `${lead}${quote}${specifier}${quote}`);
}

/** What a bare import specifier of a vendored library becomes, relative to public/vendor. */
const BARE = Object.freeze({
  three: `three/${CORE}`,
  "three/addons/utils/SortUtils.js": "three/addons/utils/SortUtils.js",
  "bvh.js": "bvh/index.js",
});

/**
 * A library's source with its bare imports (`three`, `three/addons/...`, `bvh.js`) pointed at the vendored copies.
 * @param {string} source
 * @param {string} file path relative to public/vendor, e.g. "instanced-mesh/index.js"
 * @returns {string}
 */
export function rewriteBareImports(source, file) {
  return source.replace(/(\bfrom\s*)(["'])([^"']+)\2/g, (match, lead, quote, specifier) => {
    if (!Object.hasOwn(BARE, specifier)) return match;
    const relative = posix.relative(posix.dirname(file), BARE[specifier]);
    return `${lead}${quote}${relative.startsWith(".") ? relative : `./${relative}`}${quote}`;
  });
}

/** Copies each trial library's build and licence into public/vendor/<target>, imports rewritten. */
export function vendorLibraries(libraries = LIBRARIES) {
  const written = [];
  for (const { name, target } of libraries) {
    const from = join(HERE, "node_modules", name);
    const to = join(HERE, "public", "vendor", target);
    mkdirSync(to, { recursive: true });
    const source = readFileSync(join(from, "build", "index.js"), "utf8");
    writeFileSync(join(to, "index.js"), rewriteBareImports(source, posix.join(target, "index.js")));
    copyFileSync(join(from, "LICENSE"), join(to, "LICENSE"));
    written.push(posix.join(target, "index.js"), posix.join(target, "LICENSE"));
  }
  return written;
}

/** Copies the core, its licence and the addons into public/vendor/three. */
export function vendorThree(addons = ADDONS) {
  mkdirSync(TARGET, { recursive: true });
  copyFileSync(join(SOURCE, "build", CORE), join(TARGET, CORE));
  copyFileSync(join(SOURCE, "LICENSE"), join(TARGET, "LICENSE"));
  for (const addon of addons) {
    const out = posix.join("addons", addon);
    const target = join(TARGET, out);
    mkdirSync(dirname(target), { recursive: true });
    const source = readFileSync(join(SOURCE, "examples", "jsm", addon), "utf8");
    writeFileSync(target, rewriteThreeImports(source, out));
  }
  return [CORE, "LICENSE", ...addons.map((addon) => posix.join("addons", addon))];
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const files = vendorThree();
  console.log(`vendored ${files.length} files into public/vendor/three`); // i18n-ok (a dev script)
  const libraries = vendorLibraries();
  console.log(`vendored ${libraries.length} files for the trial libraries`); // i18n-ok (a dev script)
}
