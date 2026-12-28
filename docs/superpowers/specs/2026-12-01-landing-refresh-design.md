# Landing page refresh — design

Date: 2026-12-01. Branch `feat/landing-refresh`, based on `main` (963704c0).

## Intent

openradlr.com still shows the world from before the Three.js rebuild (#144): its screenshots date from
2026-10-26 and its feature list predates accounts, ride history, achievements, goals, the phone cockpit and
the velodromes. Visitors judge the game by those pictures. Bring the page up to what the app is now, and add
some motion so the new world shows that it is alive.

## Goals

- The hero is the most beautiful still the new world gives (it stays a still: fastest first paint, indexable).
- New screenshots from the real app on `main`: a ride with its HUD and the spin studio.
- Two short muted looping clips further down the page:
  1. **Seasons**: the same view in summer, autumn, winter and at night, blending into each other.
  2. **A ride**: riders on the road with the live ride screen (watts, gradient).
- Feature list rewritten around the new world, plus what shipped since October; still two lines per item.
- FAQ, "What you need", hosting and the page description: fix only what is no longer true.
- New `og.png` (1200×630) from the new world.

## Non-goals

- No change to the page's layout or visual design (owner: "the design of the page is good").
- No GIFs. No video in the hero.
- No new pages, no changes to the app itself.

## Anti-goals

- The page gets slower to load (hero LCP, total weight on a phone before scrolling).
- Pictures that oversell: everything shown must be what a rider sees in the released app.
- A long feature wall: the list may grow a little, not double.

## Constraints

- No GPU here: software WebGL renders ~1 fps. Stills via `client/worldShots.mjs` (pinned cameras, season,
  time, weather); live motion only via the slowed-down recording of the promo-shorts kit (server time scale).
- The page should go live with release 0.4.0 (#164) or later, so it shows nothing visitors cannot use yet.
- Astro turns stills into AVIF/WebP; clips are committed as small files in `landing/public/` (or
  `src/assets`), each with a poster image.

## Approaches (motion)

1. **Video hero** — strongest first impression, but slows the largest paint and adds most weight on phones.
   Rejected.
2. **GIF loops** — simple, but 5–10× larger and blurrier than video; Lighthouse flags them. Rejected.
3. **Still hero + lazy muted `<video autoplay loop muted playsinline>` clips below** (chosen): MP4 (H.264)
   plus WebM, `preload="none"` and a poster still, started only when scrolled into view; visitors with
   `prefers-reduced-motion` see the poster only.

## Decided

- Owner, 2026-12-01: the hero is a drone view of a natural, loosely spread group on road bikes (never the city bike),
  the soft hazy ridge behind, golden light, rendered on the owner's Mac at Ultra.
- Media is rendered on a fast device through the bench relay (`?shot=<device>`, docs/performance-bench.md, "Remote
  shots") instead of software GL here; the dev server runs more riders for it.
- Seasons clip = real clips of the group at the same spot in summer, autumn, winter and at night (5 s each from the
  Mac), 2 s of each crossfaded into a seamless ~10 s loop.
- The ride clip became a ride still with the HUD (canvas recordings carry no HUD; the page keeps one picture of the
  ride screen). Screenshot section: the seasons loop across the full width, the ride and the studio below.

## Left to the builder

- Which spot and time make the best hero (try several, pick the best; golden hour and coast are candidates).
- Exact feature wording, clip lengths and encoder settings (target: each clip < 1.5 MB).
