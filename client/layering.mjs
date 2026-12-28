/**
 * The layer rule of the new 3D world, checked by test/layering.test.js:
 * world (pure) -> view3d/assets -> view3d/scene -> view3d/engine -> View3D.
 * A module may import only layers to its left. Beside it stands the engine of the Bay Islands (bay/, ADR 0057): it knows
 * nothing of the app, and only js/bay/ reaches into it. Dev script, no runtime role.
 */
import { posix } from "node:path";

// Same static-import pattern as preload.mjs.
const IMPORT = /^(?:import|export)\b[^;]*?\bfrom\s*["'](\.{1,2}\/[^"']+)["']|^import\s*["'](\.{1,2}\/[^"']+)["']/gm;

const THREE = (target) => target === "js/three.js" || target.startsWith("vendor/three/");

/** Per layer folder: what a module in it may import. */
const RULES = Object.freeze([
  {
    folder: "js/world/",
    allows: (target) => target.startsWith("js/world/"),
  },
  {
    folder: "js/view3d/assets/",
    allows: (target) => target.startsWith("js/world/") || target.startsWith("js/view3d/assets/") || THREE(target),
  },
  {
    folder: "js/view3d/scene/",
    allows: (target) => !target.startsWith("js/view3d/engine/"),
  },
  {
    // The 2D views: no Three.js of their own; their sprites come from view3d's baker (view3d/bake/spriteBake.js).
    folder: "js/view2d/",
    allows: (target) => !target.startsWith("js/view3d/engine/") && !THREE(target),
  },
  {
    folder: "bay/",
    allows: (target) => target.startsWith("bay/"),
  },
]);

const intoTheBay = (file, target) => target.startsWith("bay/") && !file.startsWith("bay/") && !file.startsWith("js/bay/");

/**
 * Imports that run against the layer arrows.
 * @param {string[]} files paths relative to client/public, e.g. "js/world/a.js"
 * @param {(path: string) => string} read source of a file
 * @returns {string[]} one message per violation, naming both files
 */
export function layerViolations(files, read) {
  const violations = [];
  for (const file of files) {
    const rule = RULES.find((candidate) => file.startsWith(candidate.folder));
    for (const match of read(file).matchAll(IMPORT)) {
      const target = posix.normalize(posix.join(posix.dirname(file), match[1] ?? match[2]));
      if (intoTheBay(file, target) || (rule && !rule.allows(target, file))) violations.push(`${file} imports ${target}`);
    }
  }
  return violations;
}
