# 42. Account profile sync: newest change wins, progress adds up

Date: 2026-12-10 · Status: accepted · Builds on [ADR 0041](0041-account-ride-sync.md)

## Context

With ADR 0041 the rides follow a rider to every device of their account, but the profile, the
look, the goals and the progress don't: a new device still starts as "New rider" at 75 kg and
FTP 200, with no achievements or lemons. The snapshot each device uploads holds all of it. What
it lacks is a way to tell which device's value is the newer one, and a way to add up counters
without counting anything twice.

## Decision

- **Each device takes in the snapshots of the account's other riders before it sends its own**,
  in the same run that syncs the rides.
- **Fields: the newest change wins, field by field.** The synced fields are the profile's fields
  one by one (the FTP with its source, date, dismissed estimate and level as one), the look, the
  goals, the language and the coach voice. A change is dated when a run first sees it, by comparing
  with the value the last run left; the FTP is dated by when it was set. A value no run has seen
  yet is dated 0 if it is the default and 1 otherwise. So a fresh device takes the account's
  profile, and a device that was used before linking keeps its own choices until they change
  elsewhere. Dates are taken by the account service's clock (the `Date` of its answers), so a
  device whose own clock runs fast doesn't win every conflict. A value of the wrong type, or one
  the start menu would refuse, is left out.
- **The rider key, the view and the device's settings never sync**: each device keeps its own
  key, camera, layout, weather, quality and pairings.
- **Progress adds up.** Summits are a union; an achievement keeps its earliest date; the best lap
  of a route is the faster one. Lemons are a count per device: each publishes the lemons it picked
  itself, and its total is its own plus the others'. A rider whose snapshot couldn't be fetched
  keeps its last count. Café stamps are a union of their days per café, up to the five a card holds.
  Two copies of the same training plan (same plan, same start) keep the sessions finished in either;
  the newer copy still decides where its sessions were moved.
- Snapshots of older clients, without dates, only add their progress.

## Consequences

- A rider's name, weight, FTP, look, goals and progress are the same on every device after one
  run there (on start, after a ride, after signing in).
- A change is dated when the next run sees it, not when it was made: two devices changing the
  same field between runs keep the one whose run came later. Runs follow saved rides and starts,
  so the window is short.
- Deleting progress on one device doesn't delete it on the others: the union brings it back on
  the next run. Deleting progress for good needs the account's other riders gone or a later
  delete marker, like the rides got in ADR 0041.
- The snapshot gains a `sync` section (`fields` with values and dates, `lemonsOwn`); the server
  stays a store of opaque JSON.
