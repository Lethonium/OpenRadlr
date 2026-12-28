import { test } from "node:test";
import assert from "node:assert/strict";
import { createSpeech } from "../public/js/audio/speech.js";

class Utterance {
  constructor(text) {
    this.text = text;
  }
}

function setup({ muted = false, master = 80, hidden = false } = {}) {
  const log = [];
  const synthesis = { speaking: false, pending: false, speak: (u) => log.push([u.text, u.lang, u.volume]), cancel: () => log.push("cancel") };
  const speech = createSpeech({ synthesis, Utterance, locale: () => "de", settings: () => ({ muted, master }), hidden: () => hidden });
  return { log, synthesis, speech };
}

test("a text is spoken in the app's language at the master volume", () => {
  const { log, speech } = setup();
  speech.say("Hallo");
  assert.deepEqual(log, [["Hallo", "de", 0.8]]);
});

test("a minor text is dropped while something else is being said", () => {
  const { log, synthesis, speech } = setup();
  synthesis.speaking = true;
  speech.say("Up 5 percent", { minor: true });
  assert.deepEqual(log, []);
});

test("a key text waits its turn while something else is being said", () => {
  const { log, synthesis, speech } = setup();
  synthesis.speaking = true;
  speech.say("Climb ahead");
  assert.equal(log.length, 1);
});

test("the coach interrupts what is being said", () => {
  const { log, speech } = setup();
  speech.interrupt("Stand up");
  assert.deepEqual(log, ["cancel", ["Stand up", "de", 0.8]]);
});

test("nothing is said while the sound is muted", () => {
  const { log, speech } = setup({ muted: true });
  speech.say("Climb ahead");
  assert.deepEqual(log, []);
});

test("a browser without speech synthesis stays silent", () => {
  const speech = createSpeech({ locale: () => "en", settings: () => ({ muted: false, master: 50 }) });
  speech.say("Climb ahead");
  speech.unlock();
  speech.stop();
  assert.equal(speech.available, false);
});

test("a cue is not said while the app is in the background", () => {
  const { log, speech } = setup({ hidden: true });
  speech.say("Lap 1");
  assert.deepEqual(log, []);
});
