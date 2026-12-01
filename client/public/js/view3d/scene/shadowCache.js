/**
 * The sun's shadow map drawn now and then instead of every frame (`settings.shadowCache`, a trial for the tablet): what
 * casts into it stands still, so the map only needs drawing again once the box round the rider has moved a step or
 * the sun has turned. Between, the sun and its box hold still, so the map still fits what it was drawn for. What
 * moves (riders, animals, the crowd) casts no shadow into it (it would stay behind them) and gets contact blobs.
 */

/**
 * Whether the cached map must be drawn again for a box centred on `focus`, `half` metres each way, lit along
 * `direction` (unit, towards the sun).
 * @param {{focus: number[], direction: number[], half: number} | null} placed where it was last drawn (null: never)
 * @param {number[]} focus
 * @param {number[]} direction
 * @param {number} half
 * @param {{step: number, turn: number}} cache metres on the ground, and radians the sun may turn, before a redraw
 */
export function shadowRefreshDue(placed, focus, direction, half, cache) {
  if (!placed || placed.half !== half) return true;
  if (Math.hypot(focus[0] - placed.focus[0], focus[2] - placed.focus[2]) >= cache.step) return true;
  const dot = direction[0] * placed.direction[0] + direction[1] * placed.direction[1] + direction[2] * placed.direction[2];
  return Math.acos(Math.min(1, dot)) > cache.turn;
}
