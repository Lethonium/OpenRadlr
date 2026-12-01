# 0039 — The far landscape as a panorama

Date: 2026-11-30 · Status: trial (bench switch `panorama`) · Builds on [0035](0035-frame-budget.md), [0036](0036-impostors.md)

## Context

The owner's old Samsung tablet (Adreno 540) is the bar: a steady 60 without stutters. Its bench runs show the frame
is bound by the main thread's work per draw call and object, not by pixels or triangles: Low spends ~8 of its ~12 ms
in Three's render with ~200 draw calls. The ride lens draws everything out to 9 km live, so far ground tiles, road
pieces, tree pictures and towns cost draw calls every frame for a part of the picture that hardly changes while
riding. The owner also likes the soft far hills of High and Ultra (their depth-of-field pass) and wants that look on
the lower levels.

## Decision

- **Beyond a split distance (`backdrop.split`, 2500 m in the trial) the world is a baked panorama.** A ring of 8
  perspective slices round the horizon (45° wide, ±30° high: beyond the split the world only shows near the
  horizon) is rendered from the camera of the ride lens (not the drone's, which looks down from far above), side by
  side in one texture, and drawn as one backdrop mesh behind the live scene (`engine/farBackdrop.js`). The ring is as
  sharp as the screen (its pixels a radian match the drawn frame's, within the texture limit) and each slice is drawn
  with 4× multisampling. A first try with a 384 px cube map sampled a mip level down was blocky: some 1.5 px a
  degree against the screen's 10; a cube as sharp as the screen would be three times the ring's pixels. The live
  camera's far plane becomes the split; `camera.userData.worldFar` keeps the lens' own for the sea's and the sky's
  haze and size.
- **Nothing is drawn twice.** Each slice is drawn into a small target with depth, then copied into the ring without
  what lies nearer than the split by true distance (a slice's flat near plane would leave a gap in its corners or
  keep near objects, which would show as offset ghosts against the sky). The live scene draws everything nearer.
  The panorama keeps a strip from 85% of the split on (`OVERLAP`), which the live scene draws over: without it the
  panorama's soft edge let the sky through as a pale line where the live scene ends.
- **Parallax.** The lookup aims where the camera's ray meets a sphere (`radius`, 5000 m) round the bake point, so the
  far hills stay put as the camera moves; the panorama is rebaked once the camera has moved `step` (60 m, height
  included).
- **No frame carries a whole bake.** A rebake draws one slice a frame into the second ring, which then fades in over
  `fadeS`; only a jump of more than `jump` (a new start, the bench's next stretch) bakes all slices at once.
- **Left out of the bake:** the sky (drawn live behind), clouds, weather, riders, athletes, crowd, lemons and lights
  — what moves would freeze. The clouds are drawn on the far plane when they lie beyond it, so a far hill in the
  panorama still covers them.
- **Softer with distance, baked once.** The copy blurs each pixel over 13 taps by its distance: sharp at the split,
  `blur` texels (3) from 6 km on; taps on the sky or on what the live scene draws count as empty, so far ridges
  soften into the sky. The far hills are as soft as the depth of field makes them on High and Ultra, on every level,
  at no cost a frame. (Two or three nested panoramas with more blur further out would do the same coarser, at more
  memory, bake work and draws.)

## Consequences

- Low draws 166 calls instead of 202 a frame (headless count); the bench's effects run measures the trial on the
  devices before it becomes a level's own.
- Each rebake costs one far-only scene render (of a 45° slice) per frame for eight frames; the bench's `panorama`
  timing part shows it.
- What moves beyond the split (a hot-air balloon, far animals) stands still in the panorama between rebakes.
- Two ring textures in half floats, some 3400 × 600 px each on the tablet (~33 MB together), and the slice target.
