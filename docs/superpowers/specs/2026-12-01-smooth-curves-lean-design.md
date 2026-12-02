# Smooth riding line through bends, and leaning into them

## Why
Route points sit about 15 m apart and turn by up to 24° each. `roadFrame` in
`world/roads.js` puts a rider on the straight chord and takes the heading from
±2 m, so a rider rides each straight piece and snaps to the next direction over
4 m: it looks like riding on rails. Riders also never lean, however fast they
take a bend.

## Goals
- Riders follow a smooth line through bends; the heading turns continuously.
- Bike and rider lean into a bend by the physical angle for their speed.

## Non-goals
- The road mesh stays as drawn (its straight pieces are fine).
- No server or protocol change: distances stay the server's distances along
  the polyline; only where the client *draws* a rider moves.
- No lean in the 2D views, none for vehicles (cars, buses).

## Anti-goals
- A rider visibly leaving its lane or the asphalt.
- Lean that jitters or flips between corners, or tilts the camera.

## Approaches
1. **Smooth line through the points (chosen).** A corner-cutting curve
   (e.g. quadratic B-spline between segment midpoints) drawn only for riders;
   it cuts inside a corner by ≤ ~0.8 m at the sharpest 24° bend, like a
   racing line. Curvature comes straight from the curve.
2. **Smooth the heading only.** Keep positions on the chord, blend the
   direction. Cheaper, but the rider still runs straight and only turns its
   nose: the rails look stays.
3. **Smooth the road too.** Resample routes as splines so road and rider
   agree. Bigger change touching scenery placement everywhere; not asked for.

## Design
- **Line:** a function giving, for a route, distance and lane, the smoothed
  position, heading and signed curvature (1/r). The lane offset is applied
  along the smoothed line's normal. Open roads (`loop: false`) keep their
  ends; long straight segments (e.g. Herne Hill's 80 m) stay straight.
  `bikeOnRoad` uses it for every cycling rider (my route and network roads).
- **Lean:** `atan(v² · κ / g)`, g = 9.81, signed towards the inside of the
  bend, capped at 35°, eased over time so it doesn't jump. Mass does not
  enter (it cancels physically). Bike and rider roll together about the line
  through the tyre contact points, applied in `riderLayer` alongside yaw and
  pitch.
- **Camera:** stays level; the chase camera follows the smoothed line so it
  doesn't snap at corners either.

## Left to the builder
- Exact curve construction and how it's cached per route.
- The easing rate of the lean, and whether near-zero curvature is snapped to
  zero to avoid wobble on straights.
- Whether bikes standing still/very slow skip lean entirely (follows from v²).
