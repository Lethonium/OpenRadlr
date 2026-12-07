# First-person road camera — design

Date: 2026-12-02. Status: approved in conversation.

## Why

The road has four cameras (Chase, Close, Drone, TV side) and none of them puts you in
the saddle. A first-person view makes a pack ride feel like riding: the wheel in front
of you, the rider next to you. It is also the first small step back towards VR (#86).
PR #90 was closed as too stale to rebase, and VR will be rebuilt on the new 3D world
later. This change, though, is **a normal screen camera**, not a VR rehearsal.

The owner's reference is a clip from another game: eye in the head on the hoods, only
gloved hands at the bottom edge, a gentle tilt in bends, and the gap in feet painted on
the backs of the riders just ahead.

## Goals

- A fifth road camera, **First person**, in the same cycle and start-menu choice as the
  others (`CAMERA_MODES` in `view3d/chaseCamera.js`), saved like them.
- Eye in my rider's head on the hoods, looking down the road ahead.
- My body is hidden; my bike with its handlebar and my **hands and forearms on the
  hoods** stay, at the bottom edge of the picture (the owner asked for the bar after
  trying it, 2026-12-03).
- The camera follows my rider's motion from #168 a little: a fraction of the bend lean
  (roll) and a hint of the pedalling rock. Both are off with reduced motion, as the
  studio POV bob is.
- **Gap numbers on backs:** in first person only, each rider up to ~10 m ahead of me
  gets the wheel gap to me drawn on their back, in my units (m or ft).

## Non-goals

- VR / WebXR, stereo, head tracking (later, rebuilt).
- A picture-in-picture chase view (the reference has one; it would draw the world twice).
- Gap numbers in the other cameras, or for riders behind or beside me.
- Changes to name labels; they stay as they are.

## Anti-goals

- A view that makes people queasy: the roll must stay small and eased. The full 35°
  lean of #168 on the camera would be a failure even if it is "correct".
- A frame-rate cost on phones: nothing drawn twice, no new per-frame allocations on hot
  paths (see the memory rules in the docs).

## Approaches

1. **New mode in `ChaseCamera` (picked).** Add `pov` to `CAMERA_MODES`; the pose comes from
   my rider's riding frame at head height, plus the eased lean and rock the rider layer
   already computes. The view hides my body (the existing `hideBody` path, extended so
   that it can keep the hands and forearms). Gap tags are DOM overlays
   like the name labels. It reuses every path that is already there.
2. *Separate camera class like `StudioCamera`.* Cleaner on its own, but it duplicates
   lane smoothing, mode blending and vehicle handling. Dropped.
3. *Hands as a separate overlay mesh fixed to the camera (a "viewmodel").* Steady and
   independent of the rider rig, but it would not match my look's gloves and kit, and
   would not move with the rig's hands. Kept as a fallback only if the rig's hands clip
   the near plane badly.

## Decided

- Mode id `pov`, i18n `camera.pov` already reads "My view"; reuse that string on the road.
- Position: on the riding line at my lane (no half-way-to-centre offset as for the
  chase cameras), at head height of the riding pose, slightly forward over the bars.
  When I'm aboard a vehicle, the mode falls back to Close.
- Gap = distance along the route from my front wheel to their back wheel, only for
  riders ahead within 10 m and roughly in my line of sight (in front of the camera).
  The tag sits on the rider's back/saddle area, scales with distance.

## Left to the builder (my calls; the owner can correct)

- Exact eye height/forward offset, field of view (somewhat wider than 58° if the hands
  need it) and near plane, tuned from screenshots.
- Roll fraction (start at ~⅓ of the rider's lean) and rock amount.
- Tag look: monospace, light, a little transparent, consistent with `label3d`.
- How the rider layer keeps hands/forearms while hiding the rest (per-part meshes or a
  mask in the rig), whichever the rig makes cheapest.
- Workout gym camera and the studio are unchanged.

## Verification

Unit tests for the pose (eye at lane and head height, roll off with reduced motion,
vehicle fallback) and for the gap selection (≤10 m, ahead only, units). UI check with a
Playwright screenshot of a pack ride in first person (simulator, bots).
