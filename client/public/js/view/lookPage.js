/**
 * The Profile dialog's Look page (#25): the rider look's choices on tabs (Body, Kit, Head, Bike), each piece open
 * or locked behind its achievement. `lookPageModel` is pure; `renderLookPage` writes one tab into a container.
 */
import { t } from "../i18n/i18n.js";
import { createChoiceGroup } from "./choiceGroup.js";
import { ACHIEVEMENTS } from "../profile/achievements.js";
import { GOLD, LOOK_SLOTS, isUnlocked, piecesOf } from "../profile/riderLook.js";
import { RIDER_SKINS } from "../view3d/assets/riders/look.js";

export const LOOK_GROUPS = ["body", "kit", "head", "bike"];
/** The page's order of the slots: the body first, the rest as in the catalogue (whose order is the code's). */
const SLOT_ORDER = ["body", ...Object.keys(LOOK_SLOTS).filter((id) => id !== "body")];
const SECRET = new Set(ACHIEVEMENTS.filter((a) => a.secret).map((a) => a.id));
const CM_PER_INCH = 2.54;
/** A segment row holds at most this many options, each at most this many characters; more is a set of cards. */
const SEG_MAX_OPTIONS = 4;
const SEG_MAX_LABEL = 14;

/** "1.80 m", or 5′11″ in imperial units. */
export function heightLabel(cm, units = "metric") {
  if (units !== "imperial") return `${(cm / 100).toFixed(2)} m`;
  const inches = Math.round(cm / CM_PER_INCH);
  return `${Math.floor(inches / 12)}′${inches % 12}″`;
}

/** A piece's name, as the Look page shows it (the one earned colour, gold, has its own). */
export const pieceName = (slot, id) => (id === GOLD ? t("look.option.frame.gold") : t(`look.option.${slot}.${id}`));

/** "Unlocks for your look: Lemon helmet", or "" for an achievement that unlocks no piece. */
export function unlockLine(achievementId) {
  const pieces = piecesOf(achievementId);
  return pieces.length ? t("look.unlocks", { pieces: pieces.map(({ slot, id }) => pieceName(slot, id)).join(", ") }) : "";
}

/** What a locked piece says: the achievement that unlocks it, or that it is a secret one. */
const lockHint = (unlock) => (SECRET.has(unlock) ? t("look.unlockSecret") : t("look.unlock", { name: t(`achievement.${unlock}.name`) }));

/**
 * The page's groups and slots for a choice.
 * @param {Record<string, string | number>} choice a full choice (`sanitizeLook`)
 * @param {Record<string, number>} earned the earned achievements
 * @param {"metric" | "imperial"} [units]
 */
export function lookPageModel(choice, earned, units = "metric") {
  return LOOK_GROUPS.map((group) => ({
    id: group,
    title: t(`look.group.${group}`),
    slots: SLOT_ORDER.map((id) => [id, LOOK_SLOTS[id]])
      .filter(([, slot]) => slot.group === group)
      .map(([id, slot]) => {
        const label = t(`look.slot.${id}`);
        if (slot.range) return { id, label, kind: "range", control: "range", min: slot.range[0], max: slot.range[1], value: choice[id], text: heightLabel(choice[id], units), units };
        const swatches = slot.colour || id === "skin";
        const options = slot.options.map((option, index) => {
            const locked = !isUnlocked(option, earned);
            return {
              id: option.id,
              label: swatches ? t(id === "skin" ? `look.option.skin.${option.id}` : "look.colour", { n: index + 1 }) : t(`look.option.${id}.${option.id}`),
              colour: swatches ? (RIDER_SKINS[option.id] ?? option.id) : null,
              selected: choice[id] === option.id,
              locked,
              hint: locked ? lockHint(option.unlock) : "",
            };
          });
        const fitsRow = options.length <= SEG_MAX_OPTIONS && options.every((option) => option.label.length <= SEG_MAX_LABEL);
        return { id, label, kind: swatches ? "colour" : "chips", control: swatches ? "swatches" : fitsRow ? "seg" : "cards", options };
      }),
  }));
}

/**
 * How many achievements the rider has, out of how many they can see: a secret one counts once it is earned.
 * @param {Record<string, number>} earned
 * @returns {{earned: number, total: number}}
 */
export function achievementProgress(earned) {
  const has = (achievement) => Boolean(earned[achievement.id]);
  return {
    earned: ACHIEVEMENTS.filter(has).length,
    total: ACHIEVEMENTS.filter((achievement) => !achievement.secret || has(achievement)).length,
  };
}

/** The tab an arrow key, Home or End goes to from tab `index` of `count`, wrapping around; null for other keys. */
function tabKey(key, index, count) {
  if (key === "ArrowRight") return (index + 1) % count;
  if (key === "ArrowLeft") return (index - 1 + count) % count;
  if (key === "Home") return 0; // i18n-ok (a key name, not text)
  if (key === "End") return count - 1; // i18n-ok (a key name, not text)
  return null;
}

/**
 * Writes one tab of the model into `container` (replacing what was there): the tab bar, then that group's slots.
 * `onPick(slot, value)` gets every choice made, `onTab(group)` every tab asked for. `focus` (`{slot, value}`, the
 * choice just made) puts the keyboard focus back on its control in the new page: the picked option, or the slider
 * itself, so arrow keys keep moving it.
 * @param {HTMLElement} container
 * @param {ReturnType<typeof lookPageModel>} model
 * @param {(slot: string, value: string | number) => void} onPick
 * @param {{focus?: {slot: string, value: string | number} | null, tab?: string, onTab?: (group: string) => void}} [options]
 */
export function renderLookPage(container, model, onPick, { focus = null, tab = LOOK_GROUPS[0], onTab = () => {} } = {}) {
  const doc = container.ownerDocument;
  const el = (tag, className, text) => {
    const node = doc.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const active = model.find((group) => group.id === tab) ?? model[0];
  const tabs = el("div", "m-tabs");
  tabs.setAttribute("role", "tablist");
  for (const group of model) {
    const button = el("button", "", group.title);
    button.type = "button";
    button.dataset.tab = group.id;
    button.id = `look-tab-${group.id}`;
    button.setAttribute("role", "tab");
    button.setAttribute("aria-selected", String(group === active));
    // One Tab stop for the tab list; the arrow keys, Home and End move between the tabs (the ARIA tabs pattern).
    button.tabIndex = group === active ? 0 : -1;
    button.addEventListener("click", () => group !== active && onTab(group.id));
    button.addEventListener("keydown", (event) => {
      const next = tabKey(event.key, model.indexOf(group), model.length);
      if (next === null) return;
      event.preventDefault();
      if (model[next] !== active) onTab(model[next].id);
    });
    tabs.append(button);
  }
  const panel = el("div", "m-look-options");
  panel.setAttribute("role", "tabpanel");
  panel.setAttribute("aria-labelledby", `look-tab-${active.id}`);
  let focusTarget = null;
  for (const slot of active.slots) {
    const field = el("div", "m-field");
    const name = el("span", "m-field-label");
    const text = el("span", "", slot.label);
    text.id = `look-slot-${slot.id}`;
    name.append(text);
    field.append(name);
    if (slot.control === "range") {
      const output = el("output", "", slot.text);
      name.append(output);
      const input = el("input");
      Object.assign(input, { type: "range", min: String(slot.min), max: String(slot.max), step: "1", value: String(slot.value) });
      input.setAttribute("aria-labelledby", text.id);
      input.dataset.slot = slot.id;
      if (focus?.slot === slot.id) focusTarget = input;
      input.addEventListener("input", () => (output.textContent = heightLabel(Number(input.value), slot.units)));
      input.addEventListener("change", () => onPick(slot.id, Number(input.value)));
      field.append(input);
    } else {
      const root = el("div");
      root.dataset.slot = slot.id;
      const selected = slot.options.find((option) => option.selected)?.id ?? "";
      const group = createChoiceGroup({
        root,
        kind: slot.control,
        options: slot.options.map(({ id, label, colour, locked, hint }) => ({ id, label, colour, locked, hint })),
        value: selected,
        label: slot.label,
        onPick: (value) => onPick(slot.id, value),
        doc,
      });
      field.append(root, group.note);
      if (focus?.slot === slot.id) focusTarget = [...root.children].find((button) => button.dataset.id === focus.value) ?? null;
    }
    panel.append(field);
  }
  container.replaceChildren(tabs, panel);
  focusTarget?.focus();
}
