import { test } from "node:test";
import assert from "node:assert/strict";
import { seenBoards } from "../../public/js/video/boardSight.js";

const route = { signedGap: (from, to) => to - from };
const board = (distance) => ({ distance, position: [distance, 0, 5], yaw: 0 });
const BOARDS = [board(100), board(200), board(1000), board(50)];
const flat = { height: () => 0, boxes: [] };
const eye = [40, 2, 0];

test("boards in reach on open ground are seen", () => {
  assert.deepEqual(seenBoards(eye, 40, BOARDS, route, flat), [0, 1, 3]);
});

test("a board behind a hill is not", () => {
  const hill = { height: (x) => (x > 120 && x < 180 ? 20 : 0), boxes: [] };
  assert.deepEqual(seenBoards(eye, 40, BOARDS, route, hill), [0, 3]);
});
