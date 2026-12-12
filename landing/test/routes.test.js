import { test } from "node:test";
import assert from "node:assert/strict";
import { ROUTES, pathFor, alternates } from "../src/i18n/routes.js";
import { LOCALES } from "../src/i18n/locales.js";

// Fixture with more languages than are published yet.
const routes = {
  home: { en: "/", de: "/de/", fr: "/fr/" },
  changelog: { en: "/changelog/" },
  guide: { en: "/guide/", de: "/de/anleitung/" },
};
const locales = ["en", "de", "fr"];

test("pathFor gives the page's path in that language", () => {
  assert.equal(pathFor("home", "de", routes), "/de/");
  assert.equal(pathFor("changelog", "en", routes), "/changelog/");
  assert.equal(pathFor("guide", "de", routes), "/de/anleitung/");
});

test("pathFor falls back to the language's home when the page has no translation", () => {
  assert.equal(pathFor("changelog", "fr", routes), "/fr/");
});

test("alternates lists each language with the page plus x-default, as absolute URLs", () => {
  const base = "https://rides.example.org";
  const alts = alternates("home", base, routes, locales);
  assert.deepEqual(alts, [
    { hreflang: "en", href: "https://rides.example.org/" },
    { hreflang: "de", href: "https://rides.example.org/de/" },
    { hreflang: "fr", href: "https://rides.example.org/fr/" },
    { hreflang: "x-default", href: "https://rides.example.org/" },
  ]);
});

test("alternates skips languages without the page", () => {
  const alts = alternates("changelog", "https://rides.example.org", routes, locales);
  assert.deepEqual(alts.map((a) => a.hreflang), ["en", "x-default"]);
});

test("alternates tolerates a trailing slash on the base", () => {
  const alts = alternates("home", "https://rides.example.org/", routes, ["en"]);
  assert.equal(alts[0].href, "https://rides.example.org/");
});

test("the real routes: unique, slash-delimited, prefixed by language, one per published locale", () => {
  const seen = new Set();
  for (const [page, langs] of Object.entries(ROUTES)) {
    assert.ok(langs.en, `${page} exists in English`);
    for (const [lang, path] of Object.entries(langs)) {
      assert.ok(LOCALES.includes(lang), `${page}: ${lang} is a published locale`);
      assert.ok(path.startsWith("/") && path.endsWith("/"), path);
      if (lang !== "en") assert.ok(path.startsWith(`/${lang}/`), path);
      assert.ok(!seen.has(path), `duplicate path ${path}`);
      seen.add(path);
    }
  }
});

test("every published locale has a home path", () => {
  for (const lang of LOCALES) assert.ok(ROUTES.home[lang], `ROUTES.home.${lang}`);
});
