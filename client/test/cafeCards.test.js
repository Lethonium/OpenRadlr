import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cafeCard, crossedCafe, loadCafeStamps, stampCafe } from "../public/js/profile/cafeCards.js";
import { RoadNetwork } from "../public/js/route/network.js";
import { tinyNetworkFile } from "./helpers.js";

const network = new RoadNetwork(tinyNetworkFile());
const approach = { edge: "west-road", dir: 1, offset: 498, odometer: 9998 };
const exit = { edge: "south-road", dir: 1, offset: 3, odometer: 10003 };

test("riding back through the start counts at exactly 10 km", () => {
  assert.equal(crossedCafe(network, approach, exit, 10003)?.name, "Tiny Café");
});

test("reaching 10 km just after passing the café is too late", () => {
  assert.equal(crossedCafe(network, approach, exit, 10002), null);
});

test("riding the other way or turning back at the café counts", () => {
  const back = { ...approach, edge: "south-road", dir: -1 };
  assert.equal(crossedCafe(network, back, { ...exit, edge: "west-road", dir: -1 }, 10003)?.id, "cafe");
  assert.equal(crossedCafe(network, back, exit, 10003)?.id, "cafe");
});

test("joining at a café, staying there and crossing ordinary junctions earn nothing", () => {
  assert.equal(crossedCafe(network, null, exit, 10003), null);
  assert.equal(crossedCafe(network, exit, exit, 10003), null);
  assert.equal(crossedCafe(network, { ...approach, edge: "south-road" }, { ...exit, edge: "diagonal" }, 10003), null);
});

test("a jump across a café or an odometer reset is not a visit", () => {
  assert.equal(crossedCafe(network, { ...approach, offset: 400 }, exit, 10003), null);
  assert.equal(crossedCafe(network, approach, { ...exit, odometer: 10100 }, 10100), null);
  assert.equal(crossedCafe(network, approach, { ...exit, odometer: 3 }, 10003), null);
  assert.equal(crossedCafe(network, approach, { ...exit, edge: "diagonal" }, 10003), null);
});

const day = 86_400_000;
test("a stamp lasts across reloads and blocks only that café on that UTC day", () => {
  const first = stampCafe({}, "valley-cafe", day);
  const loaded = loadCafeStamps({ getItem: () => JSON.stringify(first) });
  assert.equal(stampCafe(loaded, "valley-cafe", day * 2 - 1), null);
  const both = stampCafe(loaded, "hill-cafe", day);
  assert.equal(cafeCard(both, "hill-cafe").count, 1);
  assert.equal(cafeCard(both, "valley-cafe").count, 1);
  assert.equal(cafeCard(stampCafe(both, "valley-cafe", day * 2), "valley-cafe").count, 2);
});

test("each island café has a name and its own reward, unlocked on the fifth distinct day", () => {
  const valley = new RoadNetwork(JSON.parse(readFileSync(new URL("../../routes/maps/valley.json", import.meta.url))));
  const unlocked = new Set();
  for (const { id, name } of valley.cafes()) {
    assert.ok(name);
    let stamps = {};
    for (const d of [1, 3, 4, 8, 10]) {
      assert.equal(cafeCard(stamps, id).unlocked, false);
      stamps = stampCafe(stamps, id, day * d);
    }
    const card = cafeCard(stamps, id);
    assert.equal(card.unlocked, true);
    assert.equal(card.count, 5);
    assert.ok(card.reward);
    unlocked.add(card.reward);
    assert.equal(stampCafe(stamps, id, day * 11), null);
  }
  assert.equal(unlocked.size, valley.cafes().length);
});

test("broken or duplicated stamps cannot unlock a reward", () => {
  assert.deepEqual(loadCafeStamps({ getItem: () => "{" }), {});
  const stamps = loadCafeStamps({ getItem: () => '{"cafe":[1,1,1,1,"2",null],"other":true}' });
  assert.equal(cafeCard(stamps, "cafe").count, 1);
  assert.equal(cafeCard(stamps, "other").count, 0);
});

test("a road ridden off route keeps its fractional length up to the café", () => {
  const file = tinyNetworkFile();
  file.edges.find((e) => e.id === "west-road").points[0][1] += 0.4;
  const roads = new RoadNetwork(file);
  const last = { ...approach, offset: 500.3, odometer: 9999.9 };
  assert.equal(crossedCafe(roads, last, exit, 10003)?.id, "cafe");
});

test("a short teleport with only one metre on the odometer is skipped", () => {
  assert.equal(crossedCafe(network, { ...approach, offset: 480, odometer: 10002 }, exit, 10003), null);
});
