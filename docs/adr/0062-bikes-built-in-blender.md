# 0062: Detailed bikes are built in Blender by a script, and committed

## Context

Every bike was built in code from tubes, boxes and tori (`assets/riders/bicycle.js`), about 10,000 triangles at every
graphics level. On High and Ultra, where the world around it has detail, the rider's own bike a few metres from the
camera looked plain. Bevels, clean shading and lettering are laborious in code and what a modelling tool is for. But a
bike here is not one shape: its frame grows with the rider, and hands, feet and saddle must meet it exactly.

## Decision

- The bikes a rider can choose (race, gravel, city, touring, sleigh) get two more levels of detail, built by a **script in Blender** (`tools/bikes/`, `make bikes`), not
  modelled by hand. `bike.py` is the race bike; the other types change its numbers and replace the parts that differ.
  The sleigh bike only adds its runners, sack and bells to the race bike's meshes. The script takes the fit from `bikeGeometry`, the one place that knows where the contact points are.
- The output is **committed** (`assets/riders/bikes/`), as the rider's body is (ADR 0050). Nobody needs Blender to run
  the app.
- The bike is built for three frame sizes with the same points; the mesh stores the middle one and how each point moves
  with the size. Spokes, teeth and chain links are stored once with their copies.
- Colours are named slots, filled in by the client; all parts use the one bike material, without textures. A detailed
  bike draws as many meshes as the one built in code, plus one for the saddle, whose height follows the rider.
- `riders.bike` in `quality.js` picks the detail: Low keeps the bike built in code, Medium draws the middle one (14,000
  to 21,000 triangles), High, Ultra and Cinematic the high one (70,000 to 99,000), only for my bike and those within 15 m; the others are
  drawn in middle detail.
- Each type and detail is a file of its own, fetched when a bike first needs it. Until it arrives, and if it never does,
  the bike is drawn in the best detail there is, at first the one built in code, and changes in place.

## Consequences

- Changing a detailed bike means changing the script and running `make bikes`. Changing a type's numbers in
  `BIKE_TYPES` means running it too; a test fails when the meshes no longer fill the code-built bike's space.
- Low loads nothing more. Above it each type on the road costs about 75 kB (compressed), on High and above another 260
  to 380 kB. On a slow line a bike is seen in low detail first.
- A bike asked for with or without a basket or bags against its type is built in code.
- The mountain and time-trial bikes, which no rider can choose yet, the vehicles, parked bikes at the café and the Bay Islands keep the bikes built in code.
