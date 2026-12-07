# Grown trees at every level (Cinematic look, carried down to Medium)

Date: 2026-12-07 · Branch: `feat/cinematic-mode` (worktree `Open-Ride-cinematic`) · Status: approved 2026-12-07

## Why

The owner built a *Cinematic* level for video recordings (the zip handed over on 2026-12-07; see `HANDOVER.md` in
it): every tree, bush and prop is **grown from rules** (species rules + a seed → every branch and leaf), drawn with
many averaged samples per frame. On the Mac it now records at ~0.6 s a frame. It looks much better than Ultra — and
it looks like a **different game**: the grown trees are bigger (broadleaf 11 m tall, 13 m wide vs 7.6 × 5.4 m),
wider-crowned, with real limbs and leaf sprays.

The owner's words: *"I don't want that cinematic looks completely different from the rest of the settings. It should
still feel like the same game. It's obvious that we can't get these visuals on ultra … but it should feel like they
are the same trees, just not so good looking."*

So: the real-time trees from Medium to Ultra are **derived from the same grown individuals**, simplified and partly
baked, so a rider switching between Video (Cinematic recording) and live 3D sees the same trees in the same places,
same size, same silhouette and colours — only with less detail.

## Goals

- Medium, High and Ultra trees are built from the grown species (rules + seed) — one source of truth for size, shape,
  limb structure and palette per season.
- Distant trees (impostor pictures, every level that has them) are baked from the grown trees.
- Near trees keep frame rates on the owner's devices (phone, tablet, Mac): judged by `/bench.html` before/after runs
  per level (`docs/performance-bench.md`), never by headless Chromium.
- The bigger grown sizes are kept (owner: *"I really like the looks of the larger trees"*).

## Non-goals

- Low stays as it is (its own trees, its own budget) — **for this PR**. A later PR makes Low feel like the same game
  too (owner, 2026-12-07).
- Crops, buildings, roads, riders, the ground: unchanged. Grown crop fields stay Cinematic-only.
- Several individuals (seeds) per kind: later, for Cinematic and real-time together. Now one seed per kind, as
  Cinematic has it.
- The previewer page from the zip: a separate step.
- Wind on Cinematic's grown trees.

## Anti-goals (failure even if it "works")

- Real-time trees that are shaped or sized differently from the Cinematic ones (the point is the same trees).
- A visible frame-rate drop on the owner's tablet or phone at their usual level.
- Load times of several minutes on the phone (growing and baking happen on the device at load).

## What exists (how it works today)

- `view3d/assets/nature/*` — the real-time plants. Trees are `crownTree` specs (`crown.js`): a trunk with a few rods,
  an inner hull, leaf cards over spherical clusters (procedural card textures, `foliageTextures.js`), wind-swayed
  alpha-tested foliage material. ~200–560 triangles per tree. `pine.js` is its own builder.
- `scene/plantChunks.js` — plants instanced per 300 m cell, near/far parts by distance; kinds with `impostor: true`
  dither into impostor pictures beyond their switch (`quality.js` `impostors.near`: 260 m Medium, 320 High, 420
  Ultra).
- `bake/bakeCore.js` + `impostorBake.js` — impostors baked on the device at load from `WORKBENCH_ASSETS[id].create()`
  (colour + normals, so they relight by time of day).
- `assets/nature/cinematic/` — the zip's grown species (`grow.js`, `species.js`, `broadleaf.js`, `props.js`) and the
  spike's `kit.js`, which already derives, from **one growth**, the full tree, a light version (twigs out, every 5th
  leaf ×√5 larger, ~4× fewer triangles) and a shadow version (every 12th leaf).

Sizes (median plan scale ≈ 1.0):

| kind | real-time now | grown |
|---|---|---|
| broadleaf | 7.6 m × 5.4 m | 11 m × 13 m |
| birch | 8 m | 12 m |
| pine | 9.5 m | 12.7 m |
| poplar | 14 m | 16 m |
| olive / almond / umbrella pine / cypress | 4.4 / 5.3 / 10.6 / 9.8 m | 6.6 / 5.8 / 12 / 12.7 m |

## Approaches (picked: A)

- **A. Every level derived from the grown tree** *(picked by the owner)*. The grown individual is the source; each
  level takes less of it: impostors baked from it; near trees = its main limbs as a low-poly mesh + leaf cards placed
  where its leaf sprays are, the cards' texture baked from real grown sprays. Same silhouette, size, structure,
  colours. Cost moves to load time (growing + baking on the device).
- B. Restyle today's `crownTree` specs to the grown sizes and palette. Cheaper; only "similar", and two tree
  definitions to keep in step by hand.
- C. A, but grown and baked offline by a script and shipped as files. Faster loads; adds asset files and a bake step.
  Kept as the fallback if A's load time on the phone is too long.

## Design

### 1. One growth, several versions

A module next to `kit.js` (e.g. `assets/nature/cinematic/derive.js`) takes one growth (`growTree` output: branches,
leaves, cores, crown) and builds the versions. Cinematic keeps full / light / shadow; real-time adds a **card tree**
per level. All versions of a kind come from the same growth, so they are the same individual.

### 2. Distant trees: impostors from the grown tree

The impostor bake stages the grown tree for every level (the spike already does this for Cinematic through
`plantKit` in `bakeCore.js`). To keep the bake affordable on phones it renders the **light** version (≈100k
triangles; a 64–96 px tile cannot show the difference). Season handling as today (one atlas per season).

This is the first step to ship: the largest visible change (most trees on screen are pictures), no frame-rate cost.

### 3. Near trees: the card tree

Per level a triangle budget per tree (starting points, set by the bench):

| level | wood | foliage | total |
|---|---|---|---|
| Ultra | trunk + limbs down to `twig ≥ 0.06 m`, 5-sided tubes, every 2nd point | ~150 cards | ~2.5k |
| High | trunk + scaffold limbs | ~90 cards | ~1.5k |
| Medium | trunk + scaffold limbs, 4-sided | ~50 cards | ~0.8k |

- **Wood** from the grown branches (`branchGeometry` with fewer sides and simplified polylines) — the same limbs in
  the same places.
- **Cards** at the grown tree's leaf clusters: the leaves are grouped by the twig they grow on (the sprays), one or two
  cards per group (larger groups more), at the group's centre, sized to its extent, facing out from the crown like
  today's cards (`up` lean). The card count per level is reached by merging neighbouring groups.
- **Card texture** baked once per species and season at load: a few (4–6) real grown sprays rendered orthographically
  into a small alpha atlas (e.g. 512²), lit flat, so the cards show the species' real leaf shape and colours.
  Uses the existing alpha-tested, wind-swayed foliage material (`foliage.js`), so wind, cloud shadows and
  translucency keep working.
- **Inner body**: the grown `cores` (`coreGeometry`, already low-poly), darkened like today's hull, so crowns don't
  look hollow.
- Far parts (beyond the cards' reach, before the impostor switch, for kinds without impostors): trunk + cores only.
- Pine (`pine.js`) and the bush get the same treatment; hedge and field wall stay as they are (field edges stretch a
  1 m piece along their segments, which a grown hedge does not fit).

### 4. Sizes and spacing

Real-time trees take the grown sizes. Consequences to handle in the same work:
- impostor switch distances are computed per kind from height (`switchDistance`) — they follow automatically;
- shadow-box margins (`SHADOW_MARGIN`) for taller casters — check;
- planting spacing: forests and roadside rows were laid out for ~5 m crowns; with 13 m crowns neighbouring trees
  merge. Roadside avenues look good merged (owner liked it); in open fields the planner's spacing per kind grows with
  the crown width. Exact factor: tuned on drone-view shots.

### 5. Levels and Cinematic together

`plantKit` stops being a Cinematic switch and becomes how all plant assets are made: `parts({level})` returns the
level's version. Cinematic = full + light + shadow; Ultra/High/Medium = card tree; Low = today's assets. The
workbench shows each asset per level (it already shows assets; a level picker on it is enough to check looks).

### 6. Settled points

- **Low** is untouched, impostor pictures included: the owner asked for Medium to Ultra, and grown pictures over
  Low's small near trees would jump in size at the switch. Low gets its own pass in a later PR. *(owner agreed)*
- **Kinds:** the grown set covers every real-time plant kind (almond, birch, broadleaf, bush, cypress, olive, pine,
  poplar, umbrella pine; hay bale, hedge, lavender, rock, field wall, vine as props). Every grown species has its
  season palettes (bare in winter for deciduous, snow for evergreen, blossom for almond) — nothing to invent.
- **Plan scale** applies to grown trees as to today's (instance matrices, Cinematic included); size tests compare at
  scale 1.
- **One individual per kind** (non-goal above), so near card trees would be copies: each instance gets cheap
  variation in the instance matrix — mirrored or not, ±8 % non-uniform width — and a small tint shift. *(my call)*
- **Shadows:** the card tree casts the shadows of near trees (today's `leafShadows` rule: from Medium up). Cinematic
  keeps its shadow version.
- **`treeLod` tiers:** `cards` = the card tree's reach; `hulls` = the far parts' reach (trunk + cores, the cores in
  the leaf palette, not darkened, so they read as a crown from afar). Every tree kind has impostors at these levels,
  so far parts matter only for the bush.
- **Done** includes the owner's look check: workbench and in-world stills side by side with Cinematic frames from
  the Mac. *(my call)*
- **Performance limits:** see "Limits".

### 7. Limits

- Frame rate: per device (phone, tablet, Mac) at its usual level, the bench's p95 frame time no more than **10 %**
  worse than today; a miss cuts the level's card budget first.
- Load time on the phone: measured and reported, but only a blocker if it reaches **several minutes**. Moving
  growing and baking offline (approach C) is deferred to later (owner, 2026-12-07).

## Order of work (one PR, ordered commits)

1. Impostors baked from the grown (light) tree from Medium up; bench: load time on the phone (reported).
2. The card tree for Ultra; workbench and in-world shots against Cinematic stills.
3. High and Medium budgets.
4. Bench on the owner's phone, tablet and Mac per level, before/after; tune budgets.
5. Spacing in the planner.

## Testing

TDD in plain node (CONTRIBUTING.md): per level a triangle budget test per kind; determinism (same seed → same
geometry); the card tree's bounding box matches the grown tree's within a tolerance (same size/silhouette); cards lie
inside the grown crown; all versions come from one growth. Visual checks on the workbench (`worldShots.mjs` workbench
entries), in-world comparison against Cinematic frames on the Mac via the bench relay.

## Left to the builder

Card grouping method, atlas layout and size, exact budgets within the table's spirit, how `parts({level})` is threaded
through the layers, test names.
