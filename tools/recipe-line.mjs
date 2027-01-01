/**
 * Makes a route out of a recipe (client/public/js/bay/recipes.js): its line is cut out of the laps of the routes written by hand, so
 * that riders of two routes on one road are on the same line. Where no route turns from one road onto the next yet, it gets a corner.
 * Used by bay-routes.mjs.
 */
import { corner } from "../client/public/js/bay/lap.js";
import { restStops } from "../client/public/js/bay/restSpots.js";
import { wayOf } from "../client/public/js/bay/ways.js";
import { REST_EVERY_M } from "../client/public/js/ride/restPlan.js";

/** Metres between two points of a route. */
const STEP = 4;
/** Metres before and behind the place where two roads meet that a new corner takes. */
const CORNER = 6;
/** Climbs, each on its roads: where it begins, and how long it is or how far before the last one's end it is over (metres). */
const CLIMBS = [
  { roads: ["high-bridge"], from: 30, metres: 830 },
  { roads: ["climb-low", "climb-high"], from: 0, left: 30 },
];

const cm = (value) => +value.toFixed(2);
const nameOf = (step) => (step.ferry ? `[${step.ferry}]` : `${step.dir < 0 ? "-" : ""}${step.edge}`);
const same = (a, b) => a.edge === b.edge && a.dir === b.dir;

/** Where a step of a recipe begins and ends, after it came to `place`. */
function endsOf(step, map, place) {
  if (step.ferry) {
    const ends = map.ferries.find(({ id }) => id === step.ferry)?.ends.map((end) => end.place) ?? [];
    if (!ends.includes(place)) throw new Error(`[${step.ferry}] doesn't sail from ${place}`);
    return [place, ends.find((end) => end !== place)];
  }
  const road = map.edges.find(({ id }) => id === step.edge);
  if (!road) throw new Error(`there is no road ${step.edge}`);
  return step.dir > 0 ? [road.from, road.to] : [road.to, road.from];
}

function checkRoads(steps, map) {
  const begin = endsOf(steps[0], map)[0];
  let place = begin;
  let before = null;
  for (const step of steps) {
    const [from, to] = endsOf(step, map, place);
    if (from !== place) throw new Error(`${nameOf(before)} ends at ${place}, but ${nameOf(step)} begins at ${from}`);
    [place, before] = [to, step];
  }
  if (place !== begin) throw new Error(`${nameOf(before)} ends at ${place}, but ${nameOf(steps[0])} begins at ${begin}`);
}

/**
 * The shortest way by road between a ferry's two places, over roads that `routes` ride that way, without turning round on the spot.
 * @param {{from: string, to: string, last: [string, number], next: [string, number]}} ends last: the road one comes on; next: the one it goes on with
 * @returns {[string, number][]}
 */
export function wayRound({ map, routes }, { from, to, last, next }) {
  const ridden = new Map(routes.flatMap(({ walk }) => walk).map(({ edge, dir }) => [`${edge} ${dir}`, [edge, dir]]));
  const ends = ([edge, dir]) => endsOf({ edge, dir }, map);
  const back = (a, b) => a[0] === b[0] && a[1] === -b[1];
  let open = [{ at: from, came: last, metres: 0, way: [] }];
  const done = new Set();
  while (open.length) {
    open.sort((a, b) => a.metres - b.metres);
    const [here, ...rest] = open;
    open = rest;
    if (here.at === to && !back(here.came, next)) return here.way;
    const key = `${here.came}`;
    if (done.has(key)) continue;
    done.add(key);
    for (const road of ridden.values()) {
      if (ends(road)[0] !== here.at || back(road, here.came)) continue;
      open.push({ at: ends(road)[1], came: road, metres: here.metres + map.edges.find(({ id }) => id === road[0]).length, way: [...here.way, road] });
    }
  }
  throw new Error(`no way by road from ${from} to ${to}`);
}

/**
 * The roads of a stretch in runs, each as long as some route rides it in that order: `{route, first, count, step}`. Where a route
 * rides the last road of a run and the next one, the two runs have that last road in common.
 */
function runsOf(roads, routes) {
  const runs = [];
  for (let first = 0; first < roads.length; ) {
    const [best] = routes
      .flatMap((route) => route.walk.map((_, step) => {
        let count = 0;
        while (first + count < roads.length && same(route.walk[(step + count) % route.walk.length], roads[first + count])) count++;
        return { route, first, step, count };
      }))
      .sort((a, b) => b.count - a.count);
    if (!best?.count) throw new Error(`no route rides ${nameOf(roads[first])}`);
    runs.push(best);
    first += best.count;
    const turnsOn = (walk) => walk.some((step, i) => same(step, roads[first - 1]) && same(walk[(i + 1) % walk.length], roads[first]));
    if (best.count > 1 && first < roads.length && routes.some(({ walk }) => turnsOn(walk))) first--;
  }
  return runs;
}

/** The metres of `way` near `around` where it is nearest to a place. */
function nearest(way, { x, z }, around) {
  let best = around;
  const away = (s) => Math.hypot(way.placeAt(s).x - x, way.placeAt(s).z - z);
  for (let s = around - 40; s < around + 40; s += 0.05) if (away(s) < away(best)) best = s;
  return best;
}

/** The metres of a route's file as metres of its way. */
function onWay({ id, walk }) {
  const way = wayOf(id);
  const scale = way.length / walk.at(-1).to;
  return { way, at: (metres) => metres * scale };
}

/** A stretch as pieces, one for each road and each new corner, and where its roads end. */
function piecesOf(roads, routes, map) {
  const pieces = [];
  const runs = runsOf(roads, routes);
  runs.forEach(({ route, first, count, step }, r) => {
    const { way, at } = onWay(route);
    const lap = way.length;
    for (let k = 0; k < count; k++) {
      const laps = Math.floor((step + k) / route.walk.length) * lap;
      const { from, to } = route.walk[(step + k) % route.walk.length];
      const next = runs[r + 1];
      // From one line to the other half way along the road that both have.
      const [changes, goesOver] = [k === 0 && r > 0 && pieces.at(-1).road === first, k === count - 1 && next?.first === first + k];
      const [turnsIn, turnsOut] = [k === 0 && r > 0 && !changes, k === count - 1 && next && !goesOver];
      const piece = { route: route.id, from: laps + at(from) + (turnsIn ? CORNER : 0), until: laps + at(to) - (turnsOut ? CORNER : 0) };
      if (goesOver) piece.until = (piece.from + piece.until) / 2;
      if (changes) {
        const before = pieces.at(-1);
        piece.from = nearest(way, wayOf(before.route).placeAt(before.until), (piece.from + piece.until) / 2);
      }
      if (turnsIn) {
        const before = pieces.at(-1);
        const placeOf = (w, s) => ({ x: w.placeAt(s).x, z: w.placeAt(s).z, y: w.heightAt(s) });
        const node = map.nodes.find(({ id }) => id === endsOf(roads[first], map)[0]);
        const line = [placeOf(wayOf(before.route), before.until), placeOf(way, piece.from)];
        line.splice(1, 0, ...corner(line[0], { x: node.x, z: -node.y, y: node.elevation }, line[1]));
        pieces.push({ corner: line.map(({ x, z, y }) => [cm(x), cm(z), cm(y)]), road: first - 1 });
      }
      pieces.push({ ...piece, road: first + k });
    }
  });
  return pieces;
}

/** Places of a piece, both ends included, every STEP metres (a corner: all it has). */
function placesOf(piece) {
  if (piece.corner) return piece.corner;
  const way = wayOf(piece.route);
  const n = Math.max(1, Math.round((piece.until - piece.from) / STEP));
  return Array.from({ length: n + 1 }, (_, i) => {
    const s = piece.from + ((piece.until - piece.from) * i) / n;
    const { x, z } = way.placeAt(s);
    return [x, z, way.heightAt(s)];
  });
}

/**
 * @param {ReturnType<typeof import("../client/public/js/bay/recipes.js").readRecipe>} steps
 * @param {{map: object, routes: object[]}} island the map's file and those of the routes written by hand, the ones to cut from first
 * @returns {{points: number[][], walk: object[], gaps: object[], markers: object[], line: {length: number, gaps: number[], rests: [string, number][], pieces: object[]}}}
 */
export function cutLine(steps, { map, routes }) {
  checkRoads(steps, map);
  const stretches = [[]];
  const ferries = [];
  let place = endsOf(steps[0], map)[0];
  for (const step of steps) {
    const [from, to] = endsOf(step, map, place);
    if (step.ferry) {
      ferries.push({ ferry: step.ferry, from, to });
      stretches.push([]);
    } else stretches.at(-1).push(step);
    place = to;
  }

  const points = [];
  const pieces = [];
  const walk = [];
  const gaps = [];
  let metres = 0;
  const lay = ([x, z, y]) => {
    const point = [cm(x), cm(-z), cm(y)];
    const before = points.at(-1);
    if (before) metres += Math.hypot(point[0] - before[0], point[1] - before[1]);
    if (!before || point.some((value, i) => value !== before[i])) points.push(point);
  };
  const endRoad = (road) => {
    const from = walk.at(-1)?.to ?? 0;
    walk.push({ edge: road.edge, dir: road.dir, from, to: cm(metres), length: map.edges.find(({ id }) => id === road.edge).length });
  };
  stretches.forEach((roads, i) => {
    const here = piecesOf(roads, routes, map);
    here.forEach((piece, k) => {
      const at = metres;
      placesOf(piece).forEach((point, n, all) => {
        // The sea adds nothing.
        if (i > 0 && k === 0 && n === 0) {
          const before = metres;
          lay(point);
          metres = before;
        } else lay(point);
        // A corner belongs half to the one road and half to the other.
        if (piece.corner && n === all.length >> 1) endRoad(roads[piece.road]);
      });
      const { road, ...rest } = piece;
      pieces.push({ at, to: metres, ...rest });
      if (!piece.corner && !here[k + 1]?.corner && here[k + 1]?.road !== road) endRoad(roads[road]);
    });
    if (i < ferries.length) {
      const { ferry, from, to } = ferries[i];
      const [last, next] = [roads.at(-1), stretches[i + 1][0]];
      gaps.push({ point: points.length - 1, ferry, around: wayRound({ map, routes }, { from, to, last: [last.edge, last.dir], next: [next.edge, next.dir] }), at: metres });
    }
  });
  // The lap's last point is its first one.
  points.pop();

  /** The same place of a road, `share` along it, each time it is ridden. */
  const everyTime = ({ edge, dir }, share) => walk.filter((step) => same(step, { edge, dir })).map(({ from, to }) => from + share * (to - from));
  const rests = routes.flatMap((route) => restStops(route.id).flatMap(([spot, at]) => {
    const step = route.walk.find(({ to }) => at < to);
    return everyTime(step, (at - step.from) / (step.to - step.from)).map((s) => [spot, Math.round(s)]);
  }));
  const climbs = CLIMBS.flatMap(({ roads, from, metres: long, left }) =>
    walk
      .map((step, i) => walk.slice(i, i + roads.length))
      .filter((run) => run.length === roads.length && run.every(({ edge, dir }, i) => edge === roads[i] && dir > 0))
      .map((run) => ({ type: "climb", distance: Math.round(run[0].from + from), length: Math.round(long ?? run.at(-1).to - left - run[0].from - from) })));
  // No more of them than anybody is asked about: what comes sooner would never be offered.
  const few = [];
  for (const rest of rests.sort((a, b) => a[1] - b[1])) if (!few.length || rest[1] - few.at(-1)[1] > REST_EVERY_M) few.push(rest);
  return {
    points,
    walk,
    gaps: gaps.map(({ at: _, ...gap }) => gap),
    markers: [{ type: "start_finish", distance: 0 }, ...climbs.sort((a, b) => a.distance - b.distance)],
    line: {
      length: cm(metres),
      gaps: gaps.map(({ at }) => cm(at)),
      rests: few,
      pieces: pieces.map(({ at, to, ...piece }) => ({ at: cm(at), to: cm(to), ...(piece.corner ? piece : { route: piece.route, from: cm(piece.from), until: cm(piece.until) }) })),
    },
  };
}
