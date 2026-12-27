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

for (const [fps, hz] of [[30, 60], [30, 120], [60, 120], [60, 144], [120, 144]]) {
  test(`a frame rate held at ${fps} on a ${hz} Hz screen is no slow device: the picture stays sharp`, () => {
    assert.deepEqual(hold(fps, hz).P.scales.filter((scale) => scale < 0.72), []);
  });

  test(`held at ${fps} on a ${hz} Hz screen the world moves at its true speed`, () => {
    const late = sum(hold(fps, hz, { seconds: 40 }).steps) - sum(hold(fps, hz, { seconds: 20 }).steps);
    assert.ok(Math.abs(late - 20) < 0.2, `${late.toFixed(2)} s of movement in 20 s`);
  });
}

test("a device too slow for the rate it is held at still draws fewer pixels", () => {
  const { P } = hold(30, 60, { late: (refresh) => refresh % 4 !== 0 });
  assert.ok(P.scales.some((scale) => scale < 0.72));
});

test("without a limit the pacer goes back to its own rate", () => {
  const pacer = new Pacer(pipeline(), { scale: 0.72, minScale: 0.5 });
  pacer.limitTo(30);
  const held = pacer.period;
  pacer.limitTo(null);
  assert.deepEqual([held, pacer.period], [1 / 30, 1 / 60]);
});
