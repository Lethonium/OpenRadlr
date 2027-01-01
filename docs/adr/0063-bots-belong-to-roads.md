# 0063 — On the Bay Islands bots belong to the roads

Date: 2027-01-01 · Status: accepted · Changes [0010](0010-one-connected-world.md) and [0022](0022-bots-as-characters-with-tactics.md) for one map

## Context

Bots rode one route round and round, and each route got the same number. Short routes were crowded and long ones empty, and
every new route would have brought its own crowd. We want many routes on the same roads.

## Decision

- **A bot is on some route at any moment, but may change it at every junction.** Its pick sets `turn`, as a human's does, so riding, drafting and
  tactics work as before. Bots on the bare network would have needed all of that again.
- **They ride each road in the directions a route rides it** (`world/roam.rs`, `Ridden`), and leave out turns where the two routes'
  lines are more than 5 m apart.
- **The number goes by length:** `OPENRADLR_TARGET_RIDERS` for every 8 km of those roads, for the whole map. New routes on old roads add none.
- **Groups decide together**, two times out of three for the way of a human they ride near, else for any way.
- **The server shows a bot on a road of my route as being on my route.** So lists, counters and gaps are right in every app version, and a rider may
  get another `route` for the same bot than someone else does.
- **Races, events, group rides, pace partners and riding buddies** hold their bots on the route. A race started by hand asks the bots on its roads.
- `SimConfig::bots_roam` switches it on, for the maps in `ROAMING_MAPS`.

## Consequences

- With 459 bots every road keeps at least 3 to 4 a kilometre over four hours, and the busiest 18. Forest Round has about 56 on its roads (75 before), The Climb 121.
- Groups last as long as before: the gap between two riders of a route is now also measured over the junction, as their route may lead from one road to the other the long way round.
- A tick with 459 bots takes 7.7 ms instead of 6.0 (of the 50 it has, on the development server): more bots share a route, and riders of one route are compared most closely.
- Roads are ridden against the routes' direction by nobody, until a route does.
- On the islands everybody glides over where two routes' lines meet, also onto another stretch of the same route (`js/bay/rail.js`).
  The main island's view still jumps; that has to change before bots roam there.
- Where a route cuts the corner of a road, a bot on that corner stays on its own route until the two lines meet.
- A route with a ferry in it ([0064](0064-routes-from-recipes.md)) has no bots of its own. Its riders meet the ones on its roads, and are shown them as on their route.
- Bots that an event brings count towards the map's number, so a big event on one route thins out the others.
