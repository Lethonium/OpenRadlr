import { test } from "node:test";
import assert from "node:assert/strict";
import { GpuTimer } from "../public/js/bench/gpuTimer.js";

/** A WebGL 2 context with the timer extension, whose queries finish when the test says so. */
function fakeGl({ extension = true } = {}) {
  const ext = { TIME_ELAPSED_EXT: 0x88bf, GPU_DISJOINT_EXT: 0x8fbb };
  const gl = {
    QUERY_RESULT: 0x8866,
    QUERY_RESULT_AVAILABLE: 0x8867,
    disjoint: false,
    queries: [],
    deleted: 0,
    active: null,
    getExtension: (name) => (extension && name === "EXT_disjoint_timer_query_webgl2" ? ext : null),
    createQuery() {
      const query = { done: false, ns: 0 };
      gl.queries.push(query);
      return query;
    },
    beginQuery(target, query) {
      assert.equal(target, ext.TIME_ELAPSED_EXT);
      assert.equal(gl.active, null, "queries do not nest");
      gl.active = query;
    },
    endQuery(target) {
      assert.equal(target, ext.TIME_ELAPSED_EXT);
      gl.active = null;
    },
    getQueryParameter: (query, name) => (name === gl.QUERY_RESULT_AVAILABLE ? query.done : query.ns),
    getParameter: (name) => (name === ext.GPU_DISJOINT_EXT ? gl.disjoint : null),
    deleteQuery() {
      gl.deleted += 1;
    },
    finish(index, ms) {
      gl.queries[index].done = true;
      gl.queries[index].ns = ms * 1e6;
    },
  };
  return gl;
}

test("a timer without the extension is not available and times nothing", () => {
  const timer = new GpuTimer(fakeGl({ extension: false }));
  assert.equal(timer.available, false);
  timer.begin();
  timer.end();
  assert.deepEqual(timer.poll(), []);
});

test("a finished frame's GPU time comes back in milliseconds", () => {
  const gl = fakeGl();
  const timer = new GpuTimer(gl);
  timer.begin();
  timer.end();
  gl.finish(0, 7.5);
  assert.deepEqual(timer.poll(), [7.5]);
});

test("frames still on the GPU are kept for a later poll, in order", () => {
  const gl = fakeGl();
  const timer = new GpuTimer(gl);
  for (let i = 0; i < 3; i += 1) {
    timer.begin();
    timer.end();
  }
  gl.finish(1, 4);
  assert.deepEqual(timer.poll(), [], "the oldest is not done yet");
  gl.finish(0, 3);
  gl.finish(2, 5);
  assert.deepEqual(timer.poll(), [3, 4, 5]);
  assert.deepEqual(timer.poll(), []);
});

test("a disjoint GPU throws away the finished times", () => {
  const gl = fakeGl();
  const timer = new GpuTimer(gl);
  timer.begin();
  timer.end();
  gl.finish(0, 9);
  gl.disjoint = true;
  assert.deepEqual(timer.poll(), []);
  assert.equal(gl.deleted, 1);
});

test("a begin while a frame is being timed is ignored", () => {
  const gl = fakeGl();
  const timer = new GpuTimer(gl);
  timer.begin();
  timer.begin();
  timer.end();
  assert.equal(gl.queries.length, 1);
});

test("an end without a begin does nothing", () => {
  const gl = fakeGl();
  const timer = new GpuTimer(gl);
  timer.end();
  assert.deepEqual(timer.poll(), []);
});

test("reset drops the frames still pending", () => {
  const gl = fakeGl();
  const timer = new GpuTimer(gl);
  timer.begin();
  timer.end();
  timer.reset();
  gl.finish(0, 2);
  assert.deepEqual(timer.poll(), []);
  assert.equal(gl.deleted, 1);
});
