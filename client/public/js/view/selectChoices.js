/**
 * Shows a menu `<select>` as the kit's choice control (`choiceGroup`) and keeps the two in step, so the code that
 * fills, reads and listens to the select stays as it is:
 * - the select is hidden and the group goes right after it,
 * - a pick sets `select.value` and fires the select's `change` event, as a pick in the select would,
 * - setting `select.value` from code moves the pressed option (without an event),
 * - options added, removed or relabelled (another language) show at once,
 * - `select.hidden` from code shows or hides the group; the select itself stays hidden.
 * A disabled option shows as locked, with its `title` as what unlocks it; a hidden option is left out.
 */
import { createChoiceGroup } from "./choiceGroup.js";

const optionsOf = (select) => [...select.options].filter((option) => !option.hidden).map((option) => ({
  id: option.value,
  label: option.textContent.trim(),
  locked: Boolean(option.disabled),
  hint: option.title ?? "",
}));

/**
 * @param {HTMLSelectElement} select
 * @param {{
 *   kind?: "seg" | "cards",
 *   labelledBy?: string,
 *   art?: (id: string) => string | undefined,
 *   observe?: (target: Node, callback: () => void) => void,
 *   Event?: typeof globalThis.Event,
 * }} [options]
 * @returns {ReturnType<typeof createChoiceGroup>}
 */
export function upgradeSelect(select, {
  kind = "seg",
  labelledBy = select.getAttribute("aria-labelledby") ?? undefined,
  art = () => undefined,
  observe = (target, callback) => new MutationObserver(callback).observe(target, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden", "disabled", "title", "aria-label"] }),
  Event = globalThis.Event,
} = {}) {
  const doc = select.ownerDocument;
  const read = () => optionsOf(select).map((option) => ({ ...option, art: art(option.id) }));
  const native = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(select), "value");
  const root = doc.createElement("div");
  const group = createChoiceGroup({
    root,
    kind,
    options: read(),
    value: native.get.call(select),
    label: labelledBy ? "" : (select.getAttribute("aria-label") ?? ""),
    doc,
    onPick: (id) => {
      native.set.call(select, id);
      select.dispatchEvent(new Event("change", { bubbles: true }));
    },
  });
  if (labelledBy) {
    root.removeAttribute("aria-label");
    root.setAttribute("aria-labelledby", labelledBy);
  }
  Object.defineProperty(select, "value", {
    configurable: true,
    get: () => native.get.call(select),
    set: (id) => {
      native.set.call(select, id);
      group.set(native.get.call(select));
    },
  });
  Object.defineProperty(select, "hidden", {
    configurable: true,
    get: () => root.hidden,
    set: (hidden) => {
      root.hidden = Boolean(hidden);
    },
  });
  select.setAttribute("hidden", "");
  select.after(root, group.note);
  observe(select, () => {
    group.setOptions(read(), native.get.call(select));
    // A language change translates the select's aria-label (data-i18n-attr): its group says it too.
    if (!labelledBy) root.setAttribute("aria-label", select.getAttribute("aria-label") ?? "");
  });
  return group;
}
