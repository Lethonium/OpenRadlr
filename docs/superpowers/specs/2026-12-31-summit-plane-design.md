# The summit plane, and The Climb several times over (#336)

## Why

Nobody should run out of mountain. The Climb goes up 289 m; whoever wants more has to ride 7 km down first. A small plane flies back
to the port, so one can climb again with warm legs. 31 times up is one Everest.

And whoever sets out for five climbs shouldn't have to pick the plane four times: The Climb can be chosen ×2, ×3 and ×5, with the plane in between.

It builds on [routes from recipes](2026-12-31-route-recipes-design.md): there a route can contain a crossing, and a flight is one.

## What riders get

### The plane
- **Offered on the way down, 540 m past the top.** The road passes a flat shoulder north of the summit there; on the way up nothing is
  offered. The junction card asks *Fly back to the port* or ride on down. Doing nothing rides down, unless the route has the
  plane in it (below).
- **On call.** One turns onto the strip and stops at the plane. 10 s after the first rider stands there it leaves with everybody who
  stands there, up to 8. Who comes later finds the next one waiting. *Leave* turns back to the road until then.
- **About 75 s in the air:** off the shoulder to the east, a wide turn over the sea with all the islands in view, down onto the water outside the mole.
  The camera follows the plane and turns when dragged; "My view" is a window seat.
- **Skip** after 15 s, for intervals: one stands at the port at once.
- **At the port** one stands on the quay with the bike, a line says *Climb 3 · 870 m today*, and one rides off by pedalling.
- **It isn't riding:** from stopping on the strip until riding off, distance, time, average power and climbing rest. No best time has a flight in it.
- Others see the plane, who waits and who sits in it. Not in races, events and shared vehicles; bots don't fly.

### The Climb, several times
| Choice in the start menu | Ridden | Climbing | Flights |
| --- | --- | --- | --- |
| Once (as today) | 14.8 km | 289 m | |
| ×2 | 22.8 km | 578 m | 1 |
| ×3 | 30.8 km | 866 m | 2 |
| ×5 | 46.9 km | 1,444 m | 4 |

- **One card in the start menu**, The Climb, with *Times up* 1 · 2 · 3 · 5. Its kilometres and metres of climbing follow the choice. Underneath each is a recipe.
- **The junction card still comes, with the plane already picked.** Doing nothing takes it; a tap on the road rides down instead. That is this crossing's way round: down The Climb to the port, picked at each junction, with the count intact.
- **On the last climb the road down is picked**, and the plane is still there for one more.
- The ride shows *Climb 2 of 5*, and at the last top *5 of 5 · 1,444 m*. The kept ride is called *The Climb ×5*. *Continue* goes on with the count.

## Approaches

1. **On call** (chosen): legs stay warm, and riders who arrive together fly together.
2. By the clock like the ferry: less new code, but a wait after every climb.
3. Fade out, fade in: least work, no view, and nobody else sees it.

## How

### The map
`flights` beside `ferries` in the map file, a list of its own so older apps never see it: the strip (a side road of climb-high, taken on the
way down only), the way to the quay, and the flight's line with heights. The strip lies at about x −1975 to −1870, z −1070: 251 m falling to 248, then the ground drops to 238.
The road onto it and the road back from the quay are piers in the ferry's sense: only ever picked, never the default, except on a route that has the flight in it.

### The server
- A flight is a moment of take-off that its riders share. Where the plane is follows from the seconds since then, a pure function in `sim` with a twin in the
  client and shared cases, like the ferry's timetable. An empty plane needs no state: one always stands on the strip.
- `resume` on the strip turns back; in the air it is refused until 15 s, then it lands the rider.
- **Dropped connection:** within the grace period one stays on board. Later than that a new ride begins at the port once the plane has left, and beside the strip before that.

### The protocol (additive)
`riders[].flight`: `s` (seconds since take-off, negative while waiting) and `place`; a feature `flight` in `join.features`.

### The client
| Part | What it does |
| --- | --- |
| `js/ride/flight.js` | where the plane is; pure |
| `js/ride/climbCount.js` | which climb of how many; pure |
| `js/ride/junction.js` and its card | the plane as one more road |
| `js/ride/ridePause.js` | the ferry's pause, with the flight's words and *Skip* |
| `js/bay/flight.js` and a model in `bay/src/worlds/` | a small high-wing plane with floats and wheels, windows and 8 seats; its strip with a windsock and a hut |
| `js/view/startMenu.js` | the choice on the route's card |
| Android service | takes the flight for a pause, as it now does the ferry |

## Risks

- **40 m/s is four times the ferry's speed.** The land may not load in time on a phone. Tried first, before anything else; if it can't keep up the flight stays higher and further out.
- **The road crosses the shoulder twice**, on the way up and down. The strip must begin beside it, and walls and trees there move.
- **What Strava makes of the jump on the map** can only be seen with a real upload. The file's distance is the ridden one.
- Nobody has ridden the ferry on a trainer yet; the plane builds on it.

## Tests

- Never the default road on a route without the flight; refused in races, events, vehicles, for bots and without the feature; not offered on the way up.
- Take-off 10 s after the first; the ninth rider gets the next plane; who still rolls stays behind; skip before and after 15 s.
- ×5 flies four times and rides down after the fifth; picking the road once still counts; *Continue* keeps the count; the page hidden all the way.
- Distance, climbing, time, best times and the FIT file after two climbs with a flight in between.
- The strip is flat and clear, the line stays above the ground and the masts, and the landing is on deep water.

## Not in the first version

Flying up, other airfields, steering the plane, free numbers of climbs, races and events on ×2, ×3 and ×5, people on foot as passengers.

## Order

After the roaming bots, the ferry and the routes from recipes. One PR, one commit per step.

1. A box that flies the line, with the land loading under it: a quick try, thrown away afterwards
2. Map, strip and flight on the server
3. The card, waiting, the pause and *Skip*
4. The plane, its strip and the seats, for me and for others
5. The Climb ×2, ×3, ×5 with their count
6. Maps, texts in en, de, fr and es, `docs/protocol.md`, `docs/routes.md`, an ADR, pictures
