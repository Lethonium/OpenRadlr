import { test } from "node:test";
import assert from "node:assert/strict";
import { createPosterLayer } from "../../public/js/video/posterLayer.js";
import { slotUv } from "../../public/js/view3d/posters/paint.js";

const route = { signedGap: (from, to) => to - from };
const board = (distance) => ({ kind: "general", distance, position: [distance, 0, 5], yaw: 0 });
const BOARDS = [board(100), board(500), board(2000)];
const quads = (layer) => layer.object.children[0].geometry.drawRange.count / 6;

test("nothing is drawn before the posters arrive", () => {
  const layer = createPosterLayer(BOARDS);
  layer.update(90, route);
  assert.equal(layer.object.visible, false);
});

test("only the boards just behind and ahead of the shown road get their posters", () => {
  const layer = createPosterLayer(BOARDS);
  layer.setPosters({ width: 8, height: 8 }, [0, 1, 2]);
  layer.update(90, route);
  assert.deepEqual([layer.object.visible, quads(layer)], [true, 1]);
  layer.update(300, route);
  assert.equal(quads(layer), 1);
  assert.equal(layer.object.children[0].geometry.getAttribute("position").getX(0) > 400, true);
  layer.update(1000, route);
  assert.equal(quads(layer), 0);
});

test("each poster shows its slot of the atlas", () => {
  const layer = createPosterLayer(BOARDS);
  layer.setPosters({ width: 8, height: 8 }, [5, 3, 1]);
  layer.update(400, route);
  const uv = layer.object.children[0].geometry.getAttribute("uv");
  const [u0, v0] = slotUv(3);
  assert.deepEqual([uv.getX(0), uv.getY(0)].map((v) => Math.round(v * 1e4) / 1e4), [u0, v0].map((v) => Math.round(v * 1e4) / 1e4));
});
