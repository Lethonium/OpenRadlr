import { test } from "node:test";
import assert from "node:assert/strict";
import { rideModes, chooseRideMode, addonsShown } from "../public/js/view/deviceSetup.js";
import { riderName } from "../public/js/view/panels.js";
import { rideFileFormats } from "../public/js/view/rideFiles.js";
import { rideRows } from "../public/js/view/profilePage.js";
import { eventRows } from "../public/js/view/events.js";

test("a Bluetooth rider can explicitly choose a strap alone", () => {
  const modes = rideModes({ info: {}, bluetooth: true });
  assert.equal(chooseRideMode("hr", modes, true), "hr");
  assert.deepEqual(addonsShown("hr", true), { hr: true, controller: false, meter: false });
  assert.ok(!rideModes({ info: {}, bluetooth: false }).some((mode) => mode.id === "hr"));
});

test("an estimated ride is marked for other riders and in the history without file exports", () => {
  const ride = { name: "Anna", device: "hr", startedAt: 1000, durationS: 600, distanceM: 1500 };
  assert.match(riderName(ride), /Anna.*HR/);
  assert.equal(rideRows([ride], [], {})[0].device, "hr");
  assert.deepEqual(rideFileFormats(ride), []);
});

test("a rider with estimated power can enter group rides only", () => {
  const events = ["race", "group_ride"].map((kind) => ({ id: kind, kind, phase: "lobby", starts_at_s: 50 }));
  const rows = eventRows({ events, now_s: 30 }, 0, { canRace: false });
  assert.deepEqual(rows.map((r) => r.joinable), [false, true]);
});
