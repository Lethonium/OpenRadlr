import test from "node:test";
import assert from "node:assert/strict";
import { MapView, listenToMap, personAt } from "../../public/js/bay/mapView.js";
import { fakeEl } from "../fakeDom.js";

const PICTURE = { src: "a.jpg", x: 100, z: 200, size: 1000 };
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("a map opens showing its whole picture", () => {
  const { x, z, size } = new MapView(PICTURE).area;
  assert.deepEqual([x, z, size], [100, 200, 1000]);
});

test("zooming keeps the place under the finger where it is", () => {
  const view = new MapView(PICTURE);
  const under = () => view.area.x + (0.8 - 0.5) * view.area.size;
  const before = under();
  view.zoom(2, [0.8, 0.5]);
  near(view.area.size, 500);
  near(under(), before);
});

test("a map can't be zoomed out beyond its picture", () => {
  const view = new MapView(PICTURE);
  view.zoom(0.3, [0.1, 0.9]);
  assert.deepEqual([view.area.x, view.area.z, view.area.size], [100, 200, 1000]);
});

test("a map can't be zoomed in without end", () => {
  const view = new MapView(PICTURE);
  view.zoom(1000);
  assert.ok(view.area.size >= 150, `${view.area.size}`);
});

test("dragging moves the land with the finger, up to the picture's edge", () => {
  const view = new MapView(PICTURE);
  view.zoom(2);
  view.pan(0.1, 0);
  near(view.area.x, 50);
  view.pan(5, 0);
  near(view.area.x, -150);
});

test("the picture is cut out where the map looks", () => {
  const view = new MapView(PICTURE);
  view.zoom(2);
  view.pan(1, 1);
  assert.deepEqual(view.cut(1500), [0, 0, 750]);
});

test("a tap finds the nearest person in reach", () => {
  const people = [{ name: "Ann", x: 100, z: 200 }, { name: "Ben", x: 120, z: 200 }];
  assert.equal(personAt(PICTURE, people, [0.518, 0.5], 0.03).name, "Ben");
  assert.equal(personAt(PICTURE, people, [0.8, 0.5], 0.03), null);
});

test("a tap means a real person in reach rather than a nearer bot", () => {
  const people = [{ name: "Bot", bot: true, x: 100, z: 200 }, { name: "Ann", x: 110, z: 200 }];
  assert.equal(personAt(PICTURE, people, [0.5, 0.5], 0.03).name, "Ann");
  assert.equal(personAt(PICTURE, people.slice(0, 1), [0.5, 0.5], 0.03).name, "Bot");
});

test("somebody beyond the map is tapped at its edge, where their dot is", () => {
  assert.equal(personAt(PICTURE, [{ name: "Ann", x: 9000, z: 200 }], [0.97, 0.5], 0.03).name, "Ann");
});

function setup() {
  const canvas = Object.assign(fakeEl("canvas"), { getBoundingClientRect: () => ({ left: 10, top: 20, width: 200, height: 200 }), setPointerCapture() {} });
  const said = [];
  listenToMap(canvas, { onPan: (dx, dz) => said.push(["pan", dx, dz]), onZoom: (by, at) => said.push(["zoom", by, at]), onTap: (at) => said.push(["tap", at]) });
  const pointer = (type, pointerId, clientX, clientY) => canvas.fire(type, { pointerId, clientX, clientY, button: 0 });
  return { canvas, said, pointer };
}

test("a short press is a tap", () => {
  const { said, pointer } = setup();
  pointer("pointerdown", 1, 110, 120);
  pointer("pointermove", 1, 112, 120);
  pointer("pointerup", 1, 112, 120);
  assert.deepEqual(said, [["tap", [0.51, 0.5]]]);
});

test("one finger drags the map and is no tap", () => {
  const { said, pointer } = setup();
  pointer("pointerdown", 1, 110, 120);
  pointer("pointermove", 1, 130, 120);
  pointer("pointerup", 1, 130, 120);
  assert.equal(said.length, 1);
  near(said[0][1], 0.1);
});

test("two fingers moving apart zoom in between them", () => {
  const { said, pointer } = setup();
  pointer("pointerdown", 1, 90, 120);
  pointer("pointerdown", 2, 130, 120);
  pointer("pointermove", 2, 170, 120);
  const [kind, by, at] = said.find(([what]) => what === "zoom");
  assert.equal(kind, "zoom");
  near(by, 2);
  near(at[0], 0.6);
});

test("a pinch does not end in a tap", () => {
  const { said, pointer } = setup();
  pointer("pointerdown", 1, 90, 120);
  pointer("pointerdown", 2, 130, 120);
  pointer("pointerup", 1, 90, 120);
  pointer("pointerup", 2, 130, 120);
  assert.deepEqual(said, []);
});

test("the wheel zooms at the mouse and doesn't scroll the page", () => {
  const { canvas, said } = setup();
  let kept = false;
  canvas.fire("wheel", { clientX: 60, clientY: 120, deltaY: -100, deltaMode: 0, preventDefault: () => (kept = true) });
  const [[kind, by, at]] = said;
  assert.equal(kind, "zoom");
  assert.ok(by > 1);
  assert.deepEqual(at, [0.25, 0.5]);
  assert.equal(kept, true);
});
