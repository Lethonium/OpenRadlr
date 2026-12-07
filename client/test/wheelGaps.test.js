import { test } from "node:test";
import assert from "node:assert/strict";

import { RouteGeometry } from "../public/js/route/geometry.js";
import { WHEEL_GAP, wheelGaps } from "../public/js/view3d/wheelGaps.js";

const route = new RouteGeometry({ id: "sq", name: "sq", lanes: 2, seed: 1, points: [[0, 0, 0], [100, 0, 0], [100, 100, 0], [0, 100, 0]] });
const me = { id: 1, distance: 50 };
const near = (a, b) => Math.abs(a - b) < 1e-9;

test("a rider 3 m ahead shows the gap between the wheels", () => {
  const [gap] = wheelGaps(route, me, [me, { id: 2, distance: 53 }]);
  assert.equal(gap.rider.id, 2);
  assert.ok(near(gap.gapM, 3 - WHEEL_GAP.bikeM));
});

test("riders behind, further than 10 m, ghosts and in vehicles get no tag", () => {
  const riders = [{ id: 2, distance: 48 }, { id: 3, distance: 50 + WHEEL_GAP.bikeM + 10.5 }, { id: 4, distance: 52, ghost: true }, { id: 5, distance: 52, vehicle: { kind: "tandem" } }];
  assert.deepEqual(wheelGaps(route, me, riders), []);
});

test("on a loop a rider just past the line counts as ahead", () => {
  const [gap] = wheelGaps(route, { id: 1, distance: route.length - 1 }, [{ id: 2, distance: 2 }]);
  assert.ok(near(gap.gapM, 3 - WHEEL_GAP.bikeM));
});

test("a rider on another route gets no tag", () => {
  assert.deepEqual(wheelGaps(route, me, [{ id: 2, distance: 53, route: "other" }]), []);
});

test("the list is reused from frame to frame", () => {
  const out = [];
  assert.equal(wheelGaps(route, me, [{ id: 2, distance: 53 }], out), out);
  wheelGaps(route, me, [], out);
  assert.equal(out.length, 0);
});

test("riding another route than the drawn one, or the road network, I get no tags", () => {
  assert.deepEqual(wheelGaps(route, { ...me, route: "other" }, [{ id: 2, distance: 53, route: "other" }]), []);
  assert.deepEqual(wheelGaps(route, { ...me, route: null }, [{ id: 2, distance: 53, route: null }]), []);
});
