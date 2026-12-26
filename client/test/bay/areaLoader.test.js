import assert from "node:assert/strict";
import { test } from "node:test";

import { AreaLoader } from "../../public/bay/src/island/areaLoader.js";

/** A loader whose workers are ours: `workers` collects them, each with what it was asked and whether it was ended. */
function setup() {
  const workers = [];
  const makeWorker = () => {
    const worker = { asked: [], ended: false, postMessage: (message) => worker.asked.push(message.id), terminate: () => (worker.ended = true) };
    workers.push(worker);
    return worker;
  };
  return { workers, loader: new AreaLoader({ makeWorker }) };
}

test("an area's heights come from the worker", async () => {
  const { workers, loader } = setup();
  const loading = loader.load("village");
  workers[0].onmessage({ data: { id: "village", heights: [7] } });
  assert.deepEqual((await loading).heights, [7]);
});

test("asking twice loads once", () => {
  const { workers, loader } = setup();
  assert.equal(loader.load("village"), loader.load("village"));
  assert.deepEqual(workers[0].asked, ["village"]);
});

test("an area that was let go is asked for again", async () => {
  const { workers, loader } = setup();
  const loading = loader.load("village");
  workers[0].onmessage({ data: { id: "village", heights: [7] } });
  await loading;
  loader.load("village");
  assert.deepEqual(workers[0].asked, ["village", "village"]);
});

test("an area that cannot be made is refused, the others go on", async () => {
  const { workers, loader } = setup();
  const [bad, good] = [loader.load("village"), loader.load("harbour")];
  workers[0].onmessage({ data: { id: "village", error: "no memory" } });
  workers[0].onmessage({ data: { id: "harbour", heights: [1] } });
  await assert.rejects(bad, /no memory/);
  assert.deepEqual((await good).heights, [1]);
});

test("a worker that fails refuses its loads, and the next load starts a new one", async () => {
  const { workers, loader } = setup();
  const loading = loader.load("village");
  workers[0].onerror({ message: "blocked", preventDefault() {} });
  await assert.rejects(loading, /blocked/);
  loader.load("village").catch(() => {});
  assert.equal(workers[0].ended, true);
  assert.deepEqual(workers[1].asked, ["village"]);
});

test("after dispose the worker is ended and nothing calls back", async () => {
  const { workers, loader } = setup();
  let called = false;
  loader.load("village").then(() => (called = true), () => (called = true));
  loader.dispose();
  workers[0].onmessage?.({ data: { id: "village", heights: [7] } });
  await new Promise((done) => setImmediate(done));
  assert.equal(called, false);
  assert.equal(workers[0].ended, true);
});
