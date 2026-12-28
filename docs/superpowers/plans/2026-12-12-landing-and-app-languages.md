# Landing page and app in more languages, plus search pages — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The app speaks French and Spanish; openradlr.com exists in English, German, French and Spanish with three new search pages, `hreflang`, structured data and `llms.txt`.

**Architecture:** App: two new flat dictionaries next to `en.js`/`de.js`, plus a one-time `?lang=` override at boot. Landing: Astro's built-in i18n (`prefixDefaultLocale: false`) with a hand-written route map (translated slugs), UI/home text in one JS dictionary per language, long-form pages as Markdown per language in a content collection, and a shared layout that emits canonical, `hreflang`, `og:locale` and JSON-LD.

**Tech Stack:** Plain ES modules + `node --test` (client); Astro 7, `@astrojs/sitemap` 3.7, `node --test` over plain `.js` modules and the built `dist/` (landing). Node 22 via Docker when the host has none (see `~/.claude/CLAUDE.md`).

**Spec:** `docs/superpowers/specs/2026-12-12-landing-and-app-languages-design.md`

## Global Constraints

- Locales: app `en`, `de`, `fr`, `es`; landing `en` (at `/`), `de` (`/de/`), `fr` (`/fr/`), `es` (`/es/`); `x-default` = English.
- Native names in the app selector: `English`, `Deutsch`, `Français`, `Español`.
- Translations read as written by a native speaker for riders (*home-trainer*, *rodillo*, *FTP*, *ERG* kept); route **names** stay English in every language, only descriptions are translated; proper names (Coach Lemon, OpenRadlr) unchanged.
- No automatic redirect by browser language on the landing page. No client-side i18n JS on the landing page; the language switcher is plain links.
- Nothing hard-codes openradlr.com: canonicals, `hreflang`, sitemap follow `PUBLIC_SITE_URL`; app links follow `PUBLIC_APP_URL`.
- Competitor facts are checked on each competitor's own site while writing (WebSearch/web-fetch) and the comparison page says "as of December 2026" (translated). "Tested" only for Wahoo KICKR Core, Van Rysel D500, Zwift Click v2.
- Every page: unique title ≤ 60 characters and description ≤ 155 characters per language.
- The changelog page stays English only; the 404 page stays one English page.
- No layout/visual redesign beyond the switcher, the footer links and links to the new pages. Page weight must not grow above the fold.
- Commits: Conventional Commits, imperative; one PR for the whole branch. Don't edit `CHANGELOG.md`. Never run Prettier (ESLint only for `client/`).
- A new build setting is wired into `docker-compose.yml`, `landing/README.md` and `docs/deploy.md` in the same commit.

## Review Focus

1. **Language switch on a page without a counterpart** (changelog, 404): the switcher leads to that language's home, never to a 404. → test in Task 4 (`pathFor` fallback).
2. **`?lang=` that is unsupported, empty or odd case** (`?lang=nl`, `?lang=`, `?lang=FR`): unsupported/empty are ignored (saved choice or browser language as before); case is normalised. A supported `?lang=` wins over a saved choice and is saved. → tests in Task 3.
3. **French and Spanish plurals at 0 and large numbers**: `Intl.PluralRules("fr").select(0)` is `"one"`, and both languages have `"many"` for 1 000 000. 0 must read correctly ("0 coureur") and `many` must fall back to `.other`. → test in Task 1/2.
4. **Longer French/Spanish strings overflowing** buttons, the start menu and the HUD on a phone width. → screenshot check in Task 9.
5. **Self-hosted build with another `PUBLIC_SITE_URL`**: every `hreflang`/canonical/JSON-LD URL uses that origin. → test in Task 4 (`alternates` takes the base URL) and the dist check in Task 8 runs on a build with a non-default site URL.

---

### Task 1: The app in French

**Files:**
- Create: `client/public/js/i18n/fr.js`
- Modify: `client/public/js/i18n/i18n.js` (import `fr`, `SUPPORTED_LOCALES = ["en", "de", "fr"]`, `dictionaries`)
- Modify: `client/public/js/i18n/selector.js` (`NATIVE_NAMES.fr = "Français"`)
- Modify: `client/test/i18nParity.test.js`, `client/test/i18nRoutes.test.js`, `client/test/i18n.test.js`, `client/test/i18nSelector.test.js`

**Interfaces:**
- Produces: `client/public/js/i18n/fr.js` default-exports a flat object with exactly the keys of `en.js`.
- Produces: `client/test/i18nParity.test.js` iterates a `LOCALES = { de, fr, … }` table, so Task 2 only adds `es` to it.

- [ ] **Step 1: Generalise the parity and routes tests to every non-English locale, then add French cases**

`i18nParity.test.js`: replace the German-only tests by a loop over `Object.entries({ de, fr })` with the same four checks per locale (`<code> has every en key`, `<code> has no key en lacks`, same `{params}`, plural groups have `.one`/`.other`). Add:

```js
test("French plurals read in French, 0 included, and many falls back to other", () => {
  setLocale("fr");
  assert.equal(tn("menu.riders", 0), "0 coureur");
  assert.equal(tn("menu.riders", 1), "1 coureur");
  assert.equal(tn("menu.riders", 2), "2 coureurs");
  assert.equal(tn("menu.riders", 1000000), "1000000 coureurs");
});
```

(Use whatever wording `fr.js` gives `menu.riders`; the assertions pin the forms: singular at 0 and 1, plural at 2 and at 1 000 000.)

`i18nRoutes.test.js`: every bundled route has a non-empty `route.<id>.description` in every locale of `SUPPORTED_LOCALES` except `en`, which keeps its exact-match check; `route.<id>.name` equals the English name in every locale.

`i18n.test.js`: the cases that use `"fr"` as an *unsupported* language (lines 14 and 25) switch to `"nl"`; add `detectLocale({ languages: ["fr-CA"] }) === "fr"`.

`i18nSelector.test.js`: the expected options include `{ code: "fr", label: "Français", selected: false }`.

- [ ] **Step 2: Run the tests and see them fail**

Run (from the worktree root): `docker run --rm -v "$PWD":/w -w /w/client node:22-alpine node --test test/i18n*.test.js`
Expected: FAIL (`Cannot find module …/fr.js` or missing `fr` cases).

- [ ] **Step 3: Write `fr.js` and register it**

Translate all of `en.js` key by key (keep key order and every `{param}`), in natural French for riders; route names stay English. Register in `i18n.js` and `selector.js`.

- [ ] **Step 4: Run the tests and see them pass**

Run: the command from Step 2. Expected: PASS. Then `docker run --rm -v "$PWD":/w -w /w/client node:22-alpine sh -c "npm ci --no-audit --no-fund >/dev/null && npm run lint"` → no errors.

- [ ] **Step 5: Commit**

`git add client/public/js/i18n client/test && git commit -m "feat(client): Ride in French"`

### Task 2: The app in Spanish

Same as Task 1 with `es.js`, `"Español"`, `SUPPORTED_LOCALES = ["en", "de", "fr", "es"]`, and `es` added to the parity table.

- [ ] **Step 1: Add the Spanish cases** to the tests from Task 1 (parity table, selector option `{ code: "es", label: "Español", selected: false }`, `detectLocale({ languages: ["es-MX"] }) === "es"`), plus:

```js
test("Spanish plurals read in Spanish, and many falls back to other", () => {
  setLocale("es");
  assert.equal(tn("menu.riders", 1), "1 ciclista");
  assert.equal(tn("menu.riders", 0), "0 ciclistas");
  assert.equal(tn("menu.riders", 1000000), "1000000 ciclistas");
});
```

- [ ] **Step 2: Run and see it fail** (command from Task 1 Step 2). Expected: FAIL.
- [ ] **Step 3: Write `es.js`** (neutral Spanish, *tú*, rider vocabulary) **and register it.**
- [ ] **Step 4: Run and see it pass**, lint clean.
- [ ] **Step 5: Commit** — `feat(client): Ride in Spanish`

### Task 3: A link can choose the app's language (`?lang=`)

**Files:**
- Modify: `client/public/js/i18n/i18n.js`
- Modify: `client/public/js/main.js:7990` (the boot call only; the calls at ~2108 and ~4477 stay as they are)
- Test: `client/test/i18n.test.js`

**Interfaces:**
- Produces: `initLocale({ storage, languages, query } = {}) -> string` where `query` is a `location.search` string. A supported `lang` in it (case-insensitive, base language: `fr-CA` → `fr`) is saved with `saveLocale` and wins; anything else is ignored.

- [ ] **Step 1: Write the failing tests** in `client/test/i18n.test.js`:

```js
test("?lang= picks a supported language and saves it as the rider's choice", () => {
  const storage = fakeStorage({ [LOCALE_KEY]: "de" });
  assert.equal(initLocale({ storage, languages: ["en"], query: "?lang=FR" }), "fr");
  assert.equal(storage.getItem(LOCALE_KEY), "fr");
});
test("an unsupported or empty ?lang= changes nothing", () => {
  for (const query of ["?lang=nl", "?lang=", "?other=1", ""]) {
    const storage = fakeStorage({ [LOCALE_KEY]: "de" });
    assert.equal(initLocale({ storage, languages: ["es"], query }), "de");
    assert.equal(storage.getItem(LOCALE_KEY), "de");
  }
});
```

(`fakeStorage` = the in-memory storage the file already uses, or a 3-line helper.)

- [ ] **Step 2: Run** `node --test test/i18n.test.js` (Docker as above). Expected: FAIL.
- [ ] **Step 3: Implement** in `initLocale` with `new URLSearchParams(query ?? "").get("lang")`; pass `query: location.search` at the boot call in `main.js`.
- [ ] **Step 4: Run** the client tests for i18n. Expected: PASS.
- [ ] **Step 5: Commit** — `feat(client): Open the app in the language a link asks for`

### Task 4: Landing i18n plumbing (English only, output unchanged apart from new tags)

**Files:**
- Create: `landing/src/i18n/locales.js` — `LOCALES` (start: `["en"]`), `DEFAULT_LOCALE = "en"`, `OG_LOCALE = { en: "en_US", de: "de_DE", fr: "fr_FR", es: "es_ES" }`, `NATIVE_NAMES` (as in the app).
- Create: `landing/src/i18n/routes.js` — the route map and helpers (below).
- Create: `landing/src/i18n/ui/en.js` — header/footer/switcher/CTA strings (`nav.github`, `nav.rideNow`, `nav.rideNowAria`, `skip`, `foot.openSource`, `foot.radler`, `foot.browser`, `foot.android`, `foot.changelog`, `foot.privacy`, `foot.imprint`, `foot.listedOn`, `lang.label`, …).
- Create: `landing/src/i18n/home/en.js` — every string now in `index.astro` (features, faq, hero, alts, captions, needs, host, last call, title, description), as one object.
- Create: `landing/src/components/Home.astro` — today's `index.astro` body, taking `lang` and reading the two dictionaries.
- Create: `landing/src/components/LanguageSwitcher.astro` — `<nav aria-label={ui["lang.label"]}>` with one `<a hreflang lang href>` per locale, current marked `aria-current="page"`.
- Create: `landing/src/pages/[lang]/index.astro` — `getStaticPaths` over `LOCALES` minus `en`, renders `<Home lang>` (no paths yet).
- Modify: `landing/src/pages/index.astro` → `<Home lang="en" />`.
- Modify: `landing/src/layouts/Base.astro` — props `lang`, `page` (route-map id), `jsonLd?` (array, used in Task 8); `<html lang>`, canonical = `pathFor(page, lang)`, one `<link rel="alternate" hreflang>` per locale with that page plus `x-default`, `og:locale` + `og:locale:alternate`, translated chrome, the switcher in header and footer.
- Modify: `landing/src/site.ts` — `appLink(lang) -> string` (`appUrl` plus `?lang=<lang>` for non-English).
- Modify: `landing/astro.config.mjs` — `i18n: { defaultLocale: "en", locales: LOCALES, routing: { prefixDefaultLocale: false } }`; sitemap `i18n: { defaultLocale: "en", locales: { en: "en", de: "de", fr: "fr", es: "es" } }` (Astro's sitemap maps by path prefix; for translated slugs use its `serialize` hook to set `links` from `alternates()` instead).
- Modify: `landing/package.json` — `"test": "node --test test/"`.
- Create: `landing/test/routes.test.js`, `landing/test/dictionaries.test.js`.
- Modify: `Makefile` (`test-landing` in `test`: `npm ci`, `npm run build`, `npm test` in `landing/`, Docker `node:22` fallback like `NPM`), `.github/workflows/ci.yml` (job `landing`: node 22, same three steps).

**Interfaces:**
- Produces in `routes.js`:
  - `ROUTES: Record<PageId, Partial<Record<Locale, string>>>` with `home`, `changelog` (en only), `alternative`, `trainers`, `browser` (slugs from the spec; the last three are added in Task 6, so they can be filled in now but only rendered there).
  - `pathFor(page: PageId, lang: Locale) -> string` — the page's path in `lang`, or that language's home when the page has none there.
  - `alternates(page: PageId, base: string) -> Array<{ hreflang: string, href: string }>` — one entry per locale in `LOCALES` that has the page, plus `x-default` = the English URL; absolute URLs from `base`.
- Produces: `landing/src/i18n/ui/<lang>.js` and `home/<lang>.js` default-export flat objects; later languages must have exactly the English keys.

- [ ] **Step 1: Write the failing tests**

`routes.test.js`:
- `pathFor("home", "de") === "/de/"`, `pathFor("changelog", "fr") === "/fr/"` (fallback, Review Focus 1), `pathFor("changelog", "en") === "/changelog/"`.
- `alternates("home", "https://rides.example.org")` hrefs all start with `https://rides.example.org/` and include `x-default` = `https://rides.example.org/` (Review Focus 5).
- `alternates("changelog", base)` has only `en` and `x-default`.
- Every path in `ROUTES` is unique, starts and ends with `/`, and non-English paths start with `/<lang>/`.

`dictionaries.test.js`: for `ui` and `home`, every locale in `LOCALES` has exactly the English keys and the same `{param}` names.

- [ ] **Step 2: Run** `docker run --rm -v "$PWD":/w -w /w/landing node:22-alpine node --test test/` → FAIL.
- [ ] **Step 3: Implement** the files above. `index.astro` text moves verbatim into `home/en.js`.
- [ ] **Step 4: Run tests and build.** `docker run --rm -v "$PWD":/w -w /w/landing node:22-alpine sh -c "npm ci --no-audit --no-fund && npm run build && npm test"` → PASS. Diff the old and new `dist/index.html` text content (`sed 's/<[^>]*>//g'`): identical apart from the switcher.
- [ ] **Step 5: Commit** — `refactor(landing): Move the page text into per-language dictionaries`

### Task 5: The home page in German, French and Spanish

**Files:**
- Create: `landing/src/i18n/ui/{de,fr,es}.js`, `landing/src/i18n/home/{de,fr,es}.js`
- Modify: `landing/src/i18n/locales.js` (`LOCALES` → all four, one language per commit)

- [ ] **Step 1: Per language, run `npm test`** after adding the code to `LOCALES` without the dictionaries → FAIL (missing dictionary/keys).
- [ ] **Step 2: Write the two dictionaries** for that language: title/description tuned to the language's search phrase (e.g. *kostenlose Indoor-Cycling-App*, *application home-trainer gratuite*, *app de rodillo gratis*), image alts translated.
- [ ] **Step 3: Run tests and build** → PASS; `dist/de/index.html` (etc.) exists with `<html lang="de">`.
- [ ] **Step 4: Commit per language** — `feat(landing): Show the page in German` / `… in French` / `… in Spanish`

### Task 6: The three search pages in English, and Smart Trainer Apps

**Files:**
- Modify: `landing/src/content.config.ts` — collection `pages` with `glob({ base: "./src/content/pages", pattern: "**/*.md" })`, schema `{ page: "alternative" | "trainers" | "browser", lang, title, description, faq?: {q, a}[] }`.
- Create: `landing/src/content/pages/en/{alternative,trainers,browser}.md`
- Create: `landing/src/pages/[...slug].astro` — `getStaticPaths` from the `pages` collection: `params.slug` = `pathFor(page, lang)` without slashes; renders in `Base` with `page`/`lang`, `.prose` article, then the shared call to action.
- Create: `landing/src/components/RideCta.astro` — the "The road is open." block from `Home.astro`, taking `lang` (Home uses it too).
- Modify: `landing/src/components/Home.astro` / `home/en.js` — link the three pages (trainers from "What you need", browser from the Android/browser FAQ, alternative from "Is it really free?") and add them to the footer via `ui`.
- Modify: `landing/src/site.ts` — `smartTrainerAppsUrl: env.PUBLIC_SMARTTRAINERAPPS_URL ?? "https://smarttrainerapps.com/apps/openradlr/"` (empty string = no link); `Base.astro` footer: "Listed on Smart Trainer Apps".
- Modify: `docker-compose.yml` (build arg `PUBLIC_SMARTTRAINERAPPS_URL: ${OPENRADLR_LANDING_SMARTTRAINERAPPS_URL-https://smarttrainerapps.com/apps/openradlr/}`), `landing/README.md` settings table, `docs/deploy.md`, `.env.example`.
- Test: `landing/test/routes.test.js` (each `pages` entry's `page`/`lang` has a `ROUTES` path).

Content (English, each ≥ 600 words of real content, written for its search phrase):
- **alternative** (`/free-zwift-alternative/`, "Free Zwift alternative"): a table OpenRadlr / Zwift / MyWhoosh / Rouvy / Kinomap with rows price, platforms, runs in a browser, open source / self-host, account required, group rides & races, ERG workouts & .zwo import, Strava upload; facts researched now and dated; what OpenRadlr lacks too (no iOS app, no ANT+, smaller crowd); link to Smart Trainer Apps "for about 150 apps side by side"; FAQ (3–4).
- **trainers** (`/trainers/`): how to tell if a trainer works (FTMS or Cycling Power over Bluetooth); browser/app needs (Chrome/Edge, Android app, Bluefy); a brand table Wahoo, Tacx/Garmin, Elite, Saris, Wattbike, JetBlack, Van Rysel, others — FTMS support per the brand's own docs (link), *tested* only per Global Constraints, a connection tip per brand; controllers, heart rate, power meter on a classic trainer; troubleshooting from `docs/devices.md` ("connected but 0 W"). FAQ.
- **browser** (`/browser/`): ride without installing; which browsers and why (Web Bluetooth); what the Android app adds; iPhone/iPad; trying it without a trainer (simulated trainer); FAQ.

- [ ] **Step 1: Add the failing routes test** (each collection entry resolves to a route) → FAIL (no collection).
- [ ] **Step 2: Research** competitor facts and brand FTMS docs (WebSearch / web-fetch); keep source URLs in an HTML comment at the end of each Markdown file.
- [ ] **Step 3: Implement** the collection, the route, `RideCta`, links, the Smart Trainer Apps setting and the three English pages.
- [ ] **Step 4: Build and test** → PASS; `dist/free-zwift-alternative/index.html`, `dist/trainers/index.html`, `dist/browser/index.html` exist; with `PUBLIC_SMARTTRAINERAPPS_URL=` the footer has no Smart Trainer Apps link.
- [ ] **Step 5: Commit** — `feat(landing): Add pages for a free Zwift alternative, compatible trainers and riding in the browser`

### Task 7: The search pages in German, French and Spanish

**Files:** `landing/src/content/pages/{de,fr,es}/{alternative,trainers,browser}.md`

- [ ] **Step 1: Extend `routes.test.js`**: every `page` has an entry in every locale of `LOCALES` → FAIL.
- [ ] **Step 2: Write the nine pages**, adapted rather than translated literally (local search phrases, local currency where competitors publish it, `€`).
- [ ] **Step 3: Build and test** → PASS; each page lists four `hreflang` alternates plus `x-default`.
- [ ] **Step 4: Commit per language** — `feat(landing): Add the new pages in German` etc.

### Task 8: Structured data, `llms.txt` and the built-site check

**Files:**
- Create: `landing/src/lib/jsonld.js` —
  - `softwareApplication({ lang, site, description }) -> object` (`@type: "SoftwareApplication"`, `applicationCategory: "SportsApplication"`, `operatingSystem: "Web, Android"`, `offers: { "@type": "Offer", price: "0", priceCurrency: "EUR" }`, `inLanguage`, `url`, `license` AGPL URL, `downloadUrl` Google Play),
  - `faqPage(items: {q, a}[], lang) -> object`,
  - `webPage({ name, description, url, lang, breadcrumbs: {name, url}[] }) -> object[]` (WebPage + BreadcrumbList).
- Modify: `Base.astro` — one `<script type="application/ld+json" set:html={JSON.stringify(item)}>` per `jsonLd` item; `Home.astro` passes SoftwareApplication + FAQPage, `[...slug].astro` passes WebPage/BreadcrumbList (+ FAQPage when the page has `faq`).
- Create: `landing/src/pages/llms.txt.ts` — plain text: one paragraph on OpenRadlr (from `site.description`), then a list per language of its pages (absolute URLs) and links to the app, GitHub and Google Play.
- Create: `landing/test/jsonld.test.js` — builders return the pinned fields (`offers.price === "0"`, FAQ `mainEntity` length = items, `inLanguage === lang`).
- Create: `landing/test/dist.test.js` — reads every `dist/**/index.html` (fails if `dist/` is missing) and asserts: `<html lang>` matches the path's locale; exactly one canonical, equal to its own URL; `hreflang` links for every locale that has the page plus `x-default`, and each target exists in `dist/`; every `ld+json` block parses; the home pages contain a `SoftwareApplication`; titles ≤ 60 and descriptions ≤ 155 characters and unique across `dist/`; `dist/llms.txt` exists and lists every non-404 page.
- Modify: the `test-landing` Make target and CI job build with `PUBLIC_SITE_URL=https://rides.example.org` so `dist.test.js` checks the self-hosted case (Review Focus 5).

- [ ] **Step 1: Write `jsonld.test.js` and `dist.test.js`** → FAIL.
- [ ] **Step 2: Implement** builders, wiring and `llms.txt`.
- [ ] **Step 3: Build with the example site URL and test** → PASS.
- [ ] **Step 4: Commit** — `feat(landing): Describe the app and pages to search engines and AI crawlers`

### Task 9: Check in a browser, and finish

- [ ] **Step 1:** `make check` in the worktree (lint + client + server + landing) → all green.
- [ ] **Step 2: Landing screenshots** (served `dist/` via `npx astro preview` in Docker on the host network, Playwright image per `AGENTS.md`), at 390×844 and 1440×900: `/`, `/fr/`, `/es/free-zwift-alternative/` → no overflow, the switcher fits the header on a phone, tables scroll horizontally on a phone instead of breaking the page. Save under `~/.cache/openradlr/screenshots/`.
- [ ] **Step 3: App screenshots** with `make dev` and `?lang=fr` / `?lang=es` at 390×844: start menu, profile menu, ride menu (simulated trainer) → no clipped or overflowing labels (Review Focus 4); shorten strings where they overflow, commit as `fix(client): …` only if needed.
- [ ] **Step 4:** Update `landing/README.md` (languages, how to add a language and a page, the route map) and `AGENTS.md` key layout line for `js/i18n/` (now four languages) → commit `docs: Explain how to add a language to the landing page and the app`.
- [ ] **Step 5:** Push the branch and open the PR (assign RalfLeonFasler; title `feat: Ride and read OpenRadlr in French and Spanish, with pages for search` or similar; description says why: reach riders searching in their language; landing screenshots on the `pr-screenshots` branch).
