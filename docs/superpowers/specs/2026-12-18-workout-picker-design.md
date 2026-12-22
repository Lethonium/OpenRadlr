# Workout picker: list, detail and a Start you can see

Status: approved approach, short design · 2026-12-18

## Why

A rider wrote in (Dec 2026): "I can only get the FTP test. Is there a trick to loading
workouts?" The eight structured workouts are there, but on the in-ride menu's Training
page:

- the FTP test is the only labelled block; the workouts below it have no heading;
- tapping a workout card only selects it: the chart and description that change sit
  *above* the cards, out of view, and nothing starts;
- **Start workout** sits below all eight cards, off-screen on a laptop and two scrolls
  down on a tablet.

Riders coming from Zwift, TrainerRoad or SYSTM expect a list, a detail with a big power
chart and one clear Start. Our start menu already works that way (cards, a stage, one
"Ride Rolling Hills" button in the footer).

## Goals

- A rider who opens Training sees the workouts as a list, sees what the selected one is,
  and starts it with a button that is always on screen.
- The picker is one reusable module, so step 2 (pick a workout on the start menu and
  join with it pre-selected) mounts the same thing.

## Non-goals (this step)

- Picking a workout before joining (step 2, its own PR).
- A separate "Workouts" nav entry; new workouts; changes to ERG, the trainer or the
  workout player; the bodyweight "Workout" tab on the start menu.

## Anti-goals

- A second orange button on the page (the menu has exactly one primary).
- A tap on a row that starts a 50-minute workout by accident.

## Approaches

1. **Reusable picker module** (chosen): a view module renders list + detail; pure
   helpers decide rows, detail and the start label, tested in node. Mounted on the
   Training page now, on the start menu in step 2.
2. Rework the Training page in place in `index.html`/`main.js`: quickest, but step 2
   would extract or copy it again.
3. Option 1 plus its own "Workouts" nav page: most discoverable, one more nav item and
   ERG on another page. Not now.

## Design

```
Training                                 [ Road (sim) | ERG ]
┌──────────────────────┐ ┌───────────────────────────────────┐
│   Endurance 45  45'  │ │ Sweet Spot 3×8                    │
│ ● Sweet Spot 3×8 51' │ │ 51 min · peaks at 94 % FTP        │
│   VO2max 5×3    45'  │ │ ▁▂▇▇▂▇▇▂▇▇▁  (big power chart)    │
│   …                  │ │ Three 8-minute blocks just below  │
│   FTP ramp test      │ │ threshold.                        │
│   + Import .zwo      │ │                                   │
└──────────────────────┘ └───────────────────────────────────┘
[Photo] [Finish ride]                [ Start Sweet Spot 3×8 ]
```

- **Top of the page:** the Road (sim) / ERG segment and the ERG manual target, as today.
- **List (left):** one compact row per workout: name and minutes; the selected row is
  accent. The FTP test is a row of the list ("FTP ramp test"), not a block above it.
  The last row is "+ Import .zwo": it opens the file picker; an imported workout is
  appended as a row and selected. Tapping a row selects it; it never starts anything.
- **Detail (right):** name, duration and peak target ("51 min · peaks at 94 % FTP"; a block count reads badly for 80-block interval sets), the power chart (the existing
  `drawWorkoutPreview`, larger), the description. For the FTP test row the detail shows
  the test's current step (warm-up, setup, countdown, ramp, result) with its own
  buttons, as the FTP block does today.
- **Footer primary:** while the Training page is open and a workout is selected and
  nothing runs, the ride menu's one orange button reads "Start <name>" (FTP test:
  "Start FTP test", which begins its warm-up). Pressing it starts the workout and
  closes the menu. On every other page, or while a workout or test runs, it is
  "Ride on" as today.
- **While a workout runs:** the list is hidden; the detail shows the running workout
  with Skip block, Stop workout and the intensity stepper (today's running controls).
  Stopping brings the list back.
- **Phone (< 640 px container):** the list fills the page; tapping a row opens the
  detail as a bottom sheet (`m-` kit), the footer button starts it.
- Studio: unchanged (the Training panel stays route-only).
- Text: new keys in all four dictionaries (en, de, fr, es).

## Left to the builder

- Module name and API (e.g. `view/workoutPicker.js` with pure `pickerRows`,
  `pickerDetail`, `startLabel` and a `mountWorkoutPicker({ root, workouts, onSelect })`).
- Whether rows get a small chart thumbnail (only if it fits the phone row).
- Exact kit controls, per `.claude/skills/openradlr-menu-ui/SKILL.md`; screenshots at
  desktop, tablet and phone widths, and with `de`, before the PR.
