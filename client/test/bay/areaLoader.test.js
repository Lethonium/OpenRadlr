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

/** The same with a second worker for the time of the loading screen. */
const pair = () => {
  const made = setup();
  made.loader.helpers = 2;
  return made;
};
const answer = (worker, id) => worker.onmessage({ data: { id, heights: [7] } });

test("behind the loading screen two areas are made side by side", () => {
  const { workers, loader } = pair();
  for (const id of ["island", "bay", "village"]) loader.load(id);
  assert.deepEqual(workers.map(({ asked }) => asked), [["island", "village"], ["bay"]]);
});

test("the next area goes to the worker with less to do", () => {
  const { workers, loader } = pair();
  for (const id of ["island", "bay"]) loader.load(id);
  answer(workers[1], "bay");
  loader.load("village");
  assert.deepEqual(workers[1].asked, ["bay", "village"]);
});

test("on the way one worker is enough: the other ends when it has nothing left to make", () => {
  const { workers, loader } = pair();
  for (const id of ["island", "bay"]) loader.load(id);
  loader.helpers = 1;
  assert.equal(workers[1].ended, false);
  answer(workers[1], "bay");
  assert.deepEqual(workers.map(({ ended }) => ended), [false, true]);
  loader.load("village");
  assert.deepEqual(workers[0].asked, ["island", "village"]);
});

test("an area ordered ahead waits until it is asked for, and is then given away", async () => {
  const { workers, loader } = setup();
  loader.ahead("village");
  answer(workers[0], "village");
  await new Promise((done) => setImmediate(done));
  assert.deepEqual((await loader.load("village")).heights, [7]);
  assert.deepEqual(workers[0].asked, ["village"]);
  loader.load("village");
  assert.deepEqual(workers[0].asked, ["village", "village"]);
});

test("an area that failed ahead of time is tried again when it is asked for", async () => {
  const { workers, loader } = setup();
  loader.ahead("village");
  workers[0].onmessage({ data: { id: "village", error: "no net" } });
  await new Promise((done) => setImmediate(done));
  const loading = loader.load("village");
  answer(workers[0], "village");
  assert.deepEqual((await loading).heights, [7]);
});
