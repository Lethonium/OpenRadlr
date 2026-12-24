// Makes areas beside the page, so the picture does not wait. In: { id, detail }. Out: { id, heights, ... } (areaMaker.js) or { id, error }.
import { fetchHeights } from './areaHeights.js';
import { makeArea, parcels } from './areaMaker.js';
self.onmessage = async ({ data: { id, detail } }) => {
  try { const area = await makeArea(id, { readFile: fetchHeights, detail }); self.postMessage({ id, ...area }, parcels(area)); }
  catch (error) { self.postMessage({ id, error: String(error?.message ?? error) }); }
};
