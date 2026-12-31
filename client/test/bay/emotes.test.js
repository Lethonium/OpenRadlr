import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { BAY_CUES } from "../../public/bay/src/assets/audio-bay-cues.js";
import { PLACE_SHOTS } from "../../public/bay/src/assets/audio-bay-places.js";
import { B, Motion, sideBone } from "../../public/bay/src/assets/character-rig.js";
import { teach } from "../../public/bay/src/assets/character-summer-acts.js";
import { EMOTES } from "../../public/bay/src/emotes.js";
import { Player } from "../../public/bay/src/player.js";

const DT = 1 / 60;

/** The figure's hands while it claps. */
function clapping(seconds) {
  const figure = new Motion();
  teach(figure);
  let claps = 0;
  figure.emit = (name) => (claps += name === "clap");
  figure.set({ mode: "clap", speed: 0, turn: 0 });
  const hands = [];
  for (let t = 0; t < seconds; t += DT) {
    figure.update(DT);
    const { P } = figure.poses.clap;
    if (t > 0.6) hands.push([1, -1].map((side) => P[sideBone(side, B.hand)].clone()));
  }
  return { hands, claps };
}

describe("the clapping figure", () => {
  const { hands, claps } = clapping(3);
  const apart = hands.map(([right, left]) => right.distanceTo(left));

  test("its hands meet and part", () => {
    assert.ok(Math.min(...apart) < 0.09, `nearest ${Math.min(...apart)}`);
    assert.ok(Math.max(...apart) > 0.18, `farthest ${Math.max(...apart)}`);
  });

  test("its hands are in front of the chest", () => {
    for (const hand of hands.flat()) assert.ok(hand.z < -0.2 && hand.y > 1 && hand.y < 1.4, `${hand.y} up, ${-hand.z} ahead`);
  });

  test("it says when the hands meet", () => assert.ok(claps >= 7 && claps <= 14, `${claps} in three seconds`));

  test("a clap can be heard", () => assert.ok(BAY_CUES.clap && PLACE_SHOTS.clap));
});

describe("the stretching figure", () => {
  const figure = new Motion();
  teach(figure);
  figure.set({ mode: "stretch", speed: 0, turn: 0 });
  /** Its hands and head, second by second. */
  const at = [];
  for (let t = 0; t < 12; t += DT) {
    figure.update(DT);
    const { P } = figure.poses.stretch;
    at[Math.floor(t)] ??= { hands: [1, -1].map((side) => P[sideBone(side, B.hand)].clone()), head: P[B.head].clone() };
  }

  test("reaches up with both arms", () => assert.ok(at[2].hands.every(({ y }) => y > at[2].head.y + 0.15), JSON.stringify(at[2])));
  test("leans to one side, then to the other", () => assert.ok(at[2].head.x * at[4].head.x < 0 && Math.abs(at[2].head.x - at[4].head.x) > 0.15, `${at[2].head.x} ${at[4].head.x}`));
  test("opens the chest with the hands in the back", () => assert.ok(at[7].hands.every(({ z }) => z > 0) && at[7].head.z > at[0].head.z, JSON.stringify(at[7])));
  test("reaches down to the feet", () => assert.ok(at[10].hands.every(({ y }) => y < 0.55), JSON.stringify(at[10])));
  test("stands upright at the end", () => assert.ok(at[11].head.y > at[10].head.y));
});

/** Somebody standing on flat ground at the origin, looking north. */
function person(more = {}) {
  const W = { def: { bound() {} }, hf: { heightAt: () => 1, normalAt: (x, z, out) => Object.assign(out, { x: 0, y: 1, z: 0 }) }, col: { push: () => false, topAt: () => ({ y: -Infinity, hit: null }) }, surfaceAt: () => "path", sound() {}, ripple() {} };
  const vector = (x, y, z) => ({ x, y, z, set(a, b, c) { Object.assign(this, { x: a, y: b, z: c }); }, copy(o) { this.set(o.x, o.y, o.z); return this; } });
  return Object.assign(Object.create(Player.prototype), { W, pos: vector(0, 1, 0), vel: vector(0, 0, 0), anchor: vector(0, 0, 0), yaw: 0, camYaw: 0, camPitch: 0, mode: "stand", grounded: true, air: 0, trans: null, boat: null, sitting: null }, more);
}
const steps = (who, seconds, keys = {}) => {
  for (let t = 0; t < seconds; t += DT) who.step(DT, keys);
};

describe("a gesture", () => {
  for (const [kind, { s }] of Object.entries(EMOTES)) {
    test(`${kind} is over after its time`, () => {
      const who = person();
      assert.equal(who.express(kind), true);
      steps(who, s - 0.2);
      assert.equal(who.gesture, kind);
      steps(who, 0.4);
      assert.equal(who.gesture, null);
    });
  }

  test("ends when one walks on", () => {
    const who = person();
    who.express("clap");
    steps(who, 0.5);
    steps(who, 0.5, { fwd: true });
    assert.equal(who.gesture, null);
    steps(who, 1);
    assert.equal(who.gesture, null);
  });

  test("made while walking comes as soon as one stands", () => {
    const who = person();
    steps(who, 1, { fwd: true });
    who.express("wave");
    assert.equal(who.gesture, null);
    steps(who, 0.8);
    assert.equal(who.gesture, "wave");
  });

  test("turns the body to whom it is for", () => {
    const who = person();
    who.express("cheer", { x: 10, z: 0 });
    steps(who, 2);
    assert.ok(Math.abs(who.yaw + Math.PI / 2) < 0.1, `${who.yaw}`);
  });

  test("gets one up from a bench", () => {
    const who = person({ sitting: {}, sitFrom: { x: 0, y: 1, z: 0 }, mode: "sit" });
    assert.equal(who.express("wave"), true);
    steps(who, 0.2);
    assert.deepEqual([who.sitting, who.gesture], [null, "wave"]);
  });

  for (const [where, more] of [["in the water", { swim: true }], ["in a boat", { boat: {} }], ["on a bicycle", { bike: {} }], ["while climbing out", { trans: {} }], ["in the air", { grounded: false }]]) {
    test(`is not made ${where}`, () => assert.equal(person(more).express("wave"), false));
  }
});
