import assert from "node:assert/strict";
import { test } from "node:test";

import { Slices } from "../../public/bay/src/island/slices.js";

/** Slices on a clock of ours, and a piece of work whose steps take `ms` each and are noted in `done`. */
function setup() {
  let now = 0;
  const done = [];
  const work = function* (name, steps, ms) {
    for (let i = 1; i <= steps; i++) {
      now += ms;
      done.push(`${name}${i}`);
      yield;
    }
    return name;
  };
  return { done, work, slices: new Slices({ now: () => now, budgetMs: 4 }) };
}

test("a frame ends with the step that passes the budget, the next one goes on", () => {
  const { done, work, slices } = setup();
  slices.add(work("a", 5, 1.5));
  slices.run();
  assert.deepEqual(done, ["a1", "a2", "a3"]);
  slices.run();
  assert.deepEqual(done, ["a1", "a2", "a3", "a4", "a5"]);
});

test("work is done one after the other, each with its result", async () => {
  const { done, work, slices } = setup();
  const both = Promise.all([slices.add(work("a", 2, 1)), slices.add(work("b", 1, 1))]);
  slices.run();
  assert.deepEqual(done, ["a1", "a2", "b1"]);
  assert.deepEqual(await both, ["a", "b"]);
});

test("work that fails is refused, the rest goes on", async () => {
  const { done, work, slices } = setup();
  const bad = slices.add({ next() { throw new Error("no room"); } });
  slices.add(work("b", 1, 1));
  slices.run();
  await assert.rejects(bad, /no room/);
  assert.deepEqual(done, ["b1"]);
});

test("with nothing to do a frame costs nothing", () => {
  const { slices } = setup();
  assert.equal(slices.busy, false);
  slices.run();
});
