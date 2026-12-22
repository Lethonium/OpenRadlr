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
import { houseShade } from "./shadeDiscs.js";
import { createOwner } from "./tracker.js";
import { GROWN_ONE_OFFS, cinematicBuildings, fitHouse, grownHouse } from "../assets/buildings/cinematic/kit.js";
import { createGrownBuildings, houseAt, houseFootprint, standOf } from "./grownBuildings.js";
import { dressBuilding } from "../assets/buildings/facades.js";
import { plotHouse } from "../assets/buildings/plotHouse.js";
import { plinthGeometry } from "../assets/buildings/plinth.js";
import { FRONT_GAP, gardenOf } from "../../world/plan/settlements/plan.js";
import { plotBikes, plotEdges } from "../../world/plan/settlements/dress.js";
import { PATH_WIDTH, edgeParts, yardPath } from "../assets/buildings/cinematic/yard.js";
import { BIKE_FRAMES, createVillageBikes } from "./villageBikes.js";

/** A plot at least this big (metres) may carry a big house in a city. */
const BIG_PLOT = Object.freeze({ width: 13, depth: 10.5 });
/** Every this many city plots (by seed) one is a big house. */
const BIG_EVERY = 4;
/** How far a house's plinth reaches below the lowest corner of its plot, metres. */
const PLINTH_FOOT = 0.3;
/** Without fine detail only every this many parked bikes stand there: a city's were a sixth of all Low draws. */
const BIKES_EVERY = 5;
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

/**
 * A grown house's parts with its yard added (yard.js): a path from its door (front or side) to the pavement, and its
 * plot's edges (`plotEdges`), laid in the plot's frame so they stay square to the street when the house is turned,
 * all in the house's own frame on the ground as `heightOf` gives it. `light`: fences of rails and few posts.
 */
export function withYard(parts, { plot, fit, at, floor, heightOf, garden, edges, seed, driveWidth = PATH_WIDTH, season = "summer", light = false }, own) {
  if (!parts.door || !parts.near.length) return parts;
  const { scale } = fit;
  const [c, s] = [Math.cos(at.yaw), Math.sin(at.yaw)];
  // The house's frame to the world as `placed` puts it: scaled, turned by yaw, moved to `at`.
  const world = (x, z) => [at.x + (x * c + z * s) * scale, at.z + (-x * s + z * c) * scale];
  const ground = (x, z) => (heightOf(...world(x, z)) - floor) / scale;
  // The plot's frame: x along its street, z out to it (the house may be turned in it).
  const along = [-plot.facing[1], plot.facing[0]];
  const plotOf = ([x, z]) => [(x - plot.x) * along[0] + (z - plot.z) * along[1], (x - plot.x) * plot.facing[0] + (z - plot.z) * plot.facing[1]];
  // The path's last leg runs along the house's z at x = lane; where does it cross a line of the plot (plot z)?
  const door = parts.door;
  const lane = Math.abs(door.nx) > 0.5 ? door.x + Math.sign(door.nx) * (PATH_WIDTH / 2 + 0.6) / scale : door.x;
  const [z0, z1] = [plotOf(world(lane, 0))[1], plotOf(world(lane, 1))[1]];
  const crossing = (line) => (line - z0) / (z1 - z0 || 1);
  const path = yardPath({ door, reach: crossing(plot.depth / 2 + garden), ground, scale, width: driveWidth });
  const material = parts.near[0].material;
  const near = [...parts.near, { geometry: own(path), material }];
  const gate = plotOf(world(lane, crossing(plot.depth / 2)))[0];
  const edge = edgeParts({ width: plot.width, depth: plot.depth, ...edges, gate, driveWidth, planted: garden > 1 && seed % 2 === 0, ground: (x, z) => heightOf(plot.x + along[0] * x + plot.facing[0] * z, plot.z + along[1] * x + plot.facing[1] * z) - floor, seed, season, light });
  if (edge) {
    // From the plot's frame to the world, then into the house's frame, which the grown building is placed in.
    const plotToWorld = new THREE.Matrix4().makeBasis(new THREE.Vector3(along[0], 0, along[1]), new THREE.Vector3(0, 1, 0), new THREE.Vector3(plot.facing[0], 0, plot.facing[1])).setPosition(plot.x, floor, plot.z);
    const houseToWorld = new THREE.Matrix4().compose(new THREE.Vector3(at.x, floor, at.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), at.yaw), new THREE.Vector3(scale, scale, scale));
    edge.applyMatrix4(houseToWorld.invert().multiply(plotToWorld));
    near.push({ geometry: own(edge), material });
  }
  return light ? { ...parts, near: near.map(({ geometry }) => ({ geometry: dressBuilding(geometry) })) } : { ...parts, near };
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
    const footprints = [];
    settlement.plots.forEach((plot, i) => {
      const big = settlement.kind === "city" && plot.width >= BIG_PLOT.width && plot.depth >= BIG_PLOT.depth && (seed + i) % BIG_EVERY === 0;
      const style = settlement.houses;
      const each = ((seed + i * 7919) >>> 0) || 1;
      // The house turns a little off its street, in its plot (the plot and its edges stay square to the street).
      const yaw = plot.yaw + (plot.turn ?? 0);
      const turned = { ...plot, yaw, facing: [-Math.sin(yaw), -Math.cos(yaw)] };
      // A side door (the house's +x is the plot's -x).
      const doorSide = plot.doorSide ?? 0;
      // Every level stands the same house on the plot: Cinematic builds it in full, the others as a light mesh.
      const { shell, plan: layout, ...fit } = fitHouse(style, { width: plot.width, depth: plot.depth - FRONT_GAP }, each, { big, season, doorSide: -doorSide });
      scratch.own(shell);
      // The floor is level at the door's ground; the plinth fills below it to under the plot's lowest corner.
      const floor = settlement.door?.[i] ?? settlement.ground[i];
      const height = floor - settlement.ground[i] + PLINTH_FOOT;
      const at = houseAt(turned, fit, FRONT_GAP, floor);
      const base = houseFootprint(turned, fit, FRONT_GAP);
      const entrance = fit.entrance && ((fit.box.x0 + fit.box.x1) / 2 - fit.entrance.x) * fit.scale;
      const drive = !doorSide && entrance !== undefined && (seed + i) % 4 === 0 && Math.abs(entrance) < plot.width / 2 - 2;
      const driveWidth = drive ? 2.4 : PATH_WIDTH;
      const yard = { plot, driveWidth, fit, at, floor, heightOf, garden: gardenOf(settlement, plot), edges: plotEdges(plot, each, hash(plot.street ?? id)), seed: seed + i, season };
      if (grown) grown.add({ build: (keep) => withYard(grownHouse(style, fit, { season, own: keep }), yard, keep), stand: [{ geometry: shell }], at });
      else collector.add(withYard(plotHouse(layout, { season, own: scratch.own }), { ...yard, light: true }, scratch.own), at);
      collector.addWorld([placed(plinthGeometry({ width: base.width, depth: base.depth, height }), { x: base.x, z: base.z, y: floor, yaw: at.yaw })], { far: true });
      footprints.push({ ...base, yaw: at.yaw });
      // Bikes keep to the other side of a side door.
      const door = entrance ?? (doorSide * base.width) / 2;
      plotBikes(turned, ((seed + i * 104729) >>> 0) || 1, { wall: base.width, door, clearance: driveWidth / 2 + 0.92 }).forEach((bike, k) => {
        bikes.push({ ...bike, y: heightOf(bike.x, bike.z), frame: BIKE_FRAMES[(seed + i + k) % BIKE_FRAMES.length] });
      });
      const step = fit.entrance ?? { x: (fit.box.x0 + fit.box.x1) / 2, z: fit.box.z1 };
      houses.push({ plot: i, x: at.x, z: at.z, yaw: at.yaw, door: { x: step.x * fit.scale, y: 1.45 * fit.scale, z: step.z * fit.scale } });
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
    const parked = villageBikes.mesh(detail ? bikes : bikes.filter((_, k) => k % BIKES_EVERY === 0), `settlement-${id}-bikes`);
    if (parked) (lod.near ?? lod.object).add(parked);
    const shade = settings.shadows ? null : houseShade(footprints, { heightOf, own });
    if (shade) (lod.near ?? lod.object).add(shade);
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
      grown?.setNight(env.night);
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
