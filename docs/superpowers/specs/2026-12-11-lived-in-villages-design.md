# Lived-in villages — design

## Intent

The grown houses look good but stand on their plots as if dropped there. Some sink into slopes, grass grows
through the pavements, the pavements read as loose slabs, and nothing ties a house to its street. The owner wants
villages that feel lived in, and clean and realistic rather than busy. The island has no cars but plenty of bikes,
so its people's bikes belong outside their houses.

## Goals

1. **Houses stand level.** Each house is set at the ground height at its door and stands on a plain grey concrete
   plinth reaching down to the plot's lowest corner. The door is always level with the ground in front of it. A
   step, or a small porch, only where the plinth is tall at the door. All levels.
2. **No grass on paved ground.** Grass stays off the pavements, the square and the new door paths. All levels.
3. **Real pavements.** One continuous pavement with a kerb along each street, instead of a slab per plot.
   All levels.
4. **Parked bikes.** Some houses have one or two bikes leaning by the door, the wall or the fence, using the simple
   bike model the bike cafés' racks use (`createSimpleBike`, bicycle.js). All levels, within each level's reach and
   draw budget.
5. **A path from the pavement to each door.** Cinematic and live Cinematic first.
6. **A front edge per plot,** varied by house: a low fence, a hedge, a small front garden with a low wall, or open.
   Cinematic and live Cinematic first.

## Non-goals

- Cars, garages, driveways.
- A porch on every house, or elaborate gardens. Don't overdo it.

## Anti-goals

- Lower levels looking like a different game. Paths, fences and hedges come to Medium and Low later, in a cheap form,
  so every level shows the same village.
- Clutter that hurts the live Cinematic frame budget in towns. The city spot already holds 60 fps, so these items
  have room, but they are measured on the Mac bench like everything else.

## Constraints

- The world plan stays pure (no Three) and seeded. Plinths, paths, front edges and bike spots are planned per plot in
  `world/plan/settlements/`, and the layers draw them.
- A recording at the same seed must stay reproducible. The new items are part of the plan, so they are.
- New items within a level's reach are merged or instanced per settlement, like the existing house parts.

## Approaches

- **A. Plan the dressing per plot; layers draw it (picked).** The plan records each plot's door height, plinth, path,
  front edge kind and bike spots. The settlement layer draws them at every level, Cinematic in its grown form and
  the lower levels in a cheaper form later. One source of truth for every level and for the grass mask.
- B. Dress only in the grown house recipe (Cinematic). Fast to build, but the plinth, grass and pavement fixes are
  needed at every level, and the plan would not know about paths when it keeps grass and trees off them.
- C. Hand-place dressing per settlement. Doesn't scale to the island's villages.

## Decided with the owner

- Items 1–4 for every level. Items 5–6 for Cinematic and live Cinematic now, and for Medium and Low later.
- Bikes use the cafés' simple bike model.

## Left to the builder

- Front-edge mix and bike frequency (the owner judges stills).
- Plinth colour and height steps, path width and material, kerb height.

## Related: live Cinematic forest (owner, same conversation)

For live Cinematic (a candidate for a future Ultra) but not recordings: trees in a second row, seen only through the
leaves of the trees in front, may be pictures (impostors) instead of 3D trees. This comes after the thinning trial
if the thinned woods look too sparse. Recordings keep real trees everywhere.
