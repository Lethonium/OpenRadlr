import assert from "node:assert/strict";
import { test } from "node:test";

import { AGAIN_MS, Cheers } from "../../public/js/bay/cheers.js";

const ANNA = { id: 1, name: "Anna", bot: false };

test("a rider is cheered on once per passing", () => {
  let now = 0;
  const cheers = new Cheers(() => now);
  assert.equal(cheers.due(ANNA), true);
  now += AGAIN_MS - 1;
  assert.equal(cheers.due(ANNA), false);
  now += 1;
  assert.equal(cheers.due(ANNA), true);
});

test("the next rider gets a cheer of their own", () => {
  const cheers = new Cheers(() => 0);
  cheers.due(ANNA);
  assert.equal(cheers.due({ ...ANNA, id: 2 }), true);
});

test("nobody there, a bot and a rider of another app get none", () => {
  const cheers = new Cheers(() => 0);
  assert.equal(cheers.due(null), false);
  assert.equal(cheers.due({ ...ANNA, bot: true }), false);
  assert.equal(cheers.due({ ...ANNA, app: "other" }), false);
});
