import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => [selector.trim(), body]);

// `.hud` lies inside the safe area already; the finger's position is measured from the edge of the screen.
test("in the walk's HUD only the held stick knows the safe area, and takes it off", () => {
  const aware = rules.filter(([selector, body]) => /\.walk-(?!over|map)/.test(selector) && body.includes("safe-area-inset"));
  assert.deepEqual(aware.map(([selector]) => selector), ['.walk[data-device="touch"] .walk-stick.held']);
  assert.match(aware[0][1], /margin: calc\(-58px - env\(safe-area-inset-top\)\) 0 0 calc\(-58px - env\(safe-area-inset-left\)\)/);
});
