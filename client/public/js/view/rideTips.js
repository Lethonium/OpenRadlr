/**
 * A few tips on the first ride, one at a time on the HUD: how to steer, change the view and
 * open the menu. A tip goes when the rider does what it says, taps Next or has had time to
 * read it, so a rider who can't reach the screen has nothing to close. Elements and timers
 * are injected.
 */

import { t } from "../i18n/i18n.js";

export const TIP_MS = 20_000;

/**
 * @param {{
 *   els: {root: any, count: any, text: any, next: any, close: any},
 *   tips: {text: string, actions: string[]}[],
 *   setTimeout?: Function, clearTimeout?: Function,
 * }} options `actions`: the ride's actions (input/keyboard.js names) that show the rider knows it
 */
export function createRideTips({ els, tips, setTimeout = globalThis.setTimeout, clearTimeout = globalThis.clearTimeout }) {
  let at = -1;
  let timer = null;
  const known = new Set();

  function show(index) {
    clearTimeout(timer);
    at = index;
    while (at < tips.length && tips[at].actions.some((action) => known.has(action))) at += 1;
    els.root.hidden = at >= tips.length;
    if (at >= tips.length) return;
    els.count.textContent = t("guide.tip", { n: at + 1, total: tips.length });
    els.text.textContent = tips[at].text;
    els.next.textContent = t(at === tips.length - 1 ? "guide.gotIt" : "guide.next");
    timer = setTimeout(() => show(at + 1), TIP_MS);
  }

  const stop = () => show(tips.length);
  els.next.addEventListener("click", () => show(at + 1));
  els.close.addEventListener("click", stop);

  return {
    start: () => show(0),
    /** The rider did `action`: its tip isn't needed (any more). */
    did(action) {
      known.add(action);
      if (at >= 0 && tips[at]?.actions.includes(action)) show(at + 1);
    },
    stop,
  };
}
