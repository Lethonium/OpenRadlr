/** What stands beside the bay's paths, and the ground there, seen from a bicycle on the riders' line. */
import assert from "node:assert/strict";
import { test } from "node:test";

import * as LAYOUT from "../../public/bay/src/worlds/bay/layout.js";
import { waysideMarks } from "../../public/bay/src/worlds/bay/marks.js";
import { bareAt, riddenDist } from "../../public/bay/src/worlds/bay/rideLine.js";
import { wayOf } from "../../public/js/bay/ways.js";

/** Half of a handlebar, and what a rider wants free beside it (metres). */
const BARS_M = 0.33;
const FREE_M = 0.4;
const RIDES = ["bay", "over-the-bridge", "island-hopping"].map((id) => [id, wayOf(id)]);

/** Every half metre of a ride inside the bay's square, in both lanes. */
function* riders(way) {
  for (let s = 0; s < way.length; s += 0.5) {
    const place = way.placeAt(s);
    if (Math.max(Math.abs(place.x), Math.abs(place.z)) > 640) continue;
    for (const lane of [0, 1]) {
      const at = (more) => {
        const aside = way.aside(lane, s) + more;
        return [place.x - place.dz * aside, place.z + place.dx * aside];
      };
      yield { s, lane, place, at };
    }
  }
}

test("no lamp and no signpost stands in a rider's way", () => {
  const { lamps, signposts } = waysideMarks(LAYOUT);
  assert.ok(lamps.length >= 4 && signposts.length === 10, `${lamps.length} lamps, ${signposts.length} signposts`);
  for (const [id, way] of RIDES) for (const { s, lane, at } of riders(way)) {
    const [x, z] = at(0);
    for (const one of [...lamps, ...signposts]) {
      const gap = Math.hypot(one.x - x, one.z - z) - 0.11 - BARS_M;
      assert.ok(gap > FREE_M, `${id}: ${gap.toFixed(2)} m from the bars at ${s} m in lane ${lane} (${one.x.toFixed(1)}, ${one.z.toFixed(1)})`);
    }
  }
});

test("a lamp or signpost that had to make room still stands beside its path", () => {
  const { lamps, signposts } = waysideMarks(LAYOUT);
  const away = (x, z) => Math.min(LAYOUT.pathDist(x, z), riddenDist(x, z));
  for (const { x, z } of [...lamps, ...signposts]) assert.ok(away(x, z) < 3, `${away(x, z).toFixed(1)} m from it (${x.toFixed(1)}, ${z.toFixed(1)})`);
});

test("on the bay's paths the ground is bare under both lanes, from bar end to bar end", () => {
  const way = wayOf("bay");
  for (const { s, lane, place, at } of riders(way)) {
    if (place.kind !== "path") continue;
    for (const side of [-BARS_M, BARS_M]) assert.ok(bareAt(...at(side)) > 0.7, `${bareAt(...at(side)).toFixed(2)} at ${s} m in lane ${lane}`);
  }
});
