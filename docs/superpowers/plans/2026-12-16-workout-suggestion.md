# Today's cycling workout — implementation plan

Follow the [selection rules](../specs/2026-12-16-workout-suggestion-design.md)
with tests before each behaviour change.

1. Exercise the rule order, calendar boundaries, weekly steps and difficulty
   in `test/suggestWorkout.test.js`. Extend the ERG library with the two easy
   rides and longer endurance session.
2. Test swapping, rider changes, offline availability and starting the displayed
   workout in `test/suggestionCard.test.js`. Share translated workout labels
   between the card and the Training picker.
3. Wire the card to the existing history, ride validation and training control.
   Regenerate the preload list. Check the menu on desktop, tablet and phone,
   reload the cached client offline, and run `make check`.
