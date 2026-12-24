/**
 * Computes the ground files of the bay's island (client/public/bay/ground/): one per area that has a file (grid.js) and one of the whole
 * island for the far form. Run it with `make bay-ground` after changing such an area's shape or the island's sketch,
 * and commit the files; client/test/bay/heightFile.test.js fails while they are out of date.
 */
import { mkdirSync, writeFileSync } from "node:fs";

import { AREAS, RES } from "../client/public/bay/src/island/grid.js";
import { encodeHeights, FAR_RES, finenessOf, sampleArea, sampleIsland } from "../client/public/bay/src/island/heightFile.js";

const OUT = new URL("../client/public/bay/ground/", import.meta.url);

async function write(name, res, sample) {
  const started = performance.now();
  const bytes = await encodeHeights(sample(), res, finenessOf(name));
  writeFileSync(new URL(`${name}.bin`, OUT), bytes);
  console.log(`${name}.bin  ${(bytes.length / 1e6).toFixed(2)} MB  ${((performance.now() - started) / 1000).toFixed(1)} s`);
}

mkdirSync(OUT, { recursive: true });
await write("island", FAR_RES, sampleIsland);
for (const area of AREAS.filter(({ file }) => file)) await write(area.id, RES, () => sampleArea(area));
