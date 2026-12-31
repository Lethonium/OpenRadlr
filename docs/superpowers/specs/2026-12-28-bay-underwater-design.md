# The sea around the Bay Islands: design

Approved by the owner on 2026-12-28. Builds on `2026-12-24-bay-island-design.md` (PR #300).

## Why

The bay's sea is full of life: seagrass, reef stones, starfish, fish that come and go. Everywhere else around the four islands
the sea bed is bare sand and rock, because the bay's life is sown once for a square of its own. People without a trainer swim
and take boats along all coasts, and there they should find the same detail as in the bay. The Mediterranean corals are
missing everywhere, also in the bay.

## What one finds

- **Along every coast** what the bay has: seagrass meadows that move with the swell, stones with seaweed, sponges, urchins and
  anemones, pen shells, starfish, shells, and the fish that belong to them.
- **Coral gardens:** a group of large boulders about every 60 m of coast, 12 to 115 m out, at 5.5 to 15 m depth (deeper down the
  water swallows the red). On them grow
  red and yellow sea fans and orange cup corals, and a swarm of orange anthias stands above them.
- **Piers, moles and quays:** cup corals, sponges and seaweed on their walls below the water, sea fans further down.
- **The dive walls of the bay's two small islands** get sea fans and cup corals. What already grows there stays where it is.
- **Jellyfish** (fried-egg jellyfish) here and there in open water.

Nothing to collect and no text: it is there to be looked at.

## Limits

- The bay keeps everything it has, at its place.
- Phones have practically no memory left near the high bridge (937 of 939 MB). The sum of what this adds and saves there has to
  be about nothing, and phones get fewer things.
- No new files to download except the code.
- Riding must not stutter: what is worked out on the way is spread over frames.

## Approaches

1. **Sow each area when it is loaded**, as its plants on land are. Simple, but every area would keep thousands of items in
   memory, most of them never seen.
2. **Sow around the camera** (chosen): the sea bed is divided into cells of 15 m. What is in a cell follows from its place
   alone, so it is the same at every visit and for everybody. Only the cells around the camera exist, in a pool of fixed size,
   drawn together with the bay's bed life in one call.
3. **Put it into the area files.** Nothing to compute, but more to download, and every change means new files.

## How

- `reef-cells.js`: `planCell(i, j, land)` says what is in a cell; it is pure and tested on the real ground.
- `reef-walls.js`: the faces of piers, quays and moles in the water, for what grows on them.
- `life-reef.js`: `Reef` keeps the cells around the camera, gives them places in the pool, tells the fish about stones and corals, and keeps the solid
  boulders so that swimmers do not pass through them.
- `life-sow.js`: how a stone and what grows on it are put together, shared by the bay and the cells.
- `life-coral.js`: the shapes of sea fans, cup corals and jellyfish.
- The seagrass no longer keeps a map of the whole bay (0.8 MB). It asks for the squares in view and remembers those around the
  camera, so it works everywhere, and the memory pays for the corals' shapes.
- Fish: their places come and go with the cells. Groups settle out of sight, except in the moment someone comes into the water. The swarm of golden fish that showed the way in the original game is not used
  in OpenRadlr; the anthias take its place, also in the skins' texture.

## Done when

- The spots of the baseline pictures (all four islands, a pier, the bay's wall) show life, and the bay looks as before.
- Memory at the high bridge on a phone-sized screen is not above 939 MB.
- Above the water a frame takes at most 10 % longer than in PR #300. Under water, where bare sand becomes a meadow or a reef, it may
  take longer, but not longer than the heaviest view on land (the fishing port).

Measured at the phone level in the same browser without a graphics card: 936 MB at the high bridge (937 before); by the shore +3 %;
in a meadow and at a coral garden +25 to +40 %, 6 to 15 % below the fishing port; in the bay as before.
