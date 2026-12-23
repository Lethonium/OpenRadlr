/** What the route tools share: their arguments, the route file's layout and the report. */

/** `--name value` pairs; the names in `flags` take no value. The rest is in `_`. */
export function parseArgs(argv, flags = []) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i].startsWith("--") ? argv[i].slice(2) : null;
    if (name === null) args._.push(argv[i]);
    else args[name] = flags.includes(name) ? true : argv[++i];
  }
  return args;
}

/** JSON with each point on its own line, like the committed routes. */
export function formatRoute(route) {
  const { points, markers, ...rest } = route;
  const head = JSON.stringify(rest, null, 2).slice(0, -2);
  const lines = points.map((p) => `    ${JSON.stringify(p)}`).join(",\n");
  const marks = markers.map((m) => `    ${JSON.stringify(m)}`).join(",\n");
  return `${head},\n  "points": [\n${lines}\n  ],\n  "markers": [\n${marks}\n  ]\n}\n`;
}

export function printReport(report) {
  const pct = (v) => (v === undefined ? "" : ` (${v >= 0 ? "+" : ""}${(v * 100).toFixed(2)} % vs target)`);
  const err = (text) => process.stderr.write(`${text}\n`);
  err(`length     ${(report.length / 1000).toFixed(2)} km${pct(report.lengthOff)}`);
  err(`climbing   ${report.climb.toFixed(0)} m${pct(report.climbOff)}`);
  err(`steepest   ${(report.steepest.grade * 100).toFixed(1)} % at ${(report.steepest.distance / 1000).toFixed(1)} km`);
  for (const c of report.climbs) {
    err(`climb      ${(c.name ?? "(unnamed)").padEnd(18)} km ${(c.distance / 1000).toFixed(1).padStart(6)}  ${(c.length / 1000).toFixed(1)} km  +${c.gain.toFixed(0)} m  avg ${((c.gain / c.length) * 100).toFixed(1)} %`);
  }
}
