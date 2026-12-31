# Rest spots: a break at a bench with a view (#335)

## Why

A pause is a rider standing on the shoulder with a clock over them. On the Bay Islands there are benches that look out over
the sea. Whoever wants a break should be able to pick one of them ahead of time, get off the bike, stretch and sit down.

## What riders get

- **Few spots, only highlights.** The summit (The Climb), a new balcony on the cape's boardwalk (The Bay) and the ridge
  above the bay (Over the Bridge, Island Hopping). One a lap at most. After one offer the next comes 5 km later at the earliest, so on a short lap not every
  time round.
- **Asked ahead, like at a junction.** From 250 m (or 25 s) before the spot a card shows its name, the distance and two
  buttons, like at a junction: *Ride on* (picked) and *Take a break*. Tap one, or press <kbd>B</kbd> for the other. Until the bike
  brakes one can change one's mind. Doing nothing rides past. A real junction hides the card.
- **The break.** The bike stops at the spot. The rider gets off, walks to the bench, stretches for 12 seconds and sits down; the
  camera turns to the view. Time, distance and average power rest as in a normal pause.
- **Riding on.** Pedal, <kbd>Space</kbd> or *Resume*. The rider walks back and gets on; the clock and the ride go on 3.5 seconds later.
- **Others see it all**, also those who join while somebody sits.

- **Every question can be minimized (#339).** Junction, rest spot, race and event cards have the same small button. It shrinks the card
  to a pill in the status row with its name and distance or countdown; a tap opens it again. It stays small for this one only. With a
  minimized junction the lane keys change lanes and the road picked before stays (`js/view/notices.js`).

Settled without asking: with all seats taken, the next riders stand beside the bench. Where nobody else can stand (the balcony
holds two), later riders take a normal pause at their bike. The map and side view show the normal pause
with the spot's name. Nobody is asked more often because they are tired. Races, events and shared vehicles have no rest spots,
as they have no pause. Bots don't rest. Beach Round and Forest Round have no spot: nothing there has a view like the others.

Each spot was picked from pictures taken at eye level on the seat. The bay's stone seats, the quay, the harbour, the high bridge, the cove and
the headland were dropped: from there one looks at a wall, a slope or trees.

## Approaches

1. **The server knows the spots** (position, seats) and moves the rider there. Everything in one place, but the server has no idea of
   the islands' buildings, and each new bench would need both sides.
2. **The clients know the spots, the server hands out seats** (chosen). `pause` carries an id; the server remembers it, gives out the
   lowest free seat and tells everybody. A spot is a few lines of data in the client.
3. **Clients only.** No server change, but two riders would sit on each other and nobody else would see it.

## How

| Part | What it does |
| --- | --- |
| `js/bay/restSpots.js` | the spots (seats, way on foot, where to stand) and where on each route one stops; plain data |
| `js/ride/restPlan.js` | what is offered, whether it is chosen, when to brake; pure |
| `js/ride/ridePause.js` | a parked pause with a place, and "getting up" before the ride goes on |
| `js/bay/restVisit.js` | one rider's way from the bike to the bench and back, as place, direction and movement; pure |
| `js/bay/guidedBike.js`, `js/bay/people.js` | show it for me and for others |
| `bay/src/worlds/bay/decks.js`, `buildings-ends.js` | the balcony on the cape, with a bench and a gap in the boardwalk's ropes |
| `character-summer-acts.js` | the new movement `stretch` |
| `world.rs` | `Rider.rest`: spot and seat, gone with the pause |

The protocol is in `docs/protocol.md` (`pause.rest`, `riders[].rest`). Both fields are optional: an older client sees a parked rider.

`test/bay/restSpots.test.js` checks the data against the islands as they are built: every seat is a real one, and the walk to it leads
through nothing. Moving a bench breaks that test.

## Later

The cafés of the Main Island; the ferry (#337) and the plane (#336), which can use the same way of choosing ahead.
