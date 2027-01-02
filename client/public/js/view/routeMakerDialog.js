/**
 * The card that makes a route from a distance and an amount of climbing (#264), over the start menu. Every
 * change draws the road again; "Another road" takes a new seed. The DOM elements, the panel stack (Esc),
 * the seeds and the drawing are injected; `save` stores the road that was shown.
 */
import { t } from "../i18n/i18n.js";
import { makeRoute, maxClimb } from "../route/routeMaker.js";
import { formatDistanceWithUnit, formatElevation, formatGrade } from "../util/format.js";

const NAME_LENGTH = 48;

/**
 * @param {{
 *   els: Record<"root" | "form" | "length" | "lengthValue" | "climb" | "climbValue" | "name" | "steepest" | "other" | "cancel", any>,
 *   stack: {push: (panel: {close: () => void}) => () => void}, newSeed: () => number,
 *   draw: (route: object) => void, save: (options: {name: string, lengthKm: number, climbM: number, seed: number}) => void,
 * }} options
 */
export function createRouteMakerDialog({ els, stack, newSeed, draw, save }) {
  let seed;
  let current = null;

  const wish = () => {
    const lengthKm = Number(els.length.value);
    const climbM = Math.min(Number(els.climb.value), maxClimb(lengthKm));
    const plain = `${formatDistanceWithUnit(lengthKm * 1000, 0)} · ${formatElevation(climbM)}`;
    return { lengthKm, climbM, seed, plain, name: els.name.value.trim().slice(0, NAME_LENGTH) || plain };
  };

  function show() {
    const { plain, ...options } = wish();
    els.climb.max = String(maxClimb(options.lengthKm));
    els.climb.value = String(options.climbM);
    els.lengthValue.textContent = formatDistanceWithUnit(options.lengthKm * 1000, 0);
    els.climbValue.textContent = formatElevation(options.climbM);
    els.name.placeholder = plain;
    const { route, report } = makeRoute({ id: "preview", ...options });
    els.steepest.textContent = t("routeMaker.steepest", { grade: formatGrade(Math.abs(report.steepest.grade) * 100) });
    draw(route);
  }

  function close() {
    if (!current) return;
    current.remove();
    const { opener } = current;
    current = null;
    els.root.hidden = true;
    opener?.focus();
  }

  els.length.addEventListener("input", show);
  els.climb.addEventListener("input", show);
  els.other.addEventListener("click", () => {
    seed = newSeed();
    show();
  });
  els.cancel.addEventListener("click", close);
  els.form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (!current) return;
    const { name, lengthKm, climbM } = wish();
    close();
    save({ name, lengthKm, climbM, seed });
  });

  return {
    /** @param {any} [opener] gets the focus back */
    open(opener) {
      close();
      current = { opener, remove: stack.push({ close }) };
      seed = newSeed();
      els.name.value = "";
      els.root.hidden = false;
      show();
      els.length.focus();
    },
  };
}
