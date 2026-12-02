import assert from "node:assert/strict";
import { test } from "node:test";

import { RouteGeometry } from "../public/js/route/geometry.js";
import { parseGpxTimes, videoPoints } from "../public/js/route/videoPoints.js";

// 1000 m east, then a loop back.
const route = new RouteGeometry({ id: "r", name: "r", lanes: 2, seed: 1, points: [[0, 0, 0], [1000, 0, 0], [1000, 300, 0], [0, 300, 0]] });
/** A fix every second at 10 m/s along the first side, `off` metres beside the road. */
const fixes = (count, off = 0) => Array.from({ length: count }, (_, i) => ({ x: i * 10, y: off, time: 1000 + i }));

test("fixes become rows of route distance and video time", () => {
  const rows = videoPoints(fixes(5), route, { videoStart: 1000 });
  assert.deepEqual(rows, [[0, 0], [10, 1], [20, 2], [30, 3], [40, 4]]);
});

test("fixes before the video starts or after it ends are left out", () => {
  const rows = videoPoints(fixes(10), route, { videoStart: 1003, duration: 4 });
  assert.deepEqual(rows, [[30, 0], [40, 1], [50, 2], [60, 3], [70, 4]]);
});

test("a fix beside the road lands on the road", () => {
  const rows = videoPoints(fixes(3, 4), route, { videoStart: 1000 });
  assert.deepEqual(rows.map(([d]) => d), [0, 10, 20]);
});

test("standing still adds no rows", () => {
  const stopped = [...fixes(3), { x: 20, y: 0, time: 1003 }, { x: 20.5, y: 0, time: 1004 }, { x: 40, y: 0, time: 1005 }];
  assert.deepEqual(videoPoints(stopped, route, { videoStart: 1000 }).map(([d]) => d), [0, 10, 20, 40]);
});

test("a fix that jumps back does not turn the table around", () => {
  const noisy = [...fixes(4), { x: 12, y: 0, time: 1004 }, { x: 50, y: 0, time: 1005 }];
  const rows = videoPoints(noisy, route, { videoStart: 1000 });
  for (let i = 1; i < rows.length; i += 1) assert.ok(rows[i][0] > rows[i - 1][0] && rows[i][1] > rows[i - 1][1], JSON.stringify(rows));
});

test("a track that never meets the video is an error", () => {
  assert.throws(() => videoPoints(fixes(5), route, { videoStart: 5000 }), /overlap/);
});

test("GPX track points are read with their times", () => {
  const gpx = `<gpx><trk><trkseg>
    <trkpt lat="47.1" lon="12.3"><ele>600</ele><time>2026-07-01T10:00:00Z</time></trkpt>
    <trkpt lat="47.2" lon="12.4"><time>2026-07-01T10:00:01.500Z</time></trkpt>
    <trkpt lat="47.3" lon="12.5"><ele>601</ele></trkpt>
  </trkseg></trk></gpx>`;
  const parsed = parseGpxTimes(gpx);
  assert.equal(parsed.length, 2);
  assert.deepEqual([parsed[0].lat, parsed[0].lon], [47.1, 12.3]);
  assert.equal(parsed[1].time - parsed[0].time, 1.5);
});

test("a GPX without times cannot place a video", () => {
  assert.throws(() => parseGpxTimes('<gpx><trk><trkseg><trkpt lat="1" lon="2"/></trkseg></trk></gpx>'), /time/);
});
