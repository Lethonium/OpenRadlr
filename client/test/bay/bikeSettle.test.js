import assert from "node:assert/strict";
import { test } from "node:test";

import { Bicycle } from "../../public/bay/src/bike.js";

const DECK = 44, GROUND = 3;
/** A bicycle under or on a bridge 44 m up, without its model. */
function bicycle(at) {
  const world = { hf: { heightAt: () => GROUND }, col: { topAt: (x, z, from) => ({ y: from >= DECK ? DECK : -1e3 }) } };
  return Object.assign(Object.create(Bicycle.prototype), { W: world, yaw: 0, show() {}, home: { x: 0, z: 0 }, pos: { x: 0, y: 0, z: 0, ...at } });
}

test("a bicycle left on a high bridge is still up there when the bridge is built again", () => {
  const bike = bicycle({ x: 5, y: DECK });
  bike.settleAgain();
  assert.equal(bike.pos.y, DECK);
});

test("a bicycle left under the bridge stays below", () => {
  const bike = bicycle({ x: 5, y: GROUND });
  bike.settleAgain();
  assert.equal(bike.pos.y, GROUND);
});

test("a bicycle nobody has taken yet is put on whatever its place has become", () => {
  const bike = bicycle({ y: -10 });
  bike.settleAgain();
  assert.equal(bike.pos.y, GROUND);
});
