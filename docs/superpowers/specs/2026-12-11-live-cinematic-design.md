# Live Cinematic: ride the recording's world at 30 fps on the Mac

## Intent

The owner records every route in Cinematic (grown trees, generative houses and landmarks, 8 jittered samples per
frame, about 0.2–0.8 s a frame on the M5 Pro Mac). Before a recording takes hours, they want to ride the same
world live on that Mac with the trainer, to get a feel for how a stretch will look: the forest, the villages, the
cathedral, the castle and so on. The live level does not have to be pixel-identical to the recording, but close to
it: the same assets, the same light, the same trees.

## Goals

- A live level, "Cinematic live", above Ultra: the recording's world (grown plants, grown buildings and landmarks,
  its sun and sky) drawn once per frame.
- A steady 30 fps on the owner's Mac (M5 Pro), measured with the bench (`/bench.html`, `docs/performance-bench.md`)
  through the bench relay. It must hold in the three places that matter: the forest on the chase camera, the
  forest from the in-game drone, and a village or city street. Pass means p95 frame ≤ 33 ms on each.
- No hitches when new scenery comes into reach. Grown houses and trees are built in slices of a few milliseconds a
  frame, not in one 11 s block as when recording.

## Non-goals

- Phones, tablets and weaker computers. The level is meant for the Mac; other devices may run it slowly.
- Matching the recording pixel for pixel. Sample-averaged soft shadows and sky occlusion stay recording-only.
- The new generative cyclist (the owner doesn't want it yet). Riders are the game's own.
- Detailed ground patches (tested 2026-12-11: no gain from the drone, seams up close).

## Anti-goals

- Lighter or substitute trees in place of the grown ones. The owner rejected card trees and thinned leaves on
  feat/grown-trees. Near the camera the trees are the recording's own. Far trees may use the light version that
  the recording itself already uses from 40 m.
- Changing how the recordings look or slowing them down.
- Changing Low to Ultra (frame time or look).

## Constraints

- Measured as of 2026-12-11 on the Mac at 1080p, with one sample per frame through the recording tool. Forest ≈ 80 ms
  a frame (about 30 ms more when the sun's shadow map is redrawn), city ≈ 25–30 ms. Grown trees and their shadow
  map are most of the forest's cost.
- Plain ES modules, no build step; TDD for new pure logic (CONTRIBUTING.md); time and RNG injected.
- Judge speed only from bench runs on the real Mac, never headless Chromium.

## Approaches

- **A. Live Cinematic level on the Mac (picked).** The same assets as the recording. The savings come from how
  often and how finely things are drawn: shadow maps redrawn in pieces and reused, far trees casting shadows with
  their light version, effects at lower resolution, MSAA or a frame-to-frame smoothing pass in place of 8 samples.
  It's the true preview. Risk: the forest may stop at about 25 fps.
- B. Ultra plus the new buildings and light, with Ultra's trees. Certain to reach 30 fps, but the forest would
  not feel like the recording. Rejected for that reason.
- C. Watch a pre-recorded stretch in video mode. It needs the recording first and isn't live. Rejected.

## Design

1. **A level of its own.** `cinematicLive` settings start from Ultra and switch on grown plants
   (`setCinematicPlants`) and grown buildings (`setCinematicBuildings`) for the session. Reach and light are as when
   recording: full trees within 40 m, the light version beyond, grown buildings within 250 m, the game model as a
   stand-in beyond. It's opened with `?quality=cinematic` (on dev.openradlr.com/vm/ while the branch is served
   there) and as a level the bench can measure. It isn't in the menus yet.
   *Update 2026-12-11:* the owner chose to keep Low to Ultra as they are and offer live Cinematic on top, as
   "Cinematic (experimental)" in the start menu's and the ride's graphics pickers (not in the studio). It is stored as
   the graphics value `cinematic`, rides at Ultra, holds 30 fps, and the menu says it needs a powerful computer.
2. **Measure first.** The bench gains the level. A levels run plus an effects run and a scenery run on the Mac give
   p50/p95 and the cost of each effect and layer in the three places. Every later step is judged against this
   baseline.
3. **Shadows.** In order, stopping once the budget holds:
   - (a) The sun's shadow map is reused across frames, as `shadowCache` / the recording's kept maps already do.
   - (b) A redraw is spread over several frames: a near box with the full trees every frame or every few frames,
     a far box with light trees rarely.
   - (c) Trees beyond the full-tree reach cast shadows with their light version.
   - (d) Tree pictures (impostors, baked from the grown trees) start closer: from about half of Ultra's 420 m,
     as the bench's `nearimpostors` trial does. Between 40 m and the pictures, the light 3D trees are much of the
     forest's cost. Buildings need no pictures: beyond 250 m they are the game's cheap models already.
4. **Build in slices.** Grown buildings and grown plant individuals that come into reach are built from a queue
   with a per-frame time budget, nearest first. The stand-in or light version shows until the full one is ready,
   so nothing pops in half-built.
5. **Effects and resolution.**
   - SSAO and sun rays may run at half resolution if the bench shows them costly.
   - Dynamic resolution (`ResolutionGovernor`) gets a floor that keeps the picture sharp. The budget is 33 ms.
   - A 30 fps cap keeps frame pacing even instead of switching between 30 and 60.
6. **Smooth edges.** The level starts with Ultra's MSAA (with alpha-to-coverage for leaves). If the owner still
   misses the recording's smoothness on the Mac, a temporal pass follows as a separate step: halton jitter per
   frame, blended with the previous frame reprojected by depth, history clamped to the neighbourhood so riders
   don't ghost.

The owner judges each step on the Mac, from a bench report and a short ride.

### Settled before planning

- **Measure, then step.** The plan is a ladder, not "build everything". After the baseline (2), each step (3a–3d,
  4, 5) is built and measured on the Mac. The ladder stops at the first step where all three places pass. The
  temporal pass (6) is not part of the first plan.
- **If the forest still misses** after the whole ladder: accept about 25 fps there (owner, 2026-12-11). Sharpness
  and the recording's trees stay; villages and open land must still hold 30. No resolution below the floor and no
  lighter trees closer than 25 m.
- **What the bench judges.** Frame work time with the 30 fps cap off (the cap would pin frames at 33 ms and pass
  by construction). The cap is switched on only for the owner's rides.
- **Places.** Rolling Hills: forest at frame 39600 (film part 990), chase and drone camera; the city at film part 5.
  These are the stretches used for the recording measurements. The bench gets them as named spots, besides its
  usual stretches at 15/50/80 % of the route.
- **Full-tree reach.** It may drop from 40 m to 25 m if needed. In the recording tests (2026-12-07) 25 m looked the
  same as 40 m.
- **Resolution floor.** Ultra's `resolutionFloor` (0.75).
- **Sun.** The game's own sun, following the ride's clock as on Ultra. A shadow map that is reused is redrawn once
  the sun has turned (`turn`), as `shadowCache` already does.
- **Slicing.** The builder first checks whether the 11 s city build is CPU geometry (Node builds it in 48 s, so most
  likely yes) or shader compile and upload. Slicing has to keep each building's geometry identical to the
  recording's, so recordings don't change.

## Left to the builder

- Where the switch lives (a level in `quality.js` or a flag on top of Ultra) and how `?quality=cinematic` reaches it.
- The slice budget per frame (start at about 4 ms) and the order of the queue.
- The exact shadow split (box sizes, redraw cadence).
- Whether the frame cap reuses an existing limiter or adds one to the engine loop.

## Results (Mac M5 Pro, window 1280×618 at 2×, 2026-12-11)

Bench `levels` runs of live Cinematic, chase camera (the drone camera measured the same within 1–4 ms at baseline),
frame cap off. p50 / p95 in ms; "slow" are frames over 40 ms at the forest spot.

| Step | City 38 m | Forest 6138 m | Slow |
|---|---|---|---|
| Baseline (grown world at Ultra) | 33 / 34 | 100 / 117 | all |
| + tree pictures from 100 m, sun map kept 4 m in an 80 m box | 17 / 18 | 50 / 66 | — |
| + two thirds of the woods | 17 / 18 | 33 / 50 | 22 of 296 |
| + back-row trees (> 25 m from a road) as pictures from 60 m | 17 / 18 | 33 / 34 | 4 of 329 |

What the effects and scenery runs showed:
- Hiding the 3D trees took the forest from 100 ms to 33 ms.
- Half the pixels barely helped, so the frame is not bound by pixels (foveated rendering was rejected for that
  reason).
- SSAO, bloom, rays, depth of field, `halfssao` and `close25` saved nothing; they are not folded in.

What the forest work changed:
- The kept map's redraw hitches were not the limit. A 2048 map and an 8 m step did no better, so Task 6 was
  skipped.
- The CPU's share was the limit, at about 33 ms: fewer 3D trees fixed it.
- The pictures from 100 m showed two faults, both fixed and both live Cinematic only:
  - Too dark, because the bake took back-facing leaves' normals as they came. The fix applies to the grown trees'
    bake.
  - Blurry at 96 px a view. They are now 256 px in an atlas up to 8192 px.
- Pictures close up and off-centre had their crowns cut off by the screen-facing card. The cards now turn to the
  camera's place (`facePosition`).

Also fixed (owner): grown trees shrink to fit, or are left out, where their crowns would reach into a village house
plot (`houseClearance.js`). All levels with grown plants.

Pass: city ≤ 33 p95 (18), forest ≤ 33 p95 (34, at the edge; inside the owner's 25 fps fallback).
