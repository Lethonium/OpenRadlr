import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { RouteGeometry } from "../public/js/route/geometry.js";
import { SoloRide } from "../public/js/ride/soloRide.js";
import { sourceHash } from "../public/vendor/soloPhysics.js";

test("the solo module matches the simulation source and adapter", () => {
  const hash = createHash("sha256");
  for (const path of ["server/crates/sim/src/physics.rs", "tools/solo-physics.rs"]) {
    hash.update(readFileSync(new URL("../../" + path, import.meta.url)));
  }
  assert.equal(hash.digest("hex"), sourceHash, "regenerate with tools/solo-physics.sh");
});

function ride({ start = 0, loop = false } = {}) {
  let time = 0;
  const route = new RouteGeometry({ id: "local", lanes: 4, loop, points: [[0, 0, 0], [1000, 0, 40], [2000, 0, 0]] });
  const session = new SoloRide({ route, now: () => time });
  const states = [];
  const grades = [];
  let finishes = 0;
  session.on("state", (state) => states.push(state));
  session.on("resistance", ({ grade_percent }) => grades.push(grade_percent));
  session.on("finish", () => finishes++);
  const riderId = session.join({ weightKg: 75, name: "Alex", resume: { routeId: route.id, distanceM: start } });
  const tick = (power = 240) => {
    time += 0.25;
    session.sendTelemetry({ power, cadence: 80 });
    return states.at(-1).riders[0];
  };
  return { session, tick, grades, states, riderId, finishes: () => finishes };
}

test("trainer input moves just the local rider and the GPX grade returns to the trainer", () => {
  const { tick, grades, riderId, session } = ride();
  const me = tick();
  assert.equal(me.id, riderId);
  assert.equal(me.route, "local");
  assert.ok(me.distance > 0 && me.speed > 0);
  assert.ok(Math.abs(grades[0] - 4) < 1e-6);
  assert.equal(session.physics.mass_kg, 85);
  assert.equal(session.physics.cda_m2, 0.4);
});

test("a pause stops the bike until resume, and leaving stops all states", () => {
  const { session, tick, states } = ride();
  const me = tick();
  session.pause();
  assert.equal(tick().distance, me.distance);
  session.resume();
  assert.ok(tick().distance > me.distance);
  session.leave();
  tick();
  assert.equal(states.length, 3);
});

test("an open ride publishes the last metre before finishing exactly once", () => {
  const { tick, finishes } = ride({ start: 1999.99 });
  assert.equal(tick().distance, 2000);
  tick();
  assert.equal(finishes(), 1);
});

test("an imported loop carries on across its start", () => {
  const { tick, finishes } = ride({ start: 3999.99, loop: true });
  assert.ok(tick().distance < 1);
  assert.equal(finishes(), 0);
});
