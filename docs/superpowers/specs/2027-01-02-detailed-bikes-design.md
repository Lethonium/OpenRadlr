# Detailed bikes: design

**Goal:** on higher graphics levels the bikes look like real ones up close, without costing Low anything.

| Triangles | Low (built in code) | Medium | High, Ultra, Cinematic (my bike and within 15 m, else middle) |
| --- | --- | --- | --- |
| Race | 10,600 | 15,400 | 69,600 |
| Gravel | 14,800 | 17,000 | 78,300 |
| City, touring | 11,700 | 14,100 | 71,500 |
| Sleigh | 19,200 | 21,200 | 98,700 |

**Middle:** shaped tubes, real rims, brakes, drivetrain, hoods or levers, bottles in cages, and what makes the type: knobbed
tyres and bags; mudguards, rack, basket, chain guard, sprung saddle; runners, sack and bells. **High** adds teeth, chain
links, drilled rotors, bolts, wound tape, woven wicker, bevels and lettering.

**Kept from the bikes built in code:** contact points, wheel size, pivots, colours the rider picks, the lamp's place,
one material, the `Bike` interface.

**Pipeline:** `bikeGeometry` → `tools/bikes/` in Blender → `assets/riders/bikes/<type><Detail>.js` → `bikeModel.js`.
See ADR 0062 for why.

**Later:** the mountain and time-trial bikes, once riders can choose them. A new type needs a class in `tools/bikes/`, a
line in `kinds.py` and `build.mjs`, and its files in `FILES` (`bikeModel.js`).

**To judge on real devices:** `/bench.html` before and after on Medium and High (`docs/performance-bench.md`).
