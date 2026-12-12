# Account profile sync: profile, look, goals and progress on every device

Phase 2 of the account concept, second part, after the [ride sync](2026-12-10-account-ride-sync-design.md).
Decision record: [ADR 0042](../../adr/0042-account-profile-sync.md).

## Intent

After the ride sync a new device lists every ride, but still starts as "New rider" at 75 kg and
FTP 200, with a random look, no goals, no achievements and no lemons. Riders expect their profile
to follow them like their rides.

## Goals

- On a device linked to an account, the profile (name, weight, units, FTP with its source,
  shifting, workout and split settings), the look, the season goals, the language and the coach
  voice are those of the account's newest change.
- Summits, achievements, lemons and best laps add up over the devices.
- The start menu, the profile, the Look page and the lemon count show what came in without a
  reload; the ride screen keeps its live state and takes it up after the ride.

## Non-goals

- The view, camera, layout, weather, time, season, route and ride mode: they belong to the screen.
- Deleting progress everywhere (it adds up, so a delete here comes back from the others).
- Showing what changed, or a choice between conflicting values.

## Design

`profile/snapshotSync.js`, pure over the rider storage and the best-lap store:

- `adoptSnapshots({storage, ghosts, remotes, now})` dates this device's fields, takes in the
  other riders' snapshots and resolves true when anything here changed.
- `syncSection(storage)` is what the snapshot publishes: `{version, fields: {id: {value, at}},
  lemonsOwn}`.

Rider keys: `openradlr.account.fields` (the fields with values and dates as the last run left
them) and `openradlr.account.lemonsFrom` (the lemons each other rider picked itself). Both stay
out of the snapshot's settings.

| Data | Rule |
| --- | --- |
| Profile fields, one by one; the FTP group (`ftp`, `ftpSource`, `ftpDate`, `ftpDismissed`, `levelW`) as one | newest date wins; a tie keeps this device's |
| Look, goals, language, coach voice (whole values) | same |
| A value no run has seen | dated 0 when unset or the default, 1 otherwise; the FTP by `ftpDate` |
| A change since the last run | dated when the run sees it, by the account service's clock |
| A value of the wrong type, or one the start menu refuses | left out |
| A field reset elsewhere (`null`) | removed here, so the default comes back |
| Summits | union |
| Achievements | union, the earliest date |
| Lemons | own (total less the others') + each other rider's `lemonsOwn`; a rider whose snapshot didn't come keeps its last count while it is on the account |
| Best laps | the faster per route |
| Snapshot without `sync` (older client) | only summits, achievements and best laps |

`Backup` gains `adopt(remotes, riders)` and `onSnapshots()`. A run lists the account's riders,
fetches each other rider's snapshot (`GET …/snapshot`, `null` on 404), adopts them, then sends its
own, then syncs the rides. If the riders can't be listed (other than signed out), the snapshot is
still sent and the rides wait. A failing adopt is noted like a refused ride and doesn't stop the
run; its four parts (fields, progress, lemons, best laps) each go on when another fails, and what
was written before a failure still counts as changed.

Dates come from `AccountClient.serverNow()`: this device's clock corrected by the `Date` of the
service's last answer, so a device whose clock runs fast doesn't win every conflict.

In `main.js`, `snapshotsAdopted` reloads `app.profile`, the goals, the coach voice, the lemon
total (the hunt's total is written on each pick, so it must include the others'), and a running
ride's summits and achievements (`AchievementWatch.reload`), which would otherwise be written
back or reported as new. Off the ride screen it then shows them: the language, the setup fields,
the FTP line, the rider switcher, the look (and an open Look page) and the open profile, which
keeps its page, opened ride and focus. During a ride that waits for `endRide`, before the start
menu's form can be saved again.

## Testing

- `snapshotSync.test.js`: fresh device, newest wins per field, dating, first-sync dates, FTP group,
  the rider key, whole values, removal, no-op, summits and achievements, lemons without double
  counting, best laps, older snapshots, broken state, profile reset, refused values, lemons of a
  rider whose snapshot didn't come, a part that fails.
- `backup.test.js`: snapshots are adopted before the own one is sent; quiet when nothing changed;
  a failing adopt doesn't stop the run, one failing part-way still reports the change; no rider
  list still sends the snapshot. `account.test.js`: `snapshot()`, `serverNow()`.
  `achievements.test.js`: `reload()`.
- By hand in two browsers on one account: the phone takes the tablet's name, FTP, weight, look,
  lemons, summits and achievements; a weight changed on the phone reaches the tablet; the rider
  keys stay different.
