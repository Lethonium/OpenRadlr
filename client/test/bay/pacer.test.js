import { test } from "node:test";
import assert from "node:assert/strict";
import { Pacer } from "../../public/bay/src/core/pacer.js";
import { FrameCap } from "../../public/js/view/frameCap.js";

/** A pipeline that adjusts its resolution (as on a computer), and writes down each new one. */
function pipeline() {
  return { taa: true, scale: 0.72, gpuMs: 0, loose: false, scales: [], setScale(to) { this.scale = to; this.scales.push(to); } };
}

/** Lets a screen of `hz` run for `seconds` with the frame rate held at `fps`, as the ride's loop does: the frames' time steps. */
function hold(fps, hz, { seconds = 30, late = () => false } = {}) {
  const P = pipeline();
  const pacer = new Pacer(P, { scale: 0.72, minScale: 0.5 });
  const cap = new FrameCap(fps);
  const steps = [];
  for (let refresh = 1; refresh <= seconds * hz; refresh++) {
    const now = 1000 + (refresh * 1000) / hz;
    if (late(refresh) || !cap.due(now)) continue;
    pacer.limitTo(fps);
    const dt = pacer.step(now);
    if (dt) steps.push(dt);
  }
  return { P, steps };
}
const sum = (list) => list.reduce((total, value) => total + value, 0);

for (const [fps, hz] of [[30, 60], [30, 72], [30, 75], [30, 85], [30, 120], [60, 60], [60, 72], [60, 75], [60, 85], [60, 120], [60, 144], [120, 144]]) {
  test(`a frame rate held at ${fps} on a ${hz} Hz screen is no slow device: the picture stays sharp`, () => {
    assert.deepEqual(hold(fps, hz).P.scales.filter((scale) => scale < 0.72), []);
  });

  test(`held at ${fps} on a ${hz} Hz screen the world moves at its true speed`, () => {
    const late = sum(hold(fps, hz, { seconds: 40 }).steps) - sum(hold(fps, hz, { seconds: 20 }).steps);
    assert.ok(Math.abs(late - 20) < 0.2, `${late.toFixed(2)} s of movement in 20 s`);
  });
}

for (const [fps, every] of [[30, 4], [60, 2]]) {
  test(`a device too slow for the ${fps} it is held at still draws fewer pixels`, () => {
    const { P } = hold(fps, 60, { late: (refresh) => refresh % every !== 0 });
    assert.ok(P.scales.some((scale) => scale < 0.72));
  });
}

for (const hz of [75, 144, 165]) {
  test(`a limit of 30 set during a ride on a ${hz} Hz screen draws 30 at once`, () => {
    const pacer = new Pacer(pipeline(), { scale: 0.72, minScale: 0.5 });
    const cap = new FrameCap(null);
    const run = (from, seconds, fps) => {
      cap.limitTo(fps);
      let drawn = 0;
      for (let refresh = from * hz; refresh < (from + seconds) * hz; refresh++) {
        const now = 1000 + (refresh * 1000) / hz;
        if (!cap.due(now)) continue;
        pacer.limitTo(fps);
        if (pacer.step(now)) drawn++;
      }
      return drawn / seconds;
    };
    run(0, 20, null);
    assert.ok(Math.abs(run(20, 4, 30) - 30) < 1.5);
  });
}

test("without a limit the pacer goes back to its own rate", () => {
  const pacer = new Pacer(pipeline(), { scale: 0.72, minScale: 0.5 });
  pacer.limitTo(30);
  const held = pacer.period;
  pacer.limitTo(null);
  assert.deepEqual([held, pacer.period], [1 / 30, 1 / 60]);
});
