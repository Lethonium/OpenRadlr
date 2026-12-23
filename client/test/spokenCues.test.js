import { test } from "node:test";
import assert from "node:assert/strict";
import { SpokenCues, spokenDuration } from "../public/js/audio/spokenCues.js";

const LENGTH_M = 5000;
const route = {
  signedGap(from, to) {
    const ahead = (((to - from) % LENGTH_M) + LENGTH_M) % LENGTH_M;
    return ahead > LENGTH_M / 2 ? ahead - LENGTH_M : ahead;
  },
};
const ME = { id: 1, distance: 1000 };
const MILL_HILL = { type: "climb", name: "Mill Hill", distance: 1500, length: 800 };
const climb = (inM, inside = false) => ({ marker: MILL_HILL, inM, inside });

/** Cues at `level`; tick() is one server update, `said` what was spoken so far. */
function setup(level = "all") {
  const said = [];
  const cues = new SpokenCues({ say: (text) => said.push(text), level: () => level });
  let atS = 0;
  const tick = ({ after = 1, marker = null, gradePercent = 0, riders = [], me = ME, road = route } = {}) => {
    atS += after;
    cues.road({ atS, route: road, me, riders, marker, gradePercent });
  };
  return { said, cues, tick };
}

test("durations are written out for the voice", () => {
  assert.deepEqual([5, 60, 61, 125].map(spokenDuration), ["5 seconds", "1 minute", "1 minute 1 second", "2 minutes 5 seconds"]);
});

test("a climb is announced once, 500 m ahead", () => {
  const { said, tick } = setup("key");
  for (const inM of [900, 500, 450, 300]) tick({ marker: climb(inM) });
  assert.deepEqual(said, ["Climb, Mill Hill, in 500 m."]);
});

test("the foot of a climb says how far the top is", () => {
  const { said, tick } = setup("key");
  tick({ marker: climb(800, true) });
  tick({ marker: climb(700, true) });
  assert.deepEqual(said, ["Climb, Mill Hill, starts. 800 m to the top."]);
});

test("the end of a climb is called as the top", () => {
  const { said, tick } = setup("key");
  for (const inM of [300, 10]) tick({ marker: climb(inM, true) });
  said.length = 0;
  tick();
  assert.deepEqual(said, ["Top of the climb."]);
});

test("a ride that starts just before the top says nothing about that climb", () => {
  const { said, tick } = setup("key");
  for (const inM of [20, 5]) tick({ marker: climb(inM, true) });
  tick();
  assert.deepEqual(said, []);
});

test("leaving a climb halfway is no summit", () => {
  const { said, tick } = setup("key");
  tick({ marker: climb(400, true) });
  said.length = 0;
  tick();
  assert.deepEqual(said, []);
});

test("another road is no summit either", () => {
  const { said, tick } = setup("key");
  tick({ marker: climb(10, true) });
  said.length = 0;
  tick({ road: { ...route } });
  assert.deepEqual(said, []);
});

test("the finish line is left to the lap time", () => {
  const { said, tick } = setup();
  tick({ marker: { marker: { type: "start_finish", distance: 0 }, inM: 100, inside: false } });
  assert.deepEqual(said, []);
});

test("a new gradient is said once it has held for 3 seconds", () => {
  const { said, tick } = setup();
  for (let i = 0; i < 3; i++) tick({ gradePercent: 5.2 });
  assert.deepEqual(said, []);
  tick({ gradePercent: 5.2 });
  assert.deepEqual(said, ["Up 5 percent."]);
});

test("a gradient changing by 1 percent is not worth a word", () => {
  const { said, tick } = setup();
  for (let i = 0; i < 30; i++) tick({ gradePercent: 1 });
  assert.deepEqual(said, []);
});

test("gradients are at least 12 seconds apart", () => {
  const { said, tick } = setup();
  for (let i = 0; i < 4; i++) tick({ gradePercent: 5 });
  for (let i = 0; i < 11; i++) tick({ gradePercent: -4 });
  assert.deepEqual(said, ["Up 5 percent."]);
  tick({ gradePercent: -4 });
  assert.deepEqual(said, ["Up 5 percent.", "Down 4 percent."]);
});

test("a rider coming from behind passes me", () => {
  const { said, tick } = setup();
  tick({ riders: [{ id: 2, name: "Ben", distance: 990 }] });
  tick({ riders: [{ id: 2, name: "Ben", distance: 1001 }] });
  assert.deepEqual(said, []);
  tick({ riders: [{ id: 2, name: "Ben", distance: 1004 }] });
  assert.deepEqual(said, ["Ben passes you."]);
});

test("a rider falling behind is passed by me", () => {
  const { said, tick } = setup();
  tick({ riders: [{ id: 2, name: "Ben", distance: 1010 }] });
  tick({ riders: [{ id: 2, name: "Ben", distance: 995 }] });
  assert.deepEqual(said, ["You pass Ben."]);
});

test("the same rider is not called again within a minute", () => {
  const { said, tick } = setup();
  for (const distance of [990, 1010, 990]) tick({ after: 20, riders: [{ id: 2, name: "Ben", distance }] });
  assert.deepEqual(said, ["Ben passes you."]);
});

test("the far side of the loop is no pass", () => {
  const { said, tick } = setup();
  tick({ riders: [{ id: 2, name: "Ben", distance: 3490 }] });
  tick({ riders: [{ id: 2, name: "Ben", distance: 3510 }] });
  assert.deepEqual(said, []);
});

test("key moments leave out gradients and passing riders", () => {
  const { said, tick } = setup("key");
  tick({ riders: [{ id: 2, name: "Ben", distance: 990 }] });
  for (let i = 0; i < 6; i++) tick({ gradePercent: 6, riders: [{ id: 2, name: "Ben", distance: 1010 }] });
  assert.deepEqual(said, []);
});

test("a workout block is said once with its target and length", () => {
  const { said, cues } = setup("key");
  const block = { index: 0, label: "Tempo", watts: [180, 180], durationS: 240 };
  cues.block(block);
  cues.block(block);
  assert.deepEqual(said, ["Tempo. 180 watts for 4 minutes."]);
});

test("a ramp says both ends of its target", () => {
  const { said, cues } = setup("key");
  cues.block({ index: 0, label: "Warm-up", watts: [100, 150], durationS: 300 });
  assert.deepEqual(said, ["Warm-up. 100 to 150 watts for 5 minutes."]);
});

test("a free block has no target", () => {
  const { said, cues } = setup("key");
  cues.block({ index: 1, label: "Free ride", watts: null, durationS: 60 });
  assert.deepEqual(said, ["Free ride. Ride as you like for 1 minute."]);
});

test("a lap is said with its time, speed and power", () => {
  const { said, cues } = setup("key");
  cues.split("Lap 2", { durationS: 610, avgSpeed: 10, avgPower: 201.4 });
  assert.deepEqual(said, ["Lap 2. 10 minutes 10 seconds, 36.0 km/h, 201 watts."]);
});

const SEGMENT = { type: "climb", name: "Mill Hill" };

test("a first or faster segment time is a personal best", () => {
  const { said, cues } = setup("key");
  cues.segment(SEGMENT, 125, null);
  cues.segment(SEGMENT, 120, 125);
  assert.deepEqual(said, ["Climb, Mill Hill: 2 minutes 5 seconds. Personal best.", "Climb, Mill Hill: 2 minutes. Personal best."]);
});

test("a slower segment time says how far off the best it was", () => {
  const { said, cues } = setup("key");
  cues.segment(SEGMENT, 125, 120);
  assert.deepEqual(said, ["Climb, Mill Hill: 2 minutes 5 seconds. 5 seconds off your best."]);
});

test("a time that was not saved is said without a comparison", () => {
  const { said, cues } = setup("key");
  cues.segment(SEGMENT, 125, undefined);
  assert.deepEqual(said, ["Climb, Mill Hill: 2 minutes 5 seconds."]);
});

test("nothing is said when the cues are off", () => {
  const { said, cues, tick } = setup("off");
  tick({ marker: climb(300) });
  cues.block({ index: 0, label: "Tempo", watts: [180, 180], durationS: 240 });
  cues.segment(SEGMENT, 125, null);
  assert.deepEqual(said, []);
});
