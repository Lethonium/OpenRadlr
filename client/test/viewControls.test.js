import { test } from "node:test";
import assert from "node:assert/strict";
import { viewControls } from "../public/js/view/viewControls.js";

const ids = (items) => items.map((item) => item.id);

test("route rides offer five cameras five layouts and 3D, map, side and video", () => {
  const controls = viewControls({ studio: false });
  assert.deepEqual(
    { cameras: ids(controls.cameras), layouts: ids(controls.layouts), modes: ids(controls.modes), showTime: controls.showTime },
    { cameras: ["chase", "close", "drone", "side", "pov"], layouts: ["auto", "cockpit", "broadcast", "training", "race"], modes: ["3d", "map", "side", "video"], showTime: true },
  );
});

test("the studio offers its own cameras and no layouts", () => {
  const controls = viewControls({ studio: true });
  assert.deepEqual(
    { cameras: ids(controls.cameras), layouts: controls.layouts, modes: ids(controls.modes), showTime: controls.showTime },
    { cameras: ["seat", "pov", "wide", "coach"], layouts: null, modes: [], showTime: false },
  );
});

test("every option carries a label", () => {
  for (const studio of [false, true]) {
    const { cameras, layouts, modes, times, seasons, fps, maxFps, graphics } = viewControls({ studio });
    const all = [...cameras, ...(layouts ?? []), ...modes, ...times, ...seasons, ...fps, ...maxFps, ...graphics];
    assert.deepEqual(all.filter((item) => typeof item.label !== "string" || item.label === ""), []);
  }
});

test("route rides offer the seasons, auto first", () => {
  assert.deepEqual(ids(viewControls({ studio: false }).seasons), ["auto", "spring", "summer", "autumn", "winter"]);
});

test("the studio has no seasons (its room looks the same all year)", () => {
  assert.deepEqual(viewControls({ studio: true }).seasons, []);
});

test("every ride offers the frame rate readout off and on, and saving the performance log", () => {
  for (const studio of [false, true]) assert.deepEqual(ids(viewControls({ studio }).fps), ["off", "on", "save"]);
});

test("every ride offers the frame rate limits, the screen's own rate first", () => {
  for (const studio of [false, true]) assert.deepEqual(ids(viewControls({ studio }).maxFps), ["screen", "120", "60", "30"]);
});

test("every ride offers the graphics levels to pick directly, automatic first, and Cinematic on the road", () => {
  assert.deepEqual(ids(viewControls({ studio: false }).graphics), ["auto", "low", "medium", "high", "ultra", "cinematic"]);
  assert.deepEqual(ids(viewControls({ studio: true }).graphics), ["auto", "low", "medium", "high", "ultra"]);
});

test("Cinematic is marked experimental", () => {
  const cinematic = viewControls({ studio: false }).graphics.find((item) => item.id === "cinematic");
  assert.match(cinematic.label, /experimental/i);
});
