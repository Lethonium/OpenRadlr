# Landing page refresh Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** openradlr.com shows the new Three.js world: new stills, two lazy video loops, up-to-date text.

**Architecture:** Media is shot from the real app on `main` with throwaway scripts outside the repo
(`~/.cache/openradlr/scripts/`, output `~/.cache/openradlr/landing/`); only the chosen, encoded files are
committed to `landing/`. The page keeps its layout; a small `Clip.astro` component renders a lazy
`<video>` with a poster.

**Tech Stack:** Astro 7 (static), Playwright 1.65 in `mcr.microsoft.com/playwright:v1.65.0-noble`, ffmpeg on
the host, the promo-shorts kit's recorder (`rec.mjs`) for the ride clip.

**Spec:** `docs/superpowers/specs/2026-12-01-landing-refresh-design.md`

## Global Constraints

- No layout or visual-design change to the page; no GIFs; no video in the hero.
- Everything shown is what the released app renders (no edits beyond crop, scale, crossfade, speed).
- Each clip < 1.5 MB (MP4 H.264 + WebM VP9), `muted autoplay loop playsinline preload="none"` + poster;
  starts only when scrolled into view; `prefers-reduced-motion` shows the poster only.
- Hero still ≥ 1920 px wide (Astro widths 800/1280/1920); `og.png` 1200×630.
- Screenshots and recordings never go into the repo except the final assets; scripts stay out of `client/`.
- UI text: English, the page's tone (short, plain, second person).

## Review Focus

- Phone on mobile data: nothing below the fold loads before scrolling (check the network log of the built page).
- Reduced motion on: no video plays, the poster is shown.
- Browser without WebM (Safari): the MP4 source plays.
- A clip fails to load: the poster stays, no broken layout (fixed `aspect-ratio`).
- Feature/FAQ claims match the app on `main` (accounts optional, Android, iOS via Bluefy).

---

### Task 1: Stills from the new world

**Files:** none in the repo. Script `~/.cache/openradlr/scripts/landing-shots.mjs` (imports
`client/worldShotList.mjs` helpers, like `client/worldShots.mjs`, but with `--scale 2` → 3200×1800 PNGs);
list `~/.cache/openradlr/scripts/landing-shots.json`.

- [ ] Start a server from this worktree on `127.0.0.1:8095` (detached, pid saved; quality High via
      storage `openride.quality`), `OPENRADLR_TARGET_RIDERS` ~8 so the road has riders.
- [ ] Shoot hero candidates (≥ 6: coast, village, climb, golden hour, dusk, drone), a ride still with the HUD
      (chase camera, riders near), the studio (`studio` via riverside-flats join), and one pinned spot in
      `summer`, `autumn`, `winter` and `night` (same `eye`/`target`, same `at`).
- [ ] Contact sheet (ffmpeg `xstack`, `format=rgb24`), pick: hero, ride poster, studio, season set, og crop.
- Done when: chosen PNGs in `~/.cache/openradlr/landing/stills/`, 3200×1800.

### Task 2: Seasons clip

**Files:** create `landing/public/media/seasons.mp4`, `seasons.webm`, `landing/src/assets/seasons.jpg`
(poster = summer frame).

- [ ] ffmpeg: four stills, 2 s hold each + 0.8 s `xfade=fade`, slow push-in (`zoompan`, ~4 % over the loop),
      last fades into the first so the loop has no seam; 1280×720, 24 fps, ~9 s.
- [ ] Encode MP4 (`libx264 -crf 26 -preset slow -pix_fmt yuv420p -movflags +faststart -an`) and WebM
      (`libvpx-vp9 -crf 36 -b:v 0 -an`). Check both < 1.5 MB, play a frame strip to verify no seam.

### Task 3: Ride clip

**Files:** create `landing/public/media/ride.mp4`, `ride.webm`, `landing/src/assets/ride.png` (replace).

- [ ] Throwaway copy per the promo kit's `setup.sh`, but re-make `time-scale.patch` against `main`
      (connection.rs context changed: `Session::new(..., now(), random_token())`); update the kit's patch.
- [ ] Server at `OPENRADLR_TIME_SCALE=0.02`, route with a climb, ~8 bots; record 1600×900 desktop,
      chase camera, High, a pack on a climb with the HUD, ~8 s game time.
- [ ] Assemble at real speed, 1280×720, 24 fps, same encoders as Task 2; ride.png = a sharp frame at 1600×900.

### Task 4: Page content and clips

**Files:** modify `landing/src/pages/index.astro`, `landing/src/site.ts` (description),
`landing/public/og.png`, `landing/src/assets/{hero,studio}.png`, `landing/README.md`;
create `landing/src/components/Clip.astro`.

**Interfaces:** `Clip.astro` props `{ name: string; poster: ImageMetadata; alt: string; caption: string }` →
`<figure>` with `<video muted loop playsinline preload="none" poster=…>` + `<source src="/media/{name}.webm"
type="video/webm">` + mp4 source, `aria-label={alt}`, `figcaption`. A tiny inline script plays videos that
are ≥ 25 % in view (IntersectionObserver), pauses them when out, and never plays under
`prefers-reduced-motion: reduce`.

- [ ] Replace hero/studio/ride images; hero `object-position` re-tuned to the new picture; alt texts describe
      the new pictures.
- [ ] Feature list: lead with the world (seasons, weather, day and night, a living island); keep riding,
      bots, drafting/races, studio, ERG workouts, shifting, Strava, browser+Android; add "your rides" (history,
      charts, power curve), achievements + season goals, phone cockpit, velodromes; merge where needed; ≤ 11.
- [ ] Shots section: seasons clip, ride clip, studio still (three figures; grid stays `auto-fit`).
- [ ] FAQ "Do I need an account?": no; optional account backs up progress (check `docs/accounts.md` wording).
- [ ] `site.description` mentions seasons/night world; `og.png` from the hero (1200×630).

### Task 5: Verify and ship

- [ ] `docker run --rm -v "$PWD":/w -w /w/landing node:22-alpine sh -c "npm ci && npm run build"` passes.
- [ ] Serve `landing/dist`, screenshot 1440×900 and 390×844 (full page) at DPR 1; check the Review Focus
      list (network log before scroll, reduced motion, mp4-only).
- [ ] Total transfer before scroll ≤ before the change (compare against `main`'s build).
- [ ] `make lint` (pre-push), commits, push, PR assigned to RalfLeonFasler with before/after screenshots.
