import { test } from "node:test";
import assert from "node:assert/strict";

import { spriteJobs } from "../public/js/view2d/sprites/catalog.js";

const job = (id, view = "side") => spriteJobs({ view }).find((candidate) => candidate.id === id);

test("probe: counts, times and sizes the baked sprites, and names the ones that fail", async () => {
  const { runProbe, describeProbe } = await import("../public/js/view2d/probe.js");
  const baker = {
    bake(job) {
      if (job.id === "cow") throw new Error("boom");
      return { bytes: 1024 * 1024 };
    },
  };
  let t = 0;
  const jobs = [job("broadleaf"), job("cow"), job("pine")];
  const result = runProbe(baker, jobs, () => (t += 10));
  assert.equal(result.count, 2);
  assert.equal(result.megabytes, 2);
  assert.equal(result.errors.length, 1);
  assert.match(result.errors[0], /cow.*boom/);
  const text = describeProbe(result, "summer", "UA");
  assert.match(text, /sprites: 2 \(1 failed\)/);
  assert.match(text, /memory: 2\.0 MB/);
  assert.match(text, /userAgent: UA/);
});

test("probe: the job list holds both views, day and night, and six rider looks each", async () => {
  const { probeJobs } = await import("../public/js/view2d/probe.js");
  const jobs = probeJobs();
  assert.equal(new Set(jobs.map((entry) => entry.key)).size, jobs.length);
  assert.equal(jobs.filter((entry) => entry.id === "cyclist").length, 12);
});

test("probe: with a stepping baker it reports the longest single step, the worst stall a ride sees", async () => {
  const { runProbe, describeProbe } = await import("../public/js/view2d/probe.js");
  let t = 0;
  const costs = { broadleaf: [3, 4], cow: [2, 9, 1] };
  const baker = {
    start(job) {
      const steps = [...costs[job.id]];
      return {
        step() {
          t += steps.shift();
          return steps.length ? null : { bytes: 1 };
        },
      };
    },
  };
  const result = runProbe(baker, [job("broadleaf"), job("cow")], () => t);
  assert.deepEqual(result.worstStep, { key: job("cow").key, ms: 9 });
  assert.equal(result.slowest[0].ms, 12, "a sprite's time is still all its steps");
  assert.match(describeProbe(result, "summer", "UA"), /longest step: 9 ms/);
});
