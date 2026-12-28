import { test } from "node:test";
import assert from "node:assert/strict";

import { LOOK_GROUPS, achievementProgress, heightLabel, lookPageModel, renderLookPage, unlockLine } from "../public/js/view/lookPage.js";
import { ACHIEVEMENTS } from "../public/js/profile/achievements.js";
import { fakeDoc } from "./fakeDom.js";
import { LOOK_SLOTS, rolledChoice } from "../public/js/profile/riderLook.js";
import en from "../public/js/i18n/en.js";
import de from "../public/js/i18n/de.js";

const slotOf = (model, id) => model.flatMap((group) => group.slots).find((slot) => slot.id === id);

test("every slot shows on the page, in its group, in catalogue order, but the body comes first", () => {
  const model = lookPageModel(rolledChoice(1), {});
  assert.deepEqual(model.map((group) => group.id), LOOK_GROUPS);
  const shown = model.flatMap((group) => group.slots.map((slot) => slot.id));
  assert.equal(shown[0], "body");
  assert.deepEqual(shown.slice(1), Object.keys(LOOK_SLOTS).filter((id) => id !== "body"));
});

test("woman and man are open to everyone, side by side", () => {
  const { control, options } = slotOf(lookPageModel({ ...rolledChoice(1), body: "woman" }, {}), "body");
  assert.equal(control, "seg");
  assert.deepEqual(options.map(({ id, selected, locked }) => [id, selected, locked]), [["man", false, false], ["woman", true, false]]);
});

test("the chosen piece is selected, locked pieces say what unlocks them", () => {
  const model = lookPageModel({ ...rolledChoice(1), sockHeight: "crew" }, {});
  const socks = slotOf(model, "sockHeight");
  assert.equal(socks.kind, "chips");
  assert.deepEqual(socks.options.filter((o) => o.selected).map((o) => o.id), ["crew"]);
  const tall = socks.options.find((o) => o.id === "tall");
  assert.equal(tall.locked, true);
  assert.match(tall.hint, new RegExp(en["achievement.weeks4.name"]));
  const knee = socks.options.find((o) => o.id === "knee");
  assert.equal(knee.hint, en["look.unlockSecret"], "a secret achievement keeps its name");
  assert.equal(slotOf(lookPageModel(rolledChoice(1), { weeks4: 1 }), "sockHeight").options.find((o) => o.id === "tall").locked, false);
});

test("a locked trailer chip keeps the secret, the locked sleigh bike names Advent Rider", () => {
  const model = lookPageModel(rolledChoice(1), {});
  assert.equal(slotOf(model, "trailer").options.find((o) => o.id === "sleigh").hint, en["look.unlockSecret"]);
  assert.match(slotOf(model, "bike").options.find((o) => o.id === "sleigh").hint, new RegExp(en["achievement.advent.name"]));
});

test("colours and skins are swatches, height a range", () => {
  const model = lookPageModel({ ...rolledChoice(1), height: 180 }, {}, "imperial");
  assert.equal(slotOf(model, "primary").kind, "colour");
  assert.match(slotOf(model, "primary").options[0].colour, /^#[0-9a-f]{6}$/);
  assert.equal(slotOf(model, "skin").kind, "colour");
  assert.match(slotOf(model, "skin").options[0].colour, /^#[0-9a-f]{6}$/);
  const height = slotOf(model, "height");
  assert.deepEqual([height.kind, height.min, height.max, height.value, height.text], ["range", 150, 205, 180, "5′11″"]);
});

test("slots pick their control by kind and count", () => {
  const model = lookPageModel(rolledChoice(1), {});
  assert.equal(slotOf(model, "skin").control, "swatches");
  assert.equal(slotOf(model, "frame").control, "swatches");
  assert.equal(slotOf(model, "height").control, "range");
  assert.equal(slotOf(model, "gloves").control, "seg");
  assert.equal(slotOf(model, "hairStyle").control, "seg");
  assert.equal(slotOf(model, "helmetStyle").control, "cards", "six helmets are too many for one row");
  assert.equal(slotOf(model, "style").control, "cards", "a long label does not fit a segment");
});

test("achievementProgress counts secrets only once earned", () => {
  const secret = ACHIEVEMENTS.find((a) => a.secret);
  const open = ACHIEVEMENTS.find((a) => !a.secret);
  const total = ACHIEVEMENTS.filter((a) => !a.secret).length;
  assert.deepEqual(achievementProgress({}), { earned: 0, total });
  assert.deepEqual(achievementProgress({ [open.id]: 1 }), { earned: 1, total });
  assert.deepEqual(achievementProgress({ [secret.id]: 1 }), { earned: 1, total: total + 1 });
});

test("heights read in metres or feet and inches", () => {
  assert.equal(heightLabel(180), "1.80 m");
  assert.equal(heightLabel(152, "imperial"), "5′0″");
});

test("every group, slot and option has English and German text", () => {
  const keys = [...LOOK_GROUPS.map((g) => `look.group.${g}`)];
  for (const [slot, { options, colour }] of Object.entries(LOOK_SLOTS)) {
    keys.push(`look.slot.${slot}`);
    if (!colour) for (const option of options) keys.push(`look.option.${slot}.${option.id}`);
  }
  for (const key of keys) {
    assert.ok(en[key], `en ${key}`);
    assert.ok(de[key], `de ${key}`);
  }
});

test("the gold frame has its own name in the unlock line", () => {
  assert.equal(unlockLine("km1000"), "Unlocks for your look: Gold frame");
});

const allNodes = (node) => [node, ...node.children.flatMap(allNodes)];

function drawn({ choice = rolledChoice(1), earned = {}, tab = "body", focus = null } = {}) {
  const doc = fakeDoc();
  const container = doc.createElement("div");
  const picks = [];
  const tabs = [];
  renderLookPage(container, lookPageModel(choice, earned), (slot, value) => picks.push([slot, value]), { focus, tab, onTab: (id) => tabs.push(id) });
  const tabButton = (id) => allNodes(container).find((node) => node.getAttribute?.("role") === "tab" && node.dataset.tab === id);
  const option = (slot, id) => allNodes(container).find((node) => node.dataset?.slot === slot)?.children.find((kid) => kid.dataset.id === id);
  const group = (slot) => allNodes(container).find((node) => node.dataset?.slot === slot);
  return { doc, container, picks, tabs, tabButton, option, group };
}

test("the active tab shows only its group's slots", () => {
  const { container, tabButton } = drawn({ tab: "kit" });
  const shown = new Set(allNodes(container).map((node) => node.dataset?.slot).filter(Boolean));
  assert.ok(shown.has("kit") && shown.has("primary"));
  assert.ok(!shown.has("skin") && !shown.has("bike"));
  assert.equal(tabButton("kit").getAttribute("aria-selected"), "true");
  assert.equal(tabButton("body").getAttribute("aria-selected"), "false");
  assert.deepEqual(LOOK_GROUPS.map((id) => Boolean(tabButton(id))), LOOK_GROUPS.map(() => true));
});

test("a tab click reports the tab and does not pick", () => {
  const { picks, tabs, tabButton } = drawn();
  tabButton("bike").fire("click");
  assert.deepEqual(tabs, ["bike"]);
  assert.deepEqual(picks, []);
});

test("a pick reports its slot and value", () => {
  const { picks, group, option } = drawn({ tab: "kit", choice: { ...rolledChoice(1), gloves: "on" } });
  group("gloves").fire("click", { target: option("gloves", "off") });
  assert.deepEqual(picks, [["gloves", "off"]]);
});

test("a locked piece keeps its unlock hint and never picks", () => {
  const { picks, group, option } = drawn({ tab: "kit", choice: { ...rolledChoice(1), sockHeight: "crew" } });
  const tall = option("sockHeight", "tall");
  assert.equal(tall.getAttribute("aria-disabled"), "true");
  group("sockHeight").fire("click", { target: tall });
  assert.deepEqual(picks, []);
  assert.match(tall.getAttribute("aria-label"), new RegExp(en["achievement.weeks4.name"]));
});

test("the height slider keeps the focus through two keyboard steps in a row", () => {
  const doc = fakeDoc();
  const container = doc.createElement("div");
  let choice = rolledChoice(1);
  const picks = [];
  const render = (focus) => renderLookPage(container, lookPageModel(choice, {}), onPick, { focus });
  const onPick = (slot, value) => {
    picks.push(value);
    choice = { ...choice, [slot]: value };
    // The app saves the look and draws the page again, as main.js's keepLook does.
    render({ slot, value });
  };
  render(null);
  const slider = () => allNodes(container).find((node) => node.type === "range");
  slider().focus();
  for (const step of [1, 2]) {
    const focused = doc.activeElement;
    assert.equal(focused?.type, "range", `focus on the slider before step ${step}`);
    focused.value = String(Number(focused.value) + 1);
    focused.fire("change");
  }
  assert.deepEqual(picks, [choice.height - 1, choice.height]);
  assert.equal(doc.activeElement, slider());
});

test("a picked option gets the focus back after the page is drawn again", () => {
  const { doc, option } = drawn({ tab: "kit", choice: { ...rolledChoice(1), sockHeight: "crew" }, focus: { slot: "sockHeight", value: "crew" } });
  assert.equal(doc.activeElement, option("sockHeight", "crew"));
});

test("the tabs are one Tab stop: only the active tab is in the tab order", () => {
  const { tabButton } = drawn({ tab: "kit" });
  assert.deepEqual(LOOK_GROUPS.map((id) => tabButton(id).tabIndex), LOOK_GROUPS.map((id) => (id === "kit" ? 0 : -1)));
});

test("arrow keys, Home and End ask for the next, previous, first and last tab, wrapping around", () => {
  const { tabs, tabButton } = drawn({ tab: LOOK_GROUPS[0] });
  const press = (key) => tabButton(LOOK_GROUPS[0]).fire("keydown", { key, preventDefault() {} });
  for (const key of ["ArrowRight", "ArrowLeft", "End", "Home", "Enter"]) press(key);
  assert.deepEqual(tabs, [LOOK_GROUPS[1], LOOK_GROUPS.at(-1), LOOK_GROUPS.at(-1)]);
});
