#!/usr/bin/env node
/**
 * Converts a GPX track into a route file (#16 step 1).
 *
 *   node tools/gpx-route.mjs in.gpx --id my-route --name "My Route" \
 *     [--description text] [--geo lat,lon] [--seed n] [--markers file.json] \
 *     [--sigma metres] [--target-length m] [--target-climb m] [--out file]
 *
 * The route is written to --out (or stdout), points one per line like the
 * other route files. The report goes to stderr. Markers file: a JSON array of
 * `{type: "climb" | "sprint", name, lat, lon | distance, length?}`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { gpxToRoute } from "../client/public/js/route/gpxImport.js";
import { formatRoute, parseArgs, printReport } from "./routeOutput.mjs";

try {
  const args = parseArgs(process.argv.slice(2));
  if (!args._[0] || !args.id || !args.name) throw new Error("usage: gpx-route.mjs in.gpx --id <id> --name <name> [options]");
  const [lat, lon] = args.geo ? args.geo.split(",").map(Number) : [];
  if (args.geo && !(Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) throw new Error("--geo needs lat,lon, e.g. 38,2.6");
  const { route, report } = gpxToRoute(readFileSync(args._[0], "utf8"), {
    id: args.id,
    name: args.name,
    description: args.description,
    seed: args.seed ? Number(args.seed) : undefined,
    geo: args.geo ? { lat, lon } : undefined,
    markers: args.markers ? JSON.parse(readFileSync(args.markers, "utf8")) : [],
    sigma: args.sigma ? Number(args.sigma) : undefined,
    targetLength: args["target-length"] ? Number(args["target-length"]) : undefined,
    targetClimb: args["target-climb"] ? Number(args["target-climb"]) : undefined,
  });
  const json = formatRoute(route);
  if (args.out) writeFileSync(args.out, json);
  else process.stdout.write(json);
  printReport(report);
} catch (error) {
  process.stderr.write(`gpx-route: ${error.message}\n`);
  process.exit(1);
}
