import { test } from "node:test";
import assert from "node:assert/strict";
import { createGpxPicker } from "../public/js/view/gpxPicker.js";

function picker() {
  const events = {};
  const control = (name) => ({ addEventListener: (event, action) => { events[name] = action; } });
  const input = control("choose");
  const remove = control("remove");
  const error = {};
  const selections = [];
  const view = createGpxPicker({ input, add: control("add"), remove, error, confirm: () => true, redraw: (id) => selections.push(id) });
  return { view, input, events, selections, error };
}

test("the file picker selects the new preview, then deletes the selected route", async () => {
  const { view, input, events, selections } = picker();
  const deleted = [];
  const card = { id: "test", name: "Test" };
  await view.load({ list: async () => [], add: async (file) => file.card, remove: async (id) => deleted.push(id) });
  input.files = [{ card }];
  await events.choose();
  assert.deepEqual(view.cards, [card]);
  assert.equal(selections.at(-1), card.id);
  view.show(card);
  await events.remove();
  assert.deepEqual(deleted, [card.id]);
  assert.deepEqual(view.cards, []);
});

test("a failed import shows the reason and keeps the previous route", async () => {
  const { view, input, events, error } = picker();
  await view.load({ list: async () => [{ id: "old" }], add: async () => { throw Object.assign(new Error(), { code: "elevation" }); } });
  input.files = [{}];
  await events.choose();
  assert.match(error.textContent, /elevation/);
  assert.deepEqual(view.cards, [{ id: "old" }]);
});

test("a slow load cannot show another rider’s GPX routes after a switch", async () => {
  const { view } = picker();
  let release;
  const old = view.load({ list: () => new Promise((resolve) => { release = resolve; }) });
  await view.load({ list: async () => [{ id: "b" }] });
  release([{ id: "a" }]);
  await old;
  assert.deepEqual(view.cards, [{ id: "b" }]);
});
