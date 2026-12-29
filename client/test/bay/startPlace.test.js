import assert from "node:assert/strict";
import { before, describe, test } from "node:test";

import { onMap, walkPicture } from "../../public/js/bay/bayMap.js";
import { WALK_STARTS, startPlace, walkStart, walkStartId, travel } from "../../public/js/bay/startPlace.js";
import { areaAt, GRID } from "../../public/bay/src/island/grid.js";
import { BIKES } from "../../public/bay/src/worlds/village/plan.js";
import { LANDING_BIKES } from "../../public/bay/src/worlds/forest/plan.js";
import { HARBOUR_BIKES } from "../../public/bay/src/worlds/harbour/plan.js";
import { BAR, PORT_BIKES } from "../../public/bay/src/worlds/port/plan.js";
import { fieldOf } from "./land.js";

test("a walk can start at a place on the island", () => {
  assert.deepEqual(startPlace("?at=-2640,1180"), { x: -2640, z: 1180 });
  assert.deepEqual(startPlace("?world=bay&at=-900.5,-400"), { x: -900.5, z: -400 });
});

test("a start place can be anywhere on the islands' grid, up to its edges", () => {
  for (const [x, z] of [[GRID.x0 + 1, GRID.z0 + 1], [GRID.x1 - 1, GRID.z1 - 1]]) assert.deepEqual(startPlace(`?at=${x},${z}`), { x, z });
  for (const [x, z] of [[GRID.x0, 0], [GRID.x1, 0], [0, GRID.z0], [0, GRID.z1]]) assert.equal(startPlace(`?at=${x},${z}`), null, `${x},${z}`);
});

test("a start place outside the island or not a number is ignored", () => {
  for (const search of ["?at=9999,0", "?at=x", "?at=5", "?at=,", "?at=1,2,3", "?at=", "", "?at=Infinity,0"]) assert.equal(startPlace(search), null, search);
});

test("the map keeps people beyond its picture at its edge", () => {
  const bay = walkPicture({ x: 0, z: 0 });
  assert.deepEqual(onMap(bay, bay, 200), [100, 100]);
  const [left, bottom] = onMap(bay, { x: -2700, z: 5000 }, 200);
  assert.ok(left >= 0 && left < 8);
  assert.ok(bottom <= 200 && bottom > 192);
});

test("the map shows the land around the walker, wherever a walk starts", () => {
  for (const { id, at } of WALK_STARTS) {
    const [x, y] = onMap(walkPicture(at ?? { x: 0, z: 0 }), at ?? { x: 0, z: 0 }, 100);
    assert.ok(x > 8 && x < 92 && y > 8 && y < 92, `${id}: ${x}, ${y}`);
  }
});

test("anywhere on Bay Island it is the map of the whole island, far out at sea the one of all islands", () => {
  const places = { "the bay": [100, -50], "the northern tip": [670, -1140], "the high bridge's end": [-640, 370], "the timber bridge's end": [-140, 1100], "the windmill": [474, -108] };
  for (const [place, [x, z]] of Object.entries(places)) assert.equal(walkPicture({ x, z }).src, "bay/bay-island.jpg", place);
  assert.equal(walkPicture({ x: 9000, z: 9000 }).src, "bay/hopping.jpg");
});

describe("the places a walk can start from", () => {
  const places = WALK_STARTS.filter(({ at }) => at), fields = {};
  before(async () => { for (const { at } of places) { const { id } = areaAt(at.x, at.z); fields[id] ??= await fieldOf(id); } });

  test("the bay comes first and is where a walk begins as ever", () => {
    assert.equal(WALK_STARTS[0].id, "bay");
    assert.equal(walkStart("bay"), null);
    assert.equal(walkStart("no-such-place"), null);
    assert.equal(walkStart("port"), places.find(({ id }) => id === "port").at);
  });

  test("a remembered start counts only while there is such a place", () => {
    assert.equal(walkStartId("village"), "village");
    for (const saved of [null, "", "no-such-place"]) assert.equal(walkStartId(saved), "bay");
  });

  test("every other one is dry, level ground a few steps from a bicycle", () => {
    const bikes = [...BIKES, ...PORT_BIKES, ...LANDING_BIKES, ...HARBOUR_BIKES];
    assert.deepEqual(places.map(({ id }) => id), ["port", "village", "forest", "harbour"]);
    for (const { id, at: { x, z } } of places) {
      const height = (u, v) => fields[areaAt(x, z).id].heightAt(x + u, z + v), y = height(0, 0), away = Math.min(...bikes.map((b) => Math.hypot(b.x - x, b.z - z)));
      assert.ok(y > 0.8, `${id}: ${y} m above the sea`);
      for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) assert.ok(Math.abs(height(u, v) - y) < 0.4, `${id}: ${height(u, v) - y} m`);
      assert.ok(away > 1.5 && away < 9, `${id}: ${away} m to a bicycle`);
    }
  });

  test("the port is first seen from outside the quay bar: neither the person nor the camera behind them is under its roof", () => {
    const { x, z, yaw } = walkStart("port"), roof = Math.hypot(BAR.w, BAR.l) / 2;
    for (const back of [0, 4.5]) assert.ok(Math.hypot(x + Math.sin(yaw) * back - BAR.x, z + Math.cos(yaw) * back - BAR.z) > roof + 0.5, `${back} m behind`);
  });
});

describe("going to another place", () => {
  const spawn = { x: 1, z: 2, yaw: 3, y: 4 };
  const visit = async (id) => {
    const said = [];
    await travel({ def: { spawn }, goTo: async (at, onShare) => (onShare(1), said.push(at)), backToJetty: () => said.push("jetty") }, id, (share) => said.push(share));
    return said;
  };

  test("the land there is built and told", async () => assert.deepEqual(await visit("village"), [1, walkStart("village")]));

  test("the bay also puts the kayak back at its jetty", async () => assert.deepEqual(await visit("bay"), [1, spawn, "jetty"]));
});
