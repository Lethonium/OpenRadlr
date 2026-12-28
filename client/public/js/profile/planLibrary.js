// Fixed training plans (#206). Each week maps Monday (1) through Sunday (7)
// to the stable names in PRESET_WORKOUTS. Only the display names are localised.
const endurance = "Endurance 45";
const sweet = "Sweet Spot 3×8"; // i18n-ok
const vo2 = "VO2max 5×3";
const seiler = "Seiler 4×8";
const over = "Over-unders 3×9"; // i18n-ok

/** The easier week before an event: two short, light rides. */
export const EASY_WEEK = { 2: endurance, 4: "Recovery 20" };

export const PLANS = [
  {
    id: "return", nameKey: "plans.return",
    weeks: [
      { 2: endurance, 6: endurance },
      { 2: endurance, 6: sweet },
      { 2: endurance, 4: sweet, 6: endurance },
      { 2: endurance, 6: endurance },
    ],
  },
  {
    id: "ftp", nameKey: "plans.ftp",
    weeks: [
      { 2: sweet, 4: endurance, 6: sweet },
      { 2: sweet, 4: endurance, 6: over },
      { 2: vo2, 4: endurance, 6: over },
      { 2: endurance, 6: endurance },
      { 2: seiler, 4: endurance, 6: sweet },
      { 2: vo2, 4: endurance, 6: seiler },
    ],
  },
  {
    id: "climbing", nameKey: "plans.climbing",
    weeks: [
      { 2: endurance, 4: sweet, 7: endurance },
      { 2: sweet, 4: endurance, 7: over },
      { 2: over, 4: endurance, 7: seiler },
      { 2: endurance, 7: endurance },
      { 2: over, 4: endurance, 7: vo2 },
      { 2: seiler, 4: endurance, 7: over },
    ],
  },
];
