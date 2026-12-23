#!/usr/bin/env node
/**
 * Turns the road up a real climb into a one-way route (#211, docs/routes.md).
 *
 *   node tools/climb.mjs track.gpx --id my-climb --name "My Climb" [--description text] [--geo lat,lon]
 *     [--seed n] [--sigma metres] [--to-top] [--target-length m] [--target-climb m] [--keep-elevation]
 *       a GPX of the road, ridden uphill: writes routes/my-climb.json. Its heights come from the
 *       Copernicus DEM (network); --keep-elevation takes those of the file
 *   node tools/climb.mjs --bundled            writes the climbs of routes/sources/climbs.json from their GPX
 *   node tools/climb.mjs --bundled --fetch    routes their GPX over OpenStreetMap again first (network)
 *
 * --to-top ends the ride at the track's highest point. --geo puts exported rides at sea: a virtual
 * ride must not land on the real road's segments.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { gpxToRoute, parseGpx } from "../client/public/js/route/gpxImport.js";
import { openCog } from "./dem.mjs";
import { formatRoute, parseArgs, printReport } from "./routeOutput.mjs";

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const CACHE = path("./.cache/");
const SOURCES = path("../routes/sources/");
const OSM = "Road geometry © OpenStreetMap contributors, ODbL";
const DEM = "Elevation: Copernicus DEM GLO-30 © DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018, provided under COPERNICUS by the European Union and ESA";
/** The 30 m model steps on a hillside road; this evens it out without losing the ramps. */
const SIGMA_M = 120;

async function cached(file, url) {
  mkdirSync(CACHE, { recursive: true });
  if (!existsSync(CACHE + file)) {
    const response = await fetch(url, { headers: { "user-agent": "openradlr-tools/1.0" } });
    if (!response.ok) throw new Error(`${url}: ${response.status}`);
    writeFileSync(CACHE + file, Buffer.from(await response.arrayBuffer()));
  }
  return readFileSync(CACHE + file);
}

/** The Copernicus tile a point lies in: `N44_00_E005_00`. */
export function tileName(lat, lon) {
  const part = (value, positive, negative, digits) => `${value < 0 ? negative : positive}${String(Math.abs(Math.floor(value))).padStart(digits, "0")}_00`;
  return `${part(lat, "N", "S", 2)}_${part(lon, "E", "W", 3)}`;
}

/** The track up to its highest point. */
export function upToTop(points) {
  const top = points.reduce((best, point, i) => (point.ele > points[best].ele ? i : best), 0);
  return points.slice(0, top + 1);
}

async function withElevation(points) {
  const tiles = new Map();
  for (const { lat, lon } of points) {
    const tile = tileName(lat, lon);
    if (tiles.has(tile)) continue;
    const name = `Copernicus_DSM_COG_10_${tile}_DEM`;
    tiles.set(tile, openCog(await cached(`${name}.tif`, `https://copernicus-dem-30m.s3.amazonaws.com/${name}/${name}.tif`)));
  }
  return points.map((point) => {
    const ele = tiles.get(tileName(point.lat, point.lon)).elevation(point.lat, point.lon);
    if (!Number.isFinite(ele)) throw new Error(`no elevation at ${point.lat}, ${point.lon}`);
    return { ...point, ele };
  });
}

function toGpx(name, points) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="openradlr tools/climb.mjs" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata>
    <name>${name}</name>
    <desc>${OSM}. ${DEM}.</desc>
  </metadata>
  <trk>
    <trkseg>
${points.map((p) => `      <trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}"><ele>${p.ele.toFixed(1)}</ele></trkpt>`).join("\n")}
    </trkseg>
  </trk>
</gpx>
`;
}

/** The road between waypoints ([lat, lon]) from the public OSRM router, with its elevation. */
async function fetchTrack(waypoints) {
  const query = waypoints.map(([lat, lon]) => `${lon},${lat}`).join(";");
  const file = `osrm-${createHash("sha1").update(query).digest("hex").slice(0, 16)}.json`;
  const osrm = JSON.parse(await cached(file, `https://router.project-osrm.org/route/v1/driving/${query}?overview=full&geometries=geojson`));
  if (osrm.code !== "Ok") throw new Error(`OSRM: ${osrm.code}`);
  return withElevation(osrm.routes[0].geometry.coordinates.map(([lon, lat]) => ({ lat, lon, ele: 0 })));
}

function convert(gpx, { id, name, description, geo, seed, sigma, length, climb }) {
  const [lat, lon] = geo ? geo.split(",").map(Number) : [];
  if (geo && !(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) throw new Error("--geo needs lat,lon, e.g. 37.6,2.6");
  const { route, report } = gpxToRoute(gpx, {
    id, name, description, oneWay: true, sigma: Number(sigma ?? SIGMA_M), seed: seed === undefined ? undefined : Number(seed),
    geo: geo ? { lat, lon } : undefined,
    targetLength: length ? Number(length) : undefined,
    targetClimb: climb ? Number(climb) : undefined,
  });
  // One climb from where it starts to rise to the top, instead of a new one after every flat stretch.
  const from = route.markers.find((marker) => marker.type === "climb")?.distance ?? 0;
  const top = Math.floor(report.length * 10) / 10;
  route.markers = [{ type: "climb", distance: from, length: Number((top - from).toFixed(1)), name }, { type: "start_finish", distance: top }];
  writeFileSync(path(`../routes/${id}.json`), formatRoute(route));
  process.stderr.write(`\n${name} → routes/${id}.json\n`);
  printReport(report);
}

async function main() {
  const args = parseArgs(process.argv.slice(2), ["bundled", "fetch", "to-top", "keep-elevation"]);
  if (args.bundled) {
    for (const climb of JSON.parse(readFileSync(`${SOURCES}climbs.json`, "utf8"))) {
      const file = `${SOURCES}${climb.id}.gpx`;
      if (args.fetch) {
        const track = await fetchTrack(climb.track);
        writeFileSync(file, toGpx(climb.name, climb.toTop ? upToTop(track) : track));
      }
      convert(readFileSync(file, "utf8"), climb);
    }
    return;
  }
  if (!args._[0] || !/^[a-z0-9-]+$/.test(args.id ?? "") || !args.name) throw new Error("usage: climb.mjs track.gpx --id <id> --name <name> [options], or climb.mjs --bundled");
  let track = parseGpx(readFileSync(args._[0], "utf8"));
  if (!args["keep-elevation"]) track = await withElevation(track);
  if (args["to-top"]) track = upToTop(track);
  convert(toGpx("track", track), { ...args, length: args["target-length"], climb: args["target-climb"] });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    process.stderr.write(`climb: ${error.message}\n`);
    process.exit(1);
  });
}
