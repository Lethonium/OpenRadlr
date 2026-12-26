import { test } from "node:test";
import assert from "node:assert/strict";

import { asleepIn, currentProject, projectNews } from "../public/js/ride/worldProjects.js";

const info = (over = {}) => ({ projects: { finished: ["windmills"], active: { id: "lighthouse", ridden_m: 375_400, target_m: 1_500_000 }, later: ["balloons"], ...over } });

test("the active project and those after it still sleep", () => {
  assert.deepEqual(asleepIn(info()), ["lighthouse", "balloons"]);
});

test("a server without projects, or with all of them finished, has the whole island awake", () => {
  for (const one of [null, {}, info({ active: undefined, later: [] })]) assert.deepEqual(asleepIn(one), []);
});

test("the menu shows the active project with its distance and share", () => {
  assert.deepEqual(currentProject(info()), { task: "Light the lighthouse together", amount: "375 of 1,500 km", share: 375_400 / 1_500_000 });
});

test("a project this client does not know is left out", () => {
  assert.equal(currentProject(info({ active: { id: "volcano", ridden_m: 1, target_m: 2 } })), null);
  assert.equal(projectNews("volcano"), null);
});

test("a finished project has its own news", () => {
  assert.match(projectNews("lighthouse"), /lighthouse/);
});
