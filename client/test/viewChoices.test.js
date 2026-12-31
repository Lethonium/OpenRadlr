import { test } from "node:test";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
import { hiddenInMode, islandsWithout, viewSections } from "../public/js/view/viewChoices.js";
import { viewControls } from "../public/js/view/viewControls.js";

const SELECTED = { camera: "chase", layout: "auto", mode: "3d", time: "night", season: "summer", graphics: "auto", fps: "off", maxFps: "60", has3d: true, hasSide: true };
const sections = (full, selected = SELECTED, studio = false) => viewSections(viewControls({ studio }), { full, selected: () => selected });
const shown = (list) => list.filter((section) => !section.hidden).map((section) => section.kind);
const section = (list, kind) => list.find((one) => one.kind === kind);

test("the quick sheet has fewer sections than the page, same order", () => {
  const page = shown(sections(true));
  const sheet = shown(sections(false));
  assert.deepEqual(page, ["camera", "layout", "mode", "minimap", "time", "season", "graphics", "fps", "maxFps"]);
  assert.deepEqual(sheet, page.filter((kind) => sheet.includes(kind)));
  assert.deepEqual(sheet, ["camera", "mode", "minimap", "time", "season"]);
});

test("the page marks the chosen frame rate limit", () => {
  assert.equal(section(sections(true), "maxFps").value, "60");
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

test("hiddenInMode: the flat views hide camera and graphics, Video also time, season and weather", () => {
  const kinds = ["camera", "graphics", "time", "season", "weather", "videoQuality", "fps", "minimap"];
  const hidden = (mode) => kinds.filter((kind) => hiddenInMode(kind, mode));
  assert.deepEqual(hidden("3d"), ["videoQuality"]);
  assert.deepEqual(hidden("map"), ["camera", "graphics", "videoQuality", "minimap"]);
  assert.deepEqual(hidden("side"), ["camera", "graphics", "videoQuality"]);
  assert.deepEqual(hidden("video"), ["camera", "graphics", "time", "season", "weather"]);
});

test("the islands have one season, no weather and only the 3D view", () => {
  assert.deepEqual(shown(sections(true, { ...SELECTED, without: islandsWithout(false) })), ["camera", "layout", "minimap", "time", "graphics", "fps", "maxFps"]);
});

test("the mini map is a switch, and the spin studio has none", () => {
  const road = section(sections(true, { ...SELECTED, minimap: "on" }), "minimap");
  assert.deepEqual([road.control, road.value], ["switch", "on"]);
  assert.equal(section(sections(true, { ...SELECTED, camera: "wide" }, true), "minimap"), undefined);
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
  assert.equal(art("camera", "pov"), "img/choices/camera-pov.webp");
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

test("on the islands the camera and the time of day show the islands", () => {
  const art = (list, kind) => list.find((section) => section.kind === kind).options.map((option) => option.art).filter((picture) => picture.endsWith?.(".webp"));
  const list = sections(true, { ...SELECTED, place: "bay" });
  assert.deepEqual(art(list, "time"), ["day", "golden", "dusk", "night"].map((id) => `img/choices/bay-time-${id}.webp`));
  assert.ok(art(list, "camera").length >= 5);
  for (const picture of [...art(list, "camera"), ...art(list, "time")]) assert.ok(existsSync(new URL(`../public/${picture}`, import.meta.url)), picture);
});

test("a world without seasons and other views does not offer them", () => {
  const list = sections(true, { ...SELECTED, without: ["mode", "season"] });
  assert.equal(section(list, "mode").hidden, true);
  assert.equal(section(list, "season").hidden, true);
  assert.equal(section(list, "time").hidden, false);
});

test("Video is offered only on a route with a recording", () => {
  const modes = (hasVideo) => section(sections(false, { ...SELECTED, mode: "map", hasVideo }), "mode").options.map((option) => option.id);
  assert.equal(modes(false).includes("video"), false);
  assert.equal(modes(true).includes("video"), true);
});

test("the Video view hides the camera and graphics, as the map does, and the recording's time and season", () => {
  const list = sections(true, { ...SELECTED, mode: "video", hasVideo: true });
  assert.deepEqual(["camera", "graphics", "time", "season"].map((kind) => section(list, kind).hidden), [true, true, true, true]);
});

test("the video quality shows only in the Video view, in the sheet and on the page", () => {
  assert.equal(section(sections(true, { ...SELECTED, mode: "map", hasVideo: true }), "videoQuality").hidden, true);
  const video = { ...SELECTED, mode: "video", hasVideo: true, videoQuality: "1080" };
  for (const full of [false, true]) {
    const quality = section(sections(full, video), "videoQuality");
    assert.deepEqual([quality.hidden, quality.value], [false, "1080"]);
  }
});

test("only the qualities the route's recording comes in are offered, 4K by that name", () => {
  const list = sections(true, { ...SELECTED, mode: "video", hasVideo: true, videoQuality: "auto", videoQualities: [720, 1080] });
  const options = section(list, "videoQuality").options;
  assert.deepEqual(options.map((option) => option.id), ["auto", "720", "1080"]);
  const all = section(sections(true, { ...SELECTED, mode: "video", hasVideo: true, videoQualities: [2160] }), "videoQuality").options;
  assert.equal(all.find((option) => option.id === "2160").label, "4K");
});

test("the Video card has a picture", () => {
  const list = sections(false, { ...SELECTED, hasVideo: true });
  assert.match(section(list, "mode").options.find((option) => option.id === "video").art, /^<svg/);
});

test("the islands offer 3D and the Video, and only on a route with a recording", () => {
  const islands = (hasVideo) => section(sections(false, { ...SELECTED, without: islandsWithout(hasVideo), hasVideo, hasMap: false, hasSide: false }), "mode");
  assert.equal(islands(false).hidden, true);
  assert.equal(islands(true).hidden, false);
  assert.deepEqual(islands(true).options.map((option) => option.id), ["3d", "video"]);
});

test("the islands' 3D card shows the islands", () => {
  const list = sections(false, { ...SELECTED, without: islandsWithout(true), hasVideo: true, place: "bay" });
  assert.match(section(list, "mode").options.find((option) => option.id === "3d").art, /world-bay\.webp$/);
});
