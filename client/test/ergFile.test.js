import { test } from "node:test";
import assert from "node:assert/strict";
import { parseWorkoutFile } from "../public/js/ride/ergFile.js";
import { totalDuration } from "../public/js/ride/workout.js";
import { toZwo } from "../public/js/ride/workoutBuilder.js";
import { setLocale } from "../public/js/i18n/i18n.js";

setLocale("en");

const course = (units, data, header = "") => `[COURSE HEADER]\r\nVERSION = 2\r\nUNITS = ENGLISH\r\nDESCRIPTION = Two steps and a ramp\r\nFILE NAME = steps\r\n${header}MINUTES ${units}\r\n[END COURSE HEADER]\r\n[COURSE DATA]\r\n${data}\r\n[END COURSE DATA]\r\n`;
const parse = (text, { ftp = 200, fileName = "My steps.erg" } = {}) => parseWorkoutFile(text, { ftp, fileName });
const shape = ({ segments }) => segments.map(({ durationS, from, to, kind }) => [durationS, from, to, kind]);

test("an .erg file's watts become shares of the rider's FTP, its steps and ramps kept", () => {
  const workout = parse(course("WATTS", "0.00\t100\r\n5.00\t150\r\n5.00\t180\r\n15.00\t180\r\n15.00\t100\r\n17.50\t120\r\n20.00\t140\r\n20.00\t120\r\n25.00\t80"));
  assert.deepEqual(shape(workout), [
    [300, 0.5, 0.75, "warmup"],
    [600, 0.9, 0.9, "steady"],
    [150, 0.5, 0.6, "ramp"],
    [150, 0.6, 0.7, "ramp"],
    [300, 0.6, 0.4, "cooldown"],
  ]);
  assert.equal(workout.name, "My steps");
  assert.equal(workout.description, "Two steps and a ramp");
});

test("the same .erg is easier for a rider with a higher FTP", () => {
  assert.deepEqual(shape(parse(course("WATTS", "0 200\n10 200"), { ftp: 400 })), [[600, 0.5, 0.5, "steady"]]);
});

test("an .mrc file's percentages don't depend on the FTP", () => {
  const text = course("PERCENT", "0.00 55.0\n8.00 55.0\n8.00 105.5\n12.00 105.5");
  for (const ftp of [150, 300]) assert.deepEqual(shape(parse(text, { ftp, fileName: "x.mrc" })), [[480, 0.55, 0.55, "steady"], [240, 1.055, 1.055, "steady"]]);
});

test("a step written as several points is one block", () => {
  assert.deepEqual(shape(parse(course("WATTS", "0 100\n1 100\n2 100\n3 100\n3 200\n4 200"))), [[180, 0.5, 0.5, "steady"], [60, 1, 1, "steady"]]);
});

test("times rounded to hundredths of a minute don't add up to a drift", () => {
  const points = Array.from({ length: 60 }, (_, i) => `${(i / 3).toFixed(2)} ${i % 2 ? 100 : 200}\n${((i + 1) / 3).toFixed(2)} ${i % 2 ? 100 : 200}`).join("\n");
  assert.equal(totalDuration(parse(course("WATTS", points))), 1200);
});

test("lap marks after the numbers and course text after the data are left out", () => {
  const text = course("WATTS", "0 100 LAP\n5 100") + "[COURSE TEXT]\n0 Hello 10\n[END COURSE TEXT]\n";
  assert.deepEqual(shape(parse(text)), [[300, 0.5, 0.5, "steady"]]);
});

test("without a unit line the file's ending decides", () => {
  const text = "[COURSE DATA]\n0 100\n5 100\n[END COURSE DATA]";
  assert.equal(parse(text, { fileName: "a.MRC" }).segments[0].from, 1);
  assert.equal(parse(text, { fileName: "a.erg" }).segments[0].from, 0.5);
});

test("an imported course can be edited and saved like a .zwo", () => {
  const workout = parse(course("WATTS", "0 100\n5 150\n5 180\n15 180"));
  assert.deepEqual(shape(parse(toZwo(workout), { fileName: "steps.zwo" })), shape(workout));
});

test("a .zwo still loads", () => {
  assert.equal(parse('<workout_file><name>Z</name><workout><SteadyState Duration="60" Power="0.9"/></workout></workout_file>', { fileName: "z.zwo" }).name, "Z");
});

test("decimal commas are read when something else separates the columns", () => {
  const steps = [[330, 0.5, 0.5, "steady"], [270, 1, 1, "steady"]];
  for (const gap of ["\t", " ", ";", " ; "]) {
    const data = [["0,00", "100"], ["5,50", "100"], ["5,50", "200,0"], ["10,00", "200,0"]].map((point) => point.join(gap)).join("\n");
    assert.deepEqual(shape(parse(course("WATTS", data))), steps, JSON.stringify(gap));
  }
});

test("columns separated by commas still load", () => {
  for (const data of ["0,100\n5,100", "0.00, 100\n5.00, 100", "0,100 LAP\n5,100,LAP"]) {
    assert.deepEqual(shape(parse(course("WATTS", data))), [[300, 0.5, 0.5, "steady"]], data);
  }
});

test("broken files say what is wrong", () => {
  const fails = (text, message, options) => assert.throws(() => parse(text, options), { message });
  fails("hello", "This is not a .zwo, .erg or .mrc workout file.");
  fails("hello", "This is not a .zwo workout file.", { fileName: "x.zwo" });
  fails(course("WATTS", ""), "A workout needs at least one block.");
  fails(course("WATTS", "0 100"), "A workout needs at least one block.");
  fails(course("WATTS", "0 100\n5 abc"), "Line 2 of the workout's data can't be read.");
  // Decimal commas between comma-separated columns: no telling which number is which.
  fails(course("WATTS", "0,00,100\n5,00,100"), "Line 1 of the workout's data can't be read.");
  fails(course("WATTS", "0,00, 100\n5,00, 100"), "Line 1 of the workout's data can't be read.");
  fails(course("WATTS", "0 100\n5 100\n4 100"), "Line 3 of the workout's data goes back in time.");
  fails(course("WATTS", "0 5000\n5 5000"), "Block 1 has an invalid power.");
  fails(course("WATTS", "0 100\n500 100"), "Workouts may be at most 6 hours long.");
  fails(course("WATTS", Array.from({ length: 600 }, (_, i) => `${i / 10} ${100 + (i % 7)}`).join("\n")), "A workout may have at most 500 blocks.");
  fails(course("GRADE", "0 1\n5 2").replace("MINUTES GRADE", "DISTANCE GRADE"), "This file holds a road, not a workout: it has grades instead of watts or percent.");
});
