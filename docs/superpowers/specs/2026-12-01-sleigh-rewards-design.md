# Sleigh rewards: a sleigh bike for all 24 doors, a sleigh trailer as a secret

## Why

Finishing the advent calendar (all 24 doors, see `2026-12-01-advent-calendar-design.md`)
earns only a pin, "Advent Rider". The owner wants a reward you can see on your rider. They
liked both sketches, so there are two rewards. The second is a surprise for riders who show
off the first one in their Santa hat. A trailer is also the first of its kind, and a child
trailer can follow later in the same place.

## What riders get

- **Sleigh bike:** a fourth bike in the Look page's Bike group, next to Road, City and
  Gravel, unlocked by "Advent Rider" (all 24 doors). It's a road bike standing in a pair of gold
  sleigh runners. They are railed like a real sleigh's on short posts, curl up in a big
  spiral in front of the front wheel and turn up behind the rear wheel, with stays to the
  dropouts, bottom bracket and head tube. It also has a row of gold bells on the bar, and Santa's sack on a rear
  rack. The sack (the owner's main point) is a **stuffed cloth sack, not symmetrical**: it
  leans and sags to one side, present corners push out the cloth, the neck flops over to
  one side with a gold drawstring whose two ends hang down, and presents (and a striped
  candy cane) spill out of the open top at odd angles. It lies tipped back on the rack, clear of the rider.
  Frame and trim colours still come from the look's Frame and Frame trim slots.
- **Sleigh trailer:** a new **Trailer** slot in the Bike group (`none`, `sleigh`), unlocked
  by a new **secret** achievement, earned by one kept ride on the sleigh bike wearing the
  Santa hat (St Nicholas' door). It goes behind any bike. It's a small red sleigh (about 0.8 m)
  on a towbar from the left rear dropout, with gold runners curled up at the front, sides
  swept up at the back, and a **big heap of wrapped presents** about 1 m high, in many colours
  with ribbons and bows. In bends it swings on its hitch behind the bike instead of staying rigid.
- The calendar's rewards list names the sleigh bike for "All 24 doors" along with the pin.
  The secret achievement is not listed there, since it's a surprise. It shows as a locked "?" pin until earned, like the other secrets.

## Decisions (owner's)

- Both models; the sleigh bike for all 24 doors, the trailer for riding the sleigh bike
  with the Santa hat (owner's idea). The full sled (runners, no wheels) is out for now.
- The sack: lopsided and stuffed, the pop-culture Santa sack, not a symmetric bag. The
  trailer: a much bigger heap of presents than the first sketch.
- Built in PR #165, together with the calendar button label fix.

## Decisions (mine, approved with the approach)

- **Purely cosmetic.** The trailer changes no physics, drafting or spacing, and neither the
  server nor the protocol hears of it. The look code is passed on unread. Riders may sit 2 m
  apart, centre to centre, so in the tightest packs the rider behind can clip into the
  sleigh. That's accepted.
- **Look code stays compatible.** `sleigh` is appended to the bike slot's options and
  `trailer` is appended as the last slot, so existing codes decode unchanged. Older clients
  leave out the unknown index or the extra character: they draw a road bike and no trailer.
- **The kept ride remembers its look.** `rideRecord` gets `look` (the look code the ride was
  joined with). The secret achievement decodes it: `bike === "sleigh"` and
  `helmetStyle === "santa"`. It's decided by the kept ride only (`finalOnly`), like the
  advent achievements. Older records have no look and earn nothing.
- **Any day counts.** The secret needs no particular date, only the sleigh bike and the
  Santa hat on one kept ride (owner: "riding the sled bike with the Nicholas hat"). In
  practice that's from 24 December, since that's when the bike can first be earned.
- **Which look a record stores:** the code the ride joined with (`myLookCode()`, the active
  rider's kept look, or null when they never chose one). A rolled look can't hold the
  sleigh bike, so null loses nothing. Workout records store it too, but only rides are checked.
- **Classic style (Old School)** keeps drawing its classic bike, with no trailer. The secret is
  decided by the look's choices (bike and headgear), whatever the style.
- **Locked pieces** show as other unlocks do: locked chips with their hint. The trailer's
  hint is "a secret achievement" (`look.unlockSecret`), so the secret isn't spoiled. `none`
  is the trailer slot's first, free option.
- **The trailer is part of the cyclist** (`createCyclist` builds it when the look has one,
  with a method to set its swing). The rider layer drives the swing per frame, so the
  workbench and the 2D bake get the trailer for free (straight).
- Tests cover old clients: decoding a code with the new bike index or the extra trailer
  character, using the slots an older client knows, falls back as described.
- Random riders (the crowd, `look.js`'s `BIKE_TYPES_FOR_LOOKS`) never get the sleigh bike
  or a trailer.

## Approaches considered

1. **(Chosen) Bike type + look slot + secret achievement.** The sleigh bike is a
   `BIKE_TYPES` entry with a few flags (`runners`, `bells`, `sack`, `rack`). The trailer is
   built by its own module and hung on the bike. Both follow how look pieces and
   achievements already work.
2. A shared-vehicle kind, like the tandem or beer bike: that's for several riders on one
   vehicle, it goes through the server, and the trailer would affect riding. Too much for a
   cosmetic.
3. Telling the server the trailer's length so pack spacing makes room for it: a protocol
   change, and a cosmetic would change how you ride. Not wanted.

## Where it is drawn

- **3D, full cyclists** (own rider and the nearest ones): the bike with its runners, bells
  and sack, and the trailer. The trailer swings: its heading follows the bike's with a
  lag over distance, as a towed trailer does, so it trails inside a bend and straightens after.
- **Far riders** (cheap blobs and impostors) stay as they are, with no trailer.
- **2D views:** the sprites are baked from the same 3D cyclist, so the sleigh bike and the
  trailer show there too (the trailer straight). The sprite's bounds must take the longer
  rider.
- **Workbench:** the cyclist asset offers `sleigh` as a bike type and a `trailer` option,
  so both can be checked there. That's where the look is judged.

## Non-goals

- A child trailer or other trailers (later; this only adds the slot).
- The full sled. Animated bells, presents that fall off, snow spray from the runners.
- Pack spacing or clipping fixes for the trailer.

## Left to the builder

- The exact geometry and colours, tuned on the workbench, starting from the spike
  (`spike/sleigh-bikes`, local only). Faceting goes: smooth normals and enough segments
  for the cloth. Triangle and draw-call budgets as for the other bikes: part buckets merged
  per material, as `createBike` already does.
- The secret achievement's id, name, hint and badge (a sleigh pin). Name and texts in
  `en.js` and `de.js`.
- How the swing is driven per frame (from the rider's yaw over distance travelled) and
  where it hooks into the rider layer.
