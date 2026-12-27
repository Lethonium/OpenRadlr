// Makes areas beside the page, so the picture does not wait. In: { id, detail, veg }. Out: { id, heights, ... } (areaMaker.js) or { id, error }.
import { fetchHeights } from './areaHeights.js';
import { makeArea, parcels } from './areaMaker.js';
let last = Promise.resolve();
self.onmessage = ({ data: { id, detail, veg } }) => {
  const file = fetchHeights(id); file.catch(() => {}); // all files at once, the areas one after the other: the first asked for is the first made
  last = last.then(async () => {
    try { const area = await makeArea(id, { readFile: (name) => (name === id ? file : fetchHeights(name)), detail, veg }); self.postMessage({ id, ...area }, parcels(area)); }
    catch (error) { self.postMessage({ id, error: String(error?.message ?? error) }); }
  });
};
