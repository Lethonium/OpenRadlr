# Splits and laps

OpenRadlr splits every ride the way a bike computer does. You see the last
split while riding, all splits on the finish screen, and the FIT and TCX files
carry one lap per split. Design: [the spec](superpowers/specs/2026-10-18-splits-laps-ride-history-design.md).

## Modes

The profile setting **Splits** is one of:

| Setting | Splits |
| --- | --- |
| Auto (default) | decided once at ride start from the route: a loop under 20 km → every lap, a route over 60 km → every 10 km, otherwise every 5 km. In the studio: every 5 km |
| Every lap | at each start/finish line crossing |
| Every 1 / 5 / 10 km | at that distance (miles with imperial units) |
| Off | none |

## Laps and free splits

A split closes at every crossing of the start/finish line. It is a **lap**
only when it was ridden from line to line on one route without leaving it.
Anything else is a **free split**: the first stretch when you join mid-loop,
a stretch where you turned off at a junction, or a stretch that switched
route. Free splits are shown and exported but never compared.

A stretch that left its route is cut after 10 km, so it does not run on
without a split. A lap on one route is never cut, however long (Col de la
Forge laps are 12.9 km).

## Details

- A split ends at the first sample at or past its boundary (one sample a
  second, so at most 1 s of error).
- Pauses (crash recovery) are not riding time and are left out of split
  times; standing still without pausing counts.
- A last stretch under 200 m joins the split before it on the finish screen.
- The finish screen shows a table when there are at least two splits. The
  fastest lap (or full distance split) is bold; each comparable row shows how
  it differs from the average.
- FIT: one `lap` message per split, session `laps` = number of splits. TCX:
  one `<Lap>` per split. GPX has no laps.

## Time in power zones

The finish screen and an opened ride under **Profile → Rides** show how long you
rode in each power zone, as bars with the zone's watts
(`client/public/js/view/zoneTimes.js`). The zones are shares of the FTP you rode
with: up to 55 %, 75 %, 90 %, 105 %, 120 % and above. Coasting counts as zone 1;
pauses and gaps in the recording count nowhere. Rides on phone paddles or with
power estimated from heart rate have no zones, and past rides only show them on
the device that recorded every second of the ride.

## Ride history

When the finish screen opens, a summary of the ride is saved in the browser
(IndexedDB `openradlr-history`): totals, whether the power was measured, the
profile's FTP and weight, the resolved split mode and the splits (record
version 2 adds the power curve, weighted power, Load and a flag for ramp-test
rides). Nothing leaves the browser. It is the base for measured FTP and
fitness (#48), see [ftp.md](ftp.md); there is no screen for the history yet.

## Ghost lap

Your best lap on each loop route is kept in the browser (laps as above, timed
by the ride clock, so pauses don't count). From the next crossing of the line a
see-through rider labelled *Best lap* rides it again, in the lanes you rode,
and the HUD shows the gap: `+` behind, `−` ahead. A faster lap replaces it at
once. The ghost is hidden while you are in a race or an event. Design:
[the spec](superpowers/specs/2026-11-10-ghost-lap-design.md).

## Climbs and sprints

Ride from the start marker to the end of a climb or sprint to see your time
in the ticker, even with splits off. With measured power, the ticker
compares your time with your personal best. On the simulator or phone
paddles, you see the time but it is never saved or synced.

The ride clock excludes pauses. Joining partway through,
changing routes or reconnecting during the effort leaves it incomplete.

Your fastest time for each segment stays on this device. If you save the
rider to an account, the fastest time across devices wins. **Profile →
Your data → Segment bests** counts the records and lets you clear them
locally. Another device can bring them back at the next sync.
