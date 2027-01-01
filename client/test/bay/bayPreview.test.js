import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { WALK_PICTURES, pictureFrame, pictureOf } from "../../public/js/view/bayPreview.js";

const ROUTE = [[-250, -260], [460, -260], [460, 285], [-250, 285]];

for (const [width, height] of [[680, 300], [300, 300], [320, 480], [1200, 420]]) {
  test(`the whole route is in view at ${width} × ${height}`, () => {
    const { toScreen } = pictureFrame(ROUTE, width, height);
    for (const [x, z] of ROUTE) {
      const [px, py] = toScreen(x, z);
      assert.ok(px >= 0 && px <= width && py >= 0 && py <= height, `${px}, ${py}`);
    }
  });
}

test("a picture of the whole island lies where the island is", () => {
  const island = { x: -1280, z: 0, size: 3840 };
  const { x, y, size, toScreen } = pictureFrame([[-20, 1262], [-1280, -1265]], 680, 300, island);
  assert.deepEqual(toScreen(-1280, 0).map(Math.round), [x + size / 2, y + size / 2].map(Math.round));
  assert.deepEqual(toScreen(-3200, -1920).map(Math.round), [x, y].map(Math.round));
});

test("the picture's middle is the bay's middle", () => {
  const { x, y, size, toScreen } = pictureFrame(ROUTE, 680, 300);
  assert.deepEqual(toScreen(0, 0).map(Math.round), [x + size / 2, y + size / 2].map(Math.round));
});

for (const id of ["the-climb", "over-the-bridge", "forest-round", "beach-round", "island-hopping", "grand-tour"]) {
  test(`the picture for ${id} shows all of the route`, () => {
    const { points } = JSON.parse(readFileSync(new URL(`../../../routes/${id}.json`, import.meta.url)));
    const { x, z, size } = pictureOf(id), out = points.filter(([px, py]) => !(Math.max(Math.abs(px - x), Math.abs(-py - z)) < size * 0.45));
    assert.ok(points.length > 50);
    assert.deepEqual(out, []);
  });
}

for (const id of ["bay", "the-climb", "over-the-bridge", "forest-round", "beach-round", "island-hopping", "grand-tour"]) {
  test(`the picture ${id} is shown on exists and is small enough for a menu`, () => {
    const { size } = statSync(new URL(`../../public/${pictureOf(id).src}`, import.meta.url));
    assert.ok(size > 20_000 && size < 400_000, `${size} bytes`);
  });
}

test("the walk's maps exist and are small enough for a phone", () => {
  for (const { src } of WALK_PICTURES) {
    const { size } = statSync(new URL(`../../public/${src}`, import.meta.url));
    assert.ok(size > 20_000 && size < 400_000, `${src}: ${size} bytes`);
  }
});
