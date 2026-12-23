// Two elements with one id: getElementById finds only the first, so a script meant for one changes the other.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("every id in index.html is used once", () => {
  const html = readFileSync(new URL("../public/index.html", import.meta.url), "utf8").replace(/<!--[\s\S]*?-->/g, "");
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(([, id]) => id);
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), []);
});
