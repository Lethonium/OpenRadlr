import { test } from "node:test";
import assert from "node:assert/strict";
import { rideSounds, SprintPass } from "../public/js/audio/rideSounds.js";
import { RouteGeometry } from "../public/js/route/geometry.js";
import { createRideAudio } from "../public/js/audio/synthesis.js";

test("breathing gets louder and faster with effort relative to FTP", () => {
  const easy = rideSounds({ power: 100, ftp: 200 });
  const hard = rideSounds({ power: 200, ftp: 200 });
  const sprint = rideSounds({ power: 300, ftp: 200 });
  assert.ok(easy.breath < hard.breath && hard.breath < sprint.breath);
  assert.ok(easy.breathRate < hard.breathRate && hard.breathRate < sprint.breathRate);
  assert.equal(hard.breath, rideSounds({ power: 300, ftp: 300 }).breath);
});

test("coasting swaps cadence-driven chain noise for speed-driven freewheel ticks", () => {
  const slow = rideSounds({ speed: 6, cadence: 60 });
  const fast = rideSounds({ speed: 6, cadence: 100 });
  const coast = rideSounds({ speed: 6, cadence: 0 });
  assert.ok(slow.chain > 0 && fast.chainRate > slow.chainRate);
  assert.equal(fast.freewheel, 0);
  assert.equal(coast.chain, 0);
  assert.ok(coast.freewheel > 0);
  assert.ok(rideSounds({ speed: 10 }).freewheelRate > coast.freewheelRate);
});

test("tyres and wind rise with speed and soften in the draft", () => {
  const slow = rideSounds({ speed: 4 });
  const fast = rideSounds({ speed: 12 });
  const draft = rideSounds({ speed: 12, savingPercent: 30 });
  assert.ok(slow.tyre < fast.tyre && draft.tyre < fast.tyre);
  assert.ok(slow.wind < fast.wind && draft.wind < fast.wind);
});

test("at rest every loop is quiet, even without a cadence sensor", () => {
  const { wind, tyre, breath, chain, freewheel } = rideSounds({ power: 0, speed: 0, cadence: null });
  assert.deepEqual([wind, tyre, breath, chain, freewheel], [0, 0, 0, 0, 0]);
});

test("a power-only trainer drives the chain without freewheeling under load", () => {
  const riding = rideSounds({ speed: 10, power: 150, cadence: null });
  assert.ok(riding.chain > 0);
  assert.equal(riding.freewheel, 0);
});


const route = new RouteGeometry({ points: [[0, 0, 0], [50, 0, 0]] });
const others = [{ id: 2, distance: 1 }];
const rider = (distance) => ({ id: 1, distance, speed: 12 });

test("a sprint pass across the lap line is heard only once", () => {
  const pass = new SprintPass();
  assert.equal(pass.update(route, rider(99), others, true), false);
  assert.equal(pass.update(route, rider(2), others, true), true);
  assert.equal(pass.update(route, rider(3), others, true), false);
});

test("a normal pass and a change of road stay quiet", () => {
  const pass = new SprintPass();
  pass.update(route, rider(99), others, true);
  assert.equal(pass.update(route, rider(2), others, false), false);
  pass.update(route, rider(99), others, true);
  const turn = new RouteGeometry({ points: [[0, 0, 0], [50, 0, 0]] });
  assert.equal(pass.update(turn, rider(2), others, true), false);
});

test("stopping a ride silences its loops and any ringing bell without closing the mixer", () => {
  const voices = new Set();
  const context = {
    currentTime: 10, sampleRate: 8000,
    createBuffer: (_, n) => ({ getChannelData: () => new Float32Array(n) }),
    createGain: () => ({ gain: { setTargetAtTime() {} }, connect() {} }),
    createBufferSource: () => ({
      playbackRate: { setTargetAtTime() {} },
      connect() {},
      start() { voices.add(this); },
      stop() { voices.delete(this); },
    }),
  };
  const sounds = createRideAudio({ context, destination: {}, random: () => 0.25 });
  sounds.update({ power: 150, speed: 12, cadence: 90 });
  const riding = voices.size;
  assert.ok(riding > 0);
  sounds.play("shift");
  sounds.play("summit");
  sounds.play("pass");
  assert.equal(voices.size, riding + 3);
  sounds.stop();
  assert.equal(voices.size, 0);
});
