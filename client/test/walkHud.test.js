import { test } from "node:test";
import assert from "node:assert/strict";
import { WalkHud } from "../public/js/bay/walkHud.js";

test("the two counts are pieces of their own, so a narrow card breaks between them", () => {
  const people = { ownerDocument: { createElement: () => ({}) }, replaceChildren: (...children) => (people.children = children) };
  const root = { addEventListener() {}, querySelectorAll: () => [], querySelector: () => people };
  const hud = new WalkHud(root, { onCommand() {}, onHold() {}, tn: (id, n) => `${id} ${n}` });
  hud.people({ walking: 1, riding: 200 });
  assert.deepEqual(people.children, [{ textContent: "walk.onFoot 1" }, " · ", { textContent: "walk.riding 200" }]);
});
