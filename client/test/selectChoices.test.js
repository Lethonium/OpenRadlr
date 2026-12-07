import { test } from "node:test";
import assert from "node:assert/strict";
import { upgradeSelect } from "../public/js/view/selectChoices.js";
import { fakeDoc, fakeEl } from "./fakeDom.js";

/** A select as main.js uses it: options with value and text, a value property, change listeners. */
class FakeSelect {
  constructor(doc, options, value) {
    Object.assign(this, fakeEl("select"));
    this.ownerDocument = doc;
    this.siblings = [];
    this.options = options.map(([id, text, disabled = false]) => ({ value: id, textContent: text, disabled }));
    this.current = value;
  }
  get value() {
    return this.current;
  }
  set value(id) {
    if (this.options.some((option) => option.value === id)) this.current = id;
  }
  after(...nodes) {
    this.siblings.push(...nodes);
  }
  dispatchEvent(event) {
    this.fire(event.type, event);
    return true;
  }
}

function setup(options = [["a", "A"], ["b", "B"], ["c", "C"]], value = "b", { labelledBy = "goal-kind-label", label } = {}) {
  const doc = fakeDoc();
  const select = new FakeSelect(doc, options, value);
  if (label) select.setAttribute("aria-label", label);
  const observers = [];
  const changes = [];
  select.addEventListener("change", () => changes.push(select.value));
  const group = upgradeSelect(select, {
    kind: "seg",
    labelledBy,
    observe: (target, callback) => observers.push(callback),
    Event: class { constructor(type, init) { Object.assign(this, { type, ...init }); } },
  });
  const root = select.siblings[0];
  const button = (id) => root.children.find((el) => el.dataset.id === id);
  return { select, group, root, button, changes, observers };
}

test("the select hides and a group with its options takes its place", () => {
  const { select, root, button } = setup();
  assert.equal(select.getAttribute("hidden"), "");
  assert.equal(root.className, "m-seg");
  assert.equal(root.getAttribute("aria-labelledby"), "goal-kind-label");
  assert.deepEqual(root.children.map((el) => el.dataset.id), ["a", "b", "c"]);
  assert.equal(button("b").getAttribute("aria-pressed"), "true");
});

test("a pick sets the select and fires its change event", () => {
  const { select, root, button, changes } = setup();
  root.fire("click", { target: button("c") });
  assert.equal(select.value, "c");
  assert.deepEqual(changes, ["c"]);
});

test("setting the select's value moves the pressed option without a change event", () => {
  const { select, button, changes } = setup();
  select.value = "a";
  assert.equal(button("a").getAttribute("aria-pressed"), "true");
  assert.equal(button("b").getAttribute("aria-pressed"), "false");
  assert.deepEqual(changes, []);
});

test("new options in the select show in the group", () => {
  const { select, root, observers } = setup();
  select.options = [{ value: "x", textContent: "X", disabled: false }];
  select.current = "x";
  for (const callback of observers) callback();
  assert.deepEqual(root.children.map((el) => el.dataset.id), ["x"]);
  assert.equal(root.children[0].getAttribute("aria-pressed"), "true");
});

test("a disabled option shows as locked", () => {
  const { button } = setup([["a", "A"], ["b", "B", true]], "a");
  assert.equal(button("b").getAttribute("aria-disabled"), "true");
});

test("a hidden option is left out of the group", () => {
  const { select, root, observers } = setup();
  select.options[2].hidden = true;
  for (const callback of observers) callback();
  assert.deepEqual(root.children.map((el) => el.dataset.id), ["a", "b"]);
});

test("showing or hiding the select from code shows or hides its group, never the select", () => {
  const { select, root } = setup();
  select.hidden = false;
  assert.deepEqual([select.getAttribute("hidden"), root.hidden], ["", false]);
  select.hidden = true;
  assert.deepEqual([select.getAttribute("hidden"), root.hidden, select.hidden], ["", true, true]);
});

test("a select named by aria-label keeps the group's name in step when it is translated", () => {
  const { select, root, observers } = setup(undefined, "b", { labelledBy: null, label: "Workout" });
  assert.equal(root.getAttribute("aria-label"), "Workout");
  select.setAttribute("aria-label", "Training");
  for (const callback of observers) callback();
  assert.equal(root.getAttribute("aria-label"), "Training");
});
