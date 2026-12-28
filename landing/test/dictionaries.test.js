import { test } from "node:test";
import assert from "node:assert/strict";
import { LOCALES } from "../src/i18n/locales.js";

const params = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

for (const kind of ["ui", "home"]) {
  const dicts = {};
  for (const lang of LOCALES) dicts[lang] = (await import(`../src/i18n/${kind}/${lang}.js`)).default;

  for (const lang of LOCALES) {
    test(`${kind}/${lang} has exactly the English keys and {params}`, () => {
      assert.deepEqual(Object.keys(dicts[lang]).sort(), Object.keys(dicts.en).sort());
      for (const key of Object.keys(dicts.en)) {
        assert.equal(typeof dicts[lang][key], "string", key);
        assert.ok(dicts[lang][key].trim(), `${key} is not empty`);
        assert.deepEqual(params(dicts[lang][key]), params(dicts.en[key]), key);
      }
    });
  }
}

for (const lang of LOCALES) {
  test(`home/${lang} title and description fit a search result`, async () => {
    const t = (await import(`../src/i18n/home/${lang}.js`)).default;
    assert.ok(t.title.length <= 60, `title is ${t.title.length} characters`);
    assert.ok(t.description.length <= 155, `description is ${t.description.length} characters`);
  });
}
