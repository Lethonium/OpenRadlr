import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseZwo, workoutFromBlocks } from "../public/js/ride/workout.js";
import { toZwo } from "../public/js/ride/workoutBuilder.js";

// Shared with server/crates/id/src/workout.rs: client and server must agree on the
// block model, validation and canonical ZWO byte for byte.
const fixture = JSON.parse(readFileSync(new URL("./fixtures/workouts.json", import.meta.url), "utf8"));

test("canonical ZWO matches the Rust workout module fixture", () => {
  for (const { name, input, xml } of fixture.valid) {
    const workout = workoutFromBlocks(input);
    assert.equal(toZwo(workout), xml, name);
    assert.deepEqual(parseZwo(xml), workout, name);
  }
});

test("invalid workout blocks are rejected", () => {
  for (const { name, input } of fixture.invalid) {
    assert.throws(() => workoutFromBlocks(input), Error, name);
  }
});

test("invalid ZWO input is rejected", () => {
  for (const { name, xml } of fixture.invalidXml) {
    assert.throws(() => parseZwo(xml), Error, name);
  }
});
