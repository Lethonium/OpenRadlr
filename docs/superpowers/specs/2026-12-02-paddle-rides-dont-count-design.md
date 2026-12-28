# Phone paddle rides don't count for achievements or the advent calendar

## Why
Phone paddles let anyone "ride" by tapping a phone. The owner doesn't want the advent calendar (and the sleigh bike it
unlocks) or the regular achievements to be earnable that way: they are for rides on a real trainer. Achievements made
for paddle riders (the secret "Thumb Warrior") are fine.

## Goals
- A ride saved with `device: "paddle"` opens no advent door and counts for no achievement, except Thumb Warrior.
- The paddle hint on the start screen says so.

## Non-goals
- The simulator: it is off in production and only used for testing, so it counts like a trainer.
- Golden lemons and summits: kept as they are (the lemon hunt stays on paddle rides, totals unchanged). Not worth the
  extra complexity.
- Taking back achievements already earned with paddles: earned ones stay latched.
- Older ride records without a `device` field keep counting.

## Approaches
- **A. Filter by the `device` each ride record already carries (chosen).** One filter in `achievementFacts`
  (`profile/achievements.js`) and one in `advent.js`'s ride check; the start menu's doors, the advent run achievements
  and the sleigh bike follow. Thumb Warrior keeps looking at all rides.
- B. Stamp each record "counts / doesn't count" at save time. More general, but duplicates `device` and still needs a
  default for older records. Rejected as more complex.

## Design
- `advent.js`: a ride with `device === "paddle"` is not a valid door ride.
- `achievements.js`: `achievementFacts` builds `rides` without paddle rides; Thumb Warrior checks the unfiltered rides.
  The live check during a ride uses the same facts, so a paddle ride never shows a live achievement either.
- `i18n/en.js` + `de.js`: the paddle note (`start.rideWithYourThumbs`) adds that paddle rides don't open advent doors
  or earn achievements.
- Tests first in `client/test/` for both filters and for Thumb Warrior still working.
