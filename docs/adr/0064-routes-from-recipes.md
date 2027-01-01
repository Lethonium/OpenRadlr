# 0064 — A new route is a list of roads, and a ferry can be part of it

Date: 2027-01-01 · Status: accepted · Builds on [0062](0062-a-ferry-is-a-road-one-cannot-ride.md) and [0063](0063-bots-belong-to-roads.md)

## Context

Each route of the Bay Islands had a line written by hand, in a file of its own with its loops and corners. That is right for the first
route on a road and too much for the tenth. We want many routes on the same roads (the Grand Tour, later The Climb more than
once), and a long one that has the ferry as its break after an hour of riding. Until now a route was one unbroken line.

## Decision

- **A recipe names the roads in riding order** (`client/public/js/bay/recipes.js`): `-` for the other way, `[ ]` for a ferry. `make bay-routes`
  makes the route's file and its line for the app, and stops with a message where two roads don't meet.
- **The line is cut out of the routes written by hand**, so two riders on one road are on the same line, whatever they ride. Where no
  route turns from one road onto the next, the tool makes a corner. Those routes stay the source, and recipes never cut from
  each other.
- **A ferry is a gap in the route:** `gaps` in the route's file names the point, the ferry and the way round by road. The sea adds no
  distance: the lap goes on behind it with the same metre. Nothing draws, measures or fills the line across a gap.
- **At the gap the ferry is the way on.** Who doesn't want it picks "By road" on the card and is led round to the same place.
  The server remembers where a rider is bound for (`Rider.bound`) and sends it as `road.bound`.
- **Only apps that know the ferry get such a route.** `/api/info` lists them in `crossing_routes`, which older apps don't read, and `join` needs the
  `ferry` feature. On board a vehicle or by an invitation nobody gets onto one without it either, and for such an app its riders are on
  another route of their road. They have no races, events or pace partners, as the ferry waits for nobody; a vehicle goes round by road.
- **No bots of its own.** Bots roam the roads (0063) and turn at the harbour; on the tour's roads they are company like everywhere.

## Consequences

- A route on roads that others ride is one line, a name and a description in four languages, and a picture for the menu (`docs/routes.md`).
- Changing a line by hand changes every route cut from it at the next `make bay-routes`; a test fails while the files are out of date.
- The ghost of one's last lap rests from 270 m before the ferry to 270 m behind it, because waiting isn't riding.
- The rider list measures along the lap, so somebody already across can be listed a few metres ahead of somebody who still waits. They don't draft each other.
- Recipes are for the Bay Islands. The main island makes its routes with `tools/valley-map.mjs`, which has worked from lists of roads all along.
