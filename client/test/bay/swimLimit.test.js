import assert from "node:assert/strict";
import { test } from "node:test";

import { boundIsland, OFFSHORE_M } from "../../public/bay/src/island/bounds.js";
import { shoreDist } from "../../public/bay/src/island/coast.js";
import { Player } from "../../public/bay/src/player.js";

/** A swimmer far out who keeps swimming west. */
function swimmer(notices) {
  const world = {
    def: { bound: boundIsland }, hf: { heightAt: () => -20 }, col: { push() {}, topAt: () => ({ y: -20 }) },
    ripple() {}, sound() {}, waterAt: () => 0, notice: (id) => notices.push(id),
  };
  const person = Object.assign(Object.create(Player.prototype), { W: world, pos: { x: -2900, y: 0, z: 200 }, vel: { x: 0, y: 0, z: 0 }, dive: 0, camPitch: 0, camYaw: Math.PI / 2, yaw: Math.PI / 2, swim: true });
  return person;
}

test("a swimmer is kept within reach of the coast like a boat, and told where the open sea begins", () => {
  const notices = [];
  const person = swimmer(notices);
  for (let i = 0; i < 30 * 900; i++) person.stepSwim(1 / 30, { run: true }, 1, 0);
  assert.ok(shoreDist(person.pos.x, person.pos.z) > -OFFSHORE_M - 3, `${shoreDist(person.pos.x, person.pos.z)} m`);
  assert.deepEqual(notices, ["farOut"]);
});
