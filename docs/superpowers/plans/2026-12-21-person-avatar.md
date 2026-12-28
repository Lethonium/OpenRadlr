# The Rider as a Person: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the tube rider with one connected human body, woman or man, slim to heavy, that looks right off the
bike first and then rides, works out and wears everything it can today.

**Architecture:** A generator in `tools/person/` turns MakeHuman's CC0 base mesh into one reduced, dressed body and
writes it as a generated JS module. `rider.js` keeps its bones and posing and draws that body behind a temporary switch,
so the game works with the old rider until the new one has passed the owner's first two gates.

**Tech Stack:** Plain ES modules, Three.js r170, node:test, meshoptimizer 1.3.0 (dev only, generator).

**Spec:** `docs/superpowers/specs/2026-12-21-person-avatar-design.md`

## Global Constraints

- Worktree `/root/projects/Open-Ride-cinematic`, branch `feat/cinematic-mode` (PR #192). Leave alone what is not ours there:
  `openradlr-previewer-cinematic (1).zip`, `bench/groundPatches.js` and the edits in `bench/filmRun.js`, `bench/stills.js`.
- Node only in Docker, repo root mounted. `T` below is
  `docker run --rm -v "$PWD":/w -w /w/client node:22 node --test`. ESLint only, never Prettier.
- A dressed rider without the bike: at most 3,750 triangles.
- The body module: at most 150 kB gzipped. A normal map: 512 px, at most 100 kB each, one per body.
- Texture edge: 256 on Low and for cheap riders, 512 on Medium and High, 1024 on Ultra and Cinematic.
- Heights 1.50–2.05 m, weights 45–120 kg. The 19 `RIG_BONES` keep their names and order.
- No protocol change. `LOOK_SLOTS` only grows at its end.
- UI text in `en`, `de`, `fr`, `es`. MakeHuman (CC0) is credited in `client/public/js/view3d/NOTICE.md`.
- The test code in `~/.cache/openradlr/person-spike` is a reference for the maths, not source to copy in.
- A gate is a stop: send the owner the contact sheet and wait for their yes.

## Review Focus

- A saved look or a rider's code from before `body` existed: that rider stays a man, everything else unchanged (Task 9).
- The extremes, 1.50 m and 120 kg or 2.05 m and 45 kg, on every bike: hands on the grips, feet on the pedals, no broken
  skin (Task 5).
- The normal map fails to load or comes late: the rider is drawn without it, no error and no black skin (Task 5).
- A group of riders coming into reach at once on Ultra: no hitch from kit painting; they show the 256 px kit until the
  sharp one is done (Task 8).
- A rider leaves while their kit is still being painted: painting stops, nothing is written to a freed texture (Task 8).

## Files

| File | Job |
|---|---|
| `tools/person/source.mjs` | Download at a pinned commit, check hashes, parse mesh, shapes, joints, weights |
| `tools/person/fabric.mjs` | Skin to clothed shape, per body |
| `tools/person/reduce.mjs` | One reduced mesh for all shapes, hem loops, shoes, normal maps |
| `tools/person/build.mjs` | Runs it all, writes the assets (`make person`) |
| `tools/person/sheet.mjs` | Contact sheet from the workbench |
| `client/public/js/view3d/assets/riders/person/bodyData.js` | Generated data, base64 |
| `…/person/body.js` | Decodes it; blends a body for a look |
| `…/person/fitMap.js` | For each texel: which part, and where on the body |
| `…/person/head.js` | Sunglasses, straps, hair, moustache |
| `…/person/helmets.js` | All six head pieces |
| `client/public/assets/person/{woman,man}-normal.png` | Surface detail |
| `…/riders/rider.js` | Bones and posing stay; the tube code goes in Task 10 |
| `…/riders/kitPainter.js` | Paints by body position |

---

### Task 1: Bring `main` in and get CI green

**Files:** Modify: `client/public/js/view3d/world.js`, `client/public/js/i18n/{fr,es}.js`, `client/public/index.html`

- [ ] **Step 1:** `git merge origin/main`. In `world.js` keep both sides: `main`'s smoother route switching and the branch's
  Cinematic switches.
- [ ] **Step 2:** Run `T "test/i18n*.test.js"`. Expected: FAIL, "fr has every en key", "es has every en key".
- [ ] **Step 3:** Translate the missing keys, in the tone of the texts around them. Run `npm run preload` in the container.
- [ ] **Step 4:** Full client suite and lint. Expected: all pass.
- [ ] **Step 5:** Commit the merge, then `fix(client): add the Cinematic texts in French and Spanish`. Push; CI is green.

### Task 2: See the rider as a person on the workbench

**Files:** Modify: `rider.js` (workbench part), `client/public/js/workbench.js`. Create: `tools/person/sheet.mjs`.
Test: `client/test/riderRig.test.js`

**Interfaces:**
- Produces: workbench `rider` options `pose: "ride" | "stand" | "wave" | "tpose" | "beside"`, `view: "body" | "head"`.
  `node tools/person/sheet.mjs --out <dir> [--url <workbench>]` writes `sheet-<body>.png`: rows body and head, columns
  front, three-quarter, side, back; then beside and riding.

- [ ] **Step 1: Failing test**

```js
test("the T-pose holds both arms level", () => {
  const { object } = create({ pose: "tpose" });
  const at = (name) => object.getObjectByName(name).getWorldPosition(new THREE.Vector3());
  object.updateMatrixWorld(true);
  for (const side of ["L", "R"]) assert.ok(Math.abs(at(`hand_${side}`).y - at(`upperArm_${side}`).y) < 0.06);
});
test("beside stands the rider next to a bike, feet on the ground", () => {
  const { object } = create({ pose: "beside" });
  assert.ok(object.getObjectByName("bike"));
  assert.ok(Math.abs(new THREE.Box3().setFromObject(object).min.y) < 0.02);
});
```

- [ ] **Step 2:** `T test/riderRig.test.js` fails. **Step 3:** Implement: the T-pose through `poseJoints`, `beside` with the
  bike 0.62 m to the rider's left. **Step 4:** Passes.
- [ ] **Step 5:** Write `sheet.mjs` (Playwright image `v1.65.1-noble`), run it on today's rider, keep the result in
  `~/.cache/openradlr/person/before/`.
- [ ] **Step 6:** Commit `feat(client): show the rider as a person on the workbench`.

### Task 3: The generator reads MakeHuman

**Files:** Create: `tools/person/source.mjs`, `tools/person/files.json` (path and sha256 of each file, the commit),
`client/test/personSource.test.js`. Modify: `.gitignore` (`tools/person/cache/`)

**Interfaces:**
- Produces: `parseMesh(text): {points, uvs, quads}`, `applyShape(points, text, amount)`, `mergeWeights(json): Map[]`
  (MakeHuman's bones onto `RIG_BONES`, at most 4 each, summing to 1),
  `loadSource(): Promise<Source>` with `Source.body(shapes: [name, amount][]): {points, joints}` in body heights, forward +x,
  up +y, right +z, soles at y = 0, crown at y = 1.

- [ ] **Step 1: Failing tests** on a small inline fixture: `parseMesh` keeps only the group `body`; `applyShape` moves the
  named points by `amount`; `mergeWeights` sums finger bones into `hand_L` and gives weights summing to 1 ± 1e-6; a file
  whose hash differs makes `loadSource` throw naming that file.
- [ ] **Step 2:** `T test/personSource.test.js` fails. **Step 3:** Implement. **Step 4:** Passes, with no network in the test.
- [ ] **Step 5:** Run it once for real: man and woman, 13,380 points each, height exactly 1.
- [ ] **Step 6:** Commit `feat(tools): read MakeHuman's CC0 body for the new rider`.

### Task 4: The clothed shape, reduced

**Files:** Create: `tools/person/{fabric,reduce,build}.mjs`, `client/test/personBody.test.js`. Modify: `Makefile` (`person`),
`client/package.json` (devDependency `meshoptimizer` 1.3.0). Generated: `bodyData.js`, both normal maps

**Interfaces:**
- Consumes: `Source` (Task 3).
- Produces: `dress(body, {weights, neighbours}): body` (points moved onto the fabric shape);
  `reduce(bodies, options): Reduced`. `bodyData.js` exports `BODY_DATA`: base64 of quantised arrays: `index`, `uv`,
  `skinIndex`, `skinWeight`, `point` (which points share a normal), `part` per vertex, and for `woman` and `man`:
  `position`, `lean`, `heavy`, `grip` (offsets), `joints`.

How the fabric is shaped, for each body on its own:
1. Under the kit, smooth away skin detail (a few hem-bounded smoothing passes that keep the volume).
2. Across the chest, each level slice is drawn toward its convex outline, fading to nothing **around the whole torso** by
   the armpits (the test stopped at a front/back line, which made the dent at the waist).
3. From the fullest line the cloth falls toward the waist.
4. Even it out by distance, weighted by area, so dense spots of the mesh cannot leave a point.

The heavy shape is MakeHuman's weight shape taken about 3× plus its stomach shapes, tuned on the sheet at 98 kg, 1.76 m.

- [ ] **Step 1: Failing tests** on the generated data:

```js
test("the body is one piece from neck to shoes", () => assert.equal(openEdges(man).filter(insideKit).length, 0));
test("every vertex's weights sum to one and every bone moves something", () => { /* 1 ± 1/255; 19 bones used */ });
test("the body leaves room for what is worn", () => assert.ok(BODY.index.length / 3 <= 2850)); // with shoes and eyes
test("the module stays small", () => assert.ok(gzipSync(readFileSync(BODY_DATA_FILE)).length <= 150_000));
test("no point stands out of the chest", () => { // both bodies
  // within 4 cm of the foremost chest point on each side, the surface falls away smoothly:
  // no two neighbouring faces meet at more than 25 degrees
});
test("the woman's chest is rounder than the man's and not flat", () => {
  // foremost chest point minus the front at the ribs below, in body heights
  assert.ok(chestDepth("woman") > chestDepth("man") + 0.008);
});
test("a heavy rider has a belly", () => assert.ok(front("heavy", 0.62) - front("average", 0.62) > 0.03));
```

- [ ] **Step 2:** They fail. **Step 3:** Implement `dress`, then `reduce`: hem loops first (sleeve, shorts, sock, collar,
  kept through the reduction), then meshoptimizer with the normals of all shapes as attributes, head and hands together
  about half of the triangles; shoes joined at the ankle under the sock; normal maps baked against the reduced body.
- [ ] **Step 4:** `make person && T test/personBody.test.js` passes; running `make person` twice gives the same bytes.
- [ ] **Step 5:** Commit `feat(client): add the body for the new rider, woman and man` with the credit in `NOTICE.md`.

### Task 5: The body on the bones, in grey

**Files:** Create: `person/body.js`. Modify: `rider.js`, workbench options. Test: `client/test/personRig.test.js`

**Interfaces:**
- Consumes: `BODY_DATA`.
- Produces: `bodyFor({body, height, weight}): {geometry, joints, bindInverses}` (`geometry` has the grip as its one morph
  target); `loadNormalMap(body): Texture | null` (null until loaded, and for good if it fails);
  `createRider(look, {…, figure: "tubes" | "person"})`, default `"tubes"` until Task 7. `RiderLook.body: "woman" | "man"`.
  Workbench options `body`, `clay` (plain grey).

- [ ] **Step 1: Failing tests** for `figure: "person"`, over body × height {1.5, 1.78, 2.05} × weight {45, 70, 120}:
  standing height within 1 cm and soles at 0 ± 5 mm; on `road`, `gravel`, `city` and the aero grip, each wrist within 1 cm
  of its target and each ball of the foot on its pedal through a full turn; no triangle edge more than 2.5× its rest
  length in T-pose, drops, standing and every clip of `CLIPS`; weight changes shape continuously (69.9 kg and 70.1 kg
  differ by less than 1 mm anywhere); a failing normal map loader leaves `material.normalMap` null and throws nothing.
- [ ] **Step 2:** They fail. **Step 3:** Implement: joints hang in the rest pose, the skeleton is bound in the modelled pose
  with the arms out, using the elbow's own bend plane. Weight blends lean at BMI 18, average at 22.5, heavy at 32,
  extrapolated to 40 at most.
- [ ] **Step 4:** They pass, and `T test/riderRig.test.js test/retarget.test.js` still pass on the tubes.
- [ ] **Step 5:** Fix pinched joints in the generator's weights, not at runtime, judged on the sheet.
- [ ] **Step 6:** Commit `feat(client): put the new body on the rider's bones`.

> **GATE 1.** Contact sheets in grey (woman, man, heavy woman, heavy man), plus the woman's chest from front,
> three-quarter and side. Continue only on the owner's yes. Expect rounds here; each goes back to `fabric.mjs`.

### Task 6: Dress the avatar

**Files:** Create: `person/{fitMap,head,helmets}.js`. Modify: `kitPainter.js`, `rider.js`. Test:
`client/test/personKit.test.js`, `client/test/personHead.test.js`

**Interfaces:**
- Consumes: `bodyFor`, `BODY_DATA.part`.
- Produces: `fitMap(body, size): {part: Uint8Array, along: Float32Array, x, y, z: Float32Array}`, cached per body and size
  (`along`: 0 shoulder or hip, 0.5 elbow or knee, 1 wrist or ankle);
  `paintPerson(look, size): Uint8Array` RGBA, alpha = roughness;
  `headGear(look, bodyJoints): Mesh[]` named `helmet`, `strap`, `glasses`, `hair`, `ponytail`, `moustache` as today.

- [ ] **Step 1: Failing tests.** Carry over every kit and head test of `riderRig.test.js` (names in lines 70–339 and
  408–425) with their meaning unchanged, for both bodies, reading colours by body position through a helper
  `colourAt(look, part, along, angle)`. New: fabric is rougher than skin; hems are level (the sleeve's edge varies by less
  than 3 mm around the arm); a tanned rider keeps the pale strip at sleeve, shorts and sock; the lens is in front of
  every head vertex it covers; no strap vertex lies inside an ear; `long` hair ends behind the neck above the collar;
  dressed total ≤ 3,750 triangles for every helmet and hair style.
- [ ] **Step 2:** They fail. **Step 3:** Implement the fit map and painter. **Step 4:** Implement the head pieces: helmets
  smooth-shaded, the road helmet's vents sweeping back; the face calm with a closed mouth and the irises partly under the
  lid.
- [ ] **Step 5:** All pass. **Step 6:** Commit `feat(client): dress the new rider` (painter) and
  `feat(client): fit helmets, hair and sunglasses to the new rider` (head).

> **GATE 2.** Contact sheets dressed: woman, man and heavy, in the four kits, with and without sunglasses and helmet, and
> one shot in the game's own light. Continue only on the owner's yes.

### Task 7: Everywhere a rider is drawn

**Files:** Modify: `rider.js` (default `"person"`), `cheapRider.js`, `penguinOutfit.js`, `statue.js`, `vehicles.js`,
`sleigh.js`, `view2d/sprites/spriteStore.js` (its version, if it keeps baked sprites). Test: their existing test files

- [ ] **Step 1:** Switch the default and run the suite. The failures are the work list. A test may change only where it
  measured the tubes (a waist width, a UV region); what it promises stays.
- [ ] **Step 2: New tests:** knees, hands and feet touch the ground within 1 cm in each clip that plants them; both hands on
  the grip on each vehicle seat; the first-person hands mesh has the gloved fingers and no torso; a cheap rider's jersey
  still takes the tint and the rest does not.
- [ ] **Step 3:** Fix each user. Cheap riders use the man's average body.
- [ ] **Step 4:** Suite green. Workbench shots of penguin, statue, one floor exercise, one vehicle, the sleigh, and My view.
- [ ] **Step 5:** Commit `feat(client): ride, train and stand as the new rider everywhere`.

### Task 8: Sharp kits without hitches

**Files:** Modify: `kitPainter.js`, `quality.js`, `scene/{riderLayer,athleteLayer}.js`, `lookPreview.js`, `studioScene.js`.
Create: `client/public/js/view3d/scene/kitQueue.js`. Test: `client/test/kitQueue.test.js`, `client/test/quality.test.js`

**Interfaces:**
- Produces: `riders.kit` in every level (256, 512, 512, 1024) and in the video overlay's settings (512);
  `createKitQueue({now, budgetMs: 4}): {add(look, texture, size, onDone), cancel(texture), step()}`.

- [ ] **Step 1: Failing tests** with an injected clock: `step()` stops at the budget and goes on next frame; the nearest
  added first; `cancel` before the end never calls `onDone` and never writes; my own rider comes first; the result equals
  `paintPerson` in one go, byte for byte.
- [ ] **Step 2:** Fail. **Step 3:** Implement: a rider gets the 256 px kit at once and the sharp one from the queue, in rows.
  A disposed record cancels. The same look at the same size is painted once and shared.
- [ ] **Step 4:** Pass. Time the 256 px paint in node; over 4 ms, it goes through the queue too, behind a plain jersey colour.
- [ ] **Step 5:** Commit `perf(client): paint riders' kits a few milliseconds a frame`.

### Task 9: Woman or man

**Files:** Modify: `profile/riderLook.js`, `assets/riders/look.js`, `view/lookPage.js`, `i18n/{en,de,fr,es}.js`,
`lookPreview.js`. Test: `riderLook.test.js`, `riderLookChoice.test.js`, `riderLooks.test.js`, `lookPage.test.js`

**Interfaces:**
- Produces: slot `body` at the end of `LOOK_SLOTS` with `free("man", "woman")`; `SLOT_ORDER` in `lookPage.js` with `body`
  first; `LookPreview.setStance("ride" | "beside")`.

- [ ] **Step 1: Failing tests**

```js
test("a look saved before bodies existed stays a man", () => assert.equal(sanitizeLook({ skin: "fair" }, {}, 5).body, "man"));
test("a code without a body draws a man, whatever the id rolls", () => {
  const code = encodeLook({ ...rolledChoice(3), body: "woman" }).slice(0, -1);
  for (let id = 1; id < 20; id += 1) assert.equal(lookFromChoice(decodeLook(code), lookOf(id)).body, "man");
});
test("a rider with only a tan keeps the rolled body", () => assert.equal(lookFromChoice({}, lookOf(7)).body, lookOf(7).body));
test("about half the riders without a look are women, none with a rolled moustache", () => { /* 2,000 ids: 45–55 % */ });
test("nine in ten riders without a look wear sunglasses", () => { /* lookOf and rolledChoice, 2,000 each: 87–93 % */ });
test("nothing else about a rolled look changed", () => { /* 50 ids against a stored fixture, minus body, glasses, moustache */ });
```

- [ ] **Step 2:** Fail. **Step 3:** Implement; `body` is drawn last in both rolls. Only `rolledChoice` weights the glasses;
  the Look page's random button stays even. Build and moustache stay open to both bodies.
- [ ] **Step 4:** Texts: slot "Body" / "Körper" / "Corps" / "Cuerpo"; options "Man" / "Mann" / "Homme" / "Hombre" and
  "Woman" / "Frau" / "Femme" / "Mujer"; preview buttons "Riding" and "Standing" in all four. Follow the
  `openradlr-menu-ui` skill for the two-button switch.
- [ ] **Step 5:** Pass. Menu shots of the Look page, phone and desktop.
- [ ] **Step 6:** Commit `feat: choose a woman or a man as your rider`.

### Task 10: Clean up, measure, hand over

**Files:** Modify: `rider.js`, `kitPainter.js`, `riderRig.test.js`, `docs/` as below. Create: `docs/adr/NNNN-person-body.md`

- [ ] **Step 1:** Delete the tubes: `buildGeometry` and its parts, `KIT_ATLAS`, the `figure` switch, their tests.
- [ ] **Step 2:** ADR (next free number): one CC0 base mesh, generated and committed. Tick off in the spec what changed.
- [ ] **Step 3:** `npm run preload`, full `make check`.
- [ ] **Step 4:** Bench through the relay before and after: Mac at Cinematic (city 38 m, forest 6138 m) and the owner's phone
  at Medium. Pass: p95 no worse than the before run by more than 1 ms. If it misses, take triangles from the body first.
- [ ] **Step 5:** Push, and update PR #192's description: screenshots of the new riders, the bench table. It also covers
  Thore's street commits, which were never measured on hardware.

> **GATE 3.** The owner rides Cinematic, picked from the menu, on the Mac, and looks at the phone. The PR merges after that.
