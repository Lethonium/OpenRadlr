// Every non-English dictionary must mirror en.js: same keys, same {params}, complete plural groups.
import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import en from "../public/js/i18n/en.js";
import de from "../public/js/i18n/de.js";
import fr from "../public/js/i18n/fr.js";
import es from "../public/js/i18n/es.js";
import { setLocale, tn } from "../public/js/i18n/i18n.js";
import { serverStatus } from "../public/js/view/startMenu.js";

afterEach(() => setLocale("en"));

const LOCALES = { de, fr, es };

const params = (text) => [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();

for (const [code, dictionary] of Object.entries(LOCALES)) {
  test(`${code} has every en key`, () => {
    assert.deepEqual(Object.keys(en).filter((key) => !(key in dictionary)), []);
  });

  test(`${code} has no key en lacks`, () => {
    assert.deepEqual(Object.keys(dictionary).filter((key) => !(key in en)), []);
  });

  test(`every ${code} key uses the same {params} as en`, () => {
    const mismatched = Object.keys(en).filter((key) => key in dictionary && params(en[key]).join() !== params(dictionary[key]).join());
    assert.deepEqual(mismatched, []);
  });

  test(`${code} plural groups define .one and .other`, () => {
    const groups = new Set(Object.keys(dictionary).filter((key) => /\.(one|other)$/.test(key)).map((key) => key.replace(/\.(one|other)$/, "")));
    const incomplete = [...groups].filter((group) => !(`${group}.one` in dictionary && `${group}.other` in dictionary));
    assert.deepEqual(incomplete, []);
  });
}

test("German plurals and the server status read in German", () => {
  setLocale("de");
  assert.equal(tn("menu.riders", 1), "1 Fahrer");
  assert.equal(tn("menu.riders", 2), "2 Fahrer");
  assert.equal(serverStatus({ players: 3, max_players: 50 }).text, "3 Fahrer online · Platz für 47 weitere");
  assert.equal(serverStatus(null).text, "Server nicht erreichbar");
});

test("French plurals read in French, 0 included, and many falls back to other", () => {
  setLocale("fr");
  assert.equal(tn("menu.riders", 0), "0 coureur");
  assert.equal(tn("menu.riders", 1), "1 coureur");
  assert.equal(tn("menu.riders", 2), "2 coureurs");
  assert.equal(tn("menu.riders", 1000000), "1000000 coureurs");
});

test("Spanish plurals read in Spanish, and many falls back to other", () => {
  setLocale("es");
  assert.equal(tn("menu.riders", 1), "1 ciclista");
  assert.equal(tn("menu.riders", 0), "0 ciclistas");
  assert.equal(tn("menu.riders", 1000000), "1000000 ciclistas");
});
