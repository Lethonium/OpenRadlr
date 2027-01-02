/** What the island shows of its woods and houses where an area is not held in full (bay/src/island/farThings.js, crowns.js). */
import assert from "node:assert/strict";
import { test } from "node:test";

import { makeArea } from "../../public/bay/src/island/areaMaker.js";
import { crownsAt, decodeCrowns, encodeCrowns } from "../../public/bay/src/island/crowns.js";
import { FarThings, houseForms } from "../../public/bay/src/island/farThings.js";
import { LAYOUTS } from "../../public/bay/src/island/layouts.js";
import { sowArea } from "../../public/bay/src/island/sow.js";
import { fieldOf, readGround } from "./land.js";

const bytes = await readGround("crowns");
const crowns = await decodeCrowns(bytes);
const places = (list) => new Set(list.map(({ x, z }) => `${Math.round(x / 2)},${Math.round(z / 2)}`));
const near = (all, { x, z }) => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (all.has(`${Math.round(x / 2) + i},${Math.round(z / 2) + j}`)) return true; return false; };

test("every wood that is grown up close is also there from afar, tree by tree", async () => {
  for (const id of Object.keys(LAYOUTS)) {
    const { trees } = sowArea(LAYOUTS[id], await fieldOf(id), {}), far = crowns[id], there = places(trees);
    assert.equal(far.length, trees.length, id);
    assert.equal(far.filter((t) => !near(there, t)).length, 0, id);
  }
});

test("a weaker device sees the same few trees from afar as up close", async () => {
  const id = "mountain", { trees } = sowArea(LAYOUTS[id], await fieldOf(id), { veg: 0.22, detail: 0.35 }), far = crownsAt(crowns[id], 0.22), there = places(trees);
  assert.ok(Math.abs(far.length - trees.length) < trees.length * 0.03, `${far.length} of ${trees.length}`);
  assert.ok(far.filter((t) => !near(there, t)).length < trees.length * 0.03);
});

test("a tree keeps its kind, place, size, turn and colour in the file", async () => {
  const tree = { v: 9, x: 100.4, y: 123.4, z: -900.7, s: 1.13, yaw: 2.2, col: [0.92, 0.96, 0.82], lot: 0.4 };
  const [got] = (await decodeCrowns(await encodeCrowns({ "north-islets": [tree] })))["north-islets"];
  assert.equal(got.v, 9);
  for (const [key, off] of [["x", 0.2], ["z", 0.2], ["y", 0.05], ["s", 0.01], ["yaw", 0.03]]) assert.ok(Math.abs(got[key] - tree[key]) <= off, `${key} ${got[key]}`);
  got.col.forEach((value, i) => assert.ok(Math.abs(value - tree.col[i]) < 0.02, `colour ${value}`));
});

test("the woods from afar are a small download", () => assert.ok(bytes.length < 300_000, `${bytes.length} bytes`));

test("without that file, or with a broken one, the island has its far form but no woods on it", async () => {
  const read = (answer) => async (id) => (id === "crowns" ? answer() : readGround(id));
  for (const answer of [() => { throw new Error("status 404"); }, () => new Uint8Array(40)]) assert.deepEqual((await makeArea("island", { readFile: read(answer) })).crowns, {});
});

test("a house from afar is as wide, deep and high as the one up close, and stands where it stands", () => {
  const g = houseForms([{ x: 100, y: 20, z: 50, yaw: 0, w: 8, l: 6, h: 5, ridge: "x" }]);
  g.computeBoundingBox(); const { min, max } = g.boundingBox;
  assert.ok(Math.abs(max.x - min.x - 8) < 1.2 && Math.abs(max.z - min.z - 6) < 1.2, "outline");
  assert.ok(max.y > 25 && max.y < 28 && min.y < 18, `from ${min.y} to ${max.y}`);
  assert.ok(Math.abs((min.x + max.x) / 2 - 100) < 0.1);
});

test("woods and houses from afar make way for the real ones when these appear", () => {
  const made = [], ctx = { quality: { veg: 1 } }, wood = { distant: (trees) => (made.push(trees.length), { visible: true, levels: { update() {} }, dispose() {} }) };
  const far = new FarThings(ctx, { village: crowns.village }, { village: LAYOUTS.village }, wood), [trees, houses, bridge] = far.of("village");
  assert.deepEqual(made, [crowns.village.length]);
  far.setNear("village", 0.4); assert.ok(trees.visible && houses.visible && bridge.visible);
  far.setNear("village", 0.6); assert.ok(!trees.visible && !houses.visible && !bridge.visible);
  far.setNear("bay", 1); // nothing of it here: it is always there in full
});
