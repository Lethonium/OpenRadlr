# Workout builder implementation plan (#207)

[Design](../specs/2026-12-16-workout-builder-design.md) · [Storage decision](../../adr/0044-workout-library.md)

1. Cover cadence, free riding, block editing, load and file round trips in
   the client tests. Check free riding in the Android ride engine too.
2. Use one expansion path for the editor and importer. Keep grouped blocks
   for editing while the player consumes validated segments.
3. Save workouts in rider storage and merge them during snapshot adoption.
   Test independent changes, damaged entries and deletions across devices.
4. Mount the editor from Training. Reuse the menu dialog, power chart,
   file saver and workout player. Translate controls into all four languages.
5. Run the checks and ride on the simulator. Verify keyboard and touch
   controls, desktop drag, import, export and deletion in Chromium at
   desktop, tablet and phone widths, including German.
