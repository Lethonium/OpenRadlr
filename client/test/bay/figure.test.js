import test from "node:test";
import assert from "node:assert/strict";
import { figureOf } from "../../public/js/bay/figure.js";
import { encodeLook } from "../../public/js/profile/riderLook.js";

test("the same rider looks the same every time, with or without a look", () => {
  assert.deepEqual(figureOf({ id: 7 }), figureOf({ id: 7 }));
  assert.match(figureOf({ id: 7 }).jacket, /^#[0-9a-f]{6}$/i);
});

test("both of the bay's figures are used for riders without a look", () => {
  assert.notEqual(figureOf({ id: 1 }).avatar, figureOf({ id: 2 }).avatar);
});

test("a broken look code still gives a figure", () => {
  assert.ok(figureOf({ id: 3, look: "nonsense" }).avatar);
});

test("a rider's own look decides the figure and the colours", () => {
  const woman = figureOf({ id: 2, look: encodeLook({ height: 170, body: "woman", primary: "#ffffff" }) });
  const man = figureOf({ id: 1, look: encodeLook({ height: 180, body: "man" }) });
  assert.equal(woman.avatar, "f");
  assert.equal(man.avatar, "m");
  assert.equal(woman.jacket, "#ffffff");
});

test("a team's bot wears the team's colour", () => {
  assert.equal(figureOf({ id: 3, is_bot: true, team: "petrol" }).jacket, "#1f7f7a");
});
