import { test } from "node:test";
import assert from "node:assert/strict";
import { AudioMixer } from "../public/js/audio/mixer.js";
import { riderStorage } from "../public/js/profile/riderStorage.js";

function setup() {
  let starts = 0;
  let id = "main";
  const data = new Map();
  const storage = riderStorage({ getItem: (k) => data.get(k), setItem: (k, v) => data.set(k, v) }, () => id);
  const context = {
    destination: {}, currentTime: 0,
    createGain: () => ({
      gain: { setTargetAtTime(value) { this.value = value; } },
      connect(node) { this.output = node; },
    }),
  };
  const audio = new AudioMixer({ storage, createContext: () => { starts++; return context; } });
  return { audio, starts: () => starts, switchTo: (next) => { id = next; audio.reload(); } };
}

test("the first gesture connects all channels through a moderate master once", () => {
  const { audio, starts } = setup();
  assert.equal(starts(), 0);
  audio.start();
  audio.start();
  assert.equal(starts(), 1);
  const { ride, world, radio, cues } = audio.channels;
  assert.equal(new Set([ride, world, radio, cues]).size, 4);
  for (const input of [ride, world, radio, cues]) assert.equal(input.output, ride.output);
  assert.equal(ride.output.output, audio.context.destination);
  assert.equal(ride.output.gain.value, 0.5);
});

test("changing riders restores master, mute, individual channels and the first-ride hint", () => {
  const { audio, switchTo } = setup();
  audio.set({ master: 40, ride: 20, cues: 80, muted: true });
  audio.start();
  const { ride, cues } = audio.channels;
  assert.equal(ride.output.gain.value, 0);
  assert.equal(audio.firstRide(), true);
  assert.equal(audio.firstRide(), false);
  switchTo("guest");
  assert.equal(audio.firstRide(), true);
  assert.equal(ride.output.gain.value, 0.5);
  assert.notEqual(ride.gain.value, 0.2);
  switchTo("main");
  assert.equal(audio.firstRide(), false);
  assert.equal(ride.output.gain.value, 0);
  audio.set({ muted: false });
  assert.equal(ride.output.gain.value, 0.4);
  assert.equal(ride.gain.value, 0.2);
  assert.equal(cues.gain.value, 0.8);
});

test("missing audio and unreadable or unwritable settings cannot prevent a ride", () => {
  const storage = { getItem: () => "?", setItem: () => { throw new Error("full"); } };
  const audio = new AudioMixer({ storage, createContext: () => { throw new Error("disabled"); } });
  audio.start();
  audio.set({ muted: true });
  assert.equal(audio.context, null);
  assert.equal(audio.settings.muted, true);
});

test("a suspended context resumes on later gestures without replacing its channels", () => {
  const { audio, starts } = setup();
  audio.start();
  let resumed = false;
  audio.context.state = "suspended";
  audio.context.resume = async () => { resumed = true; };
  audio.start();
  assert.equal(resumed, true);
  assert.equal(starts(), 1);
});

test("the spoken cues are off until the rider picks them, for each rider", () => {
  const { audio, switchTo } = setup();
  assert.equal(audio.settings.spoken, "off");
  audio.set({ spoken: "all" });
  switchTo("guest");
  assert.equal(audio.settings.spoken, "off");
  switchTo("main");
  assert.equal(audio.settings.spoken, "all");
});
