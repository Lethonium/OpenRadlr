# Menu rework Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild every OpenRadlr menu (profile, ride menu and View popover, start menu, dialogs, loading screens) in the `openradlr-menu-ui` design system, in one PR with before/after screenshots of every page at desktop and phone size.

**Architecture:** The kit's CSS becomes an app stylesheet (`client/public/menu.css`) next to the old `styles.css`. Each menu's markup is moved onto the kit's screen recipe, with the same ids and `data-menu-*` hooks so `main.js` keeps working. `<select>`s for short choices become one shared JS control (`choiceGroup.js`: segments, cards, swatches). A screenshot list (`menuShots.json`) reaches every state by those ids, so the same list shoots `main` (before) and the branch (after).

**Tech Stack:** Plain ES modules and CSS (no build step), node:test with hand-rolled DOM fakes, Playwright 1.65.1 in Docker for screenshots, `gh` for the PR.

**Spec:** `docs/superpowers/specs/2026-12-05-menu-rework-design.md`. Rules: `.claude/skills/openradlr-menu-ui/SKILL.md`. Look: `docs/superpowers/specs/2026-12-05-menu-style-preview.html`.

## Global Constraints

- Work in the worktree `/root/projects/Open-Ride-ui-style` on `design/menu-style`. Never switch the shared checkout `/root/projects/Open-Ride`.
- Read `SKILL.md` before each menu task and follow it. Use only tokens: space 4 8 12 16 24 32 48; type 12 14 16 20 28 40; radius 10 14 22 999; tap 48px (segments 44px); container breakpoints 1200, 860 and 640, nothing else.
- Each screen has exactly one `.m-btn.m-primary`, worded as a game verb. Titles use `.m-display`. No emoji: icons are inline SVG strokes on a 24px grid at 2px.
- Every visible string gets `data-i18n` (or `t()` in JS) with keys in both `js/i18n/en.js` and `de.js`.
- Keep every id that `main.js` or a view module reads. If one has to change, change the markup and the JS in the same commit.
- There is no level system. The look stage shows achievement progress, never "Level N".
- No duplicate selectors or overridden properties in any stylesheet. Remove an old `styles.css` rule set in the commit that removes its last user. Use ESLint only, never Prettier.
- Tests are plain node (`node --test`) and test behaviour (what is pressed, what a pick calls), never looks.
- Run tests in Docker from the repo root: `docker run --rm -v "$PWD":/w -w /w/client node:22-alpine node --test test/<file>.test.js`. Run the full `make check` (or `npm run check` in the same container) only before push.
- Screenshots go in `~/.cache/openradlr/screenshots/menu-rework/{before,after,pairs}/` and never into the repo. Shoot at deviceScaleFactor 1.
- Commits use Conventional Commit types with an imperative description and end with `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Keep refactor commits apart from behaviour commits. Never put a model name in commits or the PR.
- Every menu task ends with its states shot at 1440×900, 1180×820 and 390×844, plus one German shot, and looked at, before its commit.
- No HUD, cockpit, workbench, bench or landing changes.

## Review Focus

1. **Phone ride menu with 8 pages:** at 390 wide the bottom tab bar scrolls sideways, the current page's tab is scrolled into view, and nothing sits under the home indicator. Pinned in Task 6 (`createMenuDialog` scrolls the current nav item into view).
2. **German labels in segments** ("Automatisch", "Dämmerung"): a row scrolls with a fade and never wraps or clips. Checked in each task's German shot; the seg rule is pinned in Task 4's CSS test (`.m-seg` has `flex-wrap: nowrap`).
3. **Tapping a locked look piece on a touch screen** shows what unlocks it inline, since touch has no tooltip, and it never calls `onPick`. Pinned in Task 5 (`choiceGroup` tests).
4. **The same setting in two places:** a pick in the View quick sheet shows as pressed on the ride menu's View page and in the start menu's settings, because all three read the stored setting. Pinned in Task 10 (`viewChoices` test: both builders mark the same `selected()` value).
5. **Esc and Back order:** Esc closes the quick sheet before the menu, and a confirm before its page. The existing `panelStack` tests stay green. Task 6 adds "a narrow screen opens a page, not a list".

---

## File structure

| File | Responsibility |
|---|---|
| `client/menuShotList.mjs` (new) | Pure: parse and validate `menuShots.json`; output file names. |
| `client/menuShots.json` (new) | Every menu state with the steps that reach it. |
| `client/menuShots.mjs` (new) | Playwright half: run the steps and shoot each state at the asked sizes. |
| `client/menuShotPairs.mjs` (new) | Put before and after side by side into `pairs/`. |
| `client/public/menu.css` (new) | The kit as an app stylesheet, the single source of truth (replaces the skill's `kit.css`). |
| `client/public/js/view/choiceGroup.js` (new) | Segment, card and swatch groups: render, pressed state, locked items, picks. |
| `client/public/js/view/icons.js` (new) | The menu's inline SVG stroke icons by name (nav, close, lock, chevron). |
| `client/public/js/view/viewChoices.js` (new) | The View settings as sections, shared by the quick sheet and the View page. |
| `client/test/fakeDom.js` (new) | The `fakeEl`/`fakeDoc` now inside `viewPopover.test.js`, shared. |
| `client/public/js/view/menuDialog.js` | `aria-current`, no list screen on phones, the current tab scrolled into view. |
| `client/public/js/view/lookPage.js` | The Look page as tabs and kit controls; achievement progress. |
| `client/public/js/view/viewPopover.js` | The quick sheet, built from `viewChoices`. |
| `client/public/js/main.js` | Select call sites become `choiceGroup` call sites; nothing else moves. |
| `client/public/index.html` | Markup of every menu, on the kit recipe. |
| `client/public/styles.css` | Old menu rules removed once unused. |
| `client/public/img/choices/*.webp` | Plus the camera renders (Task 10). |

---

## Phase 1: Foundation

### Task 1: The menu shot list

**Files:**
- Create: `client/menuShotList.mjs`, `client/test/menuShotList.test.js`

**Interfaces:**
- Produces: `parseMenuShotList(json: string) → Shot[]`, where a `Shot` is `{ name, start: "menu"|"ride", storage?: Record<string,string>, steps: Step[] }`. A `Step` is one of `{click: css, nth?: number}`, `{fill: css, text}`, `{press: key}`, `{waitFor: css}`, `{scroll: css}` (scrolls that element to the bottom) or `{unhide: css}` (removes `hidden`; only for transient states such as loading screens and the AFK prompt). Also `SHOT_SIZES = { desktop: [1440, 900], tablet: [1180, 820], phone: [390, 844] }` and `shotFile(name: string, size: "desktop"|"tablet"|"phone", lang: "en"|"de") → string`: `profile-look-desktop.png`, or `profile-look-phone-de.png` for German.

- [ ] **Step 1: Write the failing tests** in `client/test/menuShotList.test.js`:
  - `a valid list parses to shots with their steps`: one menu shot with a click step and one ride shot with a scroll step deep-equal the input, with `steps` defaulting to `[]`.
  - `a duplicate name throws, naming it`: `assert.throws(..., /"profile-look" appears twice/)`.
  - `an unknown start or step throws, naming the shot`: `/shot "x" has an unknown start: boat/` and `/shot "x" step 1 is not a known step/`.
  - `storage values must be strings`: `/shot "x" has an invalid storage/`.
  - `shotFile names sizes and German`: `shotFile("ride-menu-view","phone","en") === "ride-menu-view-phone.png"` and `shotFile("ride-menu-view","desktop","de") === "ride-menu-view-desktop-de.png"`.
- [ ] **Step 2: Run them and see them fail:** `node --test test/menuShotList.test.js` fails because the module is missing.
- [ ] **Step 3: Implement `menuShotList.mjs`** on the model of `worldShotList.mjs`: a pure module with a doc comment explaining each step kind.
- [ ] **Step 4: Run them and see them pass.**
- [ ] **Step 5: Commit** `test(client): Add a list of menu states to screenshot`. Use `test` because this is tooling, not a user feature, and it stays out of the release notes.

### Task 2: The shot runner and the pairs

**Files:**
- Create: `client/menuShots.mjs`, `client/menuShotPairs.mjs`, `client/menuShots.json` (two entries for now: `start` and `profile-look`)
- Modify: `client/package.json` (scripts `menu-shots`, `menu-shot-pairs`), `Makefile` (target `menu-shots`, after `world-shots`)

**Interfaces:**
- Consumes: `parseMenuShotList`, `SHOT_SIZES`, `shotFile` (Task 1).
- Produces: the CLI `node menuShots.mjs --out DIR [--only a,b] [--sizes desktop,phone] [--lang en|de] [--url http://127.0.0.1:8095]`. Its defaults are `--sizes desktop,tablet,phone` and `--lang en`, and it prints one path per PNG. Also `node menuShotPairs.mjs --before DIR --after DIR --out DIR`, which writes `<name>-<size>.png` with before on the left and after on the right, a 32px label strip above each half ("before · main", "after · this PR"), at deviceScaleFactor 1. A state missing on one side gets a grey "not in main" or "removed" half.

- [ ] **Step 1: Write `menuShots.mjs`.** Use one page per shot and size, with `serviceWorkers: "block"` and `deviceScaleFactor: 1`. Set storage the way `worldShots.mjs` `startWithSettings` does (localStorage plus `openradlr.lang` for `--lang de`), then reload. `start: "ride"` reuses the join sequence from `worldShots.mjs` `waitForRideWorld`: fill `#name`, click `#use-simulated`, then `#join`, and wait for the HUD. Then wait until `#loading` and `#world-loading` are hidden (10-minute timeout, since software GL runs at about 1 fps) and set `#ride-map` to `display:none` with `page.addStyleTag`. The context needs `bypassCSP: true`. Run the steps, wait 800 ms for the entrance animations, then screenshot the viewport.
- [ ] **Step 2: Write `menuShotPairs.mjs`.** Compose with Playwright: an HTML page holding the two PNGs as `file://` images, screenshot at their combined size. This adds no image library.
- [ ] **Step 3: Check it on the running worktree server** (port 8095 is already running; otherwise use the command in the spec's "Session state"):
  `docker run --rm --network host -v $PWD/client:/app -v $HOME/.cache/openradlr:/root/.cache/openradlr -w /app mcr.microsoft.com/playwright:v1.65.1-noble node menuShots.mjs --out /root/.cache/openradlr/screenshots/menu-rework/try`
  Expected: 6 paths are printed. Open `profile-look-phone.png` and check that it shows the Look page, not the start menu.
- [ ] **Step 4: Commit** `test(client): Shoot every menu state and pair before with after`.

### Task 3: The whole inventory, shot before

**Files:**
- Modify: `client/menuShots.json`

The list has one entry per state below. Reach each one by ids that exist on `main` 347037aa; the rework keeps them. Entries for long pages add a second state with a `scroll` step, named `-end`.

| Menu | States |
|---|---|
| Start | `start`, `start-route-picked`, `start-rider-picker`, `start-settings`, `start-studio`, `start-workout`, `start-events`, `start-advent`, `start-unfinished` (storage preset of an unfinished ride), `screens-dialog` |
| Profile | `profile-goals`, `profile-goal-form`, `profile-overview`, `profile-achievements`, `profile-look` (+`-end`), `profile-boards`, `profile-rides`, `profile-account` (accounts server only, see below), `profile-data`, `profile-delete-confirm`, `account-delete-confirm` |
| Ride | `ride-hud` (reference, unchanged), `ride-view-popover`, `ride-menu-overview`, `ride-menu-view` (+`-end`), `ride-menu-vehicle`, `ride-menu-race`, `ride-menu-events`, `ride-menu-training`, `ride-menu-goals`, `ride-menu-settings`, `finish-confirm` |
| Dialogs | `finish-summary` (click `#finish-ride`, then `#finish-confirm-ok`), `workout-summary`, `pin-dialog` (storage preset: a second rider with a PIN), `afk-prompt` (`unhide`), `ride-loading` and `world-loading` (`unhide`) |

- [ ] **Step 1: Write the entries.** For each one, run `--only <name> --sizes phone` against 8095 and look at it until it shows the intended state. The rider picker's items have no ids, so use `{"click": "#rider-picker button", "nth": 0}` and so on.
- [ ] **Step 2: Shoot before.** Create a detached worktree at the branch point and copy in the tooling files from Tasks 1–3: `git worktree add --detach /root/projects/Open-Ride-menu-before 347037aa`, then copy `menuShotList.mjs`, `menuShots.mjs`, `menuShotPairs.mjs` and `menuShots.json` into its `client/`. Run a second server on 127.0.0.1:8096 from that worktree's static and routes dirs (same binary as 8095), then shoot every state at desktop and phone into `~/.cache/openradlr/screenshots/menu-rework/before/`. For `profile-account`, run the server with the accounts settings from `tools/dev-id.sh`. If it can't be reached on either side, drop the entry and note that in the PR body.
- [ ] **Step 3: Check the folder:** `ls before | wc -l` should equal 2 × the number of entries. Open five at random and check that each shows the state its name says.
- [ ] **Step 4: Commit** `test(client): List every menu, page and dialog to shoot`. Keep the before worktree until Task 17.

### Task 4: The kit in the app

**Files:**
- Create: `client/public/menu.css` (from `.claude/skills/openradlr-menu-ui/kit.css`, without the preview-only rules `.m-todo`, `.m-hud-top*` and `.m-level*`), `client/test/menuCss.test.js`
- Modify: `client/public/index.html:16` (add `<link rel="stylesheet" href="menu.css" />` after `styles.css`), `client/public/sw.js:9` (add `"/menu.css"` to `SHELL`), `.claude/skills/openradlr-menu-ui/SKILL.md`, `AGENTS.md`, `~/.cache/openradlr/ui-preview/build.py` (read the kit from `client/public/menu.css`)
- Delete: `.claude/skills/openradlr-menu-ui/kit.css`

**Interfaces:**
- Produces: `menu.css`, the one stylesheet every later task adds to. Later tasks put new kit rules into it, in its numbered sections, never into `styles.css`. `.m-achv`, the achievement-progress pill on the Look stage, replaces `.m-level` and is added in Task 7.

- [ ] **Step 1: Write the failing test `menuCss.test.js`** (it reads the file with `fs`):
  - `menu.css has no selector twice in the same scope`: strip comments, collect each rule's selector list per `@container`/`@media` scope, and assert there are no duplicates.
  - `every --m- variable used is defined in :root`.
  - `segments never wrap`: the `.m-seg` rule contains `flex-wrap: nowrap`.
  - `menu.css only uses the kit's breakpoints`: every `@container` width is in `{1200, 860, 640}` and there are no `@media (max-width` or `(pointer` queries.
- [ ] **Step 2: Run it.** It fails with ENOENT.
- [ ] **Step 3: Create `menu.css`** and add `flex-wrap: nowrap` to `.m-seg` if the kit lacks it. Link it and add it to the SW shell. In `SKILL.md`, every mention of "`kit.css` next to this file" becomes `client/public/menu.css`. Make the same change in `AGENTS.md`'s "Menu design" section and in the spec's "What was decided".
- [ ] **Step 4: Run the test.** Expected: PASS. Shoot `start` at desktop and check that nothing changed (no `m-` class is used yet).
- [ ] **Step 5: Commit** `refactor(client): Load the menu kit's stylesheet in the app`.

### Task 5: One control for choices

**Files:**
- Create: `client/public/js/view/choiceGroup.js`, `client/public/js/view/icons.js`, `client/test/fakeDom.js`, `client/test/choiceGroup.test.js`
- Modify: `client/test/viewPopover.test.js` (import `fakeEl`, `fakeDoc` from `./fakeDom.js`)

**Interfaces:**
- Produces:
  - `createChoiceGroup({ root, kind, options, value, onPick, label, doc = document })`.
    - `kind` is `"seg"`, `"cards"` or `"swatches"`.
    - `options` is `[{ id, label, art?: string /* img src or svg markup */, sub?: string, colour?: string, locked?: boolean, hint?: string }]`.
    - It returns `{ set(value): void, setOptions(options, value): void, get value(): string, dispose(): void }`.
    - `root` gets class `m-seg`, `m-cards` or `m-swatches`, `role="group"` and `aria-label=label`.
    - Each option is a `<button type="button" data-id>` with `aria-pressed`. A card has `.m-art` (an `<img alt="">` or the SVG) plus label and `<small>` sub. A swatch has `style="--sw: colour"` and `aria-label`.
    - A locked option gets `aria-disabled="true"`, a lock icon and its `hint` in a `.m-unlock` span (lemon). Clicking it writes `label: hint` into a `.m-note` with `aria-live="polite"` placed after the group, and does not call `onPick`.
  - `icon(name: string) → string`: SVG markup, `aria-hidden="true"`, 24 viewBox, stroke 2. Names: `close`, `back`, `chevron`, `lock`, `overview`, `view`, `bike`, `race`, `events`, `training`, `goals`, `settings`, `look`, `trophy`, `boards`, `rides`, `account`, `data`, `play`, `shuffle`, `rotate`. Use the preview's `P` set from `src.html` where it has one.

- [ ] **Step 1: Move `fakeEl`/`fakeDoc`/`fakeNarrow`** out of `viewPopover.test.js` into `test/fakeDom.js`, unchanged, then run `viewPopover.test.js`. Expected: PASS.
- [ ] **Step 2: Write the failing tests** in `choiceGroup.test.js`:
  - `renders one pressed button per option`: 3 options with value `"b"` give `aria-pressed` values `["false","true","false"]`.
  - `a click picks and moves the pressed state`: click on `"c"` gives `onPick` calls `[["c"]]` and `value === "c"`.
  - `a click on the pressed option does not pick again`: `onPick` is not called.
  - `a locked option says what unlocks it and never picks`: click on a locked option leaves `onPick` uncalled, makes `.m-note` text `"Lemon helmet: unlock with Climber"` and not hidden, and its button has `aria-disabled="true"`.
  - `set() moves the pressed state without picking`.
  - `setOptions() replaces the buttons and keeps listeners to one per button`.
  - `cards carry their picture with an empty alt`: `img.alt === ""` and `img.src === "img/choices/season-winter.webp"`.
  - `dispose removes the listeners`.
- [ ] **Step 3: Run them.** They fail because the module is missing.
- [ ] **Step 4: Implement `choiceGroup.js` and `icons.js`.** Use one click listener on `root` (delegation via `event.target.closest("button")`). The fake DOM needs `closest`: add it to `fakeDom.js`, walking `parent`.
- [ ] **Step 5: Run `choiceGroup.test.js` and `viewPopover.test.js`.** Expected: PASS.
- [ ] **Step 6: Commit** `feat(client): Add one control for segment, card and colour choices`.

### Task 6: The shared menu frame

**Files:**
- Modify: `client/public/index.html` (`#profile-dialog` around lines 554–570, `#menu` around lines 1202–1220), `client/public/js/view/menuDialog.js`, `client/test/menuDialog.test.js`, `client/public/js/main.js` (the nav status texts it already writes into `.menu-nav-status`), `client/public/js/i18n/{en,de}.js`, `client/public/styles.css` (remove `.menu-dialog`, `.menu-backdrop`, `.menu-card`, `.menu-head`, `.menu-nav*`, `.menu-back` once unused)

**Interfaces:**
- Consumes: `icon()` (Task 5).
- Produces: a markup skeleton that every profile and ride-menu page task fills in:

  ```html
  <div id="menu" class="menu-dialog m-host" role="dialog" ... hidden>
    <div class="m-world-dim" data-menu-backdrop></div>
    <div class="m-screen m-glass">
      <header class="m-screen-head"><div><p class="m-eyebrow">…</p><h2 class="m-display">…</h2></div>
        <div id="menu-strip" class="m-live">…</div><button class="m-btn m-icon-btn" data-menu-close>…</button></header>
      <nav class="m-nav"><button id="menu-nav-view" data-menu-nav="view">{icon}<span class="m-n-title" id="menu-nav-view-title"></span><span class="m-n-status menu-nav-status"></span></button>…</nav>
      <main class="m-main"><div class="menu-page" data-menu-page="view" …><header class="m-page-head">…</header><div class="m-panels">…</div></div>…</main>
      <footer class="m-screen-foot">… one .m-btn.m-primary …</footer>
    </div>
  </div>
  ```

  `.menu-dialog` stays only as a hook for JS and tests, with no CSS. `.m-host` here is `position: fixed; inset: 0`; add the rule `.menu-dialog.m-host` to `menu.css`. The ride menu's primary is "Ride on" (closes) and the profile's is "Done" (closes).
- `createMenuDialog` changes:
  - It sets `aria-current="page"` on the open page's nav button and removes it from the rest.
  - On a narrow screen it opens a page (the last one, or the first), never the list, because the bottom tab bar is the list.
  - It calls `navEl.scrollIntoView?.({ block: "nearest", inline: "nearest" })` on the current nav button when the page changes.
  - `data-menu-back` and the `"list"` screen go away. Back through the stack closes the dialog at any width.

- [ ] **Step 1: Change the tests in `menuDialog.test.js`:**
  - Replace `open shows the overview first on a wide screen and the page list on a narrow one` with `open shows the first page at any width`.
  - Delete the tests that only exist for the list screen: `going narrow with no page selected…`, `a nav entry opens its page, back returns to the list…` (keep its backdrop assertion as `the backdrop closes`), `on a narrow screen a nav entry moves focus to the page's back button`, `back to the list focuses the entry…`, `back through the stack on a narrow screen: page to list, then closed`.
  - Add `the open page's nav entry is aria-current`: open `view`, then `vehicle` has `aria-current="page"` and `view` has it removed.
  - Add `changing page scrolls its nav entry into view`: the fake `scrollIntoView` was called once on the `race` entry.
  - Add `back through the stack closes at any width`.
- [ ] **Step 2: Run them.** The new ones fail.
- [ ] **Step 3: Implement the `menuDialog.js` changes.** Update its header comment, which lists the hooks.
- [ ] **Step 4: Run `menuDialog.test.js`.** Expected: PASS.
- [ ] **Step 5: Re-mark the two dialogs' frames** (head, nav with icons, foot) and leave each page's inner markup as it is for now. Write eyebrows and nav statuses with `t()`: ride eyebrow "route name · Riding", profile eyebrow "Your profile". Add the keys to `en.js` and `de.js`.
- [ ] **Step 6: Shoot `ride-menu-overview` and `profile-overview` at 3 sizes and in de.** Check: the frame matches the preview, the pages still work and look old inside, the phone bottom bar scrolls, and the current tab is visible.
- [ ] **Step 7: Run all client tests** (`node --test "test/**/*.test.js"`, because the frame touches main.js), then commit `feat(client): Put the profile and ride menus in the game's menu frame`.

---

## Phase 2: Profile menu

From here on, each page task follows the same loop. **(a)** Map every control on the page to the skill's control table and write the decision into the task's commit body. **(b)** Write failing tests for any changed JS. **(c)** Re-mark the page in `.m-page-head` plus `.m-panels`. **(d)** Move the select call sites in `main.js` to `createChoiceGroup`. **(e)** Remove the old CSS. **(f)** Shoot the task's states at 3 sizes plus de and look at them. **(g)** Run the touched tests, then commit. Only the decisions follow.

### Task 7: Look as a character screen

**Files:**
- Modify: `client/public/js/view/lookPage.js`, `client/test/lookPage.test.js`, `index.html` (`data-menu-page="look"`, lines 650–661), `main.js` (the Look wiring), `menu.css` (`.m-achv`), i18n

**Interfaces:**
- Consumes: `createChoiceGroup`, `icon` (Task 5); `LOOK_GROUPS`, `lookPageModel` (existing).
- Produces:
  - `lookPageModel(choice, earned, units)`: each slot gains `control: "seg" | "cards" | "swatches" | "range"`. Colour and skin slots are `swatches`. A range is `range`. Otherwise it is `seg` when `options.length <= 5` and no label is over 14 characters in en, else `cards` (text cards; no per-piece renders in this PR).
  - `achievementProgress(earned: Record<string, number>) → { earned: number, total: number }`. Secret achievements count in `total` only once earned.
  - `renderLookPage(container, model, onPick, { focus, tab = "body", onTab })` renders `.m-tabs` (one per `LOOK_GROUPS` entry: Body / Kit / Head / Bike, `role="tablist"`, `aria-selected`) and the active group's slots as `.m-field`s.
- Markup: `.m-look` holds a `.m-look-stage` and a `.m-look-side`. The stage contains `#look-preview`, `#look-no-preview`, the `.m-achv` pill ("12 of 40 achievements"), `#look-surprise` as a secondary `.m-btn` with the `shuffle` icon, and the rotate hint. The side contains the tabs and `#look-choices` in `.m-look-options`. Use `.m-main.m-look-main` for the page.

- [ ] Tests:
  - `slots pick their control by kind and count`. Use the real `LOOK_SLOTS`: assert `skin` is `swatches`, `height` is `range`, and every non-colour slot with ≤5 short options is `seg`.
  - `achievementProgress counts secrets only once earned`.
  - `the active tab shows only its group's slots`.
  - `a tab click reports the tab and does not pick`.
  - `a locked piece keeps its unlock hint` (through `choiceGroup`, as in Task 5).
  - Keep the existing focus test: after a pick, focus is on the picked button.
- [ ] `main.js` keeps the open tab across re-renders: a pick re-renders with the same tab.
- [ ] Shots: `profile-look` and `profile-look-end` at 3 sizes, de, and a no-WebGL check (launch with `--disable-gl` once). The stage and options must not overlap at any size. On phone the stage is 300px on top.
- [ ] Commit `feat(client): Make Look a character screen with tabs, cards and swatches`.

### Task 8: Goals, Overview, Achievements

**Files:** `index.html` (those three pages and `#goal-form`), `main.js`, `view/goalsView.js`, `view/achievementsView.js`, `view/profilePage.js` and their tests, i18n, `styles.css`

- [ ] Decisions:
  - `goal-kind`, `goal-metric` and `goal-image` (3 options each) become `.m-seg`.
  - Goal cards and achievement tiles become `.m-panel.m-glass` items with an `<h3>` in sentence case.
  - Locked achievements use the locked style (lemon "what to do") instead of grey.
  - Overview figures go into `.m-panels`.
  - "Set a goal" is the page's secondary button. The screen's one primary stays "Done".
- [ ] Tests: wherever a view module now builds kit markup, update its existing test's selectors. Add a test only for changed behaviour (for example, `goal-kind` seg picks write the same goal form state as the select did; test through `goalsView` if it owns that).
- [ ] Shots: `profile-goals`, `profile-goal-form`, `profile-overview`, `profile-achievements`.
- [ ] Commit `feat(client): Restyle goals, overview and achievements in the menu style`.

### Task 9: My boards, Rides, Account, Your data, delete confirms

**Files:** `index.html` (the `boards`, `rides`, `account` and `data` pages; `#account-delete-confirm`; `#delete-confirm` at line 1520), `view/myBoardsView.js`, `view/accountView.js`, `view/deleteConfirm.js` and their tests, `main.js`, i18n, `styles.css`

- [ ] Decisions:
  - The board form's file input is a `.m-btn` label.
  - The ride list is rows in one `.m-panel` (date, route, km, actions as `.m-icon-btn`).
  - Account rows become `.m-field`s with a `.m-btn` each.
  - `#account-delete-confirm` and `#delete-confirm` become `.m-confirm` over an `.m-confirm-scrim`: a display title as a question, one sentence, then the buttons with the safe one first (Cancel, then Delete with `.m-btn.m-danger`; add `.m-danger` to `menu.css` next to `.m-primary`).
  - `#delete-confirm-tick` becomes an `.m-switch`, and the export button stays secondary.
- [ ] Tests: `deleteConfirm.test.js` keeps passing (ids unchanged). Add `the delete button stays disabled until the switch is on` if the tick becomes a switch in `deleteConfirm.js`.
- [ ] Shots: `profile-boards`, `profile-rides`, `profile-account`, `profile-data`, `profile-delete-confirm`, `account-delete-confirm`.
- [ ] Commit `feat(client): Restyle boards, rides, account, data and delete confirms`.

---

## Phase 3: Ride menu

### Task 10: View page and the quick sheet

**Files:**
- Create: `client/public/js/view/viewChoices.js`, `client/test/viewChoices.test.js`, `client/public/img/choices/camera-{chase,close,drone,side,seat,wide,coach}.webp`
- Modify: `view/viewPopover.js`, `test/viewPopover.test.js`, `index.html` (`data-menu-page="view"`, `#view-popover`), `main.js` (`layout-mode`, `quality-mode`, `time-mode`, `biome-mode`, `menu-weather` call sites), i18n, `styles.css` (`.view-popover*`, `.view-row*`)

**Interfaces:**
- Consumes: `createChoiceGroup` (Task 5); `viewControls({ studio })` (existing); `seasonChoices()`, `weatherChoices()`.
- Produces:
  - `viewSections(controls, { full: boolean, selected: () => Record<kind,string> }) → [{ kind, title, control: "cards"|"seg"|"switch", options: [{id,label,art?,sub?,locked?}] }]`. Kinds are `camera`, `layout`, `mode`, `time`, `season`, `weather`, `graphics`, `fps`, with the same visibility rules `viewPopover` has now (map and side views hide camera and graphics, studio has no layout, an unoffered camera hides the row). `full: false` keeps only `camera`, `mode`, `time` and `season`.
  - Art: camera → `img/choices/camera-<id>.webp` renders; time → `time-<id>.webp` (`day` → `season-summer.webp`; `auto` gets the `rotate` icon SVG); season → `season-<id>.webp` (`auto` the same way); layout → the existing small SVG drawings, restyled to kit strokes. Everything else is a segment or switch.
  - The quick sheet is `#view-popover` with `.m-quick` and a "All view settings ›" `.m-btn` that calls the new `onMore()` option of `createViewPopover`. `main.js` opens the menu at `view`.

- [ ] Render the camera set first with `~/.cache/openradlr/scripts/choices.cjs` (same route point and settings as the season set, one camera each, 320×200 WebP at about 15 KB). Check them side by side. If two cameras look the same from that spot, use the existing SVGs for those two and note that in the commit.
- [ ] Tests in `viewChoices.test.js`:
  - `the quick sheet has fewer sections than the page, same order`.
  - `both mark the same selected value`: the same `selected()` makes the `night` option pressed in both.
  - `the map view hides camera and graphics`.
  - `studio has no layout`.
  - `cards carry renders, day reuses summer`.
- [ ] Update `viewPopover.test.js`. Keep every behaviour test (toggle, stack, focus return, narrow sheet via `data-sheet`) and add `"All view settings" calls onMore and closes the sheet`.
- [ ] Shots: `ride-view-popover` and `ride-menu-view` (+`-end`), 3 sizes plus de. Check that German time-of-day labels fit their cards.
- [ ] Commit `feat(client): Share one set of view controls between the View sheet and the View page`.

### Task 11: Overview, Vehicle, Race, Events, Training, Goals, Settings, finish confirm

**Files:** `index.html` (those ride-menu pages and `#finish-confirm`), `main.js` (`race-laps`, `workout-select`, `menu-biome`, `menu-weather`, `sim-power`, `ride-difficulty`), `view/vehicleView.js`, `view/overviewView.js`, `view/events.js`, `view/workoutView.js` and their tests, i18n, `styles.css`

- [ ] Decisions:
  - `#menu-strip` is the head's `.m-live` (it is already there from Task 6; restyle its cells).
  - `race-laps` becomes `.m-seg` if it has ≤5 options in `main.js`. Otherwise it becomes `.m-cards`.
  - `workout-select` becomes `.m-cards` (name and duration as `sub`), unless `main.js` fills it with more than 20 entries, in which case it stays a `<select>` styled by the kit.
  - `sim-power` and `ride-difficulty` become a range with an `<output>` in the label.
  - Settings `menu-biome` and `menu-weather` are the same `viewSections` season and weather controls as Task 10 (no second style).
  - `#finish-confirm` becomes `.m-confirm` (Cancel first, "Finish ride" primary). `#finish-ride` stays a page button.
- [ ] Tests: update the selectors in the existing view tests. Add `events list renders each event as a card with its start time` only if `events.js` changes its output shape.
- [ ] Shots: all `ride-menu-*` states and `finish-confirm`.
- [ ] Commit `feat(client): Restyle the ride menu's pages and the finish confirm`.

---

## Phase 4: Start menu

### Task 12: Start screen shell, routes and activity tabs

**Files:** `index.html` (`#setup` around lines 221–300), `view/startMenu.js`, `view/menuStage.js`, `test/startMenu.test.js`, `main.js` (`lang-select`, `split-mode`, the join button wiring), i18n, `styles.css` (`.start*`, `.route-list*`, `.activity-tabs*`, `.figure-chips`)

- [ ] Decisions:
  - `#setup` becomes `.m-host` with `#menu-world` as `.m-world` (the island stays live behind it). The head carries the brand, an `.m-seg` for language (2 languages; keep `lang-select` as a `<select>` only if `selector.js` lists more than 5) and the server status as `.m-live`.
  - `#activity-tabs` (Ride / Studio / Workout / Events) becomes `.m-tabs`, not the `.m-nav` rail, because it switches what the main area lists, not a page.
  - The route list becomes `.m-cards` with the route's stats in `sub`. The picked route is `aria-pressed`. `#menu-stage` and `#menu-profile` go in a `.m-panel`. `#route-directions` becomes `.m-seg`.
  - `#join` is the screen's single `.m-btn.m-primary`, worded "Ride {route}" (existing `join.dataset.action` text logic kept).
- [ ] Tests: `startMenu.test.js` must keep passing. Add `the picked route's card is pressed` if route rendering moves into `startMenu.js`.
- [ ] Shots: `start`, `start-route-picked`, `start-studio`, `start-workout`, `start-events`.
- [ ] Commit `feat(client): Put the start menu on the menu frame with route cards and activity tabs`.

### Task 13: Rider form, picker, how you ride, settings, advent, unfinished ride, screens dialog

**Files:** `index.html` (`#profile-form`, `#rider-switcher`, `#rider-picker`, the device lines, `#start-settings`, `#advent`, `#unfinished`, `#screens-dialog`), `view/riderSwitcher.js`, `view/deviceSetup.js`, `view/adventView.js`, `view/screensDialog.js` and their tests, `main.js` (`start-biome`, `start-camera`, `start-graphics`, `start-time`, `start-view`, `start-weather`, `start-fps` in `initViewSettings` and `initSeasonPicker`), i18n, `styles.css`

- [ ] Decisions:
  - The rider form is an `.m-panel.m-glass` in the right column, which stacks under the routes on phone.
  - `#rider-switch` is a large row (initial, name, status, chevron). `#rider-picker` is an `.m-quick`-style list: Profile, Look and Add rider as rows with icons.
  - How you ride (`#use-simulated`, trainer and paddles) becomes `.m-cards` with SVG art (abstract choices).
  - `#start-settings` uses the same `viewSections(controls, { full: true })` as Task 10. `initViewSettings` builds them with `createChoiceGroup` instead of `fill()`, keeping `applyMenuViewSetting(kind, value)` as the single handler. `start-fps` becomes an `.m-switch`.
  - Advent and unfinished ride become `.m-panel` banners with one secondary `.m-btn` each.
  - `#screens-dialog` becomes `.m-confirm`-style sheet markup inside its `<dialog>`.
- [ ] Tests: `riderSwitcher.test.js`, `deviceSetup.test.js`, `adventView.test.js` and `screensDialog.test.js` stay green with updated selectors. Add `start settings and the ride's View page press the same stored camera` to `viewChoices.test.js` if `initViewSettings` uses a helper exported from there.
- [ ] Shots: `start-rider-picker`, `start-settings`, `start-advent`, `start-unfinished`, `screens-dialog`.
- [ ] Commit `feat(client): Restyle the rider form, picker, ride setup and start banners`.

---

## Phase 5: Dialogs and loading screens

### Task 14: Ride finish summary and workout summary

**Files:** `index.html` (`#finish` around lines 1421–1485, `#workout-summary` at 913), `menu.css` (new `.m-modal`: centred `.m-glass` card, max-width 720px, scrolls inside, becomes a bottom sheet on phone like `.m-confirm`; add it to the preview's `src.html` and to `SKILL.md`'s recipe), `view/splitsView.js`, `view/stravaUploadView.js`, `view/rideFiles.js` and their tests, i18n, `styles.css` (`.modal*`)

- [ ] Decisions:
  - The title is `.m-display` ("Ride complete"). `#finish-summary` figures become `.m-live`-style cells. Chart and splits go in `.m-panel`s. The Strava and files sections are secondary rows.
  - The one primary is "Back to menu" or "Ride again" per the existing `modal-nav` buttons. Every other button is secondary.
  - The workout summary uses the same layout.
- [ ] Shots: `finish-summary` (+`-end`), `workout-summary`.
- [ ] Commit `feat(client): Restyle the ride and workout summaries`.

### Task 15: PIN, still-riding prompt, loading screens

**Files:** `index.html` (`#pin-dialog` at 1506, `#afk-prompt` at 1489, `#loading` at 827, `#world-loading` at 852), `view/pinDialog.js`, `view/loadingScreen.js`, `test/pinDialog.test.js`, `test/afkPrompt.test.js`, `test/loadingScreen.test.js`, i18n, `styles.css` (`.delete-confirm`, `.delete-card`, `.pin-*`, `.afk-prompt`, `.loading-screen*`)

- [ ] Decisions:
  - PIN and AFK prompt become `.m-confirm`. The PIN input is one large field: `--m-t-xl` digits, letter-spaced.
  - Loading screens keep their content and progress logic. Text moves to kit type, the bar to accent on `--m-glass-2`, and the backdrop to `.m-world` plus scrim. They are not `.m-screen`s.
- [ ] Shots: `pin-dialog`, `afk-prompt`, `ride-loading`, `world-loading`.
- [ ] Commit `feat(client): Restyle the PIN, still-riding and loading screens`.

---

## Phase 6: Finish

### Task 16: Remove what nothing uses

**Files:** `client/public/styles.css`, `client/test/menuCss.test.js`

- [ ] For each old menu class (`menu-*`, `panel`, `card`, `modal*`, `view-row*`, `look-*`, `start-*`, `route-*`, `figure-chips`, `delete-*`, `afk-*`, `pin-*`, `loading-*`), run `grep -rn "<class>" client/public --include=*.html --include=*.js`. If nothing uses it, delete the rule set. Keep anything the HUD, cockpit or workbench still uses.
- [ ] Add a test to `menuCss.test.js`, `no menu markup carries an old menu class`: read `index.html`, find every element inside `#setup`, `#profile-dialog`, `#menu`, `#view-popover` or a dialog id above (use a regex over the opening tags between those ids' start and end markers), and assert that none has a class from the removed list. If this proves brittle against the real HTML, assert instead that `styles.css` no longer defines those selectors.
- [ ] Run `make check` in Docker. Expected: lint and all tests pass.
- [ ] Commit `refactor(client): Remove the old menu styles`.

### Task 17: After shots, pairs, PR

- [ ] Shoot every state on the branch (8095) into `after/` at desktop and phone. Run `menuShotPairs.mjs` into `pairs/`. Open every pair and look for regressions: overlap, clipping, blank areas, a state that no longer shows what its name says. Fix, re-shoot, re-pair.
- [ ] Also shoot every state at tablet and in de (not uploaded) and look at them.
- [ ] Push: `git push -u origin design/menu-style`.
- [ ] Upload each pair: `gh api -X PUT repos/Lethonium/OpenRadlr/contents/menu-rework/<file> -f message="Menu rework screenshots" -f branch=pr-screenshots -f content="$(base64 -w0 <file>)"`. For a re-upload, also pass `-f sha=<current sha>`.
- [ ] Open the PR with `gh pr create --base main --head design/menu-style --assignee RalfLeonFasler --title "feat(client): Give every menu the game's look, on desktop, tablet and phone"`. The body follows the repo's PR template if one exists. It has: why (two sentences from the spec); what changed per menu; one `##` section per menu (Start, Profile, Ride menu, Dialogs) with a `<details><summary>state name</summary>` per state holding the desktop pair and the phone pair as images from `https://raw.githubusercontent.com/Lethonium/OpenRadlr/pr-screenshots/menu-rework/<file>`; how to iterate (`make menu-shots ARGS="--only <name>"`); what was not shot and why (e.g. `profile-account` if dropped). End with `🤖 Generated with [Claude Code](https://claude.com/claude-code)`. Never merge it.
- [ ] Remove the before worktree: `git worktree remove /root/projects/Open-Ride-menu-before`.
- [ ] When the owner says the PR is done, remove the `ui-preview` container, the Caddy `/ui-preview/*` route (then `docker compose restart caddy`) and the ufw rule for 8084, and update the memory note `menu-rework.md`.
