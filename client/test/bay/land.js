/** The heights of an area as the page gets them, from its file. */
import { readFile } from "node:fs/promises";
import { Heightfield } from "../../public/bay/src/core/heightfield.js";
import { areaHeights } from "../../public/bay/src/island/areaHeights.js";
import { newLand } from "../../public/bay/src/island/bayLand.js";
import { areaOf, HALF, RES } from "../../public/bay/src/island/grid.js";

export const readGround = (id) => readFile(new URL(`../../public/bay/ground/${id}.bin`, import.meta.url));

export async function fieldOf(id) {
  const { x, z } = areaOf(id);
  return Heightfield.from({ x, z, half: HALF, res: RES, data: await areaHeights(id, { readFile: readGround }) });
}

/** A bay's field as the page has it: `first` is the ground that it came with. */
export const asNow = (first) => Object.assign(Heightfield.from({ x: 0, z: 0, half: first.half, res: first.res, data: newLand(first) }), { first: first.data });
