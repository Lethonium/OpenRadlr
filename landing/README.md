# OpenRadlr landing page

The public page for openradlr.com: a static [Astro](https://astro.build) site
that explains OpenRadlr and links to the app (app.openradlr.com). It is
separate from `client/`, which stays dependency-free. The hero, setup guide, FAQ,
closing section and footer also link to the published Android app on Google Play.
Its store URL lives in `src/site.ts`.

- `src/pages/index.astro`: the page itself; the privacy policy and imprint are
  operator-provided links (`PUBLIC_PRIVACY_URL`, `PUBLIC_IMPRINT_URL`).
- `src/pages/changelog.astro` renders the repository's `CHANGELOG.md`.
- The hero's elevation profile is drawn at build time from
  `routes/col-de-la-forge.json`, so it always matches the game.
- Colours and fonts follow the app (`client/public/styles.css`).
- Screenshots in `src/assets/` come from the real game; Astro turns them into
  AVIF/WebP in several sizes.
- The clips in `public/media/` (`<name>.webm` + `<name>.mp4`, muted loops) come
  from the real game too. `src/components/Clip.astro` shows one with a poster
  from `src/assets/`; it loads only once scrolled into view and stays a still
  for visitors who prefer reduced motion. Keep each clip under 1.5 MB.

## Languages and pages

The site is published in English (at `/`), German (`/de/`), French (`/fr/`) and
Spanish (`/es/`). English is the default and `x-default` for search engines;
there is no redirect by browser language and no client-side script for it, the
language list in the footer is plain links. The app has the same four languages
(`client/public/js/i18n/`, `?lang=fr` opens it in French).

- `src/i18n/locales.js`: the language codes, their native names and Open Graph
  locales.
- `src/i18n/routes.js`: the route map. `ROUTES` lists each page's path per
  language; `pathFor(page, lang)` falls back to that language's home, and
  `alternates()` builds the `hreflang` links plus `x-default`. A page gets a
  language's path only once the page is published in that language, so every
  `hreflang` target exists.
- `src/i18n/ui/<lang>.js`: header, footer and shared strings;
  `src/i18n/home/<lang>.js`: the home page text. `test/dictionaries.test.js`
  checks that every language has every key.
- `src/content/pages/<lang>/<page>.md`: the long search pages (`alternative`,
  `trainers`, `browser`) as an Astro content collection, schema in
  `src/content.config.ts`. Front matter has `page`, `lang`, `title` (at most 60
  characters), `description` (at most 155) and an optional `faq`. They are
  rendered by `src/pages/[...slug].astro`; the translated home pages by
  `src/pages/[lang]/index.astro`.
  Competitor facts are checked on each competitor's site and dated ("as of
  December 2026").
- The changelog and the 404 page stay English only.

### Search metadata

Each home page describes the app at its own canonical URL. The
[Google software app rich result](https://developers.google.com/search/docs/appearance/structured-data/software-app)
requires a review or aggregate rating. We have no published first-party
reviews to mark up. Keep ratings out of the JSON-LD until readers can see
the underlying reviews on the page.

The FAQ markup describes the visible questions and answers. Google
[retired FAQ rich results](https://developers.google.com/search/updates) in
May 2026. Keep these answers useful for riders independently of search features.

When refreshing a comparison, check the linked sources, update the date and
free allowances in all four languages, and keep the sources visible.

### Add a language

1. Add the code to `LOCALES`, `NATIVE_NAMES` and `OG_LOCALE` in
   `src/i18n/locales.js`, and to the `lang` enum in `src/content.config.ts`.
2. Write `src/i18n/ui/<lang>.js` and `src/i18n/home/<lang>.js` with the same keys
   as English.
3. Add `<lang>: "/<lang>/"` to `ROUTES.home` and translate each page into
   `src/content/pages/<lang>/`, adding its path to `ROUTES` as you go.
4. Add the app's dictionary too: `client/public/js/i18n/<lang>.js`, registered in
   `i18n.js` and `selector.js` (the client tests check key parity with English).

### Add a page

Add it to `page` in `src/content.config.ts`, give it a path per language in
`ROUTES`, then write `src/content/pages/<lang>/<page>.md` for each language and
link to it from the footer or the home page.

### Tests

```bash
npm run build && npm test
PUBLIC_SITE_URL=https://rides.example.org npm run build && PUBLIC_SITE_URL=https://rides.example.org npm test
```

`test/dist.test.js` checks the built `dist/`: unique titles and descriptions
within the limits, canonicals, `hreflang` and sitemap entries. With
`PUBLIC_SITE_URL` set (as for the build) it also checks that no page names
another origin.

## Build and run

With Docker only (as on the server), from the repository root:

```bash
COMPOSE_PROFILES=landing docker compose up -d --build landing   # http://localhost:8081
```

With Node 22.12+ installed, in `landing/`:

```bash
npm ci
npm run dev       # http://localhost:4321, reloads on save
npm run build     # static files in dist/
```

## Settings (build time)

| Variable | Default | Used for |
| --- | --- | --- |
| `PUBLIC_SITE_URL` | `https://openradlr.com` | canonical links, sitemap, Open Graph |
| `PUBLIC_APP_URL` | `https://app.openradlr.com` | every *Ride now* button |
| `PUBLIC_DISCORD_URL` | – | Discord invite (the app's `OPENRADLR_DISCORD_URL`); use never-expiring invites with unlimited uses; without it the page points to GitHub issues |
| `PUBLIC_PRIVACY_URL` | – | privacy policy link in the footer (the app's `OPENRADLR_PRIVACY_URL`); without it no link is shown |
| `PUBLIC_IMPRINT_URL` | – | imprint (legal notice) link in the footer, e.g. a page from online-impressum.de; without it no link is shown |
| `PUBLIC_PLAUSIBLE_DOMAIN` | – | cookie-free Plausible analytics; without it no script is loaded |
| `PUBLIC_SMARTTRAINERAPPS_URL` | `https://smarttrainerapps.com/apps/openradlr/` | footer link "Listed on Smart Trainer Apps" (the directory that lists OpenRadlr); set it empty to remove the link, e.g. on your own server |
| `PUBLIC_PLAUSIBLE_SCRIPT` | Plausible Cloud (`https://plausible.io/js/script.js`) | script URL, e.g. your own instance |

Docker Compose fills them from `.env` (`OPENRADLR_LANDING_URL`,
`OPENRADLR_PUBLIC_URL`, `OPENRADLR_DISCORD_URL`, `OPENRADLR_PRIVACY_URL`,
`OPENRADLR_LANDING_IMPRINT_URL`,
`OPENRADLR_LANDING_PLAUSIBLE_DOMAIN`, `PUBLIC_SMARTTRAINERAPPS_URL` from
`OPENRADLR_LANDING_SMARTTRAINERAPPS_URL` (left unset it keeps the default; an empty value removes the link), and `PUBLIC_PLAUSIBLE_SCRIPT` from
`OPENRADLR_ANALYTICS_SCRIPT`, the same script the app uses). Deployment: [docs/deploy.md](../docs/deploy.md#landing-page).
