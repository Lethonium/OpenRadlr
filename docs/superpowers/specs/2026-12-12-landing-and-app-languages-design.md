# Landing page and app in more languages, plus search pages — design

Date: 2026-12-12. Branch `feat/landing-languages`, based on `main` (4cae852e).

## Intent

openradlr.com gets ~1,000 visitors a month (Plausible, 2026-11-12 to 2026-12-12), mostly from Germany and the US.
Sources that already work: Google (121), chatgpt.com (95), Reddit (81), smarttrainerapps.com (19). French-speaking
countries are already in the top 6 (France 41, Belgium 38, Canada 48, Switzerland 22) although nothing is in French.
Posting more in r/indoorcycling has limits (crowded, people don't want more apps), so reach should come from people
who are already searching, on Google or in an AI answer.

The landing page is one English page today. Search engines and AI crawlers only find us for what that page says, in
English. This work gives them more to find: the landing page in German, French and Spanish, a few pages that answer
what riders actually search for, and the app in French and Spanish so a visitor from a French page also rides in French.

## Goals

- **App**: French and Spanish next to English and German, complete (every key), picked from the browser language
  and offered in the language selector.
- **Landing**: every page in English (`/`), German (`/de/`), French (`/fr/`) and Spanish (`/es/`), each page linked to
  its translations with `hreflang` (in the `<head>` and in the sitemap), `x-default` = English.
- **New pages** (in all four languages):
  1. **Free Zwift alternative**: an honest comparison of OpenRadlr with Zwift, MyWhoosh, Rouvy and Kinomap (price,
     platforms, open source / self-hosting, account required, multiplayer, ERG workouts, Strava upload).
  2. **Compatible trainers**: one page, a section per brand (Wahoo, Tacx/Garmin, Elite, Saris, Wattbike, Van Rysel,
     JetBlack, others) saying what works (FTMS / Cycling Power), what was tested, and how to connect; plus controllers
     (Zwift Click/Play/Ride, OpenBikeControl), heart-rate straps, power meters on classic trainers, and iPhone/iPad via
     Bluefy.
  3. **Indoor cycling in the browser**: no install, which browsers, what the Android app adds, how it compares to
     installing a desktop game.
- **Structured data** (JSON-LD): `SoftwareApplication` (free, `offers.price` 0, platforms) on the home page,
  `FAQPage` for the FAQ, `BreadcrumbList`/`WebPage` on the new pages; `inLanguage` per language.
- **`/llms.txt`**: a short plain-text description of OpenRadlr with links to the pages in every language.
- **Smart Trainer Apps** (owner, 2026-12-12): the directory that sent 19 visitors lists OpenRadlr at
  https://smarttrainerapps.com/apps/openradlr/. The comparison page points to it for the wider field ("about 150
  apps compared"), and the footer of every page shows "Listed on Smart Trainer Apps" linking our entry. The URL
  lives in `src/site.ts` (env-overridable, empty = no link) like the other external links.
- A **language switcher** in the footer (owner, 2026-12-12: footer only, languages by their native names) that leads to the same page in the other language.
- `og:locale` and `og:locale:alternate`, `<html lang>`, translated titles and descriptions per page.

## Non-goals

- No change to the page's layout or visual design beyond the language switcher and links to the new pages.
- The changelog stays English only (it renders `CHANGELOG.md`); the other languages link to it.
- No Google Play store listing translation here (a separate, manual step in the Play Console; worth doing after).
- No analytics/funnel events (a later, separate piece of work).
- No automatic redirect by browser language: `/` stays English for everyone, so crawlers and shared links are stable.
- No other app languages (Dutch, Norwegian, …) now; adding one later should only need a new file per side.

## Anti-goals

- **Thin doorway pages**: a page per brand with the same text and the brand name swapped is what Google demotes.
  Hence one trainers page with real per-brand content, not five near-copies.
- **Overselling or wrong claims about competitors**: every competitor fact on the comparison page must be checked
  against the competitor's own site at build time; the page states the date ("as of December 2026"). Prefer
  "yes / no / paid" facts over adjectives. Never claim a brand or model is tested unless it was.
- **Clumsy translations**: text must read as written by a native speaker for riders (cycling vocabulary of that
  language: *home-trainer* / *rodillo*, *FTP*, *ERG*), not word-for-word. Keep proper names (Coach Lemon, route names
  stay as they are; route names stay English, as in the app).
- The page gets slower (no client-side i18n JavaScript; static HTML per language; the switcher is plain links).
- Translations that drift: English home text edited, German not. Text lives in one place per language with a
  check that all languages have the same keys.

## Constraints

- The landing is Astro 7 (static output, `@astrojs/sitemap`), built with Node 22 in Docker (`landing/Dockerfile`);
  served by Caddy as plain files. Self-hosters build the same page for their own domains (`src/site.ts` env vars),
  so the new pages must not hard-code openradlr.com.
- The client has no build step; locales are `client/public/js/i18n/{en,de}.js` (~1,600 lines each) with
  `SUPPORTED_LOCALES` in `i18n.js` and parity tests (`client/test/i18nParity.test.js` and friends). Native language
  names for the selector are in `selector.js`.
- Facts about devices come from `docs/devices.md`: browser rides need Chrome or Edge (Web Bluetooth); iOS via Bluefy;
  tested trainers are the Wahoo KICKR Core and Van Rysel D500; Zwift Click v2 verified; ANT+ FE-C is planned, not
  available.
- UI text in the app follows ADR 0017.

## Approaches (landing)

1. **Astro's built-in i18n routing, one template, text per language (chosen by the owner).**
   `i18n: { defaultLocale: "en", locales: ["en","de","fr","es"], routing: { prefixDefaultLocale: false } }`.
   Home-page text moves out of `index.astro` into one dictionary per language; the page is generated per language.
   Long-form pages are Markdown/MDX per language in a content collection. Sitemap `i18n` option emits the
   alternates. One layout to maintain.
2. **A full copy of each page per language.** Quick to start, but four copies of a 576-line page drift apart.
   Rejected.
3. **Client-side translation** (JS swaps text after load). Crawlers mostly see English, which defeats the purpose.
   Rejected.

## Decided

- Owner, 2026-12-12: French and Spanish (app and landing), German on the landing too. Claude writes the
  translations; no separate native-speaker review.
- Owner, 2026-12-12: the native Astro i18n way, as SEO-optimised as possible.
- Owner, 2026-12-12: this comes before the analytics funnel.

## Left to the builder (Claude's calls, correct if wrong)

- **URLs are translated** per language for the new pages (better for search in that language), e.g.
  `/free-zwift-alternative/`, `/de/kostenlose-zwift-alternative/`, `/fr/alternative-gratuite-a-zwift/`,
  `/es/alternativa-gratuita-a-zwift/`; `/trainers/`, `/de/smart-trainer/`, `/fr/home-trainers/`, `/es/rodillos/`;
  `/browser/`, `/de/im-browser/`, `/fr/dans-le-navigateur/`, `/es/en-el-navegador/`. A small route map links them so
  the switcher and `hreflang` know each page's counterparts.
- **Links into the app carry the language** (`app.openradlr.com/?lang=fr`), and the app honours `?lang=` once
  (stored like a choice in the selector), so a visitor from `/fr/` rides in French even with an English browser.
  Small client change with its own test.
- The home page links to the new pages from the FAQ/"What you need" sections and the footer; the new pages end with
  the same "Ride now / Google Play" call to action.
- How the dictionaries are shaped (TS object per language with a type that forces the same keys) and where the
  route map lives.
- **Trainers page structure**: organised by how a rider tells whether their device works (FTMS or Cycling Power
  over Bluetooth, the browser or app they need), followed by a brand table. Each brand row says which of its
  current models support FTMS according to the brand's own published documentation (linked as the source), and is
  marked *tested* only for the Wahoo KICKR Core and the Van Rysel D500 (and the Zwift Click v2 among controllers).
  Real per-brand content means connection tips that differ (e.g. firmware update needed for FTMS, close the brand's
  own app first), not a swapped brand name. More *tested* entries get added as riders report them.
- **Competitor facts** come from a web search of each competitor's own site (pricing, platforms, account) while
  writing the page; OpenRadlr's own column comes from the current docs and code on `main`. The page shows
  "as of December 2026".
- **Translated slugs** need per-locale routes on top of Astro's i18n (e.g. a `[...slug]` route per locale fed from
  the route map, or one page file per locale that only passes its language to a shared component). The builder
  picks the mechanism; the URLs are as listed above. Long-form text goes in a content collection (Markdown per
  language) or in dictionaries, whichever keeps the shared layout simplest.
- **Legal links** (privacy policy, imprint) point to the same operator URLs on every language; no per-language
  env vars.
- **Self-hosters** get all four languages and all pages; no switch to turn them off. Canonicals, `hreflang` and
  the sitemap follow `PUBLIC_SITE_URL`, app links follow `PUBLIC_APP_URL`.
- **Route names** stay English in every language (the app keeps them English in German too, only the
  descriptions are translated); French and Spanish get route descriptions, and `client/test/i18nRoutes.test.js`
  extends to every locale instead of German only.
- Every page gets a unique title (≤ 60 characters) and description (≤ 155 characters) per language, written for
  the search phrase of that page in that language.
- Commits in order, one PR (see the one-PR-per-feature habit): app French, app Spanish, `?lang=`, landing i18n
  plumbing (no text change; English output byte-identical apart from new tags), German/French/Spanish home, the
  three new pages in English, their translations, structured data + `llms.txt`.
- Verification: `make check`; the landing builds; a check over `dist/` that every page has `hreflang` for all four
  languages plus `x-default`, a self-canonical, valid JSON-LD; Playwright screenshots of `/`, `/fr/` and one new page
  on a phone and desktop width; app screenshots of the start menu in French and Spanish.
