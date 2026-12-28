# 47. A free-ride buddy from the existing cast

Date: 2026-12-16

## Context

A returning rider can choose a familiar face (#96). The same character
might already be riding with someone else. The rider's history and
language live on the client.

## Decision

Keep the choice on the rider profile. Send a small pace hint at join
time. The server remembers only the owner of the bot and whether to take
it easy. Each rider sees a private marker on their buddy in the normal
state stream. The client writes the lines in the local ticker.

Reuse [the bot population and cast](0022-bots-as-characters-with-tactics.md).
Trade one available free bot for the buddy. Use the owner's effort,
position and speed to choose power. Keep lane choice, drafting, physics
and race rules unchanged. Release the bot when its rider stops riding
freely on the route.

## Consequences

Two riders can pick the same name. On a busy route there might be no
available bot. A rider who pushes hard can drop their buddy. Other riders
can still see and draft that bot. Older clients and servers can ignore the
new fields.
