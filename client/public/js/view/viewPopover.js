// The top bar's View sheet: the quick view settings (camera, 3D/map, time of day, season) as the menu kit's
// controls, from the same `viewSections` as the menu's View page, and "All view settings" (`onMore`), which
// opens that page. Where there is no such page (`onMore: null`, the studio), the sheet shows every setting.
// A pick applies at once (`onPick(kind, id)`) and the sheet stays open until a tap outside, the button again,
// or Esc (it sits on the panel stack). Anchored under the button, a bottom sheet when narrow: `data-sheet` on
// root tells the CSS which.
import { t } from "../i18n/i18n.js";
import { mountViewSections } from "./viewChoices.js";

export function createViewPopover({
  root, button, controls, stack, matchNarrow, onPick, onMore = () => {}, selected = () => ({}), doc = document,
}) {
  let removePanel = null;
  let sections = null;

  function build() {
    const list = doc.createElement("div");
    list.className = "m-quick-sections";
    sections = mountViewSections(list, { controls, full: !onMore, selected, onPick, doc });
    if (!onMore) {
      root.replaceChildren(list);
      return;
    }
    const more = doc.createElement("button");
    more.type = "button";
    more.className = "m-btn m-more";
    more.dataset.more = "";
    more.textContent = t("viewPopover.more");
    more.addEventListener("click", () => {
      close();
      onMore();
    });
    root.replaceChildren(list, more);
  }

  function render() {
    sections.refresh();
    root.setAttribute("data-sheet", String(Boolean(matchNarrow.matches)));
  }

  function onOutside(event) {
    if (root.contains(event.target) || button.contains(event.target)) return;
    close();
  }

  function open() {
    if (removePanel) return;
    removePanel = stack.push({ close });
    render();
    root.hidden = false;
    button.setAttribute("aria-expanded", "true");
    doc.addEventListener("pointerdown", onOutside);
  }

  function close() {
    if (!removePanel) return;
    removePanel();
    removePanel = null;
    if (root.contains(doc.activeElement)) button.focus();
    root.hidden = true;
    button.setAttribute("aria-expanded", "false");
    doc.removeEventListener("pointerdown", onOutside);
  }

  const toggle = () => (removePanel ? close() : open());
  const onNarrow = () => removePanel && render();

  build();
  root.hidden = true;
  button.setAttribute("aria-expanded", "false");
  button.addEventListener("click", toggle);
  matchNarrow.addEventListener("change", onNarrow);

  return {
    open,
    close,
    /** Re-reads the current choices (after a key changed one). */
    refresh() { if (removePanel) render(); },
    get isOpen() { return Boolean(removePanel); },
    dispose() {
      close();
      button.removeEventListener("click", toggle);
      matchNarrow.removeEventListener("change", onNarrow);
      sections.dispose();
      root.replaceChildren();
    },
  };
}
