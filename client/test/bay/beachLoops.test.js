import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { BEACH_LANE, BEACH_ROUND } from "../../public/bay/src/island/roads.js";
import { islandShape } from "../../public/bay/src/island/shape.js";
import { STONE_BRIDGES } from "../../public/bay/src/worlds/crossing/arches.js";
import { BOARD_Y } from "../../public/bay/src/worlds/beach/plan.js";
import { BEACH_LOOP, beachHeightAt, beachPlaceAt } from "../../public/js/bay/beachLoop.js";
import { HOPPING_LOOP, hoppingHeightAt, hoppingPlaceAt } from "../../public/js/bay/hoppingLoop.js";
import { wayOf } from "../../public/js/bay/ways.js";

const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const deck = ({ x, z }) => STONE_BRIDGES.map((bridge) => bridge.deckAt(x, z)).find((y) => y !== null) ?? null;

describe("Beach Round", () => {
  const { length, lane } = BEACH_LOOP;

  test("closes at the harbour, after more than seven kilometres", () => {
    assert.ok(apart(beachPlaceAt(0), beachPlaceAt(length - 0.01)) < 0.1);
    assert.ok(length > 7000 && length < 7300, `${length}`);
    assert.ok(apart(beachPlaceAt(lane), BEACH_LANE.points.at(-1)) < 1);
  });

  test("lies on the ground, and in the dunes on the boards", () => {
    let boards = 0;
    for (let s = 0; s < length; s += 3) {
      const { x, z, kind } = beachPlaceAt(s), over = beachHeightAt(s) - islandShape(x, z);
      if (kind === "deck") { boards++; assert.ok(over > -0.05 && over < BOARD_Y + 0.12, `${s}: ${over}`); } else assert.ok(Math.abs(over) < 0.25, `${s}: ${over}`);
    }
    assert.ok(boards > 150, `${boards}`);
  });

  test("the wheels stand on the boards at the way's own height", () => assert.ok(wayOf("beach-round").solid && beachPlaceAt(350).kind === "deck"));
});

describe("Island Hopping on the way to Beach Island and round it", () => {
  const { length, mouth, tail, isle, isleHome, tailHome, mouthHome, leaves } = HOPPING_LOOP;

  test("comes to every road in its turn", () => {
    assert.ok(length > 19000 && length < 22500, `${length}`);
    const turns = [mouth, tail, isle, isleHome, tailHome, mouthHome, leaves, length];
    for (let i = 1; i < turns.length; i++) assert.ok(turns[i] > turns[i - 1], JSON.stringify(HOPPING_LOOP));
    assert.ok(Math.abs(isleHome - isle - BEACH_ROUND.length) < 25 && Math.abs(isle - tail - BEACH_LANE.length) < 12 && Math.abs(tailHome - isleHome - BEACH_LANE.length) < 12);
  });

  test("goes round Beach Island against Beach Round, on the same line", () => {
    for (let s = 20; s < BEACH_ROUND.length - 20; s += 25) {
      const p = hoppingPlaceAt(isle + s);
      let best = null;
      for (let q = BEACH_LOOP.lane - s - 25; q < BEACH_LOOP.lane - s + 25; q += 0.5) { const o = beachPlaceAt(q); if (!best || apart(o, p) < apart(best, p)) best = o; }
      assert.ok(apart(best, p) < 0.3 && best.dx * p.dx + best.dz * p.dz < -0.9, `${s}: ${apart(best, p)}`);
    }
  });

  test("the wheels stand on both stone bridges, and riders have room there to pass", () => {
    const way = wayOf("island-hopping");
    let over = 0;
    for (let s = tail; s < tailHome; s += 2) {
      const p = hoppingPlaceAt(s), y = deck(p);
      if (y === null) continue;
      over++;
      assert.equal(p.kind, "deck", `${s}`);
      assert.ok(Math.abs(hoppingHeightAt(s) - y) < 0.06, `${s}`);
      for (const lane of [0, 1]) assert.ok(way.aside(lane, s) + 0.35 < Math.min(...STONE_BRIDGES.map((bridge) => bridge.HALF_WIDTH)));
    }
    assert.ok(over > 220, `${over}`);
  });
});
