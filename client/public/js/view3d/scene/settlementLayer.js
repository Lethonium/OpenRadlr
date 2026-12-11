/**
 * The island's towns, villages and harbours: per settlement one near mesh (houses, lamps, benches, the city's
 * cathedral, a harbour's quay and boats) and one far twin, shown by the camera's distance to the settlement's
 * centre (`settings.buildings`), and one glow mesh of lit windows and lamp heads that follows the night. The
 * parts come from the building kit; placement is the plan's.
 */
import * as THREE from "../../three.js";
import { box, colour } from "../assets/geom.js";
import { BUILDINGS } from "../assets/buildings/index.js";
import { PROPS } from "../assets/props/index.js";
import { hash } from "../../world/plan/settlements/lines.js";
import { heightSampler } from "./grassField.js";
import { createBuildingMaterials, createCollector, createLod, createScratch, createTurners, placed, setGlow } from "./buildingMerge.js";
import { createOwner } from "./tracker.js";
import { GROWN_ONE_OFFS, cinematicBuildings, fitHouse, grownHouse } from "../assets/buildings/cinematic/kit.js";
import { createGrownBuildings, houseAt, houseFootprint, standOf } from "./grownBuildings.js";
import { plinthGeometry } from "../assets/buildings/plinth.js";
import { FRONT_GAP } from "../../world/plan/settlements/plan.js";
import { plotBikes, plotEdge } from "../../world/plan/settlements/dress.js";
import { yardParts } from "../assets/buildings/cinematic/yard.js";
import { VERGE, roadHalfWidth } from "../../world/roads.js";
import { BIKE_FRAMES, createVillageBikes } from "./villageBikes.js";

/** A plot at least this big (metres) may carry a big house in a city. */
const BIG_PLOT = Object.freeze({ width: 13, depth: 10.5 });
/** Every this many city plots (by seed) one is a big house. */
const BIG_EVERY = 4;
/** How far a house's plinth reaches below the lowest corner of its plot, metres. */
const PLINTH_FOOT = 0.3;
/** The cathedral stands this many metres further out than the church spot, its west front toward the square. */
const CATHEDRAL_SETBACK = 10;
/** Rotation speed of a windmill's sails, radians a second. */
const SAILS = 0.35;
const DECK = Object.freeze({ stone: colour("#9c9486"), planks: colour("#7a6a52"), top: 0.7, thick: 1.6 });

/**
 * @typedef {object} SettlementEntry
 * @property {string} id
 * @property {string} kind
 * @property {import("../../three.js").Mesh|null} near
 * @property {import("../../three.js").Mesh|null} far
 * @property {import("../../three.js").Mesh|null} glow
 * @property {{plot: number, x: number, z: number, yaw: number, door: {x: number, y: number, z: number}}[]} houses
 * @property {{x: number, z: number, yaw: number, door: {x: number, y: number, z: number}}|null} cathedral
 */

/** The church spot of a settlement's props, if it has one. */
const churchOf = (settlement) => settlement.props.find((prop) => prop.role === "church");

/** Metres from a plot's street edge out to its pavement's back edge (the front garden): 0 where they meet. */
function gardenOf(settlement, plot) {
  const street = settlement.streets.find((each) => each.id === plot.street);
  if (!street || plot.front === undefined) return 0;
  const inner = street.existing ? roadHalfWidth(street.route?.lanes ?? 4) + VERGE : street.width / 2;
  return Math.max(0, plot.front - inner - (street.pavement ?? settlement.pavement));
}

/**
 * A grown house's parts with its yard added (yard.js): a path from its front door to the pavement, and its plot's
 * front edge, in the house's own frame on the ground as `heightOf` gives it.
 */
export function withYard(parts, { plot, fit, at, floor, heightOf, garden, kind, seed }, own) {
  if (!parts.door || !parts.near.length) return parts;
  const { box, scale } = fit;
  const [c, s] = [Math.cos(at.yaw), Math.sin(at.yaw)];
  // The house's frame to the world as `placed` puts it: scaled, turned by yaw, moved to `at`.
  const ground = (x, z) => (heightOf(at.x + (x * c + z * s) * scale, at.z + (-x * s + z * c) * scale) - floor) / scale;
  const middle = (box.x0 + box.x1) / 2;
  const edge = box.z1 + FRONT_GAP / scale;
  const half = plot.width / 2 / scale;
  const yard = yardParts({ door: parts.door, edge, reach: edge + garden / scale, across: [middle - half, middle + half], ground, scale, kind, seed });
  const material = parts.near[0].material;
  const near = [...parts.near, { geometry: own(yard.path), material }];
  if (yard.edge) near.push({ geometry: own(yard.edge), material });
  return { ...parts, near };
}

/**
 * @param {{settlements: import("../../world/plan/settlements/plan.js").Settlement[]}} plan
 * @param {{season?: string, settings: import("../quality.js").QualitySettings, uniforms: object, track: import("./tracker.js").Tracker["track"],
 *   facades?: import("../../three.js").Texture, ground?: {near: import("../../world/groundGrid.js").GroundGrid}}} options
 *   `ground` gives the height lamps and benches stand on and the sea level the quay and boats float on
 */
export function createSettlementLayer(plan, { season = "summer", settings, uniforms, track, facades, ground }) {
  const { own, disposeAll } = createOwner(track);
  const object = new THREE.Group();
  object.name = "settlements";
  const materials = createBuildingMaterials({ uniforms, facades, own });
  const reach = settings.buildings;
  const detail = settings.detail;
  const heightAt = ground && heightSampler(ground.near);
  const water = ground?.near.water;
  const turners = createTurners(object, materials.solid, own);
  const scratch = createScratch();
  const part = (asset, options) => asset.parts({ season, detail, ...options, own: scratch.own });
  const villageBikes = createVillageBikes({ own, uniforms });
  // Cinematic: the houses, the cathedral and the windmills are generative near the camera (grownBuildings.js).
  const grown = cinematicBuildings() ? createGrownBuildings({ parent: object, solid: materials.solid, uniforms, own, far: reach.far, name: "settlements", budgetMs: settings.buildBudgetMs ?? Infinity }) : null;

  /** @type {SettlementEntry[]} */
  const settlements = [];
  for (const settlement of plan.settlements) {
    const { id, center } = settlement;
    const collector = createCollector();
    const seed = hash(id);
    const average = settlement.ground.length ? settlement.ground.reduce((a, b) => a + b, 0) / settlement.ground.length : 0;
    const heightOf = (x, z) => heightAt?.(x, z) ?? average;
    const houses = [];
    const bikes = [];
    settlement.plots.forEach((plot, i) => {
      const big = settlement.kind === "city" && plot.width >= BIG_PLOT.width && plot.depth >= BIG_PLOT.depth && (seed + i) % BIG_EVERY === 0;
      const house = part(BUILDINGS.house, { style: settlement.houses, seed: ((seed + i * 7919) >>> 0) || 1, big });
      const scale = Math.min(1, plot.width / house.width);
      const shift = Math.max(0, (plot.depth - house.depth * scale) / 2 - FRONT_GAP);
      // The floor is level at the door's ground; the plinth fills below it to under the plot's lowest corner.
      const floor = settlement.door?.[i] ?? settlement.ground[i];
      const height = floor - settlement.ground[i] + PLINTH_FOOT;
      const at = { x: plot.x + plot.facing[0] * shift, z: plot.z + plot.facing[1] * shift, y: floor, yaw: plot.yaw + Math.PI, scale };
      let base = { x: at.x, z: at.z, width: house.width * scale, depth: house.depth * scale };
      if (grown) {
        const style = settlement.houses;
        const fit = fitHouse(style, { width: plot.width, depth: plot.depth - FRONT_GAP }, ((seed + i * 7919) >>> 0) || 1, { big });
        const placedAt = houseAt(plot, fit, FRONT_GAP, floor);
        const yard = { plot, fit, at: placedAt, floor, heightOf, garden: gardenOf(settlement, plot), kind: plotEdge(plot, ((seed + i * 7919) >>> 0) || 1, hash(plot.street ?? id)).kind, seed: seed + i };
        grown.add({ build: (keep) => withYard(grownHouse(style, fit, { season, own: keep }), yard, keep), stand: house.near, standAt: at, at: placedAt });
        base = houseFootprint(plot, fit, FRONT_GAP);
      } else collector.add(house, at);
      collector.addWorld([placed(plinthGeometry({ width: base.width, depth: base.depth, height }), { x: base.x, z: base.z, y: floor, yaw: at.yaw })], { far: true });
      // A grown house's door is its own; a game house's is the asset's, turned with it (local +z to (sin yaw, cos yaw)).
      const along = [-plot.facing[1], plot.facing[0]];
      const doorX = grown ? null : at.x + (house.door.x * Math.cos(at.yaw) + house.door.z * Math.sin(at.yaw)) * scale;
      const doorZ = grown ? null : at.z + (-house.door.x * Math.sin(at.yaw) + house.door.z * Math.cos(at.yaw)) * scale;
      const door = grown ? 0 : (doorX - plot.x) * along[0] + (doorZ - plot.z) * along[1];
      plotBikes(plot, ((seed + i * 104729) >>> 0) || 1, { wall: base.width, door }).forEach((bike, k) => {
        bikes.push({ ...bike, y: heightOf(bike.x, bike.z), frame: BIKE_FRAMES[(seed + i + k) % BIKE_FRAMES.length] });
      });
      houses.push({ plot: i, x: at.x, z: at.z, yaw: at.yaw, door: { x: house.door.x * scale, y: house.door.y * scale, z: house.door.z * scale } });
    });
    const lamp = part(BUILDINGS.streetLamp, {});
    for (const each of settlement.lamps) collector.add(lamp, { x: each.x, z: each.z, y: heightOf(each.x, each.z), yaw: each.yaw ?? 0 });
    const bench = PROPS.bench.parts({ season, detail, uniforms, own: scratch.own });
    for (const each of settlement.props) {
      if (each.role === "benches") for (const { geometry } of bench.near) collector.addWorld([placed(geometry, { x: each.x, z: each.z, y: heightOf(each.x, each.z), yaw: each.yaw })]);
    }
    let cathedral = null;
    const church = settlement.kind === "city" ? churchOf(settlement) : null;
    if (church) {
      const asset = part(BUILDINGS.cathedral, { seed: 1 });
      const yaw = church.yaw + Math.PI;
      const at = { x: church.x - Math.sin(yaw) * CATHEDRAL_SETBACK, z: church.z - Math.cos(yaw) * CATHEDRAL_SETBACK, yaw };
      at.y = heightOf(at.x, at.z);
      if (grown) grown.add({ build: (keep) => GROWN_ONE_OFFS.cathedral({ season, seed: 1, own: keep }), stand: asset.near, at });
      else collector.add(asset, at);
      cathedral = { x: at.x, z: at.z, yaw, door: asset.door };
    }
    settlement.props.filter((each) => each.role === "windmills").forEach((each, k) => {
      const mill = part(BUILDINGS.windmill, { seed: seed + k + 1 });
      const at = { x: each.x, z: each.z, y: heightOf(each.x, each.z), yaw: each.yaw };
      if (grown) {
        grown.add({ build: (keep) => GROWN_ONE_OFFS.windmill({ season, seed: seed + k + 1, own: keep }), stand: standOf(mill), at, spin: { speed: SAILS, phase: k } });
        return;
      }
      collector.add(mill, at);
      turners.add(mill.movers.sails, at, { speed: SAILS, phase: k, far: reach.far });
    });
    if (settlement.quay && water !== undefined) {
      const { quay } = settlement;
      const deck = [box(quay.width, DECK.thick, quay.length, DECK.stone, 0, water + DECK.top - DECK.thick / 2, 0), box(quay.width - 0.6, 0.06, quay.length - 0.6, DECK.planks, 0, water + DECK.top + 0.03, 0)];
      collector.addWorld(deck.map((geometry) => placed(geometry, { x: quay.x, z: quay.z, y: 0, yaw: quay.yaw })), { far: true });
      settlement.boats.forEach((each, k) => collector.add(part(BUILDINGS.boat, { seed: seed + k + 1 }), { x: each.x, z: each.z, y: water, yaw: each.yaw }));
    }
    const lod = createLod(collector.merged(own), { materials, centre: center, reach, name: `settlement-${id}` });
    object.add(lod.object);
    // The bikes show with the near houses: within `reach.near` of the town.
    const parked = villageBikes.mesh(bikes, `settlement-${id}-bikes`);
    if (parked) (lod.near ?? lod.object).add(parked);
    settlements.push({ id, kind: settlement.kind, near: lod.near, far: lod.far, glow: lod.glow, houses, cathedral, lod });
  }
  scratch.release();
  villageBikes.release();

  return {
    object,
    settlements,
    update(frame) {
      for (const entry of settlements) entry.lod.update(frame.camera);
      turners.update(frame, reach);
      grown?.update(frame);
    },
    pending: () => grown?.pending() ?? 0,
    setEnvironment(env) {
      const lit = setGlow(materials.glow, env.night);
      for (const entry of settlements) entry.lod.light(lit);
    },
    dispose() {
      grown?.dispose();
      object.clear();
      disposeAll();
    },
  };
}
