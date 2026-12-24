/** The heights of an area as the page gets them, from its file. */
import { readFile } from "node:fs/promises";
import { Heightfield } from "../../public/bay/src/core/heightfield.js";
import { areaHeights } from "../../public/bay/src/island/areaHeights.js";
import { areaOf, HALF, RES } from "../../public/bay/src/island/grid.js";

export const readGround = (id) => readFile(new URL(`../../public/bay/ground/${id}.bin`, import.meta.url));

export async function fieldOf(id) {
  const { x, z } = areaOf(id);
  return Heightfield.from({ x, z, half: HALF, res: RES, data: await areaHeights(id, { readFile: readGround }) });
}
