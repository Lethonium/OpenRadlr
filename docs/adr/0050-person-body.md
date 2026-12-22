# 0050: The rider is one human body from MakeHuman, generated and committed

## Context

The rider was built in code from separate tubes for trunk, arms and legs. However well the tubes were shaped, arms looked
plugged in, thighs poked through the jersey and the feet were not attached. A second attempt on the same skeleton
failed the same way. The owner wants riders that look right as people, women and men, without more triangles.

## Decision

- The body comes from **MakeHuman's base mesh and shapes** (CC0), reduced to about 2,800 triangles and dressed: under the
  kit the skin's detail is replaced by the shape cloth takes over it.
- A generator, `tools/person/build.mjs` (`make person`), builds it from files pinned by commit and hash. Its output is
  **committed**: `assets/riders/person/bodyData.js` and one normal map per body. Nobody needs the generator to run the app,
  and the same inputs give the same bytes.
- Woman and man, slim to heavy, share one set of triangles, texture layout and bone weights; only the points move. One
  painter (`person/kit.js`) dresses all of them, painting each texel by where it lies on the body.
- Our 19 bones and all posing stay. The skin is bound in the pose it was modelled in (arms out), clips count from the
  arms hanging.
- What is worn on the head is fitted in code to each body's skull (`person/skull.js`).
- Kits are painted in steps (`scene/kitQueue.js`): a small one at once, the level's own a few milliseconds a frame.

## Consequences

- Changing the body means changing the generator and running `make person`, not editing the data.
- The client loads about 65 kB more (compressed) with the 3D code, and up to two pictures of about 105 kB.
- Everyone shares two faces for now. Other faces would be more shapes of the same mesh.
- `LOOK_SLOTS` got `body` at its end, so look codes stay readable both ways. Looks from before are drawn as a man.
- Riders are always judged off the bike first: `tools/person/sheet.mjs` shoots T-pose, standing, head and riding.
