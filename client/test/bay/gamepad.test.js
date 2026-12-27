import test from "node:test";
import assert from "node:assert/strict";
import { PadReader } from "../../public/js/bay/gamepad.js";

const pad = ({ axes = [0, 0, 0, 0], down = [] } = {}) => ({ index: 0, connected: true, axes, buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: down.includes(i) })) });

test("a controller nobody touches says nothing", () => {
  assert.equal(new PadReader().read([pad({ axes: [0.1, 0, 0, 0] })]), null);
});

test("the left stick walks, the right one looks", () => {
  const read = new PadReader().read([pad({ axes: [0, -1, 1, 0] })]);
  assert.equal(read.ay, 1);
  assert.equal(read.lookX, 1);
});

test("a held button is one press", () => {
  const reader = new PadReader();
  assert.deepEqual(reader.read([pad({ down: [2] })]).pressed, ["act"]);
  assert.deepEqual(reader.read([pad({ down: [2] })]).pressed, []);
});

test("the pad's other directions wave, clap and cheer", () => {
  assert.deepEqual([13, 14, 15].map((button) => new PadReader().read([pad({ down: [button] })]).pressed), [["cheer"], ["wave"], ["clap"]]);
});

test("shifters and other small devices are no controller", () => {
  assert.equal(new PadReader().read([{ index: 1, connected: true, axes: [1, 1], buttons: [{ pressed: true }] }, null]), null);
});
