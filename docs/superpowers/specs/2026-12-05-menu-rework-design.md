# Menu rework: every menu in the new game style

Date: 2026-12-05 · Branch: `design/menu-style` (worktree `/root/projects/Open-Ride-ui-style`) · Status: agreed, ready for a plan

## Why

The HUD looks and feels like a game; the menus look like a settings dialog of a web app. A count in
`styles.css` found 46 font sizes, 12 corner radii, 64 hard-coded colours and 105 padding values, so every
panel invents its own numbers. Worst cases: the profile's Look page (a cramped form of chip rows, a 210px
rider preview that slides over the controls when scrolling) and the View settings, which exist twice
(View button popover and ride menu page) with three different kinds of control. The owner wants the
menus to feel like a proper game and be fully usable on desktop, tablet and phone.

## What was decided

- **The design system** is the skill `.claude/skills/openradlr-menu-ui/` (rules) with `client/public/menu.css` (tokens and
  controls, prefixed `m-` / `--m-`). The clickable reference is
  `docs/superpowers/specs/2026-12-05-menu-style-preview.html` (opens in a browser; also served at
  `dev.openradlr.com/ui-preview/openradlr-menu-preview.html`). The owner approved the direction; the
  preview is "not perfect", so polish while building is expected, and the skill and kit are updated when a
  rule changes.
- **Plain CSS, no framework.** React/Vite/Tailwind/shadcn were considered and rejected: the client has
  no build step on purpose, shadcn's look is a web dashboard, and the kit's tokens already enforce a scale.
- **Choice pictures are real renders of the game**, not drawings (tested side by side, renders chosen):
  `client/public/img/choices/{season-spring,season-summer,season-autumn,season-winter,time-golden,time-dusk,time-night}.webp`
  (320×200; Day reuses `season-summer`). Render scripts: `~/.cache/openradlr/scripts/choices*.cjs`.
- **One pull request for all menus**, built as ordered commits (refactorings separate from behaviour
  changes, as usual), in this order:
  1. **Foundation**: the kit into the app as `client/public/menu.css` (linked from `index.html`), the shared menu
     frame (`.menu-dialog` → `.m-screen`), screenshot tooling and the *before* shots.
  2. **Profile menu**: the Look page as a character screen first (big turnable rider, Body / Kit / Bike tabs,
     cards and swatches, locked pieces say which achievement unlocks them), then Goals, Overview,
     Achievements, My boards, Rides, Account, Your data, and the delete-account confirm.
  3. **Ride menu**: Overview, View, Vehicle, Race, Events, Training, Settings; the View button popover
     becomes the quick sheet (same controls, fewer of them, "All view settings ›"); the finish confirm.
  4. **Start menu**: route list and elevation, rider form and picker, how-you-ride cards, advent banner,
     Ride / Studio / Workout / Events tabs, screens dialog.
  5. **Dialogs and loading screens**: ride finish summary, workout summary, PIN, delete confirm, the
     "still riding?" prompt, the ride and world loading screens.
- **Out of scope**: the in-ride HUD (owner likes it), cockpit/workbench/bench pages, the landing site.

## Before / after screenshots (required for the PR)

The owner wants to check *every* menu, page and dialog, before and after, on desktop and on phone, and
iterate from the PR.

- New `client/menuShots.mjs` + `client/menuShotList.mjs`, after `worldShots.mjs` / `worldShotList.mjs`:
  a list of named states (e.g. `profile-look`, `ride-menu-view`, `ride-view-popover`, `start-rider-picker`,
  `finish-confirm`), each with the clicks that reach it, shot at **1440×900 and 390×844**, deviceScaleFactor 1
  (`<name>-desktop.png`, `<name>-phone.png`). One entry per page, popover, sheet and dialog in the inventory
  above; long pages also get a scrolled shot.
- The list reaches states by the **existing ids** (`profile-nav-look`, `menu-nav-view`, `hud-view`,
  `open-menu`, `rider-switch`, ...). The rework keeps those ids, so the same list shoots *before* (on
  `main` at the branch point, 347037aa) and *after* (the branch).
- Ride states join on the Simulator (`#use-simulated`), hide `#ride-map` and wait for the loading screens
  to hide (`#loading`, `#world-loading`) before shooting; software GL is ~1 fps, so allow long waits.
- A compose step puts each pair side by side (before | after) per size.
- Upload to the orphan `pr-screenshots` branch, folder `menu-rework/`, one `gh api -X PUT
  repos/Lethonium/OpenRadlr/contents/menu-rework/<file>` per image (a git push of that branch is blocked by
  the pre-push hook). The PR body has one section per menu with a `<details>` per page holding the
  desktop and phone pairs, so every change is one click away. Re-shoot and re-upload changed states when
  iterating.
- During the work, also check 1180×820 and German (`de`) as the skill requires; those don't go in the PR.

## Constraints and facts for the builder

- Follow the skill: tokens only, one primary button per screen, controls by kind of choice, `data-i18n`
  keys in both `en.js` and `de.js`, screenshots before claiming anything works.
- Keep the ids and handlers the composition root uses (`client/public/js/main.js` and friends), or change
  markup and JS together; tests stay plain node and test behaviour (which choice is pressed, what is saved).
- Look unlocks come from achievements (`profile/riderLook.js`: `option.unlock` = achievement id,
  `isUnlocked`), with existing strings `look.unlock` ("unlock with {name}") and `look.unlockSecret`. There
  is **no level system**: the preview's "Level 3" badge was invented; show achievements progress instead.
- `menu.css` classes don't collide with `styles.css`; remove each old rule set once nothing uses it (no
  duplicate selectors, no overridden properties; ESLint only, never Prettier).
- Old styles and new kit coexist during the PR; by its end every menu uses the kit.

## Left to the builder

Exact per-page layouts beyond the preview, which existing settings become cards vs. segments (by the
skill's table), how the start menu's route list and rider form map onto the screen recipe, and the order of
commits inside each step.

## Session state (for picking this up after a compact)

- Branch `design/menu-style`, pushed; worktree `/root/projects/Open-Ride-ui-style`. The shared checkout
  `/root/projects/Open-Ride` belongs to other sessions; don't switch it.
- Preview server: container `ui-preview` (node:22-alpine, `~/.cache/openradlr/ui-preview-server.mjs`,
  serving `~/.cache/openradlr/ui-preview/` on 172.17.0.1:8084), Caddy route `/ui-preview/*` in
  `/root/projects/reverse-proxy/Caddyfile`, ufw rule for 8084. Remove all three when the PR is done.
- Preview sources: `~/.cache/openradlr/ui-preview/{src.html,build.py}` (`python3 build.py` inlines
  `client/public/menu.css` and the images; preview-only rules live in `src.html`).
- Screenshot recipes: Playwright `mcr.microsoft.com/playwright:v1.65.1-noble`, scripts outside the repo in
  `~/.cache/openradlr/scripts/`, `client/node_modules` mounted at `/nm` (AGENTS.md, "UI verification").
  A game server for the worktree: `/root/projects/Open-Ride/server/target/debug/openradlr-server` with the
  worktree's static and routes dirs on `127.0.0.1:8095`.
- Next step: write the implementation plan (superpowers:writing-plans) from this document.
