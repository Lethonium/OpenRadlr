/**
 * Whether the climb feel for real gears applies. With virtual shifting the
 * climb feel for virtual gears takes its place, with a value of its own (#317).
 * @param {{ shiftingOffered: boolean, shiftingChecked: boolean }} input
 */
export function climbFeelVisible({ shiftingOffered, shiftingChecked }) {
  return !(shiftingOffered && shiftingChecked);
}
