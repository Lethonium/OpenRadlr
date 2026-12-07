---
name: openradlr-menu-ui
description: Use when building, changing, polishing or reviewing any OpenRadlr menu screen, page, dialog, sheet, popover or form control (start menu, profile menu, ride menu, View popover, Look/avatar editor, settings, confirm dialogs), or adding CSS for them in client/public. Not for the in-ride HUD.
---

# OpenRadlr menu UI

## Overview

Menus are **game screens, not settings dialogs**. The world stays visible behind
frosted glass, headings speak in the logo's heavy italic, every choice is something
you tap (a picture, a colour, a segment), and every number comes from one token set.
The HUD already looks like this; menus must look like they belong to the same game.

Two files are the source of truth. Open them before you design anything:

- **`client/public/menu.css`**: tokens and every control, prefixed `m-` / `--m-`; the app loads it.
  Port from it; never invent a size, colour, radius or breakpoint.
- **`docs/superpowers/specs/2026-12-05-menu-style-preview.html`**: the same kit,
  clickable, with the ride menu's View page, the View button sheet, the profile's
  Look page and a confirm sheet, in Full / Tablet / Phone frames. Open it in a
  browser (no server needed) and copy its markup structure.

Out of scope: the HUD (`.hud`, its `.glass`, `--glass*`). Don't restyle it.

## Tokens (only these values)

| What | Tokens |
|---|---|
| Space | `--m-s1..s7` = 4 8 12 16 24 32 48 |
| Type | `--m-t-xs/sm/md/lg/xl/2xl` = 12 14 16 20 28 40 |
| Radius | `--m-r-sm/md/lg/pill` = 10 14 22 999 |
| Ink | `--m-ink` (text), `--m-ink-2` (labels), `--m-ink-3` (hints) |
| Surfaces | `--m-glass` panels, `--m-glass-2/3` fills, `--m-line(-strong)` borders, `--m-scrim` behind screens |
| Colour | `--m-accent` (chosen, primary), `--m-lemon` (focus ring, locked/unlock text), `--m-danger` |
| Touch | `--m-tap` 48px: the minimum for anything pressed (segments 44px inside their track) |

A value not in this table means the design is wrong, not the table. If something
truly needs a new token, add it to `menu.css`, then rebuild the preview (it inlines `menu.css`).

## Screen recipe

Every full menu (start, profile, ride) is one `.m-screen` in an `.m-host`:

1. **`.m-screen-head`**: eyebrow (where you are: route · state, or "Your profile"),
   `.m-display` title, optional live numbers (`.m-live`), round close button.
2. **`.m-nav`**: one button per page: icon + title + one-line status ("3D · Chase").
3. **`.m-main`**: `.m-page-head` (`.m-display` page title, one plain sentence, key hint
   `<kbd>`) then `.m-panels`: `.m-panel.m-glass` with an `<h3>` in sentence case.
   Inside a panel, each setting is an `.m-field`: label above, control below, `.m-hint` under it if needed.
4. **`.m-screen-foot`**: secondary actions left, **exactly one** `.m-btn.m-primary`
   right, worded as a game verb ("Ride on", "Done", "Ride Rolling Hills").

Small surfaces: **quick sheet** (`.m-quick`: the 3-5 most used choices plus "All …
settings ›" into the full page) and **confirm** (`.m-confirm`: display title as a
question, one sentence on what happens, safe button first, then the primary).

## Pick the control by the kind of choice

| Choice | Control | Never |
|---|---|---|
| 2-5 short exclusive options | `.m-seg` (one row; scrolls with a fade, never wraps) | `<select>`, radio list, two loose buttons |
| Options you can picture (season, time of day, camera, layout, pattern, bike, sound) | `.m-cards` of `.m-card` with a picture in `.m-art` (see "Card pictures") | text-only chips |
| 6+ options, or long labels | `.m-cards` (with art if it can be drawn) | `<select>`: only for long data lists (countries, 20+ languages) |
| Colour | `.m-swatches` | chips with colour names |
| On/off | `.m-switch` (`role="switch"`) | a two-option segment, a checkbox |
| Number in a range | `input[type=range]` + live `<output>` in the label | number input |
| Locked item | the same control, `aria-disabled="true"`, lock icon, **what unlocks it** in lemon ("Ride 100 km") | hiding it, greying it without a reason |
| Big page with groups, or what to do (Ride / Studio / Workout) | `.m-tabs`: a rounded pill bar, the chosen tab filled (Body / Kit / Bike) | one long scroll; an underline-only tab row |

Selected state is always accent: `aria-pressed="true"` on segments, cards, swatches;
`aria-checked` on switches; `aria-current="page"` in the nav; `aria-selected` on tabs.
Icons are inline SVG strokes (24px grid, 2px), never emoji.

## Card pictures

| The choice is… | Picture |
|---|---|
| Something in the world, or a view of it (season, time of day, weather, camera, route, bike, kit) | A **real render** of the game, `<img>` in `.m-art` |
| Abstract (screen layout, a rule, a mode with no look) | An SVG drawing in the kit's style (stroke icons, accent for "you") |
| A sound | A waveform SVG plus play on tap |

Real renders: one set per choice, all from the same camera and route so only the
choice differs. 320×200 WebP, about 15 KB each, in `client/public/img/choices/<set>-<value>.webp`
(`season-winter.webp`). Render them with the game itself (Playwright, the start menu's
pickers, HUD hidden). Check `landing/` and `client/public/img/` first, since a frame from
an existing shot may already fit. Keep each picture's `alt=""` because the card's label names it.

## Game feel

- Titles: `.m-display` (800 italic). Section and field labels: sentence case, no
  small uppercase headers (only the screen eyebrow is uppercase).
- Show, don't list: if a choice can be pictured, picture it (cards, real renders first); preview the result live
  (Look: a big turnable rider, not a thumbnail).
- The world is behind the screen (`.m-world` = the live 3D canvas or menu world, dimmed by `--m-scrim`). No opaque full-page backgrounds.
- Motion: entrance 0.2-0.3s with `--m-ease`; press = `scale(.97)`. Respect `prefers-reduced-motion` (the kit does).

## Usable everywhere

- **Responsive by container**, not device: the `@container app` rules at 1200 / 860 / 640px
  in `menu.css`. Desktop: wide nav rail. Tablet: icon rail. Phone: bottom tab bar,
  stacked layout, sheets from the bottom, no `<kbd>` hints, safe-area padding.
  Don't add `@media (pointer…)` or new breakpoints.
- Nothing slides over controls: no sticky preview on top of a scrolling list; give each
  its own area (the Look page's stage + scrolling options column).
- Focus: `:focus-visible` lemon ring (keyboard, gamepad). Hover effects only inside
  `@media (hover: hover)`.
- German is longer than English: check every segment row and card label with the
  `de` locale.

## Fitting it into this codebase

- **Text**: every visible string gets `data-i18n` (or `data-i18n-attr` for `title`/`aria-label`)
  with keys added to **both** `js/i18n/en.js` and `de.js` (ADR 0017). JS-built text uses `t()`.
- **Real data**: read option lists, ids and handlers from the JS before redesigning
  (`grep -n "menu-biome" client/public/js/main.js`). Keep the ids the composition root uses,
  or change markup and JS together. Never invent options.
- **Coexistence**: `m-` classes and `--m-` tokens can't collide with the old `styles.css`
  (`.card`, `.panel`, `.hint`, `button.primary`, `.glass` all mean other things there).
  Don't reuse old classes inside a kit screen. No duplicate selectors or overridden
  properties in a stylesheet. ESLint only; never run Prettier.
- Tests stay plain node (CONTRIBUTING.md): test behaviour (which choice is pressed,
  what a click saves), not looks.

## Verify: look at it before you report it

**You have not finished a menu until you have looked at screenshots of it.** A page that
was only written, not seen, is unverified, and your report must say so in its first line.
Untested menus here have rendered blank (an `.m-host` with no size is 0px tall), cut off
labels and covered controls, all invisible in the code.

- Real page: run the server and screenshot (AGENTS.md, "UI verification").
- A standalone mockup file: no server needed, render it with the Playwright image
  (scripts outside the repo, as in AGENTS.md):

  ```js
  // ~/.cache/openradlr/scripts/shoot.cjs: node shoot.cjs /t/page.html
  const { chromium } = require('playwright');
  (async () => {
    const b = await chromium.launch(), f = process.argv[2];
    for (const [w, h] of [[1440, 900], [1180, 820], [390, 844]]) {
      const p = await b.newPage({ viewport: { width: w, height: h } });
      p.on('pageerror', (e) => console.log('ERROR', e.message));
      await p.goto('file://' + f); await p.waitForTimeout(500);
      await p.screenshot({ path: f.replace(/\.html$/, `-${w}.png`) }); await p.close();
    }
    await b.close();
  })();
  ```
  `docker run --rm -v ~/.cache/openradlr/scripts:/s:ro -v $PWD/client/node_modules:/nm:ro -e NODE_PATH=/nm -v <dir>:/t mcr.microsoft.com/playwright:v1.65.1-noble node /s/shoot.cjs /t/page.html`
  (use the version from `client/package.json`), then open each PNG and look.

Sizes: **1440×900, 1180×820 and 390×844**, plus one in German. Check:

- [ ] Every value comes from a token; no new px, colours or breakpoints
- [ ] One primary button per screen; titles in `.m-display`
- [ ] Each choice uses the control from the table; no `<select>` for ≤5 options; no emoji
- [ ] Nothing wraps into an orphan, overlaps, or hides under something else at any size
- [ ] Every pressable thing is ≥ 48px (segments 44px) and shows a focus ring on Tab
- [ ] Strings in en.js and de.js; ids and handlers still wired

## Common mistakes

| Looks like | Fix |
|---|---|
| Solid dark cards with tiny UPPERCASE group labels ("WORLD", "VOLUME") | `.m-panel.m-glass` with an `<h3>` in sentence case |
| A dropdown for Season/Weather/Units | `.m-seg`, or `.m-cards` if it can be pictured |
| Emoji as icons (🌱 ☀️ 🔊) | inline SVG stroke icons like the preview's `P` set |
| Hand-drawn scenes for seasons or times of day | real renders of the game ("Card pictures") |
| `min-height: 60px`, `gap: 10px`, `@media (max-width: 520px)` | tokens and the kit's container breakpoints |
| The same setting styled differently in two places (popover vs. page) | the same control in both, the sheet only has fewer of them |
| Hard-coded option lists, renamed ids | read them from main.js; keep the ids |
| "Done" claimed from reading the CSS ("I did not render it") | screenshots at the three sizes, looked at |
| A blank page | `.m-host` needs a definite size from its parent (the app's overlay, or `100vw × 100vh` in a mockup) |
