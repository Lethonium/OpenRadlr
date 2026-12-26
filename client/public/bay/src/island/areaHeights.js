// Where an area's heights come from: its file if it has one, else (and whenever the file fails) the function the file was made from.
import { areaOf, RES } from './grid.js';
import { decodeHeights, FAR_RES, sampleArea, sampleIsland } from './heightFile.js';

/**
 * @param {string} id an area, or 'island' for the whole island on the far grid
 * @param {{readFile: (id: string) => Promise<Uint8Array>, res?: number}} options
 * @returns {Promise<Float32Array>}
 */
export async function areaHeights(id, { readFile, res = id === 'island' ? FAR_RES : RES }) {
  const area = areaOf(id);
  if (!area || area.file) {
    try { const file = await decodeHeights(await readFile(id)); if (file.res === res) return file.heights; console.warn(`ground ${id}: ${file.res} lines instead of ${res}`); }
    catch (error) { console.warn(`ground ${id}: ${error.message}`); }
  }
  return area ? sampleArea(area, res) : sampleIsland();
}

export async function fetchHeights(id) {
  const answer = await fetch(new URL(`../../ground/${id}.bin`, import.meta.url)); if (!answer.ok) throw new Error(`status ${answer.status}`);
  return new Uint8Array(await answer.arrayBuffer());
}
