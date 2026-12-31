# The summit plane, and routes that take it or the ferry by themselves (#336)

## Why

Nobody should run out of mountain. The Climb goes up 289 m; whoever wants more has to ride 7 km down first. A small plane flies back
to the port, so one can climb again with warm legs. 31 times up is one Everest.

And whoever sets out for five climbs shouldn't have to pick the plane four times. So a ride can be planned with it from the start menu, and one
with the ferry (#337) too.

## What riders get

### The plane
- **Offered on the way down, 540 m past the top.** The road passes a flat shoulder north of the summit there; on the way up nothing is
  offered. The junction card asks *Fly back to the port* or ride on down. Doing nothing rides down, unless the ride is planned with
  the plane (below).
- **On call.** One turns onto the strip and stops at the plane. 10 s after the first rider stands there it leaves with everybody who
  stands there, up to 8. Who comes later finds the next one waiting. *Leave* turns back to the road until then.
- **About 75 s in the air:** off the shoulder to the east, a wide turn over the sea with all the islands in view, down onto the water outside the mole.
  The camera follows the plane and turns when dragged; "My view" is a window seat.
- **Skip** after 15 s, for intervals: one stands at the port at once.
- **At the port** one stands on the quay with the bike, a line says *Climb 3 · 870 m today*, and one rides off by pedalling.
- **It isn't riding:** from stopping on the strip until riding off, distance, time, average power and climbing rest. No best time has a flight in it.
- Others see the plane, who waits and who sits in it. Not in races, events and shared vehicles; bots don't fly.

### Rides planned with it
| Choice in the start menu | Ridden | Climbing | On the way |
| --- | --- | --- | --- |
| The Climb, once (as today) | 14.8 km | 289 m | |
| The Climb ×2 | 22.8 km | 578 m | 1 flight |
| The Climb ×3 | 30.8 km | 866 m | 2 flights |
| The Climb ×5 | 46.9 km | 1,444 m | 4 flights |
| Island Hopping, home over the bridges (as today) | 20.9 km | 363 m | |
| Island Hopping, home by ferry | 17.1 km | 301 m | 1 ferry, from Beach Island's harbour to the bay |

- They start at the port like the routes they belong to. The choice sits on the route's card (*Times up* 1 · 2 · 3 · 5, *Way home* bridges · ferry),
  and the card's kilometres and metres of climbing follow it.
- **The card at the junction still comes, with the plane (or the ferry) already picked.** Doing nothing takes it; a tap on the road rides down instead. That
  climb counts all the same.
- **On the last climb the road down is picked**, and the plane is still there for one more.
- The ride shows *Climb 2 of 5*, and at the last top *5 of 5 · 1,444 m*. The kept ride is called *The Climb ×5*. *Continue* goes on with the count.

## Approaches

### The plane
1. **On call** (chosen): legs stay warm, and riders who arrive together fly together.
2. By the clock like the ferry: less new code, but a wait after every climb.
3. Fade out, fade in: least work, no view, and nobody else sees it.

### The planned rides
1. **A plan on top of the route** (chosen). One rides The Climb; only what is picked at the junction differs. Everybody is on the same route: the same
   list of riders, drafting, best times and chat, however many climbs they plan. Turning it off half-way is just another pick.
2. **Routes of their own.** Four more routes with their own riders, bots and best times, so people on the same road would ride in separate lists. And a route's line would
   jump 1.7 km from the strip to the port, which distances, drafting and the map aren't made for.

## How

### The map
`flights` beside `ferries` in the map file, a list of its own so older apps never see it: the strip (a side road of climb-high, taken on the
way down only), the way to the quay, and the flight's line with heights. The strip lies at about x −1975 to −1870, z −1070: 251 m falling to 248, then the ground drops to 238.
The road onto it and the road back from the quay are piers in the ferry's sense: only ever picked, never the default.

### The server
- A flight is a moment of take-off that its riders share. Where the plane is follows from the seconds since then, a pure function in `sim` with a twin in the
  client and shared cases, like the ferry's timetable. An empty plane needs no state: one always stands on the strip.
- `resume` on the strip turns back; in the air it is refused until 15 s, then it lands the rider.
- **The plan is kept by the server:** `join` carries `plan: {take: "summit-plane", times: 4}`. Coming to that junction it picks that road and counts one down,
  also when the rider picks the other. So it works with a locked phone, where the page can't answer the card.
- **Dropped connection:** within the grace period one stays on board. Later than that a new ride begins at the port once the plane has left, and beside the strip before that.

### The protocol (additive)
`riders[].flight`: `s` (seconds since take-off, negative while waiting) and `place`; `join.plan`; my own `plan` with what is left; a feature `flight` in `join.features`.

### The client
| Part | What it does |
| --- | --- |
| `js/ride/flight.js` | where the plane is; pure |
| `js/ride/ridePlan.js` | the choices, their kilometres and climbing, the count; pure |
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

- Never the default road without a plan; refused in races, events, vehicles, for bots and without the feature; not offered on the way up.
- Take-off 10 s after the first; the ninth rider gets the next plane; who still rolls stays behind; skip before and after 15 s.
- A plan of ×5 flies four times and rides down after the fifth; picking the road once still counts; *Continue* keeps the count; the page hidden all the way.
- Distance, climbing, time, best times and the FIT file after two climbs with a flight in between.
- Island Hopping by ferry comes back onto Island Hopping in the bay, and its card's kilometres are the ones ridden.
- The strip is flat and clear, the line stays above the ground and the masts, and the landing is on deep water.

## Not in the first version

Flying up, other airfields, steering the plane, free numbers of climbs, planned rides as events, people on foot as passengers.

## Order

Built on the ferry's branch and merged after it. One PR, one commit per step.

1. A box that flies the line, with the land loading under it: a quick try, thrown away afterwards
2. Planned rides on the server and in the start menu, with Island Hopping by ferry
3. Map, strip and flight on the server
4. The card, waiting, the pause and *Skip*
5. The plane, its strip and the seats, for me and for others
6. The Climb ×2, ×3, ×5 with their count
7. Maps, texts in en, de, fr and es, `docs/protocol.md`, `docs/routes.md`, an ADR, pictures
