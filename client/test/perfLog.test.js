import { test } from "node:test";
import assert from "node:assert/strict";
import { PerfLog } from "../public/js/view/perfLog.js";

test("the log starts with the device and setup, then one line per sample, hitch and event", () => {
  const log = new PerfLog({ startMs: 1000, header: { device: "Pixel 7", gpu: "Mali-G710", off: ["ssao"] } });
  log.sample(1500, { fps: 58.4, worstMs: 21.2, level: "medium", scale: 0.8, calls: 612, triangles: 401234 });
  log.hitch(1700, { ms: 240, tags: ["upload", "texture"] });
  log.event(2000, "level medium -> low");
  const lines = log.text().split("\n");
  assert.equal(lines[0], "OpenRadlr performance log");
  assert.ok(lines.includes("device: Pixel 7") && lines.includes("gpu: Mali-G710") && lines.includes("off: ssao"));
  assert.ok(lines.includes("0.5 s  58 fps  max 21 ms  medium  80%  612 calls  401k tris"));
  assert.ok(lines.includes("0.7 s  HITCH 240 ms: upload+texture"));
  assert.ok(lines.includes("1.0 s  level medium -> low"));
});

test("the 2D view samples without level or calls", () => {
  const log = new PerfLog({ startMs: 0, header: {} });
  log.sample(500, { fps: 60, worstMs: 17, level: null, scale: null, calls: null, triangles: null });
  assert.ok(log.text().includes("0.5 s  60 fps  max 17 ms  2D"));
});

test("a long ride keeps the newest lines and says so", () => {
  const log = new PerfLog({ startMs: 0, header: {}, maxLines: 3 });
  for (let i = 0; i < 5; i += 1) log.event(i * 1000, `e${i}`);
  const text = log.text();
  assert.ok(!text.includes("e1") && text.includes("e2") && text.includes("e4"));
  assert.ok(text.includes("(2 older lines dropped)"));
});

test("a sample with the heap size writes it", () => {
  const log = new PerfLog({ startMs: 0, header: {} });
  log.sample(500, { fps: 60, worstMs: 17, level: "low", scale: 1, calls: null, triangles: null, heapMb: 312.4 });
  assert.ok(log.text().includes("0.5 s  60 fps  max 17 ms  low  100%  heap 312 MB"));
});

test("a sample without the heap size writes none", () => {
  const log = new PerfLog({ startMs: 0, header: {} });
  log.sample(500, { fps: 60, worstMs: 17, level: "low", scale: 1, calls: null, triangles: null });
  assert.equal(log.text().includes("heap"), false);
});

test("a sample writes the GPU's estimate and the 2D canvases when known", () => {
  const log = new PerfLog({ startMs: 0, header: {} });
  log.sample(500, { fps: 60, worstMs: 17, level: null, scale: null, calls: null, triangles: null, heapMb: 80, glMb: 150.4, canvasMb: 41.6 });
  assert.ok(log.text().includes("2D  heap 80 MB  gpu 150 MB  2d 42 MB"));
});

test("a view that draws a share of its level's pixels says so after the resolution", () => {
  const log = new PerfLog({ startMs: 0, header: {} });
  log.sample(500, { fps: 60, worstMs: 17, level: "high", scale: 1, share: 0.6, calls: 612, triangles: null });
  assert.ok(log.text().includes("0.5 s  60 fps  max 17 ms  high  100%  share 60%  612 calls"));
});

test("a view with all of its level's pixels writes no share", () => {
  const log = new PerfLog({ startMs: 0, header: {} });
  log.sample(500, { fps: 60, worstMs: 17, level: "high", scale: 1, share: 1, calls: null, triangles: null });
  assert.ok(!log.text().includes("share"));
});
