import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { parseMenuShotList } from "../menuShotList.mjs";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("every seed the menu shot list names has its fixture", () => {
  const seeds = new Set(parseMenuShotList(read("menuShots.json")).flatMap((shot) => (shot.seed ? [shot.seed] : [])));
  for (const seed of seeds) assert.ok(existsSync(new URL(`../menuShotSeeds/${seed}.json`, import.meta.url)), `menuShotSeeds/${seed}.json`);
});
