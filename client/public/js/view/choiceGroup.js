/**
 * One control for every "pick one" in the menus, by the kind of choice (the menu-ui skill's table):
 * - `seg`: 2-5 short options in one row (`.m-seg`),
 * - `cards`: options you can picture, or many of them (`.m-cards`, a picture in `.m-art` when `art` is given:
 *   an image path, or SVG markup),
 * - `swatches`: colours (`.m-swatches`).
 * Each option is a button with `aria-pressed`; a pick moves the pressed state and calls `onPick(id)`. A locked
 * option stays visible with a lock and what unlocks it; a tap on it says so in `note` (touch has no tooltips)
 * and picks nothing.
 */
import { icon } from "./icons.js";

const CLASSES = Object.freeze({ seg: "m-seg", cards: "m-cards", swatches: "m-swatches" });
const isImage = (art) => !art.trimStart().startsWith("<");

/**
 * @param {{
 *   root: HTMLElement, kind: "seg" | "cards" | "swatches",
 *   options: {id: string, label: string, art?: string, sub?: string, colour?: string, locked?: boolean, hint?: string}[],
 *   value: string, onPick: (id: string) => void, label: string, doc?: Document,
 * }} args
 */
export function createChoiceGroup({ root, kind, options, value, onPick, label, doc = document }) {
  if (!CLASSES[kind]) throw new Error(`unknown choice kind: ${kind}`);
  let current = value;
  let shown = [];
  const note = doc.createElement("p");
  note.className = "m-note";
  note.setAttribute("aria-live", "polite");
  note.hidden = true;
  root.className = CLASSES[kind];
  root.setAttribute("role", "group");
  root.setAttribute("aria-label", label);
  root.after?.(note);

  const el = (tag, className, text) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };

  function button(option) {
    const node = el("button");
    node.type = "button";
    node.dataset.id = option.id;
    const name = option.locked ? `${option.label}: ${option.hint}` : option.label;
    if (kind === "swatches") {
      node.className = "m-swatch";
      node.style.setProperty("--sw", option.colour);
      node.setAttribute("aria-label", name);
    } else if (kind === "cards") {
      node.className = "m-card";
      if (option.art) {
        const art = el("span", "m-art");
        if (isImage(option.art)) {
          const img = el("img");
          Object.assign(img, { src: option.art, alt: "", loading: "lazy", decoding: "async" });
          art.append(img);
        } else art.innerHTML = option.art;
        node.append(art);
      }
      node.append(el("span", "m-card-label", option.label));
      if (option.sub) node.append(el("small", "", option.sub));
    } else node.append(el("span", "", option.label));
    if (option.locked) {
      node.setAttribute("aria-disabled", "true");
      node.title = option.hint;
      if (kind !== "swatches") node.setAttribute("aria-label", name);
      const lock = el("span", "m-lock");
      lock.innerHTML = icon("lock");
      node.append(lock);
      if (kind === "cards") node.append(el("small", "m-unlock", option.hint));
    }
    return node;
  }

  function render() {
    for (const node of root.children) {
      if (node.tagName === "BUTTON") node.setAttribute("aria-pressed", String(node.dataset.id === current));
    }
  }

  function setOptions(next, nextValue = current) {
    shown = next;
    current = nextValue;
    root.replaceChildren(...next.map(button));
    note.hidden = true;
    render();
  }

  function onClick(event) {
    const target = event.target?.closest?.("button");
    if (!target || !root.contains(target)) return;
    const option = shown.find((one) => one.id === target.dataset.id);
    if (!option) return;
    if (option.locked) {
      note.textContent = `${option.label}: ${option.hint}`;
      note.hidden = false;
      return;
    }
    note.hidden = true;
    if (option.id === current) return;
    current = option.id;
    render();
    onPick(option.id);
  }

  root.addEventListener("click", onClick);
  setOptions(options, value);

  return {
    note,
    get value() {
      return current;
    },
    /** Shows `id` as picked without calling `onPick` (the setting changed elsewhere). */
    set(id) {
      current = id;
      render();
    },
    setOptions,
    /** Focuses the picked option (or the first one), as focusing a select would. */
    focus() {
      const buttons = [...root.children].filter((node) => node.tagName === "BUTTON");
      (buttons.find((node) => node.dataset.id === current) ?? buttons[0])?.focus();
    },
    dispose() {
      root.removeEventListener("click", onClick);
    },
  };
}
