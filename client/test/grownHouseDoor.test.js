/** A grown house tells where its front door is, so its path can lead there. */
import assert from "node:assert/strict";
import test from "node:test";
import { fitHouse, grownHouse } from "../public/js/view3d/assets/buildings/cinematic/kit.js";

test("a grown house's front door is on its front wall, inside its width", () => {
  for (const [style, seed] of [["cottage", 3], ["whitewashed", 8], ["timber", 21], ["stone", 34]]) {
    const fit = fitHouse(style, { width: 10, depth: 11 }, seed);
    const parts = grownHouse(style, fit);
    assert.ok(parts.door, `${style} has a front door`);
    assert.ok(parts.door.x > fit.box.x0 && parts.door.x < fit.box.x1, `${style} door x ${parts.door.x}`);
    assert.ok(parts.door.z > fit.box.z1 - 3 && parts.door.z <= fit.box.z1 + 0.5, `${style} door z ${parts.door.z} front ${fit.box.z1}`);
  }
});
