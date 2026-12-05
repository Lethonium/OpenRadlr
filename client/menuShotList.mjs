/**
 * The menu shot list: every menu page, sheet and dialog, and the steps that reach it. Pure, so it is tested in
 * node; `menuShots.mjs` is the Playwright half. The steps use the ids the menus have had since before the menu
 * rework, so one list shoots the menus before and after a change.
 *
 * A shot names where it starts (`start`):
 * - `menu`: the start menu, once its island is built.
 * - `ride`: a ride joined on the simulator, once its loading screens are gone.
 *
 * Then its `steps`, in order, each an object with one of these keys:
 * - `click: css` (with `nth` for the nth match, from 0): clicks it.
 * - `fill: css, text`: types `text` into it.
 * - `press: key`: presses a key ("Escape").
 * - `waitFor: css`: waits until it is visible.
 * - `scroll: css`: scrolls it and every scrolling box in or around it to their ends (the `-end` shots of long pages).
 * - `unhide: css`: drops its `hidden`, only for passing states no click holds still (loading screens, the
 *   still-riding prompt).
 *
 * `storage` holds localStorage entries (strings) written before the app loads, e.g. a second rider with a PIN.
 */

export const SHOT_STARTS = Object.freeze(["menu", "ride"]);
export const SHOT_SIZES = Object.freeze({ desktop: [1440, 900], tablet: [1180, 820], phone: [390, 844] });

const STEP_KEYS = ["click", "fill", "press", "waitFor", "scroll", "unhide"];

function parseStep(shot, raw, index) {
  const fail = () => new Error(`shot "${shot}" step ${index + 1} is not a known step`);
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) throw fail();
  const keys = Object.keys(raw).filter((key) => STEP_KEYS.includes(key));
  if (keys.length !== 1 || typeof raw[keys[0]] !== "string" || raw[keys[0]] === "") throw fail();
  const step = { [keys[0]]: raw[keys[0]] };
  if (keys[0] === "fill") {
    if (typeof raw.text !== "string") throw fail();
    step.text = raw.text;
  }
  if (raw.nth !== undefined) {
    if (keys[0] !== "click" || !Number.isInteger(raw.nth) || raw.nth < 0) throw fail();
    step.nth = raw.nth;
  }
  return step;
}

/**
 * A menu shot list from its JSON: an array of `{ name, start, storage?, steps? }`. Throws on anything a run
 * could not shoot as asked, naming the shot.
 * @param {string} json
 * @returns {{name: string, start: "menu"|"ride", storage?: Record<string, string>, steps: object[]}[]}
 */
export function parseMenuShotList(json) {
  const raw = JSON.parse(json);
  if (!Array.isArray(raw)) throw new Error("the menu shot list is an array of shots");
  const seen = new Set();
  return raw.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) throw new Error("each shot is an object");
    if (typeof entry.name !== "string" || entry.name.trim() === "") throw new Error("each shot needs a name");
    const { name } = entry;
    if (seen.has(name)) throw new Error(`shot "${name}" appears twice`);
    seen.add(name);
    if (!SHOT_STARTS.includes(entry.start)) throw new Error(`shot "${name}" has an unknown start: ${entry.start}`);
    const shot = { name, start: entry.start };
    if (entry.storage !== undefined) {
      const ok = entry.storage && typeof entry.storage === "object" && !Array.isArray(entry.storage)
        && Object.values(entry.storage).every((value) => typeof value === "string");
      if (!ok) throw new Error(`shot "${name}" has an invalid storage`);
      shot.storage = entry.storage;
    }
    if (entry.steps !== undefined && !Array.isArray(entry.steps)) throw new Error(`shot "${name}" needs steps as an array`);
    shot.steps = (entry.steps ?? []).map((step, index) => parseStep(name, step, index));
    return shot;
  });
}

/**
 * A shot's file name: `profile-look-phone.png`, `profile-look-desktop-de.png` in German.
 * @param {string} name
 * @param {keyof typeof SHOT_SIZES} size
 * @param {"en"|"de"} lang
 */
export function shotFile(name, size, lang) {
  return `${name}-${size}${lang === "en" ? "" : `-${lang}`}.png`;
}
