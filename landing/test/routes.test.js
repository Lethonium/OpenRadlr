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

// Every Markdown page in the `pages` content collection has a route in its language.
import { readdirSync, readFileSync } from "node:fs";

test("every content page has a ROUTES path for its page and language", () => {
  const dir = new URL("../src/content/pages/", import.meta.url);
  const files = readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(".md"));
  assert.ok(files.length >= 3, "the pages collection has entries");
  for (const file of files) {
    const front = readFileSync(new URL(file, dir), "utf8").split(/^---$/m)[1];
    const page = front.match(/^page:\s*(\S+)/m)?.[1];
    const lang = front.match(/^lang:\s*(\S+)/m)?.[1];
    assert.ok(ROUTES[page]?.[lang], `${file}: ROUTES.${page}.${lang}`);
    assert.ok(file.startsWith(`${lang}/`), `${file} lives in its language folder`);
  }
});

test("the three search pages are published in English", () => {
  assert.equal(ROUTES.alternative.en, "/free-zwift-alternative/");
  assert.equal(ROUTES.trainers.en, "/trainers/");
  assert.equal(ROUTES.browser.en, "/browser/");
});

test("content pages have a title and description that fit a search result", () => {
  const dir = new URL("../src/content/pages/", import.meta.url);
  for (const file of readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(".md"))) {
    const front = readFileSync(new URL(file, dir), "utf8").split(/^---$/m)[1];
    const title = front.match(/^title:\s*(.+)$/m)[1];
    const description = front.match(/^description:\s*(.+)$/m)[1];
    // The layout appends " – OpenRadlr" (in English; other suffixes are no longer).
    assert.ok(title.length + 12 <= 60, `${file}: title is ${title.length + 12} characters`);
    assert.ok(description.length <= 155, `${file}: description is ${description.length} characters`);
  }
});

test("every search page is published in every locale", () => {
  for (const page of ["alternative", "trainers", "browser"]) {
    for (const lang of LOCALES) assert.ok(ROUTES[page][lang], `ROUTES.${page}.${lang}`);
  }
});
