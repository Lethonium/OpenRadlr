/** What a walker is doing right now, and what the walking screen says about it. Pure. */

/** @returns {"foot" | "swim" | "kayak" | "sail" | "bike"} */
export function situationOf(person) {
  if (person.boat) return person.boat.sits === "helm" ? "sail" : "kayak";
  if (person.bike) return "bike";
  return person.swim ? "swim" : "foot";
}

/** Also the way back to the start menu, so it is always told. */
const MENU = Object.freeze(["M", "menu"]);

/** The keys that matter in each situation: [keys (longer names are ids: `walk.key.*`), what they do (`walk.keys.*`)]. */
export const KEY_HINTS = Object.freeze({
  foot: [["W A S D", "walk"], ["shift", "run"], ["space", "jump"], ["1 2 3", "emotes"], ["V", "view"], ["N", "map"], MENU],
  swim: [["W A S D", "swim"], ["shift", "fast"], ["C", "dive"], ["space", "rise"], MENU],
  kayak: [["W S", "paddle"], ["A D", "steer"], ["shift", "fast"], ["E", "leave"], MENU],
  sail: [["W S", "sail"], ["A D", "steer"], ["E", "leave"], MENU],
  bike: [["W S", "pedal"], ["A D", "steer"], ["space", "bell"], ["E", "getOff"], MENU],
});

/** How long the keys stay on screen after the situation changed, and how often each set is shown at all. */
export const HINT_S = 14;
const HINT_TIMES = 3;

/** Decides when a walker still needs to see the keys. */
export class HintTimer {
  #seen = new Map();
  #situation = null;
  #left = 0;

  /** @returns {string | null} the situation whose keys to show */
  step(situation, dt) {
    if (situation !== this.#situation) {
      this.#situation = situation;
      const times = this.#seen.get(situation) ?? 0;
      this.#seen.set(situation, times + 1);
      this.#left = times < HINT_TIMES ? HINT_S : 0;
    }
    this.#left = Math.max(0, this.#left - dt);
    return this.#left > 0 ? situation : null;
  }
}

/** Which touch buttons make sense: jump (or rise, or the bell), dive, the lamp, the gestures. */
export function touchButtons(person, { dark = false } = {}) {
  const situation = situationOf(person);
  const free = !person.trans && !person.sitting;
  return {
    jump: free && !person.boat ? { foot: "jump", swim: "rise", bike: "bell" }[situation] : null,
    dive: free && situation === "swim",
    lamp: dark || Boolean(person.lampOn) || Boolean(person.under),
    emotes: situation === "foot" && !person.trans,
  };
}

/** The sail as the walking screen shows it, or null when not sailing. `wind`: where it comes from, clockwise from the bow (radians). */
export function sailOf(person) {
  const boat = person.boat;
  if (!boat || boat.sits !== "helm" || person.trans) return null;
  return { hoisted: Math.round(boat.sail * 100), course: boat.course, wind: -boat.twa };
}
