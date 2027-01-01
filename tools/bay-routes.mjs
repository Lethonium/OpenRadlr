/**
 * Writes the road map of the bay's island and the routes on it (docs/routes.md, "Road networks"):
 *   routes/maps/bay-island.json    the places and the roads between them
 *   routes/the-climb.json          The Climb, from the port to the summit and back
 *   routes/over-the-bridge.json    Over the Bridge, from the port into the bay
 *   routes/forest-round.json       Forest Round, once round all of Forest Island
 *   routes/beach-round.json        Beach Round, once round Beach Island
 *   routes/island-hopping.json     Island Hopping, over all bridges
 *   routes/grand-tour.json         and every other route of a recipe (client/public/js/bay/recipes.js), with
 *   client/public/js/bay/recipeLines.js   its line for the app
 *   routes/bay.json                The Bay: its points, the map and the walk over its roads; name, lanes and the like stay as they are
 * Run it with `make bay-routes` after changing the climb's line (client/public/bay/src/island/roads.js, loops.js) or the bay's
 * (client/public/bay/src/worlds/bay/rideLine.js), and commit the files; client/test/bay/islandRoutes.test.js fails while they are out of date.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

import { PORT_JOIN, TOP_JOIN } from "../client/public/bay/src/island/loops.js";
import { BEACH_LANE, CLIMB, CROSSING, FOREST_LANE } from "../client/public/bay/src/island/roads.js";
import { BEACH_LOOP, beachHeightAt, beachPlaceAt } from "../client/public/js/bay/beachLoop.js";
import { CLIMB_LOOP, climbHeightAt, climbPlaceAt } from "../client/public/js/bay/climbLoop.js";
import { BEACH_HOME, BEACH_OUT, CROSSING_LOOP, crossingHeightAt, crossingPlaceAt, FORK_AT } from "../client/public/js/bay/crossingLoop.js";
import { FOREST_LOOP, forestHeightAt, forestPlaceAt, MEETS, PARTS, RING } from "../client/public/js/bay/forestLoop.js";
import { HOPPING_LOOP, hoppingHeightAt, hoppingPlaceAt, SOUTH_HOME, SOUTH_OUT } from "../client/public/js/bay/hoppingLoop.js";
import { deckOf } from "../client/public/bay/src/worlds/bay/decks.js";
import { FERRY_LINES, JETTY_TURN_M, pierToJetty, pierToMole, RAMP_TURN_M } from "./ferry-line.mjs";
import { heightAt, LOOP_LENGTH, placeAt } from "../client/public/js/bay/pathLoop.js";
import { readRecipe, RECIPES } from "../client/public/js/bay/recipes.js";
import en from "../client/public/js/i18n/en.js";
import { cutLine } from "./recipe-line.mjs";

const ROUTES = new URL("../routes/", import.meta.url);
const MAP = { id: "bay-island", seed: 77 };
/** Metres between the points of a road and of a route. */
const STEP = 4;

const cm = (value) => +value.toFixed(2);
/** A place in a file: x east, y north, height. */
const point = (x, z, y) => [cm(x), cm(-z), cm(y)];
/** Points every STEP m of a stretch, both ends included. */
const sampled = (from, to, at) => {
  const n = Math.max(1, Math.round((to - from) / STEP));
  return Array.from({ length: n + 1 }, (_, i) => at(from + ((to - from) * i) / n));
};
const lengthOf = (points) => points.reduce((sum, [x, y], i) => (i ? sum + Math.hypot(x - points[i - 1][0], y - points[i - 1][1]) : 0), 0);
const lapOf = (points) => lengthOf([...points, points[0]]);

/** The point of the climb's road at `s`. */
const roadAt = (s, { points } = CLIMB) => {
  const p = points.reduce((best, q) => (Math.abs(q.s - s) < Math.abs(best.s - s) ? q : best));
  return point(p.x, p.z, p.y);
};
const pathAt = (s) => {
  const { x, z } = placeAt(s);
  return point(x, z, heightAt(s));
};
/** Where the bay's loop is nearest to a place, between two distances. */
const nearestOnLoop = (x, z, from, to) => {
  const metres = Array.from({ length: Math.floor(to - from) + 1 }, (_, i) => from + i);
  const away = (s) => Math.hypot(placeAt(s).x - x, placeAt(s).z - z);
  return metres.reduce((best, s) => (away(s) < away(best) ? s : best));
};

/** The bay's loop runs from the jetty to the island, round it, home, on round the outer point and home again. */
const jetty = placeAt(0);
/** A loop at the end of the path: where it leaves the path and comes back to it, by the last place of its boardwalk, and a place on the way (or half way). */
function round(id, from, to, by = null) {
  const { x, z } = deckOf(id).points.at(-1);
  const passes = Array.from({ length: Math.floor(to - from) }, (_, i) => from + i).filter((s) => Math.hypot(placeAt(s).x - x, placeAt(s).z - z) < 5);
  const out = nearestOnLoop(x, z, passes[0], passes[0] + 10);
  const back = nearestOnLoop(x, z, passes.at(-1) - 10, passes.at(-1));
  const far = by ? nearestOnLoop(by.x, by.z, out, back) : (out + back) / 2, node = pathAt(out);
  return { out, back, far, there: sampled(out, far, pathAt), home: [...sampled(far, back, pathAt).slice(0, -1), node] };
}
const isle = round("cliffs", 0, LOOP_LENGTH / 2, deckOf("cliffs").points[0]);
const homeAgain = nearestOnLoop(jetty.x, jetty.z, isle.back, LOOP_LENGTH - 400);
const outer = round("point", homeAgain, LOOP_LENGTH);

/** The climb's lap as points; the two loops at its ends begin and end exactly on its road. */
const lapAt = (s) => point(climbPlaceAt(s).x, climbPlaceAt(s).z, climbHeightAt(s));
const { gate: GATE, home: PORT_HOME, turnsOff: TURNS_OFF, far: TOP_FAR, left: TOP_LEFT } = CLIMB_LOOP, GATE_AT = PORT_JOIN, RIDGE_AT = CLIMB.length - TOP_JOIN;
const quay = lapAt(0);

/** The places of a lap as points. */
const along = (placeAt, heightAt) => (s) => point(placeAt(s).x, placeAt(s).z, heightAt(s));
const roundAt = along(forestPlaceAt, forestHeightAt), shoreAt = along(beachPlaceAt, beachHeightAt);
/** Metres of Forest Round to where the lane to the stone bridges leaves it. */
const TAIL_AT = (() => {
  const [{ x, z }] = BEACH_LANE.points, away = (s) => Math.hypot(forestPlaceAt(s).x - x, forestPlaceAt(s).z - z);
  let best = FOREST_LOOP.mouth;
  for (let s = best; s < FOREST_LOOP.cove; s++) if (away(s) < away(best)) best = s;
  return best;
})();

const edge = (id, from, to, points) => ({ id, from, to, type: "lane", length: cm(lengthOf(points)), points, markers: [], zones: [] });
const EDGES = [
  edge("port-up", "port", "port-gate", [...sampled(0, GATE, lapAt).slice(0, -1), roadAt(GATE_AT)]),
  edge("port-down", "port-gate", "port", [roadAt(GATE_AT), ...sampled(PORT_HOME, CLIMB_LOOP.length, lapAt).slice(1, -1), quay]),
  edge("climb-port", "port-gate", "fork", sampled(GATE_AT, FORK_AT, (s) => roadAt(s))),
  edge("climb-low", "fork", "village-square", sampled(FORK_AT, CLIMB.square, (s) => roadAt(s))),
  edge("climb-high", "village-square", "summit", sampled(CLIMB.square, RIDGE_AT, (s) => roadAt(s))),
  edge("summit-east", "summit", "summit-north", [roadAt(RIDGE_AT), ...sampled(TURNS_OFF, TOP_FAR, lapAt).slice(1)]),
  edge("summit-west", "summit-north", "summit", [...sampled(TOP_FAR, TOP_LEFT, lapAt).slice(0, -1), roadAt(RIDGE_AT)]),
  edge("high-bridge", "fork", "bay-beach", [...sampled(0, CROSSING.length, (s) => roadAt(s, CROSSING)).slice(0, -1), pathAt(BEACH_OUT)]),
  edge("bay-shore", "bay-jetty", "bay-beach", sampled(0, BEACH_OUT, pathAt)),
  edge("bay-north", "bay-beach", "bay-harbour", sampled(BEACH_OUT, isle.out, pathAt)),
  edge("bay-isle-harbour", "bay-harbour", "bay-cove", isle.there),
  edge("bay-isle-cliffs", "bay-cove", "bay-harbour", isle.home),
  edge("bay-south", "bay-jetty", "bay-lane", sampled(homeAgain, SOUTH_OUT, pathAt)),
  edge("bay-outer", "bay-lane", "bay-cape", sampled(SOUTH_OUT, outer.out, pathAt)),
  edge("timber-bridge", "bay-lane", "forest-landing", [pathAt(SOUTH_OUT), ...sampled(0, FOREST_LANE.length, (s) => roadAt(s, FOREST_LANE)).slice(1, -1), roundAt(0)]),
  edge("forest-north", "forest-landing", "forest-mouth", sampled(0, FOREST_LOOP.mouth, roundAt)),
  edge("forest-gorge", "forest-mouth", "forest-cove", RING.slice(PARTS, MEETS + 1).filter((_, i, all) => i % 2 === 0 || i === all.length - 1).map(({ x, z, y }) => point(x, z, y))),
  edge("forest-head", "forest-mouth", "forest-tail", sampled(FOREST_LOOP.mouth, TAIL_AT, roundAt)),
  edge("forest-east", "forest-tail", "forest-cove", sampled(TAIL_AT, FOREST_LOOP.cove, roundAt)),
  edge("stone-bridges", "forest-tail", "beach-lane", [roundAt(TAIL_AT), ...sampled(0, BEACH_LANE.length, (s) => roadAt(s, BEACH_LANE)).slice(1, -1), shoreAt(BEACH_LOOP.lane)]),
  edge("beach-shore", "beach-harbour", "beach-lane", sampled(0, BEACH_LOOP.lane, shoreAt)),
  edge("beach-west", "beach-lane", "beach-harbour", sampled(BEACH_LOOP.lane, BEACH_LOOP.length, shoreAt)),
  edge("forest-west", "forest-cove", "forest-landing", sampled(FOREST_LOOP.cove, FOREST_LOOP.length, roundAt)),
  edge("bay-cape-south", "bay-cape", "bay-point", outer.there),
  edge("bay-cape-north", "bay-point", "bay-cape", outer.home),
];
const ends = (id) => EDGES.find((road) => road.id === id).points;
const node = (id, kind, name, [x, y, elevation]) => ({ id, kind, name, x, y, elevation });
const NODES = [
  node("port", "village", "Fishing port", ends("port-up")[0]),
  node("port-gate", "junction", "Above the port", ends("climb-port")[0]),
  node("fork", "junction", "Bridge road", ends("climb-low")[0]),
  node("village-square", "village", "Village square", ends("climb-low").at(-1)),
  node("summit", "junction", "Summit", ends("climb-high").at(-1)),
  node("summit-north", "turn", "North side of the summit", ends("summit-west")[0]),
  node("bay-jetty", "junction", "Jetty", ends("bay-shore")[0]),
  node("bay-beach", "junction", "Beach", ends("bay-north")[0]),
  node("bay-harbour", "junction", "Bay harbour", ends("bay-north").at(-1)),
  node("bay-cove", "turn", "Pebble cove", ends("bay-isle-harbour").at(-1)),
  node("bay-cape", "junction", "Cape", ends("bay-outer").at(-1)),
  node("bay-lane", "junction", "Lane to the timber bridge", ends("bay-outer")[0]),
  node("forest-landing", "junction", "Landing", ends("forest-north")[0]),
  node("forest-mouth", "junction", "Mouth of the gorge", ends("forest-gorge")[0]),
  node("forest-tail", "junction", "Lane to the stone bridges", ends("forest-east")[0]),
  node("beach-lane", "junction", "Lane to Forest Island", ends("beach-shore").at(-1)),
  node("beach-harbour", "village", "Beach harbour", ends("beach-shore")[0]),
  node("forest-cove", "junction", "Forest cove", ends("forest-west")[0]),
  node("bay-point", "turn", "Outer point", ends("bay-cape-south").at(-1)),
];

/** A pier as points, from its place on the road; it begins exactly there. */
const pierOf = (place, points) => {
  const { x, y, elevation } = NODES.find(({ id }) => id === place);
  return [[x, y, elevation], ...points.map((p) => point(p.x, p.z, p.y))];
};
/** The ferry (docs/routes.md, "Ferries"): its piers, the road each leads back to and the metres it runs along that one, and the boats' line there and back. */
const FERRIES = [{
  id: "beach-ferry",
  name: "Beach ferry",
  ends: [
    { place: "bay-jetty", onto: "bay-shore", shared: JETTY_TURN_M, pier: pierOf("bay-jetty", pierToJetty()) },
    { place: "beach-harbour", onto: "beach-shore", shared: RAMP_TURN_M, pier: pierOf("beach-harbour", pierToMole()) },
  ],
  lines: FERRY_LINES.map((line) => line.map(([x, z]) => [cm(x), cm(-z)])),
}];

/** A walk as the route file has it, from [road, direction, where it ends as a share of the lap]. */
const walkOf = (lap, steps) =>
  steps.map(([id, dir, end], i) => ({ edge: id, dir, from: i ? cm(steps[i - 1][2] * lap) : 0, to: cm(end * lap), length: EDGES.find((road) => road.id === id).length }));

/** The climb's lap at the fork: as far as on the way over the bridge, which begins the same. */
const CLIMB_FORK = CROSSING_LOOP.fork;
/** The way home from above the port to the quay is as long on every route. */
const PORT_WAY = CLIMB_LOOP.length - PORT_HOME;
/** Metres of a lap where its way home passes a place that its way out passed at \`s\`: the way down to the quay is longer than the way up. */
const homeAt = (length, s) => length - PORT_WAY - (s - GATE);

function climb() {
  const { length } = CLIMB_LOOP, points = sampled(0, length, lapAt).slice(0, -1);
  const lap = lapOf(points);
  const share = (s) => s / CLIMB_LOOP.length;
  return {
    id: "the-climb",
    name: "The Climb",
    description: "From the fishing port through the olive terraces and the village square, once round the mountain above the sea, then up the hairpins, once round the summit below its chapel, and the same road home.",
    loop: true,
    lanes: 2,
    seed: 370,
    map: MAP,
    markers: [
      { type: "start_finish", distance: 0 },
      { type: "climb", distance: 60, length: Math.round(share(CLIMB_LOOP.top) * lap) - 90 },
    ],
    zones: [],
    walk: walkOf(lap, [["port-up", 1, share(GATE)], ["climb-port", 1, share(CLIMB_FORK)], ["climb-low", 1, share(CLIMB_LOOP.square)], ["climb-high", 1, share(TURNS_OFF)], ["summit-east", 1, share(TOP_FAR)], ["summit-west", 1, share(TOP_LEFT)], ["climb-high", -1, share(homeAt(length, CLIMB_LOOP.square))], ["climb-low", -1, share(homeAt(length, CLIMB_FORK))], ["climb-port", -1, share(length - PORT_WAY)], ["port-down", 1, 1]]),
    points,
  };
}

function overTheBridge() {
  const { length, fork, beach } = CROSSING_LOOP;
  const points = sampled(0, length, (s) => point(crossingPlaceAt(s).x, crossingPlaceAt(s).z, crossingHeightAt(s))).slice(0, -1);
  const lap = lapOf(points);
  const share = (s) => s / length;
  // In the bay: past the jetty to the cape, round the point, and back. Its loop runs the same way there.
  const inBay = (s) => share(beach + s - BEACH_HOME);
  const out = [["port-up", 1, share(GATE)], ["climb-port", 1, share(fork)], ["high-bridge", 1, share(beach)]];
  const there = [["bay-shore", -1, inBay(homeAgain)], ["bay-south", 1, inBay(SOUTH_OUT)], ["bay-outer", 1, inBay(outer.out)], ["bay-cape-south", 1, inBay(outer.far)], ["bay-cape-north", 1, inBay(outer.back)], ["bay-outer", -1, inBay(SOUTH_HOME)], ["bay-south", -1, inBay(LOOP_LENGTH)], ["bay-shore", 1, share(homeAt(length, beach))]];
  return {
    id: "over-the-bridge",
    name: "Over the Bridge",
    description: "From the fishing port over the high bridge between the two islands, along an old lane over the ridge down to the bay's beach, past the jetty and round the outer point over the water, and back.",
    loop: true,
    lanes: 2,
    seed: 541,
    map: MAP,
    markers: [
      { type: "start_finish", distance: 0 },
      { type: "climb", distance: Math.round(share(fork + 30) * lap), length: Math.round(share(830) * lap) },
    ],
    zones: [],
    walk: walkOf(lap, [...out, ...there, ["high-bridge", -1, share(homeAt(length, fork))], ["climb-port", -1, share(length - PORT_WAY)], ["port-down", 1, 1]]),
    points,
  };
}

function forestRound() {
  const { length, mouth, cove } = FOREST_LOOP;
  const points = sampled(0, length, roundAt).slice(0, -1), lap = lapOf(points);
  return {
    id: "forest-round",
    name: "Forest Round",
    description: "Once round the whole of Forest Island on its old ways: from the landing along the north coast, over the eastern headland and round the southern tip to the pebble cove, and home under pines and holm oaks.",
    loop: true,
    lanes: 2,
    seed: 733,
    map: MAP,
    markers: [{ type: "start_finish", distance: 0 }],
    zones: [],
    walk: walkOf(lap, [["forest-north", 1, mouth / length], ["forest-head", 1, TAIL_AT / length], ["forest-east", 1, cove / length], ["forest-west", 1, 1]]),
    points,
  };
}

function beachRound() {
  const { length, lane } = BEACH_LOOP;
  const points = sampled(0, length, shoreAt).slice(0, -1), lap = lapOf(points);
  return {
    id: "beach-round",
    name: "Beach Round",
    description: "Once round Beach Island: from the harbour behind the long beach through its dunes, past the lighthouse and over the salt pans to a quiet cove, then over the pine ridge and home along the south coast.",
    loop: true,
    lanes: 2,
    seed: 1021,
    map: MAP,
    markers: [{ type: "start_finish", distance: 0 }],
    zones: [],
    walk: walkOf(lap, [["beach-shore", 1, lane / length], ["beach-west", 1, 1]]),
    points,
  };
}

function islandHopping() {
  const { length, fork, beach, south, landing, cove, mouth, tail, isle, isleHome, tailHome, mouthHome, leaves, home } = HOPPING_LOOP, harbour = isle + BEACH_LOOP.lane;
  const points = sampled(0, length, along(hoppingPlaceAt, hoppingHeightAt)).slice(0, -1), lap = lapOf(points), share = (s) => s / length;
  const jettyOut = beach + homeAgain - BEACH_HOME, jettyHome = home + LOOP_LENGTH - SOUTH_HOME;
  return {
    id: "island-hopping",
    name: "Island Hopping",
    description: "All the islands in one ride: from the fishing port high over the strait to the bay, over the long timber bridge to Forest Island and up through its gorge, over two old stone bridges to Beach Island, once round it, and home.",
    loop: true,
    lanes: 2,
    seed: 907,
    map: MAP,
    markers: [
      { type: "start_finish", distance: 0 },
      { type: "climb", distance: Math.round(share(fork + 30) * lap), length: Math.round(share(830) * lap) },
    ],
    zones: [],
    walk: walkOf(lap, [
      ...[["port-up", 1, share(GATE)], ["climb-port", 1, share(fork)], ["high-bridge", 1, share(beach)], ["bay-shore", -1, share(jettyOut)], ["bay-south", 1, share(south)], ["timber-bridge", 1, share(landing)]],
      ...[["forest-west", -1, share(cove)], ["forest-gorge", -1, share(mouth)], ["forest-head", 1, share(tail)], ["stone-bridges", 1, share(isle)], ["beach-shore", -1, share(harbour)], ["beach-west", -1, share(isleHome)], ["stone-bridges", -1, share(tailHome)], ["forest-head", -1, share(mouthHome)], ["forest-north", -1, share(leaves)], ["timber-bridge", -1, share(home)], ["bay-south", -1, share(jettyHome)], ["bay-shore", 1, share(homeAt(length, beach))], ["high-bridge", -1, share(homeAt(length, fork))], ["climb-port", -1, share(length - PORT_WAY)], ["port-down", 1, 1]],
    ]),
    points,
  };
}

function bay() {
  const { points: _points, map: _map, walk: _walk, ...rest } = JSON.parse(readFileSync(new URL("bay.json", ROUTES), "utf8"));
  const points = sampled(0, LOOP_LENGTH, pathAt).slice(0, -1);
  const share = (s) => s / LOOP_LENGTH;
  const walk = walkOf(lapOf(points), [
    ...[["bay-shore", 1, share(BEACH_OUT)], ["bay-north", 1, share(isle.out)], ["bay-isle-harbour", 1, share(isle.far)], ["bay-isle-cliffs", 1, share(isle.back)], ["bay-north", -1, share(BEACH_HOME)], ["bay-shore", -1, share(homeAgain)]],
    ...[["bay-south", 1, share(SOUTH_OUT)], ["bay-outer", 1, share(outer.out)], ["bay-cape-south", 1, share(outer.far)], ["bay-cape-north", 1, share(outer.back)], ["bay-outer", -1, share(SOUTH_HOME)], ["bay-south", -1, 1]],
  ]);
  return { ...rest, map: MAP, walk, points };
}

/** A route from a recipe: its file, and its line for the app. */
function fromRecipe({ id, seed, roads }, routes) {
  const { points, walk, gaps, markers, line } = cutLine(readRecipe(roads), { map: { nodes: NODES, edges: EDGES, ferries: FERRIES }, routes });
  const [name, description] = ["name", "description"].map((key) => en[`route.${id}.${key}`]);
  return { file: { id, name, description, loop: true, lanes: 2, seed, map: MAP, markers, zones: [], walk, gaps, points }, line };
}

/** The app's module with the lines of all recipes, a line for each piece. */
const linesText = (recipes) =>
  `/** Written by tools/bay-routes.mjs from recipes.js: run \`make bay-routes\`. See recipeWay.js. */\nexport const RECIPE_LINES = Object.freeze({\n${recipes
    .map(({ file, line: { pieces, ...rest } }) => `  ${JSON.stringify(file.id)}: {\n${Object.entries(rest).map(([key, value]) => `    ${key}: ${JSON.stringify(value)},\n`).join("")}    pieces: [\n${pieces.map((piece) => `      ${JSON.stringify(piece)},\n`).join("")}    ],\n  },\n`)
    .join("")}});\n`;

/** JSON with a line for each point and each step of a walk. */
const text = (file) =>
  `${JSON.stringify(file, (key, value) => (key === "points" || key === "walk" ? value.map((entry) => `@${JSON.stringify(entry)}@`) : value), 2).replace(/"@(.*?)@"/g, (_, entry) => entry.replaceAll('\\"', '"'))}\n`;

/** The files as they belong into routes/: name to content. */
export function files() {
  const routes = [bay(), climb(), overTheBridge(), forestRound(), beachRound(), islandHopping()];
  // The Bay last: its way has no height of its own on land.
  const recipes = RECIPES.map((recipe) => fromRecipe(recipe, [...routes.slice(1), routes[0]]));
  // Nothing is drawn from this map, the island has its own engine; the smallest land there is lets every reader of maps read it.
  const terrain = { x0: -3200, y0: -3200, cell: 6400, columns: 2, rows: 2, scale: 0.1, heights: Buffer.alloc(8).toString("base64") };
  const map = {
    ...{ id: MAP.id, name: "Bay Island", seed: MAP.seed, version: 1, terrain, nodes: NODES, edges: EDGES, ferries: FERRIES },
    routes: [...routes, ...recipes.map(({ file }) => file)].map(({ id, name, description, seed, walk }) => ({ id, name, description, seed, walk: walk.map((step) => [step.edge, step.dir]) })),
  };
  return { "bay.json": text(routes[0]), "the-climb.json": text(routes[1]), "over-the-bridge.json": text(routes[2]), "forest-round.json": text(routes[3]), "beach-round.json": text(routes[4]), "island-hopping.json": text(routes[5]), "maps/bay-island.json": text(map), ...Object.fromEntries(recipes.map(({ file }) => [`${file.id}.json`, text(file)])), "../client/public/js/bay/recipeLines.js": linesText(recipes) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  mkdirSync(new URL("maps/", ROUTES), { recursive: true });
  for (const [name, content] of Object.entries(files())) {
    writeFileSync(new URL(name, ROUTES), content);
    console.log(`routes/${name}  ${(content.length / 1000).toFixed(0)} kB`);
  }
}
