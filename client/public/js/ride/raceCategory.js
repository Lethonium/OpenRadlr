/** Race categories by riding level, as the server sorts them (sim/src/category.rs). */

const LETTERS = ["A", "B", "C", "D"];

/** The category of a riding level in watts. */
export function categoryOf(levelW, weightKg) {
  const wkg = levelW / weightKg;
  if (wkg > 4) return "A";
  if (wkg >= 3.2) return "B";
  return wkg >= 2.5 ? "C" : "D";
}

/** The categories a rider may enter: their own, then the stronger ones. */
export const categoriesFrom = (category) => LETTERS.slice(0, LETTERS.indexOf(category) + 1).reverse();

/** The name tag's text: the letter first while the rider races in a wave. */
export const nameWithCategory = (rider) => (rider.category ? `${rider.category} · ${rider.name}` : rider.name);

/**
 * The race as a rider in a wave sees it: the clock from the wave's own start, and only its finishers.
 * @param {object | undefined} race the server's race state
 * @param {{waves?: {category: string, starts_in_s: number}[], starts_in_s: number} | null | undefined} event
 * @param {{category?: string}} me my rider
 */
export function raceOfMyWave(race, event, me) {
  const wave = me?.category && event?.waves?.find((candidate) => candidate.category === me.category);
  if (!wave || !race) return race;
  const laterS = wave.starts_in_s - event.starts_in_s;
  return {
    ...race,
    ...(race.elapsed_s !== undefined && { elapsed_s: Math.max(0, race.elapsed_s - laterS) }),
    ...(race.results && { results: race.results.filter((result) => result.category === me.category) }),
  };
}
