/**
 * Computes the ground files of the bay's island (client/public/bay/ground/): one per area that has a file (grid.js) and one of the whole
 * island for the far form, and the trees of all finished areas (crowns.bin). Run it with `make bay-ground` after changing such an area's shape or the island's sketch,
 * and commit the files; client/test/bay/heightFile.test.js fails while they are out of date.
 */
import { mkdirSync, writeFileSync } from "node:fs";

import { Heightfield } from "../client/public/bay/src/core/heightfield.js";
import { encodeCrowns } from "../client/public/bay/src/island/crowns.js";
import { AREAS, HALF, RES } from "../client/public/bay/src/island/grid.js";
import { encodeHeights, FAR_RES, finenessOf, sampleArea, sampleIsland } from "../client/public/bay/src/island/heightFile.js";
import { LAYOUTS } from "../client/public/bay/src/island/layouts.js";
import { sowArea } from "../client/public/bay/src/island/sow.js";

const OUT = new URL("../client/public/bay/ground/", import.meta.url);

async function keep(name, make) {
  const started = performance.now();
  const bytes = await make();
  writeFileSync(new URL(`${name}.bin`, OUT), bytes);
  console.log(`${name}.bin  ${(bytes.length / 1e6).toFixed(2)} MB  ${((performance.now() - started) / 1000).toFixed(1)} s`);
}

mkdirSync(OUT, { recursive: true });
await keep("island", () => encodeHeights(sampleIsland(), FAR_RES, finenessOf("island")));
const woods = {};
for (const { id, x, z } of AREAS.filter(({ file }) => file)) {
  const heights = sampleArea({ id, x, z });
  await keep(id, () => encodeHeights(heights, RES, finenessOf(id)));
  if (LAYOUTS[id]) woods[id] = sowArea(LAYOUTS[id], Heightfield.from({ x, z, half: HALF, res: RES, data: heights }), {}).trees;
}
await keep("crowns", () => encodeCrowns(woods));
