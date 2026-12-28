import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import de from "../public/js/i18n/de.js";
import {
  detectLocale, getLocale, setLocale, t, tn, initLocale, saveLocale, LOCALE_KEY, withoutLang,
} from "../public/js/i18n/i18n.js";

afterEach(() => setLocale("en"));

test("detectLocale: saved choice wins over browser languages", () => {
  assert.equal(detectLocale({ saved: "de", languages: ["en"] }), "de");
});
test("detectLocale: first supported base language is used", () => {
  assert.equal(detectLocale({ languages: ["nl", "de-AT"] }), "de");
  assert.equal(detectLocale({ languages: ["DE"] }), "de");
  assert.equal(detectLocale({ languages: ["de-DE-u-co-phonebk"] }), "de");
  assert.equal(detectLocale({ languages: ["fr-CA"] }), "fr");
  assert.equal(detectLocale({ languages: ["es-MX"] }), "es");
});
test("detectLocale: falls back to en", () => {
  assert.equal(detectLocale({ languages: ["zh-Hans"] }), "en");
  assert.equal(detectLocale({ languages: [] }), "en");
  assert.equal(detectLocale({}), "en");
  assert.equal(detectLocale(), "en");
});
test("detectLocale: unsupported saved value is ignored", () => {
  assert.equal(detectLocale({ saved: "nl", languages: ["de"] }), "de");
});

test("t interpolates params", () => {
  assert.equal(t("panels.joined", { who: "Ann" }), "Ann joined");
});
test("t falls back to en when de lacks the key", () => {
  const saved = de["menu.privacy"];
  delete de["menu.privacy"];
  try {
    setLocale("de");
    assert.equal(t("menu.privacy"), "Privacy");
  } finally {
    de["menu.privacy"] = saved;
  }
});
test("t returns the key when unknown", () => {
  assert.equal(t("no.such.key"), "no.such.key");
});
test("t inserts param values literally", () => {
  assert.equal(t("panels.joined", { who: "<b>$&{x}" }), "<b>$&{x} joined");
});
test("t leaves a missing param placeholder", () => {
  assert.equal(t("panels.joined"), "{who} joined");
});

test("tn en plural forms", () => {
  assert.equal(tn("menu.riders", 0), "0 riders");
  assert.equal(tn("menu.riders", 1), "1 rider");
  assert.equal(tn("menu.riders", 2), "2 riders");
});
test("tn de plural forms", () => {
  setLocale("de");
  assert.equal(tn("menu.riders", 1), "1 Fahrer");
  assert.equal(tn("menu.riders", 2), "2 Fahrer");
});

test("initLocale survives a throwing storage", () => {
  const storage = { getItem() { throw new Error("denied"); } };
  assert.equal(initLocale({ storage, languages: ["de"] }), "de");
  assert.equal(getLocale(), "de");
});
test("initLocale reads the saved choice", () => {
  const storage = { getItem: (k) => (k === LOCALE_KEY ? "de" : null) };
  assert.equal(initLocale({ storage, languages: ["en"] }), "de");
});
test("saveLocale never throws", () => {
  const storage = { setItem() { throw new Error("full"); } };
  assert.doesNotThrow(() => saveLocale("de", storage));
});
test("setLocale with unsupported code returns en", () => {
  assert.equal(setLocale("xx"), "en");
});

test("a saved choice round-trips through storage", () => {
  const data = {};
  const storage = { setItem: (k, v) => { data[k] = v; }, getItem: (k) => data[k] ?? null };
  saveLocale("de", storage);
  assert.equal(initLocale({ storage, languages: ["en"] }), "de");
});
test("junk in storage falls back to the detected locale", () => {
  const storage = { getItem: () => "" };
  assert.equal(initLocale({ storage, languages: ["de"] }), "de");
});

function fakeStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => { data[k] = String(v); },
  };
}

test("?lang= picks a supported language and saves it as the rider's choice", () => {
  const storage = fakeStorage({ [LOCALE_KEY]: "de" });
  assert.equal(initLocale({ storage, languages: ["en"], query: "?lang=FR" }), "fr");
  assert.equal(storage.getItem(LOCALE_KEY), "fr");
});
test("?lang= uses the base language of a regional tag", () => {
  const storage = fakeStorage();
  assert.equal(initLocale({ storage, languages: ["en"], query: "?lang=fr-CA" }), "fr");
});
test("an unsupported or empty ?lang= changes nothing", () => {
  for (const query of ["?lang=nl", "?lang=", "?other=1", ""]) {
    const storage = fakeStorage({ [LOCALE_KEY]: "de" });
    assert.equal(initLocale({ storage, languages: ["es"], query }), "de");
    assert.equal(storage.getItem(LOCALE_KEY), "de");
  }
});

test("withoutLang drops only lang, keeping the other parameters and the hash", () => {
  assert.equal(withoutLang("https://app.example/?lang=fr&stats=1#ride"), "https://app.example/?stats=1#ride");
  assert.equal(withoutLang("https://app.example/?lang=es"), "https://app.example/");
});
test("withoutLang returns null when there is nothing to drop", () => {
  assert.equal(withoutLang("https://app.example/?stats=1"), null);
});
test("a language chosen after a ?lang= link survives a reload", () => {
  const storage = fakeStorage();
  const href = "https://app.example/?lang=fr";
  assert.equal(initLocale({ storage, languages: ["en"], query: new URL(href).search }), "fr");
  const reloaded = withoutLang(href);
  saveLocale("es", storage);
  assert.equal(initLocale({ storage, languages: ["en"], query: new URL(reloaded).search }), "es");
});
