/**
 * The welcome on a new rider's first visit: who rides, then how. Every step can be skipped,
 * which leaves its settings as they are; Esc, back or the close button end the whole thing.
 * It only fills in what the start menu shows anyway. The DOM elements, the panel stack and
 * the settings are injected.
 */

import { t } from "../i18n/i18n.js";

const STEPS = 2;

/**
 * @param {{
 *   els: {root: any, step: any, close: any, skip: any, next: any, pages: any[], name: any, weight: any, error: any, modes: any, modeHint: any},
 *   stack: {push: (panel: {close: () => void}) => () => void},
 *   rider: {read: () => {name: string, weight: number}, save: (typed: {name: string, weight: number}) => string[]},
 *   modes: {list: () => {id: string, label: string, hint: string, note?: string, icon?: any}[], chosen: () => string, choose: (id: string) => void},
 *   onOpen?: () => void, onClose?: () => void, doc?: Document,
 * }} options `rider.save` returns what is wrong with the values, or saves them
 */
export function createWelcomeGuide({ els, stack, rider, modes, onOpen = () => {}, onClose = () => {}, doc = globalThis.document }) {
  let step = 0;
  let remove = null;
  let picked = null;

  function close() {
    if (!remove) return;
    remove();
    remove = null;
    els.root.hidden = true;
    onClose();
  }

  function show(next) {
    step = next;
    if (step >= STEPS) return close();
    els.pages.forEach((page, i) => (page.hidden = i !== step));
    els.step.textContent = t("guide.step", { n: step + 1, total: STEPS });
    els.next.textContent = t(step === STEPS - 1 ? "guide.done" : "guide.next");
    els.error.hidden = true;
    if (step === 0) {
      const { name, weight } = rider.read();
      els.name.value = name;
      els.weight.value = weight;
      els.name.focus();
    } else {
      picked = modes.chosen();
      renderModes();
      els.modes.children[0]?.focus();
    }
  }

  function renderModes() {
    const list = modes.list();
    els.modes.replaceChildren(
      ...list.map(({ id, label, hint, icon }) => {
        const card = doc.createElement("button");
        card.type = "button";
        card.className = "m-card";
        card.setAttribute("aria-pressed", String(id === picked));
        const art = doc.createElement("span");
        art.className = "m-art";
        if (icon) art.append(icon);
        const title = doc.createElement("span");
        title.className = "m-card-label";
        title.textContent = label;
        const small = doc.createElement("small");
        small.textContent = hint;
        card.append(art, title, small);
        card.addEventListener("click", () => {
          picked = id;
          [...els.modes.children].forEach((other) => other.setAttribute("aria-pressed", String(other === card)));
          renderNote(list);
        });
        return card;
      }),
    );
    renderNote(list);
  }

  function renderNote(list) {
    const note = list.find((mode) => mode.id === picked)?.note ?? "";
    els.modeHint.textContent = note;
    els.modeHint.hidden = !note;
  }

  function keep() {
    if (step === 1) {
      modes.choose(picked);
      return true;
    }
    const errors = rider.save({ name: els.name.value, weight: Number(els.weight.value) });
    els.error.textContent = errors.join(" ");
    els.error.hidden = errors.length === 0;
    return errors.length === 0;
  }

  els.close.addEventListener("click", close);
  els.skip.addEventListener("click", () => show(step + 1));
  // A form: Enter in a field goes on, too.
  els.root.addEventListener("submit", (event) => {
    event.preventDefault();
    if (keep()) show(step + 1);
  });

  return {
    open() {
      if (remove) return;
      remove = stack.push({ close });
      els.root.hidden = false;
      onOpen();
      show(0);
    },
    get isOpen() {
      return remove !== null;
    },
  };
}
