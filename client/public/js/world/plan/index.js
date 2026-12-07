/**
 * The plan of the island's plants: trees per region, crop fields, the verge,
 * and the masks they were placed against. A pure, seeded function of the
 * terrain, roads, rivers, regions, season and detail level; it runs in the
 * world worker and returns typed arrays that transfer without copying.
 */
import { waterLevel } from "../roads.js";
import { planFarms } from "./farms.js";
import { fieldsFromParcels } from "./fields.js";
import { planFauna } from "./fauna.js";
import { planFarIslands } from "./islands.js";
import { planLandmarks } from "./landmarks.js";
import { parcelEdges, planLandUse } from "./landUse.js";
import { MASK, buildMasks, maskAt, stampDisc } from "./masks.js";
import { planRoadside } from "./roadside.js";
import { planSettlements } from "./settlements/plan.js";
import { planTurbines } from "./turbines.js";
import { planLandRows } from "./rows.js";
import { scrubPlants } from "./scrub.js";
import { OPEN_SHARE, planWoods } from "./woods.js";

/** Most trees and roadside items per detail level (the quality levels' names). */
export const PLAN_BUDGET = Object.freeze({
  low: Object.freeze({ trees: 6000, roadside: 4000 }),
  medium: Object.freeze({ trees: 14000, roadside: 9000 }),
  high: Object.freeze({ trees: 26000, roadside: 16000 }),
  ultra: Object.freeze({ trees: 40000, roadside: 24000 }),
});

/**
 * @typedef {object} WorldPlan
 * @property {Record<string, Float32Array>} trees per plant id: x, y, z, yaw, scale for each tree (`forests` are points along the route's forest stretches, wooded densely)
 * @property {import("./fields.js").Field[]} fields the arable parcels near roads
 * @property {{parcels: import("./landUse.js").Parcel[]}} landUse every parcel of the island
 * @property {Record<string, Float32Array>} scrub per plant id: the scrub on the hills and the tufts on the dunes, like `trees`
 * @property {Record<string, Float32Array>} landRows per plant id: the plants of the orchards and vineyards in rows, like `trees`
 * @property {{wall: Float32Array, hedge: Float32Array}} landEdges the walls and hedges along the parcels' sides, `EDGE_STRIDE` floats per segment
 * @property {Record<string, Float32Array>} roadside per plant or prop id, like `trees`
 * @property {ReturnType<typeof planSettlements>} settlements towns, villages and harbours: plots, streets, props
 * @property {import("./landmarks.js").Landmark[]} landmarks
 * @property {import("./farms.js").Farm[]} farms
 * @property {import("./turbines.js").Turbine[]} turbines
 * @property {import("./islands.js").FarIsland[]} islands far hills at sea
 * @property {import("./fauna.js").Fauna} fauna herds, wild animals, flocks, butterflies and dolphins
 * @property {import("./masks.js").Masks} masks 0 free, 1 road, 2 river, 3 field, 4 verge, 5 built
 */

/** True if the parcel's corners or centre lie on built ground. */
function builtUnder(masks, { x, z, corners }) {
  if (maskAt(masks, x, z) === MASK.built) return true;
  for (let k = 0; k < 4; k += 1) if (maskAt(masks, corners[k * 3], corners[k * 3 + 2]) === MASK.built) return true;
  return false;
}

/**
 * @param {{terrain: object, roads: import("../roads.js").RoadIndex, rivers: object[], regions?: object[], forests?: {x: number, z: number}[], settlements?: object[], landmarks?: object[], clearings?: {x: number, z: number, radius: number}[], routes?: object[], seed: number, season: string, detail?: "low"|"medium"|"high"|"ultra", bounds: {x0: number, z0: number, x1: number, z1: number}, openShare?: Record<string, number> | null}} input
 *   `openShare` how much of each tree kind open land keeps (woods.js `OPEN_SHARE`; by default that from Medium up, all at Low)
 * @returns {WorldPlan}
 */
export function planWorld({ terrain, roads, rivers, regions = [], forests = [], settlements = [], landmarks = [], clearings = [], routes = [], seed, season, detail = "high", bounds, openShare }) {
  const budget = PLAN_BUDGET[detail];
  if (!budget) throw new Error(`Unknown detail level "${detail}"`);
  const water = waterLevel(roads);
  const masks = buildMasks({ roads, rivers, bounds });
  for (const { x, z, radius } of clearings) stampDisc(masks, x, z, radius, MASK.built, [MASK.verge]);
  const villages = planSettlements({ settlements, routes, terrain, roads, regions, seed, masks, water, clearings });
  const places = planLandmarks({ landmarks, terrain, roads, seed, masks, water });
  const planned = planLandUse({ terrain, roads, regions, settlements: villages, seed, season, masks, water, bounds });
  const farms = planFarms({ fields: fieldsFromParcels(planned.parcels, roads), terrain, roads, regions, seed, masks, water, settlements: villages });
  // A yard may take ground from the land use: the parcels it covers are dropped.
  const landUse = { parcels: planned.parcels.filter((p) => !builtUnder(masks, p)) };
  const landRows = planLandRows(landUse.parcels);
  const scrub = scrubPlants(landUse.parcels, { seed });
  const landEdges = parcelEdges(landUse.parcels);
  const fields = fieldsFromParcels(landUse.parcels, roads);
  const turbines = planTurbines({ terrain, roads, seed, masks, water, bounds });
  const islands = planFarIslands({ terrain, seed: terrain.seed ?? seed });
  const trees = planWoods({ terrain, roads, regions, forests, seed, bounds, masks, water, budget: budget.trees, open: openShare === undefined ? (detail === "low" ? null : OPEN_SHARE) : openShare });
  const roadside = planRoadside({ terrain, roads, regions, seed, masks, water, budget: budget.roadside, clearings });
  const fauna = planFauna({ farms, fields, trees, terrain, roads, regions, seed, season, masks, water, detail });
  return { trees, fields, landUse, landRows, scrub, landEdges, roadside, settlements: villages, landmarks: places, farms, turbines, islands, fauna, masks };
}
