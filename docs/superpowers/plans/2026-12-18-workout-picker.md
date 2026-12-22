# Workout Picker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the Training page's card grid with a list + detail workout picker whose Start button is the ride menu's always-visible footer primary.

**Architecture:** A new view module `client/public/js/view/workoutPicker.js` holds pure helpers (rows, detail, start label) and one DOM renderer for the list; the composition root `main.js` keeps the selection in `app.workoutPick` and wires rows, the detail panel, the FTP test and the footer button. Step 2 (start menu) will mount the same module.

**Tech Stack:** Plain ES modules, no build; `node --test` with fake DOM elements; CSS kit in `client/public/menu.css`.

**Spec:** `docs/superpowers/specs/2026-12-18-workout-picker-design.md`

## Global Constraints

- Menu rules: `.claude/skills/openradlr-menu-ui/SKILL.md` — kit tokens only (`--m-s*`, `--m-t-*`, `--m-r-*`, `--m-tap` 48px), selected = accent via `aria-pressed="true"`, **exactly one visible `.m-primary`** in the footer, container breakpoints 1200/860/640 only, no new `@media (pointer…)`.
- Every visible string via `t()` / `data-i18n`, keys in **en, de, fr, es** (ADR 0017).
- No duplicate selectors or overridden properties in a stylesheet. ESLint only, never Prettier.
- A tap on a row never starts a workout.
- Run Node tooling in Docker (repo root mounted): `docker run --rm -v "$PWD":/w -w /w/client node:22-alpine node --test test/workoutPicker.test.js`.

## Review Focus

- **A workout or FTP test already running when the menu opens:** list hidden, footer says "Ride on", running controls shown. → Task 1 `startLabel` busy test.
- **An imported .zwo with a long name or no description:** row still one tap target, detail shows no empty description line. → Task 1 `pickerDetail` test with `description: ""`.
- **Selection pointing at nothing** (index past the list after a reload of `app.workouts`): falls back to the first workout, never `undefined`. → Task 1 `pickerDetail` fallback test.
- **Studio rides:** the Training panel is `route-only`; the footer must not show "Start …" there. → Task 1 `startLabel` with `page: "training", studio: true`.
- **German labels** ("Workout starten: Rønnestad 30/15") must not overflow the footer button on a phone. → Task 3 screenshot with `de`.

---

### Task 1: Pure picker helpers + list renderer

**Files:**
- Create: `client/public/js/view/workoutPicker.js`
- Test: `client/test/workoutPicker.test.js`
- Modify: `client/public/js/i18n/{en,de,fr,es}.js`

**Interfaces:**
- Produces:
  - `FTP_ROW = "ftp-test"`, `IMPORT_ROW = "import"` (row ids; workouts use `String(index)`).
  - `pickerRows(workouts, selectedId) -> {id, name, minutes, selected}[]` — one per workout (name via `workoutName`, minutes = `Math.round(totalDuration/60)`), then the FTP row (name `t("ftp.ramp.name")`, minutes `null`), then the import row (name `t("drawer.importZwo")`, minutes `null`, never selected).
  - `resolvePick(workouts, selectedId) -> string` — `selectedId` if it is `FTP_ROW` or a valid index, else `"0"`.
  - `pickerDetail(workouts, selectedId) -> {kind: "workout", workout, name, summary, description} | {kind: "ftp"}` — uses `resolvePick`; `summary = t("workout.picker.summary", {min, peak})` with `peak = Math.round(100 * max(from,to over segments))`; `description` is `workoutDescription(workout)` or `""`.
  - `startLabel({page, selectedId, workouts, busy, studio}) -> string | null` — `null` unless `page === "training" && !busy && !studio`; FTP row → `t("workout.picker.startFtp")`; else `t("workout.picker.start", {name})`.
  - `renderWorkoutRows(listEl, rows, {onPick, doc = document})` — replaces children with one `<button type="button" class="m-wrow">` per row, `aria-pressed` = selected, `data-row` = id, a name span and (if minutes) a `"{n} min"` span; click calls `onPick(id)`.

- [ ] **Step 1: Write the failing tests** in `client/test/workoutPicker.test.js` (copy the `fakeEl`/`doc` helper from `test/workoutCards.test.js`):

```js
const workouts = [...PRESET_WORKOUTS];
test("rows list the workouts, then the FTP test, then import", () => {
  const rows = pickerRows(workouts, "1");
  assert.equal(rows.length, workouts.length + 2);
  assert.deepEqual(rows[1], { id: "1", name: "Sweet Spot 3×8", minutes: 51, selected: true });
  assert.equal(rows.at(-2).id, FTP_ROW);
  assert.equal(rows.at(-1).id, IMPORT_ROW);
  assert.equal(rows.filter((r) => r.selected).length, 1);
});
test("the import row is never selected", () => assert.equal(pickerRows(workouts, IMPORT_ROW).at(-1).selected, false));
test("a pick past the list falls back to the first workout", () => assert.equal(resolvePick(workouts, "99"), "0"));
test("detail of a workout has its summary with the peak target", () => {
  const d = pickerDetail(workouts, "0");
  assert.equal(d.kind, "workout");
  assert.equal(d.summary, "45 min · peaks at 75 % FTP");
});
test("an imported workout without description has an empty one", () => {
  const own = createWorkout({ name: "Mine", segments: [{ durationS: 600, from: 0.5, to: 0.5 }] });
  assert.equal(pickerDetail([own], "0").description, "");
});
test("the FTP row's detail is the test", () => assert.deepEqual(pickerDetail(workouts, FTP_ROW), { kind: "ftp" }));
test("start label names the workout on the Training page", () =>
  assert.equal(startLabel({ page: "training", selectedId: "1", workouts, busy: false, studio: false }), "Start Sweet Spot 3×8"));
test("start label for the FTP row", () =>
  assert.equal(startLabel({ page: "training", selectedId: FTP_ROW, workouts, busy: false, studio: false }), "Start FTP test"));
test("no start label on other pages, while busy or in the studio", () => {
  const base = { selectedId: "0", workouts, busy: false, studio: false };
  assert.equal(startLabel({ ...base, page: "view" }), null);
  assert.equal(startLabel({ ...base, page: "training", busy: true }), null);
  assert.equal(startLabel({ ...base, page: "training", studio: true }), null);
});
test("tapping a row reports its id and starts nothing", () => {
  const list = fakeEl("div"); const picked = [];
  renderWorkoutRows(list, pickerRows(workouts, "0"), { onPick: (id) => picked.push(id), doc });
  list.children[2].fire("click");
  assert.deepEqual(picked, ["2"]);
  assert.equal(list.children[0].getAttribute("aria-pressed"), "true");
});
```

Check the Endurance 45 peak against `PRESET_WORKOUTS[0]` (segments end at 0.75 → 75 %); adjust the expected value only if the preset differs.

- [ ] **Step 2: Run to see them fail** — `node --test test/workoutPicker.test.js` → FAIL, module not found.

- [ ] **Step 3: Add i18n keys** in all four dictionaries, next to `workout.lib.*`:

| key | en | de | fr | es |
|---|---|---|---|---|
| `workout.picker.summary` | `{min} min · peaks at {peak} % FTP` | `{min} min · bis {peak} % FTP` | `{min} min · jusqu'à {peak} % de la FTP` | `{min} min · hasta {peak} % del FTP` |
| `workout.picker.start` | `Start {name}` | `{name} starten` | `Lancer {name}` | `Empezar {name}` |
| `workout.picker.startFtp` | `Start FTP test` | `FTP-Test starten` | `Lancer le test FTP` | `Empezar test FTP` |
| `workout.picker.back` | `All workouts` | `Alle Workouts` | `Toutes les séances` | `Todos los entrenamientos` |
| `workout.picker.list` | `Workouts` | `Workouts` | `Séances` | `Entrenamientos` |

- [ ] **Step 4: Implement** the signatures above in `client/public/js/view/workoutPicker.js`, using `element` from `./dom.js` like `workoutCards.js`, `textContent` only.

- [ ] **Step 5: Run** `node --test test/workoutPicker.test.js test/i18nParity.test.js` → PASS.

- [ ] **Step 6: Commit** — `feat(client): Add the workout picker's rows, detail and start label`.

### Task 2: Training page markup, CSS and wiring

**Files:**
- Modify: `client/public/index.html` (Training page, ride menu footer)
- Modify: `client/public/js/main.js` (`initTraining`, `renderWorkoutOptions`, `renderWorkoutDescription`, `renderTraining`, `renderFtpTest`, the `upgradeOnce($("workout-select"))` line, `createMenuDialog` `onPage`)
- Modify: `client/public/menu.css` (new section), `client/public/styles.css` (drop `.workout-picker`, `.workout-picker select`, `.ftp-test`, `.ftp-test h3` once unused)
- Modify: `client/public/js/i18n/{en,de,fr,es}.js` (remove `drawer.startWorkout`, now unused)
- Test: `client/test/i18nHtml.test.js` (existing, must stay green)

**Interfaces:**
- Consumes: everything Task 1 produces.
- Produces: `app.workoutPick` (string row id, default `"0"`); `renderWorkoutPicker()` and `renderMenuStart()` in `main.js`.

- [ ] **Step 1: Markup.** In `#training-panel` keep the mode segment and the ERG rows. Replace `#ftp-test` + `#workout-picker` with:

```html
<div id="workout-picker" class="m-workouts">
  <div id="workout-rows" class="m-wlist" role="group" aria-label="Workouts" data-i18n-attr="aria-label:workout.picker.list"></div>
  <section id="workout-detail" class="m-wdetail">
    <button type="button" id="workout-detail-back" class="m-btn m-wback" data-i18n="workout.picker.back">All workouts</button>
    <div id="workout-info">
      <h3 id="workout-detail-name"></h3>
      <p id="workout-detail-summary" class="m-hint"></p>
      <canvas id="workout-preview" class="canvas-workout-preview" …existing aria…></canvas>
      <p id="workout-description" class="m-hint"></p>
    </div>
    <div id="ftp-test" hidden> …existing ftp-test children unchanged… </div>
  </section>
  <input id="workout-file" … unchanged … hidden />
</div>
```

Remove `#workout-select`, `#workout-start`, `#workout-import`. `#workout-running` stays after the picker. In the footer, before the "Ride on" button, add `<button type="button" id="menu-foot-start" class="m-btn m-primary" hidden></button>` and give the Ride on button `id="menu-foot-ride-on"`.

- [ ] **Step 2: CSS** (new `menu.css` section "Workout picker"):
  - `.m-workouts`: grid, columns `minmax(200px, 1fr) 2fr`, gap `--m-s4`.
  - `.m-wrow`: full-width row button, min-height `--m-tap`, flex space-between, radius `--m-r-sm`, fill `--m-glass-2`; `[aria-pressed="true"]` accent border/text like `.m-card`.
  - `.m-wdetail .canvas-workout-preview` height 120px (override in the kit file only; remove the old 56px rule from `styles.css` only if nothing else uses the class — the HUD's `.canvas-workout` stays).
  - `.m-wback` hidden by default.
  - In `@container app (max-width: 640px)`: `.m-workouts` one column; `.m-wdetail` hidden unless `.m-workouts[data-detail-open]`; then it is an absolutely positioned bottom sheet (`inset: auto 0 0 0`, max-height 70%, `--m-glass`, radius `--m-r-lg --m-r-lg 0 0`, overflow auto) and `.m-wback` shows.

- [ ] **Step 3: Wiring in `main.js`.**
  - Delete `upgradeOnce($("workout-select"), …)`, `renderWorkoutOptions`, the select listeners and the `#workout-start`/`#workout-import` handlers; keep the `#workout-file` change handler, but on success `app.workoutPick = String(app.workouts.length - 1)` and call `renderWorkoutPicker()`.
  - `renderWorkoutPicker()`: `renderWorkoutRows($("workout-rows"), pickerRows(app.workouts, app.workoutPick), { onPick })` where `onPick(id)`: `IMPORT_ROW` → `$("workout-file").click()`; else set `app.workoutPick = id`, set `#workout-picker` `data-detail-open`, re-render. Then fill the detail from `pickerDetail`: workout kind → `#workout-info` shown, `#ftp-test` hidden, name/summary/description (hide the description `<p>` when empty), `drawWorkoutPreview`; ftp kind → the reverse and `renderFtpTest()`. End with `renderMenuStart()`.
  - `#workout-detail-back` click removes `data-detail-open`.
  - `renderMenuStart()`: `label = startLabel({ page: app.menuDialog?.page, selectedId: app.workoutPick, workouts: app.workouts, busy: Boolean(app.training?.workout) || app.ftpTest?.state !== "idle", studio: Boolean(app.studio) })`; `#menu-foot-start` hidden = `!label`, text = label; `#menu-foot-ride-on` hidden = `Boolean(label)`.
  - `#menu-foot-start` click: FTP row → `app.ftpTest.begin()`; else `app.training.startWorkout(workout)` + the existing `notify(t("training.started", …))`; then `closeMenu()`.
  - `onPage` in `createMenuDialog`: add `renderMenuStart()`. `renderTraining`: replace the `workout-picker` hidden line with `$("workout-rows").hidden = running || testing`, keep the detail visible while testing (FTP steps) and hidden while a workout runs; call `renderMenuStart()`.
  - `renderFtpTest`: the primary button is hidden when `entry.id === "begin"` (the footer starts the test); drop the studio `disabled` line (the footer handles studio).
  - When a test or workout starts from the footer while the FTP row is selected, the detail must show the test steps: `renderTraining` forces the FTP detail when `testing`.

- [ ] **Step 4: Remove `drawer.startWorkout`** from the four dictionaries; delete the now-unused `styles.css` rules.

- [ ] **Step 5: Run** `node --test "test/**/*.test.js"` and `npx eslint .` (in the Docker node image, repo root mounted) → all PASS, no lint errors.

- [ ] **Step 6: Commit** — `feat(client): Pick a workout from a list and start it from the menu's footer`.

### Task 3: Look at it, then the PR

**Files:** none in the repo (screenshots go to `~/.cache/openradlr/screenshots/`).

- [ ] **Step 1:** Run a server from this worktree on a free port (memory: don't touch the user's 8080; reuse the built `server/target/debug/openradlr-server` with `OPENRADLR_STATIC_DIR=<worktree>/client/public`, bind `127.0.0.1:8095`).
- [ ] **Step 2:** Playwright script (outside the repo, in the playwright:v1.65.1-noble image, `--network host`): join on `#use-simulated` with the map view, open `#open-menu`, click `[data-menu-nav="training"]`, click the second row; screenshot at 1280×900, 1024×700 and 390×844 (on the phone, after the row tap the sheet must show), and once with `localStorage["openradlr.locale"] = "de"`. Expected: footer reads "Start Sweet Spot 3×8" / "Sweet Spot 3×8 starten", only one orange button, nothing cut off. Click it: menu closes, HUD shows the workout running; reopen Training: list hidden, Skip/Stop shown, footer "Ride on".
- [ ] **Step 3:** Select the FTP row → footer "Start FTP test" → click → warm-up text shows in the detail when the menu reopens.
- [ ] **Step 4:** `make check` equivalent (client tests + lint) once; push `feat/workout-picker`; open the PR titled `fix: Show workouts as a list with a Start button that's always in view` (why: rider feedback), assign RalfLeonFasler, screenshots at 1× via the pr-screenshots branch.
