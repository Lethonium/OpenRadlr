import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { WalkHud } from "../../public/js/bay/walkHud.js";
import { fakeDoc } from "../fakeDom.js";

const html = readFileSync(new URL("../../public/index.html", import.meta.url), "utf8");
const section = html.slice(html.indexOf('<section id="walk"'), html.indexOf('<section id="ride"'));

function setup() {
  const doc = fakeDoc();
  const parts = {};
  const part = (name) => {
    if (!parts[name]) {
      const el = (parts[name] = doc.createElement("div"));
      const classes = new Set();
      el.classList = { toggle: (cls, on) => (on ? classes.add(cls) : classes.delete(cls)), contains: (cls) => classes.has(cls) };
    }
    return parts[name];
  };
  const root = Object.assign(doc.createElement("section"), { querySelector: (selector) => part(selector.match(/"(.+)"/)[1]), querySelectorAll: () => [] });
  const timers = [];
  const said = [];
  const hud = new WalkHud(root, {
    onCommand: (name) => said.push(name),
    onHold: () => {},
    t: (key) => key,
    tn: (key, n) => `${n} ${key}`,
    timers: { setTimeout: (run) => timers.push(run), clearTimeout: (id) => (timers[id - 1] = null) },
  });
  return { hud, part, root, timers, said };
}

test("the page has every part the walk writes to", () => {
  for (const name of ["view", "labels", "people", "status", "prompt", "prompt-text", "keys", "sail", "sail-course", "sail-amount", "wind", "jump", "dive", "lamp", "stick", "knob", "notice", "map", "map-canvas", "menu"]) {
    assert.ok(section.includes(`data-walk="${name}"`), name);
  }
});

test("a button on the screen is a command", () => {
  const { root, said } = setup();
  root.fire("click", { target: { closest: () => ({ dataset: { walkDo: "map" } }) } });
  assert.deepEqual(said, ["map"]);
});

test("the prompt names what the action key does, and goes when there is nothing to do", () => {
  const { hud, part } = setup();
  hud.prompt("takeKayak");
  assert.equal(part("prompt").hidden, false);
  assert.equal(part("prompt-text").textContent, "walk.action.takeKayak");
  hud.prompt(null);
  assert.equal(part("prompt").hidden, true);
});

test("without a connection the status replaces the counts", () => {
  const { hud, part } = setup();
  hud.status("lost");
  assert.equal(part("people").hidden, true);
  assert.equal(part("status").textContent, "walk.status.lost");
  hud.status("joined");
  assert.equal(part("people").hidden, false);
  assert.equal(part("status").hidden, true);
});

test("under sail the card shows the sail, the course and the wind", () => {
  const { hud, part } = setup();
  hud.sail({ hoisted: 60, course: "across", wind: 1 });
  assert.equal(part("sail-amount").textContent, "60 %");
  assert.equal(part("sail-course").textContent, "walk.sail.across");
  assert.equal(part("wind").style.transform, "rotate(1.00rad)");
  hud.sail(null);
  assert.equal(part("sail").hidden, true);
});

test("a notice goes by itself, and a second one stays its full time", () => {
  const { hud, part, timers } = setup();
  hud.notice("mast");
  hud.notice("openSea");
  assert.equal(timers[0], null);
  assert.equal(part("notice").textContent, "walk.notice.openSea");
  timers[1]();
  assert.equal(part("notice").hidden, true);
});
