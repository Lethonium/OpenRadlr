// The bay's engine names actions, courses, notices and loading steps by id; each id it can send has words, and no words are left over.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import en from "../../public/js/i18n/en.js";
import { KEY_HINTS } from "../../public/js/bay/walkState.js";

const source = ["world.js", "player.js", "worlds/bay/sail.js", "worlds/bay/index.js"].map((file) => readFileSync(new URL(`../../public/bay/src/${file}`, import.meta.url), "utf8")).join("\n");
const ids = (...patterns) => [...new Set(patterns.flatMap((pattern) => [...source.matchAll(pattern)].map((match) => match[1])))].sort();
const words = (prefix) => Object.keys(en).filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length)).sort();
const between = (from, to) => source.slice(source.indexOf(from), source.indexOf(to, source.indexOf(from)));

test("every action has words", () => {
  assert.deepEqual(ids(/label: (?:[^,']*\? )?'(\w+)'/g, /label: [^,']*\? '\w+' : '(\w+)'/g, /(?:board|leave)(?: =|:) '(\w+)'/g), words("walk.action."));
});

test("every notice has words", () => {
  const page = readFileSync(new URL("../../public/js/bay/walk.js", import.meta.url), "utf8"); // it has notices of its own
  const own = [...page.matchAll(/\.notice\("(\w+)"/g)].map((match) => match[1]);
  assert.deepEqual([...ids(/notice\('(\w+)'\)/g), ...own].sort(), words("walk.notice."));
});

test("every course has words", () => {
  const course = between("POINT = ", "\n") + between("get course()", "\n");
  const named = [...course.matchAll(/'(\w+)'/g)].map((match) => match[1]);
  assert.deepEqual([...new Set([...named, "label"])].sort(), words("walk.sail."));
});

test("every loading step has words", () => {
  const steps = between("steps: [", "\n") + between("stages = [", ";");
  assert.deepEqual([...[...steps.matchAll(/\['(\w+)'\]/g)].map((match) => match[1]), "land"].sort(), words("bay.step."));
});

test("every key hint has words", () => {
  // `dive` and `jump` also name the touch buttons.
  assert.deepEqual([...new Set(Object.values(KEY_HINTS).flat().map(([, what]) => what))].sort(), words("walk.keys."));
});
