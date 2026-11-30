# 0038 — Far animals as baked pictures

Date: 2026-11-30 · Status: accepted · Builds on [0036](0036-impostors.md)

## Context

After the trees became impostors, the animals were the biggest draw-call cost of a view over the hills: about
125 of 400 calls per frame at Medium. Every herd on the island was drawn in 3D (at Medium and up `drawReach` was
unlimited), as one instanced mesh per kind and coat and per body part spanning the whole island, so a far herd
cost as much as a near one. An animal beyond 150 m is a few dozen pixels.

## Decision

- **One more atlas, baked like the trees'.** `createImpostorBake` takes an `assets` function (atlas entry to
  workbench asset and options), so each kind **and coat** (`cow:2` is the cow with seed 3, as the 3D animals have it)
  is photographed from 8 × 8 hemi-octahedral directions in its rest pose, 32 px per view (a 22-entry atlas of about
  1800 × 768 texels, some 15 MB with mipmaps). It is baked after the trees' atlas by the same machinery in
  `worldScene.js` (budgeted steps, `BakeUnavailable` = no pictures, context-restore rebake); the world scene now keeps
  a list of such sets (trees, animals) instead of one atlas.
- **One draw call for all the pictures.** `faunaPictures.js` makes one instanced quad mesh with an instance for
  every animal of the plan (kind, foot, yaw, scale), drawn with the trees' impostor material, so the sun, sky and
  time of day light it live. The material gained a `reach` (a quad past it collapses) and collapses quads inside
  their switch, so near animals cost no fragments. Pictures cast no shadows.
- **Switch and cross-fade.** `settings.animals.pictureFrom` (m) is where an animal turns into its picture, with
  the same dither band (`impostors.band`) as the trees: the 3D animal gets `impostorDither`, the picture the
  complementary pattern. `pictureReach` (m) is where pictures stop (0: no pictures, no bake, also `?off=impostors`).

  | | pictureFrom | pictureReach | drawReach (no pictures) |
  |---|---|---|---|
  | low | 120 | 1500 | 250 |
  | medium | 150 | 2500 | 300 |
  | high | 200 | 4000 | 350 |
  | ultra | 250 | 6000 | 400 |

  Where the sun casts shadows `pictureFrom` stays above the 130 m shadow box.
- **3D groups per square.** The instanced meshes are now per kind, coat and 250 m square of the island, so three
  culls and the layer hides what is out of reach or view; before, one mesh spanned the island and drew every
  animal if one was near. With pictures a group is drawn only within `pictureFrom · (1 + band)`; without (no atlas
  yet, a device that cannot bake) 3D animals are drawn up to `drawReach`.
- **Rules of the layer apply to pictures.** Sleeping at night and sheltering in rain set the scale of the
  affected animals' instances to 0. A picture follows its animal whenever the layer poses it (within
  `animateReach`), so it stands where the 3D animal stood; far animals keep their last pose.

## Consequences

- The fauna layer's draw calls are the 3D groups near the camera (one body and a few limbs per kind, coat and
  square within `pictureFrom · (1 + band)`) plus one for every picture on the island, instead of every group on it.
- Pictures show the standing pose: far animals do not walk or graze, which is not seen at 150 m and beyond.
- Birds' banking (pitch, roll) is not in the picture, only its heading.
- Not verified on a device yet: the look of the pictures and the cross-fade, the picture size at 32 px on a
  high-resolution phone, and the bake time. `?impostorNear` does not move the animals' switch.
