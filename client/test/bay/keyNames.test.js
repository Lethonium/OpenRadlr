import assert from "node:assert/strict";
import { test } from "node:test";

import { keyNames } from "../../public/js/bay/keyNames.js";

const layout = (keys) => ({ getLayoutMap: async () => new Map(Object.entries(keys)) });

test("the hints name the keys as they are printed on this keyboard", async () => {
  const name = await keyNames({ keyboard: layout({ KeyW: "z", KeyA: "q", KeyS: "s" }), languages: ["en"] });
  assert.deepEqual(["W", "A", "S"].map(name), ["Z", "Q", "S"]);
});

test("a browser that does not tell the layout: French has the French one, the others the usual", async () => {
  const french = await keyNames({ languages: ["fr-FR", "en"] });
  assert.deepEqual(["W", "A", "S", "D", "V"].map(french), ["Z", "Q", "S", "D", "V"]);
  for (const language of ["fr-CA", "fr-CH", "de", "en"]) assert.equal((await keyNames({ languages: [language] }))("W"), "W", language);
});

test("names of longer keys stay as they are, and a refused question is no failure", async () => {
  const name = await keyNames({ keyboard: { getLayoutMap: async () => { throw new Error("not allowed"); } }, languages: ["en"] });
  assert.equal(name("shift"), "shift");
  assert.equal(name("W"), "W");
});
