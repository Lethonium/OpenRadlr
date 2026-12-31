import { test } from "node:test";
import assert from "node:assert/strict";
import { createHostDialog, hostedRows, hostingErrorText, localInput, renderHostedList } from "../public/js/view/hostedEvents.js";
import { HostingError } from "../public/js/ride/hostedEvents.js";
import { fakeDoc, fakeEl } from "./fakeDom.js";

const NOW_S = Date.UTC(2026, 11, 24, 17, 0) / 1000;
const routes = [{ id: "hills", name: "Rolling Hills" }, { id: "coast", name: "Coast Road" }];
const event = (patch = {}) => ({
  id: "hosted-ABCDEFGH", code: "ABCDEFGH", name: "Christmas ride", host: "Anna", kind: "group_ride", route_id: "hills",
  distance_m: 20_000, starts_at_s: NOW_S + 5400, phase: "upcoming", entrants: 0, saved: true, mine: false, ...patch,
});
const row = (patch, context = {}) => hostedRows([event(patch)], { nowS: NOW_S, nowMs: NOW_S * 1000, routes, locale: "en-GB", timeZone: "UTC", ...context })[0];

test("a race that still waits after its planned start can be joined, with no countdown", () => {
  const late = row({ kind: "race", phase: "lobby", starts_at_s: NOW_S - 60 });
  assert.equal(late.joinable, true);
  assert.doesNotMatch(late.detail, /\(/);
});

test("a row says what, where, when, how far and who hosts it", () => {
  assert.equal(row().detail, "Group ride · Rolling Hills · Thu 24 Dec, 18:30 (in 1:30:00) · 20.0 km · hosted by Anna");
});

test("more than a day ahead there is no countdown", () => {
  assert.match(row({ starts_at_s: NOW_S + 3 * 86_400 }).detail, /Sun 27 Dec, 17:00 ·/);
});

test("the start is shown on this device's clock", () => {
  assert.match(row({}, { nowMs: (NOW_S - 600) * 1000 }).detail, /18:20 \(in 1:30:00\)/);
});

for (const [name, patch, context, joinable] of [
  ["before the lobby", {}, {}, false],
  ["in the lobby", { phase: "lobby" }, {}, true],
  ["a running group ride", { phase: "running" }, {}, true],
  ["a running race", { phase: "running", kind: "race" }, {}, false],
  ["a race without a power source", { phase: "lobby", kind: "race" }, { canRace: false }, false],
  ["entered already", { phase: "lobby" }, { enteredId: "hosted-ABCDEFGH" }, false],
]) {
  test(`joinable, ${name}: ${joinable}`, () => assert.equal(row(patch, context).joinable, joinable));
}

function drawn(patch, context) {
  const list = fakeEl("ul");
  const calls = [];
  const actions = Object.fromEntries(["onJoin", "onLeave", "onSignUp", "onShare", "onDrop"].map((name) => [name, (one) => calls.push([name, one.code])]));
  const draw = (next, ctx) => renderHostedList(list, [row(next, ctx)], actions, fakeDoc());
  draw(patch, context);
  const buttons = () => list.all().filter((el) => el.tagName === "BUTTON");
  return { list, calls, draw, buttons, labels: () => buttons().map((el) => el.textContent) };
}

test("a ride from a link offers to sign up", () => {
  assert.deepEqual(drawn({ saved: false }).labels(), ["Sign up"]);
});

test("a guest can share the ride or drop out", () => {
  assert.deepEqual(drawn().labels(), ["Share link", "Not going"]);
});

test("the open lobby offers to join first", () => {
  assert.equal(drawn({ phase: "lobby" }).labels()[0], "Join");
});

test("the host calls it off with a second tap", () => {
  const { buttons, calls } = drawn({ mine: true });
  const callOff = buttons()[1];
  callOff.fire("click");
  assert.deepEqual([calls.length, callOff.textContent], [0, "Call off for everyone?"]);
  callOff.fire("click");
  assert.deepEqual(calls, [["onDrop", "ABCDEFGH"]]);
});

test("the countdown leaves the buttons in place", () => {
  const { buttons, draw } = drawn();
  const [before] = buttons();
  draw({ starts_at_s: NOW_S + 60 });
  assert.equal(buttons()[0], before);
});

test("a refused start names the next free one", () => {
  const error = new HostingError("route_busy", { free_at_s: NOW_S });
  assert.match(hostingErrorText(error, { locale: "en-GB", timeZone: "UTC" }), /Thu 24 Dec, 17:00/);
});

function dialog(host) {
  const doc = fakeDoc();
  const els = Object.fromEntries(["root", "form", "kind", "route", "length", "start", "name", "error", "cancel", "go"].map((name) => [name, doc.createElement("div")]));
  els.root.hidden = true;
  els.name.value = "";
  const hosted = [];
  const nowMs = NOW_S * 1000;
  const sheet = createHostDialog({ els, stack: { push: () => () => {} }, routes: () => routes, skewS: () => 10, host, onHosted: (one) => hosted.push(one), now: () => nowMs, doc });
  const submit = async () => {
    els.form.fire("submit", { preventDefault() {} });
    await new Promise((resolve) => setImmediate(resolve));
  };
  return { els, sheet, submit, hosted, nowMs };
}

test("the sheet sends the picked route, 20 km and the start on the server's clock", async () => {
  const sent = [];
  const { els, sheet, submit, hosted, nowMs } = dialog(async (request) => (sent.push(request), "event"));
  sheet.open("coast");
  els.start.value = localInput(new Date(nowMs + 3_600_000));
  await submit();
  assert.deepEqual(sent, [{ kind: "group_ride", route_id: "coast", distance_m: 20_000, starts_at_s: NOW_S + 3610 }]);
  assert.deepEqual([hosted, sheet.isOpen], [["event"], false]);
});

test("the sheet opens at its top, also after it was scrolled", () => {
  const { els, sheet } = dialog(async () => "event");
  els.form.scrollTop = 300;
  sheet.open("hills");
  assert.equal(els.form.scrollTop, 0);
});

test("a refusal keeps the sheet open and says why", async () => {
  const { els, sheet, submit } = dialog(async () => {
    throw new HostingError("too_many");
  });
  sheet.open("hills");
  await submit();
  assert.deepEqual([sheet.isOpen, els.error.hidden, els.go.disabled], [true, false, false]);
});
