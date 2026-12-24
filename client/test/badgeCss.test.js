import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../public/styles.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

test("a remote rider's badge has its colour in the rider list and on the name tag", () => {
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selectors, body]) => [selectors.split(",").map((selector) => selector.trim()), body]);
  for (const selector of [".badge.badge-remote", ".label3d .badge.badge-remote"]) {
    const bodies = rules.filter(([selectors]) => selectors.includes(selector)).map(([, body]) => body.trim().replace(/\s+/g, " "));
    assert.deepEqual(bodies, ["color: var(--remote); border-color: var(--remote);"], selector);
  }
});
