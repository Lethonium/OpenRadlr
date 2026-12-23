import { test } from "node:test";
import assert from "node:assert/strict";
import { createRouteMakerDialog } from "../public/js/view/routeMakerDialog.js";
import { fakeEl } from "./fakeDom.js";

function setUp() {
  const names = ["root", "form", "length", "lengthValue", "climb", "climbValue", "name", "steepest", "other", "cancel"];
  const els = Object.fromEntries(names.map((name) => [name, fakeEl()]));
  Object.assign(els.length, { value: "20" });
  Object.assign(els.climb, { value: "200" });
  els.name.value = "";
  const seen = { drawn: [], saved: [], seeds: 0 };
  const dialog = createRouteMakerDialog({ els, stack: { push: () => () => {} }, newSeed: () => (seen.seeds += 1), draw: (route) => seen.drawn.push(route), save: (options) => seen.saved.push(options) });
  return { els, seen, dialog };
}
const submit = (els) => els.form.fire("submit", { preventDefault() {} });

test("opening shows a road for the distance and climbing on the sliders", () => {
  const { els, seen, dialog } = setUp();
  dialog.open();
  assert.equal(els.root.hidden, false);
  assert.equal(seen.drawn.length, 1);
  assert.equal(els.lengthValue.textContent, "20 km");
  assert.equal(els.climbValue.textContent, "200 m");
});

test("a shorter road lowers the climbing it can hold", () => {
  const { els, dialog } = setUp();
  dialog.open();
  els.length.value = "5";
  els.length.fire("input");
  assert.equal(els.climb.max, "150");
  assert.equal(els.climb.value, "150");
});

test("another road keeps the numbers and changes the way", () => {
  const { els, seen, dialog } = setUp();
  dialog.open();
  els.other.fire("click");
  assert.notDeepEqual(seen.drawn[0].points, seen.drawn[1].points);
});

test("saving hands over the road that was shown, named after its numbers unless the rider names it", () => {
  const { els, seen, dialog } = setUp();
  dialog.open();
  els.other.fire("click");
  submit(els);
  dialog.open();
  els.name.value = "  Sunday lap ";
  submit(els);
  assert.deepEqual(seen.saved, [
    { name: "20 km · 200 m", lengthKm: 20, climbM: 200, seed: 2 },
    { name: "Sunday lap", lengthKm: 20, climbM: 200, seed: 3 },
  ]);
  assert.equal(els.root.hidden, true);
});

test("cancel saves nothing", () => {
  const { els, seen, dialog } = setUp();
  dialog.open();
  els.cancel.fire("click");
  submit(els);
  assert.deepEqual(seen.saved, []);
});
