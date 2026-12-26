# Small islands and sounds of the new places (step 7, first part)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The twenty small islands and Bay Island's north coast look as finished as the rest, and every place sounds like what one sees there.

**Architecture:** The islets get their own form (`island/islets.js`: a cliff on the side of the open sea, a gentle shore on the sheltered one, beds of limestone) and their own plants (`worlds/islets/plants.js`), which every square's layout takes over where an islet lies in it. Three squares get a layout and become finished. For the ear, `island/hearing.js` reads the shore and the wood around the listener from the ground and the layouts; `assets/audio-bay.js` uses it outside the bay's square. What sounds at a fixed place is a list in `island/soundPlaces.js`.

**Tech Stack:** plain ES modules, Three.js 0.180 (`client/public/bay/lib/`), Web Audio with computed recordings.

**Spec:** `docs/superpowers/specs/2026-12-24-bay-island-design.md` (order, step 7)

## Global Constraints

- The bay keeps its ground, plants and sounds. Bridge Island keeps its ground: two bridges stand on it.
- Every place that can be reached looks as finished as the bay; whoever swims to an islet can walk ashore.
- Memory at most 1.5 times `/bay-before` (touch 939 MB, High 2,086 MB); at most 12 MB before the first ride.
- No sound of people where nobody is, and no animal bells where no animal is.
- All sounds are computed here, no recordings.

## Review Focus

1. Somebody swims to an islet's cliff side: they find a way ashore within a short swim. (Task 1)
2. Two islets close together: no step in the ground where one's form passes into the other's. (Task 1)
3. A sound's place lies in a square that is not loaded: it is only heard from nearby, never from the bay. (Task 4)
4. The listener crosses from the bay's square into the next: the sea does not jump. (Task 4)
5. An older device builds the recordings on the page: the bank stays about as big as before. (Task 5)

### Task 1: Form of the islets

**Files:** Create `client/public/bay/src/island/islets.js`; modify `island/sketch.js`; test `client/test/bay/islets.test.js`.
**Produces:** `isletHeight(x, z, d): number` (d: metres to the waterline, above 0 on land), `isletAt(x, z): {k, lee, r} | null`.

- [ ] Failing tests: every islet but Bridge Island has a shore of at most 0.7 rise per metre on at least a fifth of its outline and a face steeper than 1 somewhere; tops between 6 and 26 m; no step above 0.5 m within 0.25 m anywhere; Bridge Island's heights as before (sampled into the test).
- [ ] Implement, look at them from a boat and from their tops, `make bay-ground`, commit.

### Task 2: Plants of the islets and three more finished squares

**Files:** Create `worlds/islets/plants.js`, `worlds/islets/squares.js`; modify `island/layouts.js`, `island/grid.js`, `island/sow.js` (a layout may say how richly a place without a road is planted: `rich(x, z)`); tests `islets.test.js`, `heightFile.test.js`.

- [ ] Failing tests: an islet carries scrub as close as beside a road and low, bent pines; Bridge Island's plants unchanged; north-islets, bird-island and wreck are finished.
- [ ] Implement, look, `make bay-ground`, commit.

### Task 3: Places

**Files:** Create `worlds/islets/plan.js`, `bird.js`, `cape.js`, `stranded.js`, `life.js`; modify `worlds/bay/boats.js`, `world.js`, `island/pads.js`; test `isletPlaces.test.js`.

- [ ] Bird Island: gulls over and on the cliff, a landing on the sheltered shore, a footpath, a hide of boards with a bench. A kayak is there to go back with.
- [ ] North islets: an unmanned light on the largest. Bay Island's north cape: a dry-stone hut with a bench and the view.
- [ ] The two islets in the southwest: a stranded wooden ship between them.
- [ ] Tests: everything stands on level, dry ground; the path is nowhere steeper than a walker can climb; nothing grows in it. Look, commit.

### Task 4: What one hears of the land

**Files:** Create `island/hearing.js`, `island/soundPlaces.js`; modify `assets/audio-bay.js`, `world.js`; tests `hearing.test.js`.
**Produces:** `hearing(ground, layoutAt)` with `look(x, z): {c, nx, nz, sand, wood}`; `PLACES: {id, kind, x, y, z, reach}[]`.

- [ ] Failing tests: distance and direction to the water at the port's quay, on the long beach (sand 1), in the forest's middle (wood near 1) and on the summit; each place lies on or above its ground; at the edge of the bay's square both ways of listening agree within 15 m of shore distance where that is below 60 m.
- [ ] Masts, sparrows and swifts at the port, in the village and at the harbour. Implement, commit.

### Task 5: New voices

**Files:** Create `assets/audio-bay-places.js` (recipes); modify `assets/audio-bay-jobs.js`, `audio-bay.js`; test `bayVoices.test.js`.

- [ ] Running water (fountain, spring by the road, hollow oak), wood birds in the forest, a kestrel over the summit, the farm's wind pump, the charcoal stack, the colony on Bird Island, wind on the heights.
- [ ] Tests: every recipe gives sound within its level and without NaN; loops close without a step; the bank grows by at most 10 %.
- [ ] Look at their spectra, write samples for the owner to listen to, commit.

### Task 6: Proof

- [ ] Memory at the bay's northeast corner and beside Bird Island on High and touch, first download, full suite, lint; pictures; map pictures; publish on /bay-mode, PR text.
