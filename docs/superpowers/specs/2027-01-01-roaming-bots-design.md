# Bots that roam the Bay Islands

## Why
A bot rides its one route round and round, and every route gets the same number of them. So the 4.3 km of Forest Round are as full as the 14.8 km of
The Climb (in production 18 a kilometre against 5), and every new route would bring another crowd with it. We want many routes on the same roads (see the
route recipes), so **bots should belong to the roads, not to the routes**.

## What riders notice
- Every road of the islands has riders on it, and how many depends on the road, not on how many routes use it.
- Bots turn off at junctions. Groups stay together and turn together.
- Near me most of them go my way: each group decides once per junction, two out of three times for the road I take. Some turn off, as people do.
- Whoever shares my road is in my riders' list and counted there.
- Races, events, group rides, pace partners and the riding buddy stay as they are.

## Approaches
1. **Bots stay on a route at any moment, but may change it at every junction** (chosen). Riding, drafting, tactics and drawing go on working, because they all
   ask for a route and a place on it.
2. **Bots ride the bare road network.** Closer to the idea, but a rider off every route has no climbs to attack, no lanes to choose and no group today; all of that would be written again.
3. **More routes for bots only.** Little code, but they would still go in circles, and the numbers stay wrong.

## How
- **Where they ride:** every road, in the directions at least one route rides it. That is 49 of the 57 km (both ways counted) and every road at least one way. Roads in the
  other direction get theirs when a new route uses them. They never take a turn where the two routes' lines lie more than 5 m apart; today that is one, out of the gorge to the north.
- **How many:** `OPENRADLR_TARGET_RIDERS` riders, humans and bots, for every 8 km of those roads: 74 on the Bay Islands with the default of 12 (72 today), 459 with
  production's 75 (450 today). New routes on old roads add none. `0` still means no bots.
- **Where they start:** on a random stretch of road, every metre equally likely, the emptiest of a few tries, as now.
- **Which way:** 60 m before a junction a bot picks. A group mate's pick at this junction counts first. Then, two times out of three, the way of a human it keeps company. Else any way is as likely as another.
- **Company** stays: six bots around each human, drawn from the whole map, whatever route they are on.
- **Races started by hand** ask the bots on that route's roads, `OPENRADLR_TARGET_RIDERS` of them at most.
- **What the server tells me:** a bot on a road of my route is sent as being on my route. So the riders' list, the counter and the gaps are right without a change in the apps.
- **The turn itself:** two routes' lines lie up to 4 m apart at a junction. The 3D view lets a rider glide over instead of jumping. That also helps when people turn.
- A switch in the simulation (`bots_roam`), on for the Bay Islands. The main island follows if it feels good.

## What to expect
A quick model of the real roads with 450 bots, not the simulation itself: the quietest road keeps 2 to 3 bots a kilometre, the way up The Climb about 14, the way down 5. Each route has 40 to 197 bots
on its roads (75 each today). The short rounds get emptier (Forest Round 75 → 40), the long ones fuller (The Climb 75 → 149).

## Not in this version
The main island, bots on the ferry or the plane, bots on roads no route rides that way, bots taking breaks, a riding buddy who follows a turn.
