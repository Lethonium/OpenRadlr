import { test } from "node:test";
import assert from "node:assert/strict";
import { ClientMessages } from "../public/js/net/protocol.js";
import { pacerChoices } from "../public/js/view/startMenu.js";

const loop = { id: "hills", name: "Hills", pacers_wkg: [1.5, 2.2, 3, 4] };
const track = { id: "track" };

test("the Ride menu lists each pace and picking it also picks its loop", () => {
  const options = pacerChoices([track, loop], "ride", track, null);
  assert.deepEqual(options.map((o) => o.label), ["Off", "1.5", "2.2", "3.0", "4.0"]);
  assert.equal(options[0].picked, true);
  assert.equal(options[2].routeId, loop.id);
  assert.equal(pacerChoices([loop], "ride", loop, 2.2)[2].picked, true);
});

test("switching loops clears the pace and other activities and older servers have no picker", () => {
  assert.equal(pacerChoices([loop, track], "ride", track, 2.2)[0].picked, true);
  assert.deepEqual(pacerChoices([track], "ride", track, null), []);
  for (const activity of ["events", "workout", "studio"]) {
    assert.deepEqual(pacerChoices([loop], activity, loop, 2.2), []);
  }
});

test("only a free start sends the selected pace", () => {
  const profile = { name: "Anna", weightKg: 70, routeId: loop.id, pacerWkg: 2.2 };
  assert.equal(ClientMessages.join(profile).pacer_wkg, 2.2);
  for (const extra of [{ pacerWkg: null }, { vehicleCode: "ABC234" }, { resumeToken: "abc" }, { resume: { routeId: loop.id, distanceM: 10 } }, { device: "workout" }]) {
    assert.equal("pacer_wkg" in ClientMessages.join({ ...profile, ...extra }), false);
  }
});
