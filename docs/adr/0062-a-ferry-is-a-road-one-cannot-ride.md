# 0062 — A ferry is a road one can't ride

Date: 2026-12-31 · Status: accepted

## Context

Beach Island had one way home: back over the bridges. A ferry between its harbour and the bay's jetty (#337) is a second one, a
break one can't cut short, and a place where riders meet. It is half a road (one turns onto it and comes out somewhere
else) and half a rest (nobody rides on board). The app and the server had both halves already: junctions with roads off
every route ([ADR 0010](0010-one-connected-world.md)), and rest spots where a parked rider sits somewhere else.

## Decision

- **Each pier is a road, the sea isn't.** A map file's `ferries` lists two piers and the boats' lines between them. A pier
  is a road of the network that `turn` can name and that nothing else ever leads to: it is never the default, bots and
  routes don't know it. Everything that works on roads works there: the card at the junction, braking, others seeing you,
  riding on afterwards. Over the sea there is no road and no distance: a rider on board has the boat's number, not a place.
- **The clock moves the boats, not the server's memory.** Where both boats are is a pure function of Unix time, written
  twice (`sim/src/ferry.rs`, `js/ride/ferryTimetable.js`) and tested with one file of cases. The server sends the seconds into
  the round. Nothing is saved, a restart changes nothing, and somebody who joins or wakes their phone sees the boats
  where they are.
- **The server decides who is on board.** Whoever stands at the pier's end at a departure is taken along and gets a number,
  the same for the queue, the seat and the bike's place in the rack. Clients turn it into a spot on deck.
- **It isn't riding.** From stopping on the pier until riding off, distance, time, averages and climbing rest. The app treats
  it as a pause that begins and ends by itself.
- Apps say that they know the ferry (`features`); others never get onto a pier, so nobody ends up at sea in an app that
  can't show it. The map file's `ferries` is a list of its own for the same reason.

## Consequences

- A change of the timetable has to be made on both sides at once; the shared cases fail otherwise.
- People on a moving deck needed a floor that moves: figures put their feet down in the floor's space, not the world's
  (`character-captured.js`). Anything else that carries people can use it.
- Boarding and landing are a jump from the pier to the deck and back. At both berths the pier is on another side of the
  boat than its gangway.
- Who loses the connection for longer than the grace period starts again on their last route, not on the other side.
- Since [0064](0064-routes-from-recipes.md) a route can have a ferry in it; for its riders the pier is the way on, for everybody else it is still only ever picked.
- A second line or a plane (#336) needs no new rules, but the app draws the first ferry of a map only.
