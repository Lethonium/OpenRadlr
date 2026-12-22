# One world at every graphics level

Date: 2026-12-22 · Branch: `feat/cinematic-mode` (PR #192) · Status: approved 2026-12-22

## Why

The owner: the lower levels should "feel like the same game as the cinematic. They don't have to have the same graphic
quality … They have to work on a phone and on a tablet, but still it should be the same overall game." Stills of the
same eight spots at every level showed that the levels are not one world drawn with more or less detail:

- Each level plans its own woods from its own tree budget, and a tree's place depends on that budget. The same bend has
  other trees at every level. On the valley map Low has 6,300 woodland trees, Ultra 25,600; Low has no olive, cypress,
  almond or umbrella pine woods at all.
- Low's trees are smooth blobs, Medium to Ultra's are small and round, Cinematic's are large and wide.
- The same street has dark two-tone houses up to Ultra and light stone-cornered cottages in Cinematic.
- Low has no shade on the ground, paler light, spiky grass, houses without chimneys, riders without helmets.
- At every level: black gaps along pavements, brown dirt strips through towns, potato clouds, nearly black trees, a
  road marked like a motorway.

## Goals

- A rider who changes the level sees the same place: the same trees near the road, the same houses in the same
  colours, the same light, with less or more detail.
- Cinematic sets the look; the other levels follow it.
- Pictures in PR #192: before and after, and Low to Cinematic side by side.

## Non-goals

- The same picture quality, sun shadows on Low, new kinds of assets, new places.
- Real-time trees derived from the grown ones (`feat/grown-trees`: the owner found them unusable on the Mac).
- Anything about how riding works. Riders still take the lanes they take now.

## Anti-goals

- A slower phone or tablet. Drawn triangles and draw calls on Low and Medium stay within 10 % of today's at the bench
  spots, counted here; the frame times are judged on the owner's devices before the merge.
- Changing the grown trees or houses of Cinematic.

## Approaches

- **A. One plan, and simple assets restyled to Cinematic's look (picked).** Keeps the cheap builders (`crownTree`,
  `house.js`) and gives them the grown ones' sizes, outlines and colours. Two descriptions of a tree have to be kept in
  step; a test compares their sizes.
- B. Derive every level's trees from the grown ones. Tried, rejected on the Mac.
- C. Fix only Low. Smallest, but the jump to Cinematic stays.

## Design

1. **One plan.** Woods and verge are planned once, at the full budget, whatever the level. A level then leaves out far
   trees only: every tree within 100 m of a road stays at every level, beyond that each stays with a chance that falls
   to the level's share by 300 m. The chance comes from the tree's place, so a lower level's trees are always some of a
   higher level's. The woods are planned for Cinematic's larger trees (its 0.65 share) at every level, and trees keep
   clear of houses at every level. Herds are left as they are.
2. **Trees.** The real-time crowns take the grown species' height, width, trunk and palette. Low's crowns are more,
   smaller and rounder lumps with the same outline. The shaded side of every real-time tree is lifted: today it is
   almost black.
3. **Houses.** The simple houses take the grown houses' wall and roof colours, one per plot, and corner stones and
   shutters painted into the facade. Low keeps chimneys, flower boxes, ridge and canopy.
4. **Low.** Soft dark discs under trees and houses (instanced, one draw call; the baked ground shade cost the tablet too
   much), Medium's colour grade and vignette-free exposure matched by eye, fuller and darker grass, helmets on the
   cheap riders, clouds and bushes as at Medium.
5. **Every level.** A country road: one dashed centre line and edge lines. In towns the dirt verge becomes a paved gutter and the
   kerb follows the road's height, so no gaps. Softer, flatter-bottomed clouds.
6. **Check** coast, night, winter and autumn at Low, High and Cinematic, then the pictures for the PR.
