import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { setLocale } from "../public/js/i18n/i18n.js";
import { PRESET_WORKOUTS, createWorkout } from "../public/js/ride/workout.js";
import {
  FTP_ROW,
  IMPORT_ROW,
  NEW_ROW,
  pickerRows,
  resolvePick,
  pickerDetail,
  startLabel,
  ownRows,
  focusWorkoutRow,
  renderWorkoutRows,
} from "../public/js/view/workoutPicker.js";

function fakeEl(tag = "div") {
  const listeners = new Map();
  const attrs = new Map();
  const el = {
    tagName: tag.toUpperCase(), style: {}, dataset: {}, children: [], parent: null, textContent: "", className: "", title: "", tabIndex: 0,
    addEventListener(type, fn) { if (!listeners.has(type)) listeners.set(type, []); listeners.get(type).push(fn); },
    setAttribute(name, value) { attrs.set(name, String(value)); },
    getAttribute(name) { return attrs.has(name) ? attrs.get(name) : null; },
    append(...kids) { for (const kid of kids) { kid.parent = el; el.children.push(kid); } },
    replaceChildren(...kids) { el.children = []; el.append(...kids); },
    contains(other) { for (let node = other; node; node = node.parent) if (node === el) return true; return false; },
    focus() { doc.activeElement = el; },
    fire(type, event = {}) { for (const fn of listeners.get(type) ?? []) fn({ target: el, preventDefault() {}, stopPropagation() {}, ...event }); },
    all() { return el.children.flatMap((kid) => [kid, ...kid.all()]); },
  };
  return el;
}

const doc = fakeEl("document");
doc.createElement = (tag) => fakeEl(tag);

afterEach(() => setLocale("en"));

const workouts = [...PRESET_WORKOUTS];

test("rows list the workouts, then the FTP test, then import", () => {
  const rows = pickerRows(workouts, "1");
  assert.equal(rows.length, workouts.length + 3);
  assert.deepEqual(rows[1], { id: "1", name: "Sweet Spot 3×8", minutes: 51, difficulty: "moderate", selected: true });
  assert.equal(rows.at(-3).id, FTP_ROW);
  assert.equal(rows.at(-2).id, NEW_ROW);
  assert.equal(rows.at(-2).name, "New workout");
  assert.equal(rows.at(-1).id, IMPORT_ROW);
  assert.equal(rows.filter((r) => r.selected).length, 1);
});

test("the import row is never selected", () => {
  assert.equal(pickerRows(workouts, IMPORT_ROW).at(-1).selected, false);
});

test("a pick past the list falls back to the first workout", () => {
  assert.equal(resolvePick(workouts, "99"), "0");
});

test("detail of a workout has its summary with the peak target", () => {
  const d = pickerDetail(workouts, "0");
  assert.equal(d.kind, "workout");
  assert.equal(d.summary, "45 min · peaks at 75 % FTP");
});

test("an imported workout without description has an empty one", () => {
  const own = createWorkout({ name: "Mine", segments: [{ durationS: 600, from: 0.5, to: 0.5 }] });
  assert.equal(pickerDetail([own], "0").description, "");
});

test("the FTP row's detail is the test", () => {
  assert.deepEqual(pickerDetail(workouts, FTP_ROW), { kind: "ftp" });
});

test("start label names the workout on the Training page", () => {
  assert.equal(startLabel({ page: "training", selectedId: "1", workouts, busy: false, studio: false }), "Start Sweet Spot 3×8");
});

test("start label for the FTP row", () => {
  assert.equal(startLabel({ page: "training", selectedId: FTP_ROW, workouts, busy: false, studio: false }), "Start FTP test");
});

test("no start label on other pages, while busy or in the studio", () => {
  const base = { selectedId: "0", workouts, busy: false, studio: false };
  assert.equal(startLabel({ ...base, page: "view" }), null);
  assert.equal(startLabel({ ...base, page: "training", busy: true }), null);
  assert.equal(startLabel({ ...base, page: "training", studio: true }), null);
});

test("tapping a row reports its id and starts nothing", () => {
  const list = fakeEl("div");
  const picked = [];
  renderWorkoutRows(list, pickerRows(workouts, "0"), { onPick: (id) => picked.push(id), doc });
  list.children[2].fire("click");
  assert.deepEqual(picked, ["2"]);
  assert.equal(list.children[0].getAttribute("aria-pressed"), "true");
});

test("rows rate a workout harder when the rider is fatigued, as the suggestion card does", () => {
  assert.equal(pickerRows(workouts, "0")[1].difficulty, "moderate");
  assert.equal(pickerRows(workouts, "0", { fatigued: true })[1].difficulty, "hard");
});

test("a row shows its minutes and difficulty", () => {
  const list = fakeEl("div");
  renderWorkoutRows(list, pickerRows(workouts, "0"), { onPick() {}, doc });
  assert.equal(list.children[1].children[1].textContent, "51 min · moderate");
});

test("the new-workout row is never selected", () => assert.equal(pickerRows(workouts, NEW_ROW).at(-2).selected, false));

test("no FTP test start where power is only estimated (heart-rate strap)", () => {
  const base = { page: "training", selectedId: FTP_ROW, workouts, busy: false, studio: false };
  assert.equal(startLabel({ ...base, canTest: false }), null);
  assert.equal(startLabel({ ...base, selectedId: "0", canTest: false }), "Start Endurance 45");
});

test("the start menu's rows are plain buttons that name a saved workout and open it by its id", () => {
  const list = fakeEl("div");
  const picked = [];
  const saved = { ...createWorkout({ name: "Tuesday", segments: [{ durationS: 1800, from: 0.7 }] }), id: "w1" };
  const rows = ownRows([saved]);
  assert.deepEqual(rows, [{ id: "w1", name: "Tuesday", minutes: 30 }]);
  renderWorkoutRows(list, rows, { onPick: (id) => picked.push(id), doc });
  assert.equal(list.children[0].getAttribute("aria-pressed") ?? null, null);
  list.children[0].fire("click");
  assert.deepEqual(picked, ["w1"]);
});

test("after an edit the focus is on the workout's new row, or on the fallback once it is deleted", () => {
  const list = fakeEl("div");
  const fallback = fakeEl("button");
  const rows = [{ id: "w1", name: "Tuesday", minutes: 30 }, { id: "w2", name: "Friday", minutes: 45 }];
  renderWorkoutRows(list, rows, { onPick() {}, doc });
  focusWorkoutRow(list, "w2", fallback);
  assert.equal(doc.activeElement, list.children[1]);
  renderWorkoutRows(list, rows.slice(0, 1), { onPick() {}, doc });
  focusWorkoutRow(list, "w2", fallback);
  assert.equal(doc.activeElement, fallback);
});
