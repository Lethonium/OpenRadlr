import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { LOCALES } from "../src/i18n/locales.js";
import { ROUTES } from "../src/i18n/routes.js";

function html(page, lang) {
  const file = new URL(`../dist${ROUTES[page][lang]}index.html`, import.meta.url);
  return readFileSync(file, "utf8");
}

test("changelog documentation links point to the repository and keep their fragments", () => {
  const page = html("changelog", "en");
  assert.doesNotMatch(page, /href="(?:\.\/)?docs\//);
  assert.match(page, /href="https:\/\/github\.com\/Lethonium\/OpenRadlr\/blob\/main\/docs\/app\.md#back-button"/);
});

for (const lang of LOCALES) {
  test(`${lang} app metadata points to its localized canonical page`, () => {
    const home = html("home", lang);
    const blocks = [...home.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)];
    const app = blocks.map((m) => JSON.parse(m[1])).find((data) => data["@type"] === "SoftwareApplication");
    assert.equal(app.url, home.match(/<link rel="canonical" href="([^"]+)"/)[1]);
  });

  test(`${lang} comparison shows ROUVY's free allowance in the table`, () => {
    const table = html("alternative", lang).match(/<table[\s\S]*?<\/table>/)[0];
    assert.match(table, /20\s*km/);
  });

  test(`${lang} trainer links use the current Saris product page`, () => {
    const trainers = html("trainers", lang);
    assert.match(trainers, /href="https:\/\/saris\.com\/products\/h3-plus"/);
    assert.doesNotMatch(trainers, /h3-direct-drive-smart-trainer/);
  });

  test(`${lang} comparison has visible sources for all four competitors`, () => {
    const page = html("alternative", lang);
    const sources = page.match(/<h2[^>]*id="(?:sources|quellen|fuentes)"[\s\S]*?<\/ul>/)?.[0] ?? "";
    assert.doesNotMatch(sources, /<!--/);
    const hosts = [...sources.matchAll(/href="([^"]+)"/g)].map((m) => new URL(m[1]).hostname);
    for (const host of ["support.zwift.com", "www.mywhoosh.com", "support.rouvy.com", "support.kinomap.com"]) {
      assert.ok(hosts.includes(host), host);
    }
  });
}
