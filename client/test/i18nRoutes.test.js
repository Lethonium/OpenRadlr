// Every bundled route has a description in each language, so a new route can't ship half-translated.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import en from "../public/js/i18n/en.js";
import de from "../public/js/i18n/de.js";
import fr from "../public/js/i18n/fr.js";
import es from "../public/js/i18n/es.js";
import { SUPPORTED_LOCALES } from "../public/js/i18n/i18n.js";

const OTHERS = { de, fr, es };

const ROUTES_DIR = new URL("../../routes/", import.meta.url);
const routes = readdirSync(ROUTES_DIR)
  .filter((f) => f.endsWith(".json"))
  .map((f) => JSON.parse(readFileSync(new URL(f, ROUTES_DIR), "utf8")));

test("each bundled route has an English description matching its file", () => {
  assert.ok(routes.length > 0);
  for (const { id, description } of routes) {
    assert.equal(en[`route.${id}.description`], description, `en route.${id}.description`);
  }
});

test("every supported language is covered by this test", () => {
  assert.deepEqual(Object.keys(OTHERS), SUPPORTED_LOCALES.filter((code) => code !== "en"));
});

test("each bundled route has a description in every other language and keeps its English name", () => {
  assert.ok(routes.some(({ id }) => en[`route.${id}.name`] !== undefined), "some route has an English name key");
  for (const [code, dictionary] of Object.entries(OTHERS)) {
    for (const { id } of routes) {
      assert.ok(dictionary[`route.${id}.description`], `${code} route.${id}.description`);
      if (en[`route.${id}.name`] === undefined) continue;
      assert.equal(dictionary[`route.${id}.name`], en[`route.${id}.name`], `${code} route.${id}.name`);
    }
  }
});
