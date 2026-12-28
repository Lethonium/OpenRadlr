/**
 * Where a rider's hair begins, as the height above the eyes (body heights) by direction from the middle of the skull
 * (0 in front, π at the back): forehead, temple, sideburn, round the ear, and down to a nape that narrows. The painted
 * hair and the hair standing off the head share it.
 */
export const HAIRLINE = Object.freeze([
  [0, 0.036], [0.3, 0.0355], [0.6, 0.032], [0.85, 0.0265], [1.06, 0.018], [1.17, 0.002], [1.24, -0.011], [1.35, -0.0115], [1.42, 0.003], [1.5, 0.0085],
  [1.66, 0.009], [1.82, 0.0065], [1.93, -0.002], [2.05, -0.013], [2.25, -0.0265], [2.55, -0.0365], [2.85, -0.0415], [Math.PI, -0.0425],
]);

/** The hairline at any direction. */
export function hairlineAt(angle) {
  const a = Math.abs(angle);
  const next = Math.max(1, HAIRLINE.findIndex(([at]) => at >= a));
  const [[from, low], [to, high]] = [HAIRLINE[next - 1], HAIRLINE[next]];
  return low + ((high - low) * (a - from)) / (to - from);
}

/** The skull's middle lies this far behind the eyes. */
export const SKULL_BEHIND_EYES = 0.04;
