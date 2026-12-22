# One World at Every Level — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:executing-plans. The owner approved the design and asked to
> build it in this session.

**Goal:** Low to Cinematic show the same places with less or more detail.

**Architecture:** the plan is made once and thinned per level; the cheap assets are restyled to the grown ones; Low gets
instanced shade. No new dependencies, no protocol change.

**Spec:** `docs/superpowers/specs/2026-12-22-one-world-every-level-design.md`

## Global constraints

- Low and Medium: triangles and draw calls within 10 % of before at `ride-city`, `ride-fields`, `ride-forest`
  (before, Low: 486k/150, 287k/164, 350k/161; Medium: 1374k/294, 968k/309, 1633k/362).
- Every tree within 100 m of a road at every level; a level's trees are a subset of the next one's.
- Cinematic's grown assets unchanged. Pure planning code stays seeded and free of the DOM.
- Targeted tests per task; one full suite and lint at the end.

## Review focus

- A map with no roads near the woods, or no trees: thinning must not fail or empty the plan.
- Changing the level in a ride: the world is replanned and the same trees stand near the road.
- Winter, where crowns are bare: no shade disc larger than the bare tree deserves.
- A road with two lanes, and one with a single lane: exactly one centre line, or none.
- A town street that meets the main road: no gutter or kerb across the junction.

## Tasks

- [ ] **1. One plan** (`world/plan/index.js`, `world/plan/thin.js` new, `houseClearance.js`, `quality.js`;
  tests `plan`, `thinPlan`, `houseClearance`). `thinWoods(trees, {roads, share}) -> trees`; `FAR_SHARE` low 0.15,
  medium 0.45, high 0.8, ultra 1.
- [ ] **2. Road and pavements** (`world/plan/roadStrips.js`, `streetStrips.js`, `world.js`; tests `roadStrips`, `plan`).
  One dashed centre line; `ROAD_KIND.gutter`; kerb height from the road.
- [ ] **3. Trees** (`assets/nature/{broadleaf,olive,almond,umbrellaPine,pine,bush,crown}.js`; test `natureAssets`:
  height and width within 15 % of the grown species).
- [ ] **4. Houses** (`assets/buildings/{house,facades}.js`; test `buildings`).
- [ ] **5. Low** (shade discs `scene/shadeDiscs.js` new, grass rings, grade, cheap riders; tests alongside).
- [ ] **6. Clouds** (`assets/cloud.js`, `world/clouds.js`; test `clouds`).
- [ ] **7. Check and publish**: triangle counts, seasons, coast, night, full suite, lint, review, PR pictures and text.
