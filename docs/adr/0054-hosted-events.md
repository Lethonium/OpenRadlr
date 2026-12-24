# 54. Riders host events, reached by a link

Date: 2026-12-23 · Status: proposed

## Context

Events came from a timetable only the operator can change ([ADR 0013](0013-scheduled-events.md)).
Friends who want to ride together at eight had no way to plan it (#215). A public list of events
riders name themselves needs moderation, and accounts ([ADR 0032](0032-accounts-with-signed-rider-keys.md)) are optional.

## Decision

A hosted event is an ordinary event that starts once and is unlisted. The simulation runs it with the
code that runs the timetable; it shows it only to its entrants and never announces it on the route.

An 8-character code is the invitation: whoever has it can see and enter the event. There is no
password on top. The host gets a random key that calls the event off; the server keeps its hash.
Neither needs an account.

Hosting, looking up and calling off are HTTP calls, because they happen in the start menu, before
there is a game connection. The server keeps the events in one small JSON file next to the community
distance. Signing up is a note on the rider's device: the server learns who takes part in the lobby.

One event holds a route at a time, hosted or not, so the lobby, the line-up and the results keep
working as they are. A busy route is refused with the next free start.

Strangers can't see a hosted event, so it must not get in their way more than it has to. A group ride
doesn't reserve the route for races as the timetable's do. A race does, because a route has one race at
a time, but it waits for a race others still ride instead of stopping it, and they are told that a
private race has the route.

## Consequences

Anyone can plan a ride in a minute. A code can be passed on, and losing the device loses the key: the
event then runs, or ends by itself with nobody there.

Hosts can't see how many signed up, and there is no reminder outside the app. Push notifications
(#261) and a public list would need the server to know the riders.

A hosted race can start late, or not at all if the race before it outlasts its time limit. A race nobody
pedals in any more doesn't hold it up.

The timetable fills very long routes, and a server's only route, around the clock. Those are not offered.

Names and titles go through the same filter as chat. Per-address limits keep one host from taking
every route.
