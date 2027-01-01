/**
 * Routes on the islands that are put together from the roads there are (docs/routes.md, "A new route from the roads we have").
 * A recipe is a list of roads of the map (routes/maps/bay-island.json) in riding order: `-` rides a road the other way, `[ ]` is a
 * ferry. `make bay-routes` makes the rest of it. A name and a description in js/i18n/ belong to each.
 */
export const RECIPES = Object.freeze([
  {
    id: "grand-tour",
    seed: 1201,
    roads:
      "port-up climb-port high-bridge -bay-shore bay-south bay-outer bay-cape-south bay-cape-north -bay-outer timber-bridge " + // i18n-ok: names of roads
      "forest-north forest-head forest-east forest-west forest-north forest-head stone-bridges -beach-shore " + // i18n-ok: names of roads
      "[beach-ferry] bay-shore -high-bridge -climb-port port-down port-up climb-port climb-low climb-high summit-east summit-west -climb-high -climb-low -climb-port port-down", // i18n-ok: names of roads
  },
]);

/** @returns {({edge: string, dir: 1 | -1} | {ferry: string})[]} */
export const readRecipe = (roads) =>
  roads.trim().split(/\s+/).map((word) => {
    if (word.startsWith("[")) return { ferry: word.slice(1, -1) };
    return word.startsWith("-") ? { edge: word.slice(1), dir: -1 } : { edge: word, dir: 1 };
  });
