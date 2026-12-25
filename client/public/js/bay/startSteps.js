/** The steps of a start on the loading screen: the bay is always built first, then the land around a start elsewhere. */
const LAND = 0.4;

/**
 * @param {(id: string, share: number) => void} [onStep] what the screen shows: the step's id and how full the bar is
 * @param {boolean} outside whether the start is out of the bay
 * @returns {{build: (id: string, share: number) => void, land: (share: number) => void}} share: 0 ... 1 of that part
 */
export function startSteps(onStep = () => {}, outside) {
  const land = outside ? LAND : 0;
  return { build: (id, share) => onStep(id, share * (1 - land)), land: (share) => onStep("land", 1 - land + land * share) };
}
