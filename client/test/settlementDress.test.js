/** `plotBikes`: the bikes leaning by a village house's front wall. */
import assert from "node:assert/strict";
import test from "node:test";
import { EDGE_KINDS, plotBikes, plotEdge } from "../public/js/world/plan/settlements/dress.js";
import { FRONT_GAP } from "../public/js/world/plan/settlements/plan.js";

/** 200 plots facing their street in turn north, east, south and west. */
const plots = Array.from({ length: 200 }, (_, k) => {
  const angle = (k % 4) * (Math.PI / 2);
  const facing = [Math.sin(angle), Math.cos(angle)];
  return { x: k * 30, z: 0, facing, width: 9 + (k % 5), depth: 11 + (k % 3), yaw: Math.atan2(-facing[0], -facing[1]) };
});

/** A spot in the plot's own frame: across (along the front wall from the middle) and out (towards the street). */
const local = (plot, { x, z }) => {
  const [dx, dz] = [x - plot.x, z - plot.z];
  return { across: dx * -plot.facing[1] + dz * plot.facing[0], out: dx * plot.facing[0] + dz * plot.facing[1] };
};

test("about a third of the houses have a bike or two", () => {
  const withBikes = plots.filter((plot, k) => plotBikes(plot, k + 1, { wall: 8 }).length > 0).length / plots.length;
  assert.ok(withBikes >= 0.2 && withBikes <= 0.4, `${withBikes}`);
  assert.ok(plots.some((plot, k) => plotBikes(plot, k + 1, { wall: 8 }).length === 2), "a few have two");
});

test("the same seed parks the same bikes", () => {
  plots.slice(0, 40).forEach((plot, k) => assert.deepEqual(plotBikes(plot, k + 1, { wall: 8 }), plotBikes(plot, k + 1, { wall: 8 })));
});

test("a bike stands inside its plot, in front of the wall, clear of the door", () => {
  plots.forEach((plot, k) => {
    const door = ((k % 7) - 3) * 0.6;
    for (const bike of plotBikes(plot, k + 1, { wall: 8, door })) {
      const { across, out } = local(plot, bike);
      assert.ok(Math.abs(across) < plot.width / 2 - 0.3, `across ${across}`);
      assert.ok(out > plot.depth / 2 - FRONT_GAP && out < plot.depth / 2, `out ${out}`);
      assert.ok(Math.abs(across - door) >= 1.2, `${Math.abs(across - door)} from the door`);
    }
  });
});

test("a bike leans along the wall", () => {
  const plot = plots[1];
  for (const bike of plots.flatMap((p, k) => (p === plot ? plotBikes(p, k + 1, { wall: 8 }) : []))) {
    // A bike's length runs along its local x, which yaw turns to (cos yaw, -sin yaw).
    const along = [Math.cos(bike.yaw), -Math.sin(bike.yaw)];
    assert.ok(Math.abs(along[0] * plot.facing[0] + along[1] * plot.facing[1]) < 1e-9);
  }
});

test("over 200 plots every front edge occurs, and at most a third stand open", () => {
  const kinds = plots.map((plot, k) => plotEdge(plot, k + 1, Math.floor(k / 8) + 1).kind);
  for (const kind of EDGE_KINDS) assert.ok(kinds.includes(kind), kind);
  assert.ok(kinds.filter((kind) => kind === "open").length <= plots.length / 3);
});

test("neighbours on one street mostly keep the same front edge, so the street reads as planned", () => {
  let same = 0;
  for (let k = 1; k < plots.length; k += 1) {
    if (Math.floor(k / 8) !== Math.floor((k - 1) / 8)) continue;
    if (plotEdge(plots[k], k + 1, Math.floor(k / 8) + 1).kind === plotEdge(plots[k - 1], k, Math.floor(k / 8) + 1).kind) same += 1;
  }
  const pairs = plots.length - Math.ceil(plots.length / 8);
  assert.ok(same / pairs >= 0.6, `${same} of ${pairs}`);
});
