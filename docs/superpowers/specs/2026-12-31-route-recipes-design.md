# New routes from the roads we have

## Why

More variety without more roads: the islands stay as busy as they are, and riders still get other lengths and profiles. A route should be a
short list of roads, ferries and flights, such as "twice up The Climb, then the bay, then the ferry".

Today a route is a hand-written line of its own (`hoppingLoop.js` has 69 lines of corners) and entries in about ten more files.

## What riders get
- **The Grand Tour**, the first route made this way: from the port through the bay and round its cape, round Forest Island, round Beach
  Island, **by ferry back to the bay as a rest**, then through the port, up The Climb and home. 34.7 km and 630 m of climbing. The ferry comes after 17.6 km: 44 minutes at
  180 W, 49 at 150 W, 57 at 120 W; the whole ride takes 1½ to 2 hours.
- **The ferry is part of the route.** The junction card still comes, with the ferry picked. Doing nothing takes it.
- **Everybody on the same road is together, whatever route they are on.** Riders of all routes already see and draft one another. The riders' list splits
  them by route today; on the islands it will show who shares my road first, and those elsewhere below.
- Later, without new roads: The Climb ×2, ×3 and ×5 (with the plane, #336), "2 × climb, bay, ferry", short lunch rides.

## Approaches
1. **Recipes: a route is a list of the map's roads and crossings; everything else is worked out from it** (chosen).
2. **A plan on top of an existing route** ("take the plane four times"). Fine for repeating one route, but it can't make "2 × climb, then the bay and the ferry".
3. **Go on writing each line by hand.** Exact, but it is why there are only six.

## How

### A recipe
```js
{
  id: "grand-tour", seed: 1201,
  roads: "port-up climb-port high-bridge -bay-shore bay-south bay-outer bay-cape-south bay-cape-north -bay-outer timber-bridge "
    + "forest-north forest-head forest-east forest-west forest-north forest-head stone-bridges -beach-shore "
    + "[beach-ferry] bay-shore -high-bridge -climb-port port-down port-up climb-port climb-low climb-high summit-east summit-west -climb-high -climb-low -climb-port port-down",
}
```
`-` rides a road the other way, `[ ]` is a crossing. `tools/bay-routes.mjs` checks that each road begins where the last one ends and writes the route file and the map's walk.
A name and a description in four languages are the only other things to write.

### What follows from it
| Today by hand, per route | From the recipe |
| --- | --- |
| The line and its corners (`*Loop.js`, `ways.js`) | cut out of the laps of today's six routes, so riders of two routes are on the same line by construction; a corner is made only where no route turns that way yet (two on the Grand Tour) |
| Kilometres, climbing, climb banners | from the roads; a climb is marked on its road once |
| The start menu's picture and the mini map | drawn from the line, crossings dashed |
| Rest spots | belong to a road, not to a route |
| The list of island routes | today's six and the recipes |

The six routes of today keep their hand-written lines, lengths and best times.

### Crossings in a route
- **A crossing has no length.** The route's line is two stretches that meet in one number: at 17.6 km one is at the harbour and at the jetty. Distances, drafting and
  the camera never go across the gap; that is why the route file names its crossings (`gaps`) instead of only having two far points in a row.
- **The server takes the route's crossing by itself**, so it works with a locked phone. That relaxes the ferry's rule: a pier is never the default, *except where one's own route has it*.
- In an app that doesn't know crossings such a route isn't offered: `/api/info` lists it apart from the others, in `crossing_routes`, and `join` refuses it without the ferry's feature.

### Leaving the route and coming back
- A route may ride the same road twice, so "where am I on it" is **the next time it rides this road**, not the first.
- **Every crossing has one way round by road.** The tool works it out when the route is made: the shortest way from where the crossing begins to where it lands. For the ferry that is
  3.75 km over the stone bridges, the north of Forest Island and the timber bridge.
- **The card offers two things:** *Ferry* (picked) or *By road, 3.8 km*. Whoever takes the road finds that way picked at each of its five junctions, and is back on the route at the jetty.
- **Turning off anywhere else leaves the route**, as today. Nothing tries to work out a way back.
- A crossing whose way round makes no sense gets none, and the card says that riding on ends the route.

### Bots and events
- Bots belong to the roads, not to routes, and choose their way at junctions: [roaming bots](https://github.com/Lethonium/OpenRadlr/blob/feat/roaming-bots/docs/superpowers/specs/2027-01-01-roaming-bots-design.md), built before this. A new route needs none of its own.
- Bots don't take crossings at first.
- No races and events on routes with a crossing in the first version.

## Risks
- **Corners.** The two new ones (the lane to the timber bridge, the landing on Forest Island) have to look as good as the hand-written ones.
- **Distances with a gap** touch a lot: server, camera, ghost, lemons, elevation profile, mini map, splits. Each has a test with a crossing.

## Tests
- A recipe whose roads don't meet is refused, and the tool says where.
- The Grand Tour's line has no step and no kink anywhere but at the ferry, and lies on the other routes' lines on every road.
- The Grand Tour ridden by a bot-like rider at 180 W on the server: every road in order, one ferry, the right distance, one lap.
- The same road twice: turning off and coming back goes on from there. The road instead of the ferry: its way is picked at all five junctions, and the ride goes on at the jetty. A turn off that way: the route is left.
- Exports: the distance is the ridden one, the ferry a pause.
- A rider of The Climb and one of the Grand Tour side by side are in each other's list.

## Not in the first version
Riders putting their own routes together (the same recipes would do for it), the main island (its routes come from their own tool), and taking old routes apart.

## Order
Its own PR, after the roaming bots and the ferry, before the plane.
1. Recipes in the tool, and the common way
2. Crossings in a route: server, then client
3. The way round by road, leaving and coming back
4. The riders' list by road (the roaming bots bring it for bots; people follow here)
5. The Grand Tour: texts, picture, pictures of the ride
6. `docs/routes.md` ("a new route from the roads we have"), an ADR
