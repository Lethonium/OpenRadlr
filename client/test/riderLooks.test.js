import { test } from "node:test";
import assert from "node:assert/strict";

import { RiderLooks } from "../public/js/view3d/riderLooks.js";
import { encodeLook, rolledChoice } from "../public/js/profile/riderLook.js";

test("bots, riders without a look and unreadable codes keep the rolled look", () => {
  const looks = new RiderLooks();
  const code = encodeLook(rolledChoice(2));
  assert.deepEqual(looks.of({ id: 1, is_bot: true, look: code }, false), { classic: false });
  assert.deepEqual(looks.of({ id: 1 }, false), { classic: false });
  assert.deepEqual(looks.of({ id: 1, look: "9x" }, false), { classic: false });
  assert.equal(looks.of({ id: 1, look: code }, false).lookKey, code);
});

test("my own look comes from this device", () => {
  const looks = new RiderLooks();
  const theirs = encodeLook(rolledChoice(3));
  assert.deepEqual(looks.of({ id: 1, look: theirs }, true), { classic: false }, "no look set: the rolled one, not the echo");
  const mine = encodeLook({ ...rolledChoice(3), style: "classic" });
  looks.setMine(mine);
  const dressed = looks.of({ id: 1, look: theirs }, true);
  assert.equal(dressed.lookKey, mine);
  assert.equal(dressed.classic, true);
});

test("my tan works without a server echo and a changed tan repaints the same rider", () => {
  const looks = new RiderLooks();
  looks.setMine(null, 3);
  const me = looks.of({ id: 1 }, true);
  assert.equal(me.look.tan, 3);
  assert.equal(me.chosen, false);
  assert.notEqual(looks.of({ id: 1, tan: 2 }, false).lookKey, me.lookKey);
});

test("other riders keep their chosen skin and tan, and bots get a tan from their style", () => {
  const looks = new RiderLooks();
  const look = encodeLook({ ...rolledChoice(2), skin: "dark" });
  const other = looks.of({ id: 2, look, tan: 4 }, false);
  assert.equal(other.look.skin, "dark");
  assert.equal(other.look.tan, 4);
  assert.equal(other.chosen, true);
  const bot = (style) => looks.of({ id: 3, is_bot: true, style }, false);
  assert.ok(bot("climber").look.tan > bot("tourer").look.tan);
  assert.equal(bot("climber").chosen, false);
  assert.deepEqual(looks.of({ id: 2, tan: 8 }, false), { classic: false });
});
