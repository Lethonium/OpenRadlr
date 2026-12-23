/**
 * Builds the static 3D world for a route: road, verge, lane markings, post and bridge placements,
 * the ground as grids (an island: fine over the land, coarse out to the
 * horizon; the main thread tiles them, see scene/terrainLayer.js) and arches (the plants, towns, farms,
 * landmarks and far islands are the scene's layers). The sea
 * and the sky are scene layers, not meshes of the world.
 * Everything is derived deterministically from the route files (geometry +
 * seeds), so every client sees the same world. Routes on one shared map
 * (ADR 0010) are drawn together: one terrain from the map seed, every road,
 * and the scenery of every route; markers and arches only for the ridden one.
 *
 * World axes: X = route x (east), Y = up, Z = −route y (north is −Z).
 */
import { scenicEnds } from "./scenicEnds.js";
import { ARCH_HEIGHT, BANNERS, archSpots, bannerPlacements } from "./banners.js";
import { boardClearings, boardSites, placeBoards } from "./boards.js";
import { plotBoxes } from "./labelSight.js";
import {
  Occupancy,
  buildBikeCafe,
  buildOutdoorGym,
  cafeClearing,
  gymClearing,
  studioClearing,
  studioSite,
  roadsideFurniture,
  buildSpectators,
} from "./features.js";
import { COAST } from "../world/island.js";
import {
  ROAD_LIFT,
  VERGE,
  junctionBankAt,
  junctionClearings,
  mapSeed,
  networkTerrain,
  roadFrame,
  roadHalfWidth,
  terrainModel,
  waterLevel,
} from "../world/roads.js";
import { BRIDGE_HALF_LENGTH, RIVER, buildRiverPath, withRivers } from "../world/rivers.js";
import { inStretch, resolveZones } from "../world/zones.js";
import { cellKey, normalize, yawFor } from "./math.js";
import { resolveBiome, temperate } from "./biomes/index.js";
import { heightSampler } from "./scene/grassField.js";
import { MASK, maskAt } from "../world/plan/masks.js";
import { groundGrid } from "../world/groundGrid.js";
import { paintLandUse, shadeLandPaint } from "../world/landPaint.js";
import { shadeCasters } from "../world/groundShadeBake.js";
import { planClouds } from "../world/clouds.js";
import { planWorld } from "../world/plan/index.js";
import { ROAD_KIND, junctionPads, roadStrips } from "../world/plan/roadStrips.js";
import { riverStrips } from "../world/plan/riverStrips.js";
import { streetStrips, townCrossings, townEdges } from "../world/plan/streetStrips.js";
import { mergeStrips } from "../world/plan/strips.js";
import { buildBridges } from "./bridges.js";
import { buildRoadPosts } from "./roadPosts.js";
import { roadStyle } from "./roadStyle.js";

/** Box (world x/z) around the island's coast, with some sea around it. */
function islandBox(island, sea = 60) {
  const box = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (let a = 0; a < 360; a += 2) {
    const angle = (a * Math.PI) / 180;
    const r = island.radiusAt(angle) + COAST.rough + sea;
    const x = island.center[0] + Math.cos(angle) * r;
    const z = island.center[1] + Math.sin(angle) * r;
    box.x0 = Math.min(box.x0, x);
    box.x1 = Math.max(box.x1, x);
    box.z0 = Math.min(box.z0, z);
    box.z1 = Math.max(box.z1, z);
  }
  return box;
}

/** Above this many fine-grid nodes an island is "huge" (a 180 km route): its ground grid is coarser, with a horizon around all of it. */
export const HUGE_ISLAND_NODES = 1_500_000;

/**
 * Where the ground is drawn: the fine grid's box (around the island, or the
 * routes with a margin), the sea level, the horizon distance and the centre.
 * The ground itself is `buildGroundGrids`; the main thread tiles it.
 */
export function groundExtent(terrain, { margin = 450, cell = 16, horizon = 4200 } = {}) {
  const { minX, maxX, minY, maxY } = terrain.bounds;
  const water = waterLevel(terrain.index);
  const box = terrain.island ? islandBox(terrain.island) : { x0: minX - margin, z0: -maxY - margin, x1: maxX + margin, z1: -minY + margin };
  const bounds = { x0: Math.floor(box.x0 / cell) * cell, z0: Math.floor(box.z0 / cell) * cell, x1: 0, z1: 0 };
  const columns = Math.ceil((box.x1 - bounds.x0) / cell);
  const rows = Math.ceil((box.z1 - bounds.z0) / cell);
  bounds.x1 = bounds.x0 + columns * cell;
  bounds.z1 = bounds.z0 + rows * cell;
  const huge = columns * rows > HUGE_ISLAND_NODES;
  const center = terrain.island?.center ?? terrain.index.center;
  return { bounds, water, horizon: huge ? Math.hypot(bounds.x1 - bounds.x0, bounds.z1 - bounds.z0) / 2 + horizon : horizon, center, huge };
}

/** Metres between the near ground mesh's vertices. */
const nearCell = (ground) => (ground.huge ? 144 : 16);

/**
 * The ground as grids for the worker's typed-array hand-over: a fine one over
 * `groundExtent`'s box, plus a coarse one out to the horizon.
 */
export function buildGroundGrids(terrain, ground, { season, long, regions, landUse, casters = [] }) {
  const [cx, cz] = ground.center;
  const options = { water: ground.water, season, seed: terrain.seed, regions };
  const farCell = long ? 400 : 140;
  const reach = Math.ceil(ground.horizon / farCell) * farCell;
  return {
    near: groundGrid(terrain, { ...options, bounds: ground.bounds, cell: nearCell(ground) }),
    far: groundGrid(terrain, { ...options, bounds: { x0: cx - reach, z0: cz - reach, x1: cx + reach, z1: cz + reach }, cell: farCell }),
    // The darkening round the trees, hedges and rows baked into the paint (`casters`, groundShadeBake.js).
    ...(landUse ? { paint: shadeLandPaint(paintLandUse(landUse.parcels, { bounds: ground.bounds, season }), casters) } : {}),
  };
}

function groundPlants(plan, groundHeight, water, offPavement, clear) {
  // The placement model is continuous, but the renderer interpolates a
  // triangular grid. Anchor both near and distant instances to that grid.
  // Exclude the final paved footprints, including side streets and turn pads.
  const buildings = new Occupancy(16);
  for (const box of plotBoxes(plan)) buildings.add(box.x, box.z, Math.hypot(box.halfX, box.halfZ) + 1);
  for (const group of [plan.trees, plan.roadside]) {
    for (const [kind, data] of Object.entries(group)) {
      let kept = 0;
      for (let i = 0; i < data.length; i += 5) {
        const x = data[i], z = data[i + 2];
        const y = groundHeight(x, z);
        if (y <= water || !offPavement(x, z, 0.9) || (clear && !clear(x, z, 0.9))) continue;
        if (buildings.blocked(x, z)) continue;
        if (kind === "bush" || kind === "wildflowers") {
          const rise = Math.hypot(groundHeight(x + 1, z) - groundHeight(x - 1, z), groundHeight(x, z + 1) - groundHeight(x, z - 1));
          if (rise >= 1.6) continue;
        }
        if (kept !== i) data.copyWithin(kept, i, i + 5);
        data[kept + 1] = y;
        kept += 5;
      }
      if (kept !== data.length) group[kind] = data.slice(0, kept);
    }
  }
}

// Index the actual asphalt once, including rounded turns and decorative town streets.
// Extend each triangle's bounds by the largest clearance queried below.
function surfaceClearance({ positions, indices, kinds }, kind = ROAD_KIND.asphalt) {
  const cells = new Map();
  const cell = (x) => Math.floor(x / 16);
  for (let i = 0; i < indices.length; i += 3) {
    if (kinds[indices[i]] !== kind) continue;
    const a = 3 * indices[i];
    const b = 3 * indices[i + 1];
    const c = 3 * indices[i + 2];
    if ((positions[b] - positions[a]) * (positions[c + 2] - positions[a + 2]) === (positions[c] - positions[a]) * (positions[b + 2] - positions[a + 2])) continue;
    const x0 = cell(Math.min(positions[a], positions[b], positions[c]) - 1);
    const x1 = cell(Math.max(positions[a], positions[b], positions[c]) + 1);
    const z0 = cell(Math.min(positions[a + 2], positions[b + 2], positions[c + 2]) - 1);
    const z1 = cell(Math.max(positions[a + 2], positions[b + 2], positions[c + 2]) + 1);
    for (let x = x0; x <= x1; x++) {
      for (let z = z0; z <= z1; z++) {
        const key = cellKey(x, z);
        if (!cells.has(key)) cells.set(key, []);
        cells.get(key).push(i);
      }
    }
  }
  return (px, pz, radius) => {
    // Upward triangles wind clockwise in x/z. Keep the footprint outside at least one edge.
    const outside = (a, b) => {
      const dx = positions[b] - positions[a];
      const dz = positions[b + 2] - positions[a + 2];
      return dx * (pz - positions[a + 2]) - dz * (px - positions[a]) > radius * Math.hypot(dx, dz);
    };
    const nearby = cells.get(cellKey(cell(px), cell(pz))) ?? [];
    return nearby.every((i) => {
      const a = 3 * indices[i];
      const b = 3 * indices[i + 1];
      const c = 3 * indices[i + 2];
      return outside(a, b) || outside(b, c) || outside(c, a);
    });
  };
}

// A local GPX can be a closed lap as well as a point-to-point track.
const needsTrackClearance = (route) => !route.loop || route.id?.startsWith("gpx-");

// Rotate about the timing point and leave a margin around both 0.5 m feet.
function junctionArch([x, , z], heading, minHalfWidth, clear, extra = 4) {
  const maxHalfWidth = minHalfWidth + extra;
  for (let halfWidth = minHalfWidth; halfWidth <= maxHalfWidth; halfWidth++) {
    for (let degrees = 0; degrees <= 45; degrees += 5) {
      for (const sign of [-1, 1]) {
        const yaw = heading + (sign * degrees * Math.PI) / 180;
        const dx = halfWidth * Math.cos(yaw);
        const dz = halfWidth * Math.sin(yaw);
        if (clear(x + dx, z - dz, 0.75) && clear(x - dx, z + dz, 0.75)) return { yaw, halfWidth };
      }
    }
  }
  // Omit a marker if the posts cannot both stand off the road at this crossing.
  return null;
}

/**
 * Where the arches and banners stand, as plain data for the main thread (scene/archLayer.js): arches at the
 * start/finish line and at climb and sprint segments, banners counting down climbs and at halfway. `position` is the
 * road's centre at the spot, `yaw` the level road direction, `height` the beam's centre (arch) or the cloth's top (banner).
 */
export function archPlacements(route, junctions = [], clear = null) {
  const at = (spot, banner) => {
    const frame = roadFrame(route, spot.distance);
    // Keep the timing line in place and span the side road at a fork.
    const fork = junctionBankAt(junctions, frame.center[0], frame.center[2]) === 0;
    const halfWidth = (roadHalfWidth(route.lanes) + 0.6) * (fork ? 2 : 1);
    const heading = yawFor(normalize([frame.forward[0], 0, frame.forward[2]]));
    // A finish alongside the outbound leg may need to span both carriageways.
    const span = clear && (fork || needsTrackClearance(route))
      ? junctionArch(frame.center, heading, halfWidth, clear, fork ? 4 : 2 * halfWidth + 1)
      : { yaw: heading, halfWidth };
    if (!span) return null;
    return { kind: spot.kind, text: spot.text, position: frame.center, ...span, height: banner ? BANNERS.bottom + BANNERS.height : ARCH_HEIGHT, banner };
  };
  return [...archSpots(route).map((spot) => at(spot, false)), ...bannerPlacements(route).map((spot) => at(spot, true))].filter(Boolean);
}

/**
 * What a camera flying over the map needs to know, as plain data: the
 * island's centre and size, the sea level, and a coarse height grid so it
 * never flies into a hill.
 */
export function worldOverview(terrain, sea, cell = 100) {
  const island = terrain.island;
  const center = island?.center ?? terrain.index.center;
  let radius = 1500;
  if (island) for (let a = 0; a < 360; a += 5) radius = Math.max(radius, island.radiusAt((a * Math.PI) / 180));
  const x0 = Math.floor((center[0] - radius - cell) / cell) * cell;
  const z0 = Math.floor((center[1] - radius - cell) / cell) * cell;
  const columns = Math.ceil((2 * radius + 2 * cell) / cell) + 1;
  const heights = new Float32Array(columns * columns);
  for (let r = 0; r < columns; r += 1) {
    for (let c = 0; c < columns; c += 1) heights[r * columns + c] = Math.max(sea, terrain.height(x0 + c * cell, z0 + r * cell));
  }
  return { center, radius, sea, grid: { x0, z0, cell, columns, rows: columns, heights } };
}

/**
 * Points along every route's forest stretches, one per 40 m of road, for the plan to wood densely.
 * @param {object[]} routes
 * @param {Map<object, {forests: {from: number, to: number}[]}>} zonesOf
 * @returns {{x: number, z: number}[]}
 */
export function forestPoints(routes, zonesOf) {
  const points = [];
  for (const route of routes) {
    for (const { from, to } of zonesOf.get(route)?.forests ?? []) {
      for (let d = from; d <= to; d += 40) {
        const [x, , z] = roadFrame(route, d).center;
        points.push({ x, z });
      }
    }
  }
  return points;
}

/**
 * Stretches of `route` (by distance) that run on points already drawn for
 * one of `drawn`, in either direction: map routes and network roads share
 * stretches point for point (ADR 0010).
 */
export function sharedStretches(route, drawn) {
  const key = (n) => `${n.x.toFixed(2)},${n.y.toFixed(2)}`;
  const taken = new Set();
  for (const other of drawn) {
    for (let i = 0; i + 1 < other.nodes.length; i += 1) {
      // Either way round: a route may ride a road of the network backwards.
      taken.add(`${key(other.nodes[i])}>${key(other.nodes[i + 1])}`);
      taken.add(`${key(other.nodes[i + 1])}>${key(other.nodes[i])}`);
    }
  }
  const stretches = [];
  for (let i = 0; i + 1 < route.nodes.length; i += 1) {
    if (!taken.has(`${key(route.nodes[i])}>${key(route.nodes[i + 1])}`)) continue;
    const from = route.cumulative[i];
    const to = route.cumulative[i + 1];
    const last = stretches[stretches.length - 1];
    if (last && Math.abs(last.to - from) < 1e-6) last.to = to;
    else stretches.push({ from, to });
  }
  return stretches;
}

const onStretches = (stretches, d) => stretches.some((s) => d >= s.from - 1e-6 && d <= s.to + 1e-6);

/**
 * A route this long (a 180 km course) can't have the valley's density all
 * along it: the world would have millions of triangles. Scenery, ground
 * detail, roads and far terrain get this much thinner instead.
 */
export const LONG_ROUTE_M = 60_000;

/** The ridden road's drawn asphalt, as `roadSurfaceAt` takes it: the strip step this route is built with, and its lift. */
export function riddenSurface(route) {
  return { step: route.length > LONG_ROUTE_M ? LONG.roadStep : 4, lift: ROAD_LIFT.ridden };
}
const DEFAULT_RIVER = Object.freeze([0.22, 0.45, 0.6]);
/** The look of each café of the valley map; any other café is a valley café. */
const CAFE_STYLE = Object.freeze({ "valley-cafe": "valley", "forge-hut": "hut", "hill-cafe": "hilltop", "beach-cafe": "beach" });
const LONG = Object.freeze({ trees: 0.12, ground: 0.1, roadStep: 8, markingStep: 6, railGrade: 6, railStep: 8 });

/**
 * Builds the whole world for a route and the `others` on its map, or, given
 * the map's road `network` (#26), for the route on that network.
 *
 * Shared things (terrain, rivers, the plan) are built for all
 * routes in a fixed order, so the world looks the same whichever route you
 * ride; markers, arches, spectators and signs belong to the ridden route.
 * With a network they are built per road instead, so a road several routes
 * share is decorated once, and every café of the map gets its café.
 *
 * Returns placement data for the new world (arches, furniture, crowd, cafés and gyms), the road and river strips
 * and the ground grids.
 */
export function buildWorld(route, { others = [], network = null, biome = temperate, season = "summer", detail = "high" } = {}) {
  biome = resolveBiome(typeof biome === "string" ? biome : biome.id);
  const roads = network ? network.roads() : null;
  // Every route of the map keeps its asphalt clear, whichever is ridden, so the world looks the same from all of them.
  const mapRoutes = [route, ...others.filter((o) => o.id !== route.id)];
  // Tracks (#107): routes of the map that aren't walks over its roads, drawn and levelled like them.
  const tracks = network ? mapRoutes.filter((r) => !network.routes.some((w) => w.id === r.id)) : [];
  // Everything drawn as a road (the ridden route first), and what the shared
  // things are built along.
  const routes = network ? [route, ...roads, ...tracks.filter((t) => t !== route)] : mapRoutes;
  const ordered = network ? roads : [...routes].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const seed = network ? network.seed : mapSeed(route);
  const zonesOf = new Map(routes.map((r) => [r, resolveZones(r)]));
  const ends = !network && ordered.length === 1 && route.loop === false ? scenicEnds(route) : [];
  const base = network ? networkTerrain(network, [...roads, ...tracks], { keepClear: mapRoutes }) : terrainModel([...ordered, ...ends], { seed });
  const sea = waterLevel(base.index);
  const rivers = ordered.flatMap((r) => zonesOf.get(r).rivers.map((z) => ({ ...buildRiverPath(r, base, z.at, r.seed >>> 0, sea), route: r })));
  const terrain = rivers.length > 0 ? withRivers(base, rivers, sea - RIVER.mouthDepth) : { ...base, riverDistance: () => Infinity };
  const half = roadHalfWidth(route.lanes) + VERGE;

  const long = route.length > LONG_ROUTE_M;
  const ground = groundExtent(terrain);

  // Where woods, fields and verges go (and which ground is farmed): the plan, then the ground that tints and ploughs by it.
  const regions = network?.regions ?? [];
  // Where the cafés (and so the outdoor gyms) stand: the plan keeps plants and the towns' houses off them.
  const cafeRoads = network
    ? network.cafes().flatMap((cafe) => {
        const start = route.positionAt(0);
        if (Math.hypot(start.x - cafe.x, start.y - cafe.y) < 30) return [{ road: route, cafeId: cafe.id }];
        const road = network.roadFrom(cafe.id);
        return road ? [{ road, cafeId: cafe.id }] : [];
      })
    : ordered.map((road) => ({ road, cafeId: null }));
  // The roadside boards' sites on the ridden route; their ground is kept clear like the cafés'.
  const boardSitesOnRoute = boardSites(route, { villages: zonesOf.get(route).villages });
  const plan = planWorld({ terrain, roads: terrain.index, rivers, regions, forests: forestPoints(routes, zonesOf), settlements: network?.settlements ?? [], landmarks: network?.landmarks ?? [], clearings: [...cafeRoads.flatMap(({ road, cafeId }) => [cafeClearing(road), gymClearing(road), ...(cafeId === "valley-cafe" ? [studioClearing(road)] : [])]), ...boardClearings(route, boardSitesOnRoute)], routes, seed, season, detail, bounds: ground.bounds });
  // Keep the same junctions clear of scenery and road detail, whichever
  // route the rider arrives on.
  const junctionPoints = junctionClearings(network);
  const towns = new Occupancy(100);
  for (const { center, radius } of plan.settlements) towns.add(center[0], center[1], radius);
  const bankAt = (x, z) => junctionBankAt(junctionPoints, x, z);
  // Lane paint can approach closer than raised shoulders and scenery.
  const paintAt = (x, z) => junctionPoints.every(([px, pz]) => Math.hypot(x - px, z - pz) > 13);
  if (junctionPoints.length) {
    for (const town of plan.settlements) town.lamps = town.lamps.filter(({ x, z }) => bankAt(x, z) > 0);
  }
  const grids = buildGroundGrids(terrain, ground, { season, long, regions });

  // The ridden road on top; the others skip what is already drawn and sit
  // lower where they overlap it at junctions, markings included.
  const shared = new Map();
  // On a network the ridden route runs on roads of the index: those aren't "other" roads to it.
  const ridden = new Set(network ? roads.filter((road) => sharedStretches(road, [route]).length > 0) : []);
  const pads = network ? junctionPads(network) : null;
  // Snow is ploughed up against the kerbs: no gutter to see in winter.
  const townEdge = biome.road.bank ? null : townEdges(plan.settlements);
  const strips = pads ? [pads] : [];
  const outsideBend = pads ? surfaceClearance(pads) : null;
  const posts = [];
  // Where a road crosses a river on a bridge: no posts or rails there (the parapets stand in their place).
  const onBridge = (r, d) => rivers.some((river) => river.route === r && Math.abs(r.wrap(d - river.at + r.length / 2) - r.length / 2) < BRIDGE_HALF_LENGTH + 6);
  for (const [i, r] of routes.entries()) {
    const stretches = sharedStretches(r, routes.slice(0, i));
    shared.set(r, stretches);
    const other = (s) => s.route !== r && !(i === 0 && ridden.has(s.route));
    const otherRoad = (x, z) => base.index.nearest(x, z, 1, other)?.distance < roadHalfWidth(r.lanes) + VERGE;
    const skip = (d) => onStretches(stretches, d);
    strips.push(
      roadStrips(r, {
        ...(long ? { step: LONG.roadStep, markingStep: LONG.markingStep } : {}),
        villageAt: (d) => {
          const { x, y } = r.positionAt(d);
          return towns.blocked(x, -y) || inStretch(r, zonesOf.get(r).villages, d);
        },
        bank: biome.road.bank ?? null,
        rut: long ? null : (biome.road.rut ?? null),
        lift: i === 0 ? ROAD_LIFT.ridden : ROAD_LIFT.other,
        skip,
        townEdge,
        ...(junctionPoints.length ? { bankAt, paintAt, outsideBend } : {}),
      }),
    );
    buildRoadPosts(r, { biome, detail: !long, skip: (d) => skip(d) || onBridge(r, d), clear: (x, z) => !bankAt(x, z) || otherRoad(x, z), into: posts });
  }

  for (const end of ends) strips.push(roadStrips(end, { bank: biome.road.bank, rut: biome.road.rut }));
  // The towns' streets, squares and pavements and the farms' drives ride with the road.
  const groundHeight = heightSampler(grids.near);
  const streets = streetStrips(plan.settlements, terrain, { farms: plan.farms, ground: grids.near });
  const offPavement = surfaceClearance(streets, ROAD_KIND.pavement);
  strips.push(streets, townCrossings(plan.settlements));

  // Places other features must keep clear of.
  const occupancy = new Occupancy();
  const nearRiver = (x, z, margin = 0) => terrain.riverDistance(x, z) < RIVER.halfWidth + RIVER.bank * 0.6 + margin;
  const nearRoad = (x, z, radius) => terrain.distanceToRoad(x, z) < half + radius * 0.8;
  const avoid = (x, z, radius = 0) => nearRiver(x, z, radius) || terrain.height(x, z) < ground.water + 2.5 || nearRoad(x, z, radius);

  // The bike café where rides start, before anything else claims the spot
  // (one for all routes that start at the same place); each cafe road gets one.
  const cafes = [];
  const cafeSpots = [];
  const cafeSites = [];
  const cafeNames = new Map((network?.cafes() ?? []).map((node) => [node.id, node.name]));
  const gyms = [];
  let studio = null;
  for (const { road: r, cafeId } of cafeRoads) {
    const start = r.positionAt(0);
    if (cafes.some((c) => Math.hypot(c.x - start.x, c.y - start.y) < 30)) continue;
    cafes.push(start);
    const cafe = buildBikeCafe(r, terrain, { occupancy, avoid });
    if (!cafe) continue;
    cafeSpots.push(cafe.position);
    cafeSites.push({ id: cafeId, name: cafeNames.get(cafeId) ?? "Bike café" /* i18n-ok */, style: CAFE_STYLE[cafeId] ?? "valley", position: cafe.position, yaw: cafe.yaw, forecourt: cafe.forecourt });
    // The outdoor gym next to it, where workout riders train (#77).
    const gym = buildOutdoorGym(r, terrain, { occupancy, avoid, cafeId });
    if (gym) gyms.push(gym);
    // The spin studio across the road from the Valley Café only.
    if (cafeId === "valley-cafe") studio = studioSite(r, terrain, { occupancy, avoid });
  }
  const boards = placeBoards(route, terrain, boardSitesOnRoute, { occupancy, avoid, boxes: plotBoxes(plan) });
  const crowdGap = (distance) => {
    const [x, , z] = roadFrame(route, distance).center;
    return bankAt(x, z) === 0 ? 10 : 0;
  };
  const { people, barriers } = buildSpectators(route, terrain, { seed: route.seed >>> 0, biome, crowdGap, blocked: (x, z) => nearRiver(x, z) || occupancy.blocked(x, z, 1) });
  // Rails, signs and the crowd's barriers are placement data for the furniture layer; the people are the crowd layer's.
  const furniture = { rails: [], signs: [], flammeRouge: null, barriers };
  const collect = (found) => {
    for (const rail of found.rails) furniture.rails.push(rail);
    for (const sign of found.signs) furniture.signs.push(sign);
    furniture.flammeRouge ??= found.flammeRouge;
  };
  for (const r of ordered) {
    const { villages, cliffs } = zonesOf.get(r);
    collect(roadsideFurniture(r, terrain, {
      cliffs,
      villages,
      markers: r === route,
      twoWay: Boolean(network),
      ...(long ? { railGrade: LONG.railGrade, railStep: LONG.railStep } : {}),
      skip: (d) => (!network && onStretches(shared.get(r), d)) || onBridge(r, d) || inStretch(r, villages, d, 10),
    }));
  }
  // On a network the roads have the rails; the ridden route adds its signs.
  if (network) collect(roadsideFurniture(route, terrain, { rails: false }));

  // The crowd follows the starting route, but an exit through its barriers
  // must be open even before a rider picks that road.
  const surface = mergeStrips(strips);
  // Imported tracks can run back alongside themselves without a junction node.
  const standalone = !network && needsTrackClearance(route);
  const clear = network || standalone ? surfaceClearance(surface) : null;
  groundPlants(plan, groundHeight, ground.water, offPavement, clear);
  // Only the plants left after clearance should cast baked shadows.
  grids.paint = shadeLandPaint(paintLandUse(plan.landUse.parcels, { bounds: ground.bounds, season }), shadeCasters(plan));
  const outside = ([x, , z]) => bankAt(x, z) > 0;
  if (junctionPoints.length || standalone) {
    const clearSegment = ({ a, b }) => outside(a) && outside(b);
    const offRoad = ({ a, b }) =>
      clear(a[0], a[2], 0.25) && clear(b[0], b[2], 0.25) && clear((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, 0.25);
    furniture.barriers = furniture.barriers.filter(offRoad);
    furniture.rails = furniture.rails.filter(standalone ? offRoad : clearSegment);
    furniture.signs = furniture.signs.filter(({ position, kind }) => outside(position) && ((!standalone && kind !== "chevron") || clear(position[0], position[2], 0.8)));
  }

  // Follow the rendered shoulder with the feet while the beam follows the road grade.
  const railSpace = new Occupancy(4);
  for (const rail of furniture.rails) {
    const { a, b } = rail;
    rail.footA = groundHeight(a[0], a[2]);
    rail.footB = groundHeight(b[0], b[2]);
    const steps = Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2])) || 1;
    for (let i = 0; i <= steps; i++) railSpace.add(a[0] + (b[0] - a[0]) * i / steps, a[2] + (b[2] - a[2]) * i / steps, 0.65);
  }
  furniture.signs = furniture.signs.filter(({ position: [x, , z] }) => !railSpace.blocked(x, z));
  // Reserve the fixed signs first, then the main crowds before loose groups.
  const standing = new Occupancy(4);
  for (const { position: [x, , z] } of furniture.signs) standing.add(x, z, 1.2);
  const spectators = people.filter(({ position: [x, , z] }) => {
    if (standing.blocked(x, z) || railSpace.blocked(x, z) || (clear && !clear(x, z, 0.6))) return false;
    standing.add(x, z, 0.85);
    return true;
  });

  for (const { position } of [...spectators, ...furniture.signs]) position[1] = groundHeight(position[0], position[2]);
  for (const { a, b } of furniture.barriers) {
    for (const p of [a, b]) p[1] = groundHeight(p[0], p[2]);
  }

  // Markers and guardrails use the same shoulder offset. Reserve the final
  // runs after junction trimming, including their end posts and the crowd.
  const reserved = new Occupancy(8);
  const reserveSpan = ({ a, b }) => {
    reserved.add((a[0] + b[0]) / 2, (a[2] + b[2]) / 2, Math.hypot(a[0] - b[0], a[2] - b[2]) / 2 + 0.65);
  };
  furniture.rails.forEach(reserveSpan);
  // A permanent rail already separates riders and spectators on a descent.
  furniture.barriers = furniture.barriers.filter(({ a, b }) =>
    !reserved.blocked(a[0], a[2]) && !reserved.blocked(b[0], b[2]) &&
    !reserved.blocked((a[0] + b[0]) / 2, (a[2] + b[2]) / 2));
  furniture.barriers.forEach(reserveSpan);
  for (const { position: [x, , z] } of [...furniture.signs, ...spectators]) reserved.add(x, z, 1.2);
  // A snowman faces the road along local -Z. If the shoulder is occupied,
  // try the snowy verge behind it, away from pavement, buildings and drops.
  const markers = posts.filter(({ position, yaw, kind }) => {
    const [x, y, z] = position;
    if ((!standalone || clear(x, z, 0.6)) && !reserved.blocked(x, z) && offPavement(x, z, 0.6)) {
      position[1] = groundHeight(x, z);
      return true;
    }
    if (kind !== "marker" && kind !== "kmMarker") return false;
    const px = x + 2.8 * Math.sin(yaw);
    const pz = z + 2.8 * Math.cos(yaw);
    if (!offPavement(px, pz, 0.6) || reserved.blocked(px, pz) || occupancy.blocked(px, pz, 1) || avoid(px, pz, 1)) return false;
    if (maskAt(plan.masks, px, pz) !== MASK.verge || (clear && !clear(px, pz, 1))) return false;
    const py = groundHeight(px, pz);
    if (Math.abs(py - y) > 0.9 || py < ground.water + 1) return false;
    position[0] = px;
    position[1] = py;
    position[2] = pz;
    return true;
  });

  // The river's colour is a bare colour or an object with colour, opacity and (frozen) ice patches.
  const river = Array.isArray(biome.river) ? { color: biome.river } : (biome.river ?? {});
  const riverStyle = { color: [...(river.color ?? DEFAULT_RIVER)], alpha: river.alpha ?? 0.85, ice: river.ice ?? null };

  return {
    // The view needs the biome to resolve its sky and lighting at render time.
    biome: biome.id,
    season,
    // The level the plan's populations (trees, roadside, animals) were budgeted for.
    detail,
    terrain,
    zones: zonesOf.get(route),
    cafes: cafeSpots,
    cafeSites,
    gyms,
    studio,
    boards,
    waterLevel: ground.water,
    ground: grids,
    plan,
    clouds: planClouds({ seed, center: terrain.index.center, meanElevation: terrain.index.meanElevation, style: biome.sky?.clouds ?? temperate.sky.clouds }),
    overview: worldOverview(terrain, ground.water),
    arches: archPlacements(route, junctionPoints, clear),
    furniture,
    roads: { strips: surface, style: roadStyle(biome), posts: markers },
    rivers: { strips: riverStrips(rivers, riverStyle), bridges: buildBridges(rivers, terrain, biome), style: riverStyle },
    crowd: { people: spectators, figure: biome.people.motion === "clap" ? "penguin" : "person" },
  };
}
