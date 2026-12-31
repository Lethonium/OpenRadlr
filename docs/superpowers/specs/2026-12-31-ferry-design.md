# The ferry: a road that takes you across while you rest (#337)

## Why

Beach Island has one way home: back over the bridges. A ferry gives it a second one, a break one can't cut short, and a place
where riders meet, because it leaves by the clock and everybody waits for the same boat.

It is half a road and half a rest spot. One **turns onto it** like a road at a junction. **On board** one can't ride, so there it is a
break: off the bike, looking around, nothing counted.

## What riders get

- **A line between the jetty in the bay and Beach Island's harbour**, both ways. About 2 km, a little under 3½ minutes.
- **A boat every 5 minutes from each side**, by the server's clock, with or without passengers. Two boats; they meet half-way.
- **Asked ahead, like at a junction.** From 250 m before the harbour the junction card offers it: *Ferry to Beach Island · leaves in
  2:10*. The time is that of the first boat one can still reach. It is off unless one picks it, and doing nothing rides past.
  After one offer the next comes 5 km later at the earliest, as with rest spots: The Bay passes the jetty twice a lap.
- **Waiting.** One rides out onto the pier and the bike stops at its end. A pill shows the time until it leaves and
  *Leave the queue*, which turns the bike round and back to the road. Pedalling does nothing here, so the legs can keep spinning.
- **On board.** When the boat leaves, everybody who waits is on deck: the first ones sit on the benches, the others stand at the
  rail. Their own bikes stand in a rack on the open stern, those that don't fit there along the port rail. One can chat, wave and turn the view by dragging; the pill counts down to the landing. There is no way off before that.
- **Landing.** Everybody stands with their bike on the pier and rides off when they pedal. From the jetty the road goes towards the beach, from Beach
  Island's harbour round the island, unless one picks the other at the junction. Who came on Island Hopping is on it again.
- **It isn't riding.** From stopping on the pier until riding off, distance, time, average power and climbing rest, as in a pause. A
  crossing ends the lap, as every turn off the route does, so there is no best time with a ferry in it.
- **Others see it all:** the boats, who waits, who is on board. Also those who join meanwhile.

Not in races, events and shared vehicles, and bots don't take it. Without the island's 3D (2D map, video mode) one can take it too: the
map shows the line dashed, the boats and the riders on them, and the ride shows the pause with the ferry's countdown.

## Approaches

1. **A road on the map with a timetable, a rest on board** (chosen). The server moves riders along the line by the clock. Choosing,
   the map, being seen by others and riding on afterwards are what turning at a junction does today. It needs rules of its own where a ferry isn't a road:
   nobody ends up on it by going straight on, nobody rides on it, and it doesn't count.
2. **A rest spot that lets go somewhere else.** Small on the server, but a rest spot is a place on a route. Others would see the riders
   sit on the pier and then jump 2 km.
3. **A cutscene:** fade out at one quay, fade in at the other. Least work, but no waiting together and no crossing, which is what it is for.

## How

### The timetable
A crossing takes 200 s and the boat then lies in harbour for 100 s, so a boat is round in 600 s; the second one is 300 s behind. Both harbours have
a departure at the same moment. A pure function of Unix time in `sim` says for each boat: in which harbour, or how far across, eased at both ends.
At any moment at most one boat is in a harbour, so each needs one berth. A server restart changes nothing.

### The map
The map file gets a list `ferries` beside its `edges`: id, name, the two places, a short road onto the pier at each, and the boat's
line there and back, from berth to berth. It is a list of its own so that an app from before the ferry never sees these roads. `tools/bay-routes.mjs` writes it.

The straight line is free: at least 2.2 m deep and 32 m clear on both sides (searched on the island's heights on an 8 m grid). The boats keep 10 m to the
right of it.

- **In the bay** the berth is at the jetty. The old excursion boat stays where it lies: walkers can climb it.
  The ground falls steeply between the path and the jetty, and the jetty has steps, so a boardwalk leads down and over them.
- **On Beach Island** it is the outer side of the mole, 4 to 9 m deep; along the quay the fishing boats are in the way. The way there
  begins at today's junction in the harbour: down the cobbled ramp, along the quay and out on the mole. The routes keep their line and length.

### The server
- The two piers become roads of the network that are **only ever picked, never the default**, on a route and off it. The line over
  the sea is no road: there the timetable alone says where one is.
- `turn` onto a pier is refused in a race, an event and a vehicle, and for bots.
- A rider on it brakes to the end of the pier and stands there (`parked`). At departure everybody **standing** there is taken
  along; who is still rolling waits for the next boat. While it sails, the timetable sets their place, and neither their odometer nor their distance grows.
- Places on deck are handed out like seats at a rest spot: the lowest free number, in the order of arrival.
- `resume` on the pier turns the rider round. On board it is refused. After landing the rider rolls on by pedalling.
- Rejoining a route after landing is today's rule: the last route first, then the first one that rides this road this way. From the jetty that is
  Island Hopping's way home, Over the Bridge or The Bay.
- **Dropped connection:** within the grace period the rider stays on board and comes back there. Later than that a new ride begins on their
  last route, shortly before the harbour, as after every ride off the route.

### The protocol (`docs/protocol.md`, additive)
- `state.ferry`: seconds into the 600 s round, on maps with a ferry. Relative, so clients' clocks don't matter.
- `riders[].ferry`: `place` (number on deck) and, once on board, `boat` (0 or 1); left out otherwise.
- Clients that know the ferry say so in `join.features`. The server refuses the turn for others.

### The client
| Part | What it does |
| --- | --- |
| `js/ride/ferryTimetable.js` | where the boats are, and the first departure one can reach; pure, the same cases as the server's test |
| `js/ride/junction.js` and its card | the ferry as one more road, with its departure |
| `js/ride/ridePause.js` | a pause that the ferry begins and ends, with its own words and button |
| `js/bay/ferry.js` | the two boats in the bay's world: place, rocking, sailing or moored |
| `js/bay/restVisit.js`, `guidedBike.js`, `people.js` | the way from the bike to a place on deck, for me and for others, on a floor that moves |
| `js/bay/mapView.js`, 2D map | dashed line, boats and riders |
| `bay/src/worlds/bay/boats-ship.js` | the excursion boat in another colour; its deck, benches and gangway are there already |

The camera sees the rider on deck and turns when dragged. With "My view" one looks over the rail; the drone flies along (#351).

## Risks

- **A moving deck.** Tried first, with nine people on a ship at 10 m/s (2026-12-31): seats, camera, sea, wake and the land coming near all
  work. One thing didn't: a figure pins its feet to the world, so those who stand leaned over with their feet dragged behind. Told
  which floor they stand on, they stand upright. The stern is narrower than it looks: places at the rail have to follow the hull. With "My view"
  the hands hang in the picture as if on handlebars; on deck they are hidden.
- **Land on the way.** The boat goes faster than most riders (10 m/s) into areas that are loaded as one comes near. The pictures on a phone have to show that it keeps up.
- **Up to 8½ minutes** from the pier to the other side when one just missed a boat. Hence the time on the card before one picks it.

## Tests

- Timetable with an injected clock: both boats, both harbours, across the round's end; server and client agree.
- Never the default road, on every route and off them. Refused in races, events, vehicles and without the feature.
- Too late on the pier waits for the next boat; leaving the queue; no way off at sea.
- Odometer, distance, ride record and FIT file are the same before and after a crossing.
- Landing puts Island Hopping's riders back on Island Hopping, and Beach Round's on The Bay.
- Reconnecting on board; leaving for good on board.
- The line is deep and clear along its whole length on the islands as they are built, and the berths are free of other boats.

## Not in the first version

Walkers as passengers (their gangway is closed), walking about on deck, a stop at the forest's cove, sea birds and other things to do on board.
The plane (#336) can use the timetable and the ride on board later.

## Order

Built on the branch of #343 (rest spots), which brings the seats, getting off the bike and the cards; that one is merged first.

1. A boat that sails, with a person on its deck: a quick try, thrown away afterwards (done)
2. Timetable, map and server
3. The card, waiting and the pause
4. On deck, for me and for others
5. Map, 2D and texts in en, de, fr and es
6. `docs/protocol.md`, an ADR ("a ferry is a road one can't ride"), pictures, a phone bench

One PR, one commit per step.
