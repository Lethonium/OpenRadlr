import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { LOCALES, DEFAULT_LOCALE } from "../src/i18n/locales.js";

// Run after `npm run build`; PUBLIC_SITE_URL=https://rides.example.org checks the self-hosted case.
const dist = new URL("../dist", import.meta.url).pathname;

test("dist/ exists (run `npm run build` first)", () => {
  assert.ok(existsSync(dist), "dist/ is missing");
});

function walk(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

const pages = existsSync(dist)
  ? walk(dist)
      .filter((f) => f.endsWith(`${sep}index.html`))
      .map((file) => {
        const path = "/" + relative(dist, file).split(sep).slice(0, -1).join("/");
        const url = path === "/" ? "/" : path + "/";
        return { file, url, html: readFileSync(file, "utf8") };
      })
  : [];

const attr = (tag, name) => tag.match(new RegExp(`${name}="([^"]*)"`))?.[1];
const links = (html, rel) => [...html.matchAll(/<link\b[^>]*>/g)].map((m) => m[0]).filter((t) => attr(t, "rel") === rel);
const unescape = (s) => s.replaceAll("&#39;", "'").replaceAll("&quot;", '"').replaceAll("&amp;", "&").replaceAll("&lt;", "<").replaceAll("&gt;", ">");
const localeOf = (url) => LOCALES.find((l) => l !== DEFAULT_LOCALE && url.startsWith(`/${l}/`)) ?? DEFAULT_LOCALE;
const home = pages.find((p) => p.url === "/");
const origin = home ? new URL(attr(links(home.html, "canonical")[0], "href")).origin : "";

test("the build contains the home pages of every language and some content pages", () => {
  assert.ok(pages.length >= LOCALES.length + 1);
  for (const l of LOCALES) assert.ok(pages.some((p) => p.url === (l === "en" ? "/" : `/${l}/`)), l);
});

for (const p of pages) {
  test(`${p.url}: language, canonical, hreflang`, () => {
    const lang = localeOf(p.url);
    assert.equal(p.html.match(/<html lang="([^"]*)"/)?.[1], lang);

    const canonicals = links(p.html, "canonical");
    assert.equal(canonicals.length, 1, "exactly one canonical");
    assert.equal(attr(canonicals[0], "href"), origin + p.url);

    const alts = links(p.html, "alternate").filter((t) => attr(t, "hreflang"));
    if (alts.length === 0) return; // a page published in one language only
    const langs = alts.map((t) => attr(t, "hreflang"));
    assert.equal(new Set(langs).size, langs.length, "no duplicate hreflang");
    assert.ok(langs.includes("x-default"));
    assert.ok(langs.includes(lang), "lists its own language");
    for (const t of alts) {
      const href = attr(t, "href");
      assert.ok(href.startsWith(origin + "/"), href);
      assert.ok(existsSync(join(dist, href.slice(origin.length), "index.html")), `${href} exists in dist`);
    }
    assert.equal(attr(alts.find((t) => attr(t, "hreflang") === "x-default"), "href"), attr(alts.find((t) => attr(t, "hreflang") === DEFAULT_LOCALE), "href"));
  });

  test(`${p.url}: structured data parses`, () => {
    const blocks = [...p.html.matchAll(/<script[^>]*type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)];
    const data = blocks.map((m) => JSON.parse(m[1]));
    const types = data.map((d) => d["@type"]);
    if (localeOf(p.url) !== DEFAULT_LOCALE && p.url === `/${localeOf(p.url)}/`) assert.ok(types.includes("SoftwareApplication"));
    if (p.url === "/") assert.ok(types.includes("SoftwareApplication"));
    if (p.url !== "/" && !p.url.match(/^\/[a-z]{2}\/$/) && p.url !== "/changelog/") {
      assert.ok(types.includes("WebPage") && types.includes("BreadcrumbList"), "content page has WebPage and breadcrumbs");
    }
  });
}

test("titles are at most 60 and descriptions at most 155 characters, unique across the site", () => {
  const titles = new Map();
  const descriptions = new Map();
  for (const p of pages) {
    const title = unescape(p.html.match(/<title>([\s\S]*?)<\/title>/)[1]);
    const description = unescape(p.html.match(/<meta name="description" content="([^"]*)"/)[1]);
    assert.ok(title.length <= 60, `${p.url} title is ${title.length}: ${title}`);
    assert.ok(description.length <= 155, `${p.url} description is ${description.length}`);
    assert.ok(!titles.has(title), `${p.url} repeats the title of ${titles.get(title)}`);
    assert.ok(!descriptions.has(description), `${p.url} repeats the description of ${descriptions.get(description)}`);
    titles.set(title, p.url);
    descriptions.set(description, p.url);
  }
});

test("sitemap and llms.txt use the site origin and list every page", () => {
  const llms = readFileSync(join(dist, "llms.txt"), "utf8");
  const sitemap = walk(dist)
    .filter((f) => /sitemap-\d+\.xml$/.test(f))
    .map((f) => readFileSync(f, "utf8"))
    .join("\n");
  for (const p of pages) {
    assert.ok(llms.includes(origin + p.url), `llms.txt lists ${p.url}`);
    assert.ok(sitemap.includes(`<loc>${origin + p.url}</loc>`), `sitemap lists ${p.url}`);
  }
  assert.ok(!llms.includes("404"), "llms.txt leaves the 404 page out");
  assert.ok(existsSync(join(dist, "404.html")));
});
