# Build a workout during a ride (#207)

## Rider flow

Open **Menu → Training → New workout**. The first draft has a warm-up,
a steady effort and a cool-down. Add a block, select it to change it,
drag it or use the move buttons, duplicate it or remove it. Closing the
editor discards the draft. Saving selects the workout in the library so
**Start workout** uses the usual player. Built-in workouts stay unchanged.

## Targets and feedback

The editor keeps the library chart, total time and estimated load visible.
A block can have a cadence hint. An interval has a repeat count and separate
effort and recovery durations, power targets and cadence hints. Enter power
as a percentage of FTP or in watts. The editor converts watts using the
rider's current FTP and stores a fraction, so the workout scales with FTP.

A free block follows road resistance and releases ERG until the next
target. The chart gives free time a nominal height to show its duration.
The estimate adds the squared FTP fraction over time, including linear
ramps, with 100 points for an hour at FTP. Free time has no known power
and contributes zero. Measured load after the ride uses recorded power.

## Interchange

An imported file can be ridden immediately. Use **Edit workout** and
**Save** to keep it. Export writes the supported bike blocks, including
grouped intervals and cadence hints. Unsupported elements such as text
events are skipped by the importer. Deleting a saved workout asks for
confirmation and syncs the deletion with a linked account.
