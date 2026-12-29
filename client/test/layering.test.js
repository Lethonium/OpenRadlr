import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

import { layerViolations } from "../layering.mjs";

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), "..", "public");
const LAYERS = ["js", "bay/src"];

/** Every .js file under a folder of public/, as paths relative to public/ (none if the folder is missing). */
function jsFiles(folder) {
  const root = join(PUBLIC, folder);
  if (!existsSync(root)) return [];
  return readdirSync(root, { recursive: true })
    .filter((name) => name.endsWith(".js"))
    .map((name) => relative(PUBLIC, join(root, name)).split("\\").join("/"));
}

const files = LAYERS.flatMap(jsFiles);
const read = (path) => readFileSync(join(PUBLIC, path), "utf8");
const violationsIn = (folder) => layerViolations(files.filter((file) => file.startsWith(`${folder}/`)), read);

test("layering: world imports nothing from view3d, view, the DOM layer or three", () => {
  assert.deepEqual(violationsIn("js/world"), []);
});

test("layering: assets import only world, three and other assets", () => {
  assert.deepEqual(violationsIn("js/view3d/assets"), []);
});

test("layering: scene imports no engine", () => {
  assert.deepEqual(violationsIn("js/view3d/scene"), []);
});

test("layering: the bay's engine knows nothing of the app", () => {
  assert.deepEqual(violationsIn("bay/src"), []);
  assert.deepEqual(layerViolations(["bay/src/a.js"], () => 'import { t } from "../../js/i18n/i18n.js";\n'), ["bay/src/a.js imports js/i18n/i18n.js"]);
});

test("layering: only js/bay/ reaches into the bay's engine", () => {
  assert.deepEqual(violationsIn("js"), []);
  const source = () => 'import { World } from "../../bay/src/world.js";\n';
  assert.deepEqual(layerViolations(["js/view/a.js"], source), ["js/view/a.js imports bay/src/world.js"]);
  assert.deepEqual(layerViolations(["js/bay/a.js"], source), []);
});

test("layering: a module loaded later counts like one loaded at once, a type in a comment does not", () => {
  const later = () => 'const { World } = await import("../../bay/src/world.js");\n';
  assert.deepEqual(layerViolations(["js/view/a.js"], later), ["js/view/a.js imports bay/src/world.js"]);
  const types = () => '/** @param {import("../../bay/src/world.js").World} w */\n// import("../../bay/src/world.js")\n';
  assert.deepEqual(layerViolations(["js/view/a.js"], types), []);
});

test("layering: an import against the arrows is reported with both file names", () => {
  const sources = { "js/world/a.js": 'import { b } from "../view3d/scene/b.js";\n' };
  const violations = layerViolations(["js/world/a.js"], (path) => sources[path]);
  assert.equal(violations.length, 1);
  assert.match(violations[0], /js\/world\/a\.js/);
  assert.match(violations[0], /js\/view3d\/scene\/b\.js/);
});

test("layering: world may import only world, scene may import three and assets", () => {
  const sources = {
    "js/world/a.js": 'import { x } from "./b.js";\nimport { n } from "./noise.js";\n',
    "js/view3d/scene/s.js": 'import { T } from "../../three.js";\nimport { m } from "../assets/m.js";\n',
  };
  assert.deepEqual(layerViolations(Object.keys(sources), (path) => sources[path]), []);
});

test("layering: view2d bakes through view3d's sprite baker, never three or the engine itself", () => {
  const sources = {
    "js/view2d/view2d.js": 'import { createSpriteBaker } from "../view3d/bake/spriteBake.js";\n',
    "js/view2d/mapView.js": 'import { x } from "./sprites/catalog.js";\nimport { s } from "../view3d/scene/worldScene.js";\n',
  };
  assert.deepEqual(layerViolations(Object.keys(sources), (path) => sources[path]), []);
  const bad = {
    "js/view2d/mapView.js": 'import * as THREE from "../three.js";\n',
    "js/view2d/sideView.js": 'import { e } from "../view3d/engine/engine.js";\n',
    "js/view2d/sprites/baker.js": 'import * as THREE from "../../three.js";\n',
  };
  assert.equal(layerViolations(Object.keys(bad), (path) => bad[path]).length, 3);
});

test("layering: the real view2d folder obeys the rule", () => {
  assert.deepEqual(violationsIn("js/view2d"), []);
});
