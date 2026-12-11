/**
 * Builds what is due within a frame's time budget (live Cinematic's grown houses, grownBuildings.js): nearest first,
 * at least one a frame so the queue always drains, the rest left for the next frames. A recording gives no budget
 * (Infinity) and builds everything due at once.
 * @template {{distance: number}} T
 * @param {T[]} due
 * @param {number} budgetMs
 * @param {() => number} now
 * @param {(entry: T) => void} build
 * @returns {number} how many were built
 */
export function takeWithin(due, budgetMs, now, build) {
  const order = [...due].sort((a, b) => a.distance - b.distance);
  const start = now();
  let built = 0;
  for (const entry of order) {
    if (built > 0 && now() - start >= budgetMs) break;
    build(entry);
    built += 1;
  }
  return built;
}
