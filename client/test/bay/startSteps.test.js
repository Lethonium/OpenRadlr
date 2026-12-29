import assert from "node:assert/strict";
import { test } from "node:test";

import { shares } from "../../public/bay/src/core/shares.js";
import { startSteps } from "../../public/js/bay/startSteps.js";

/** What the loading screen shows for a start. */
function shown(outside) {
  const steps = [];
  const { build, land } = startSteps((id, share) => steps.push([id, share]), outside);
  build("modules", 0);
  build("warm", 0.9);
  if (outside) for (const share of [0, 0.5, 1]) land(share);
  return steps;
}

test("a start in the bay shows the bay's own steps", () => {
  assert.deepEqual(shown(false), [["modules", 0], ["warm", 0.9]]);
});

test("a start elsewhere goes on with the land there, and the bar never goes back", () => {
  const steps = shown(true);
  assert.deepEqual(steps.map(([id]) => id), ["modules", "warm", "land", "land", "land"]);
  const shares = steps.map(([, share]) => share);
  assert.deepEqual(shares, shares.toSorted((a, b) => a - b));
  assert.equal(shares.at(-1), 1);
});

test("the bar gives the long steps more of itself: the ground and warming up", () => {
  const steps = ["modules", "terrain", "water", "people", "warm"], starts = shares(steps);
  const width = (id) => (starts[steps.indexOf(id) + 1] ?? 1) - starts[steps.indexOf(id)];
  assert.equal(starts[0], 0);
  assert.ok(starts.every((share, i) => !i || share > starts[i - 1]));
  for (const long of ["terrain", "warm"]) assert.ok(width(long) > 2 * width("people"), long);
});
