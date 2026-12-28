# 0057 — The bay: a second world with its own engine, open to people on foot

Date: 2026-12-24 · Status: accepted · Grown into four islands and six routes by [0058](0058-the-bay-as-one-area-of-an-island.md)

## Context

The island (ADR 0037) is large, and its detail is spread thin: one kind of road, scenery made to be ridden past.
A bay of about one square kilometre, built elsewhere as a small Three.js game, shows what a dense world looks like:
water with depth, waves and a sea bed, a pine wood that stays sharp up close, a harbour, a bridge. It also answers a
wish of its own: being in the world without a trainer.

Porting that scenery into `view3d/` would mean rebuilding its water, vegetation, picture chain and figures on another
Three.js version, and losing most of what makes it worth having on the way.

## Decision

The bay is a route like any other (`routes/bay.json`, 3.6 km on its footpaths), drawn by its own engine.

- `client/public/bay/` holds that engine, cut down to the place itself: ground, water, plants, buildings, boats, people
  and their movements, with its own copy of Three.js. Its story, screens, settings and headset support are gone. It is
  treated as finished code: not linted, changed only where it must be. It knows nothing of the app, and only
  `js/bay/` reaches into it (`client/layering.mjs`, with a test).
- `client/public/js/bay/` is ours and connects it. `BayView` stands in for `View3D` on this route, so the ride, its HUD,
  trainer control, races and chat are the ones riders know. `Walk` is the walk without a trainer: on foot, swimming and
  diving, in a kayak, on a catamaran or on a borrowed bicycle, with a screen in our own design.
- A footpath is not made for wheels everywhere. Where it is too steep or ends in a dead end, riders take a boardwalk on
  posts (`worlds/bay/decks.js`): over the slipway, down the cliff to the stone bridge, along the quay, and as a loop at
  either end of the lap, so that nobody has to turn on the spot. The ground below and the old paths stay as they were.
- Both load on demand; nobody who rides elsewhere downloads any of it.
- Riders are simulated by the server as everywhere. Walkers place themselves: the client says where it is and the server
  checks the limits and passes it on (`roam_join`, `roam`, `walkers`; docs/protocol.md). Riders and walkers see each other.
- The bay is always 3D: our map and side view draw the island's kind of ground, which the bay does not have. The service
  worker leaves its files out of the offline cache: they are large, and nobody can go there without a server.

## Consequences

- Two 3D engines to keep working, and a second Three.js (about 0.7 MB) for those who visit the bay.
- Seasons, weather, posters, lemons and the camera flights of the island do not exist in the bay.
- A walker can be anywhere, also where nobody could walk. That is fine while nothing can be won on foot; anything that
  counts would need checks on the server.
- The bay's level of detail is the measure for the next version of the island. Whether that means moving its scenery
  into `view3d/` or growing this engine is open, and needs measurements on real devices first.
