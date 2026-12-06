import { test } from "node:test";
import assert from "node:assert/strict";
import { only3d, viewSections } from "../public/js/view/viewChoices.js";
import { viewControls } from "../public/js/view/viewControls.js";

const SELECTED = { camera: "chase", layout: "auto", mode: "3d", time: "night", season: "summer", graphics: "auto", fps: "off", has3d: true, hasSide: true };
const sections = (full, selected = SELECTED, studio = false) => viewSections(viewControls({ studio }), { full, selected: () => selected });
const shown = (list) => list.filter((section) => !section.hidden).map((section) => section.kind);
const section = (list, kind) => list.find((one) => one.kind === kind);

test("the quick sheet has fewer sections than the page, same order", () => {
  const page = shown(sections(true));
  const sheet = shown(sections(false));
  assert.deepEqual(page, ["camera", "layout", "mode", "time", "season", "graphics", "fps"]);
  assert.deepEqual(sheet, page.filter((kind) => sheet.includes(kind)));
  assert.deepEqual(sheet, ["camera", "mode", "time", "season"]);
});

test("both mark the same selected value", () => {
  assert.equal(section(sections(true), "time").value, "night");
  assert.equal(section(sections(false), "time").value, "night");
});

test("the map view hides camera and graphics", () => {
  const list = sections(true, { ...SELECTED, mode: "map" });
  assert.deepEqual([section(list, "camera").hidden, section(list, "graphics").hidden, section(list, "time").hidden], [true, true, false]);
});

test("the side view hides camera and graphics too", () => {
  const list = sections(true, { ...SELECTED, mode: "side" });
  assert.deepEqual([section(list, "camera").hidden, section(list, "graphics").hidden, section(list, "season").hidden], [true, true, false]);
});

test("only3d names the settings that matter only in 3D", () => {
  assert.deepEqual(["camera", "graphics", "time", "season", "weather", "fps"].filter(only3d), ["camera", "graphics"]);
});

test("studio has no layout", () => {
  const list = sections(true, { ...SELECTED, camera: "wide" }, true);
  assert.equal(shown(list).includes("layout"), false);
  assert.equal(shown(list).includes("camera"), true);
});

test("cards carry renders, day reuses summer", () => {
  const list = sections(true);
  const art = (kind, id) => section(list, kind).options.find((option) => option.id === id).art;
  assert.equal(section(list, "camera").control, "cards");
  assert.equal(art("camera", "drone"), "img/choices/camera-drone.webp");
  assert.equal(art("time", "day"), "img/choices/season-summer.webp");
  assert.equal(art("time", "night"), "img/choices/time-night.webp");
  assert.equal(art("season", "winter"), "img/choices/season-winter.webp");
  assert.match(art("time", "auto"), /^<svg/);
  assert.equal(section(list, "mode").control, "cards");
  assert.deepEqual(["3d", "map", "side"].map((id) => art("mode", id)), ["img/choices/mode-3d.webp", "img/choices/mode-map.webp", "img/choices/mode-side.webp"]);
});

test("a camera this ride doesn't offer hides the camera section", () => {
  assert.equal(section(sections(false, { ...SELECTED, camera: "gym" }), "camera").hidden, true);
});

test("3D is locked while the world can't load, side goes when there is no side view", () => {
  const mode = section(sections(true, { ...SELECTED, has3d: false, hasSide: false }), "mode");
  assert.equal(mode.options.find((option) => option.id === "3d").locked, true);
  assert.equal(mode.options.some((option) => option.id === "side"), false);
});
