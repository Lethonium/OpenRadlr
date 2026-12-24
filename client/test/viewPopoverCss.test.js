// The ride's View sheet is also a menu kit host: `.m-host` clips its overflow, so the sheet has to win it back,
// or the settings below the fold can't be reached (#250).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../public/menu.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

test("the View sheet scrolls although it is a menu host", () => {
  // Two classes, so it outranks `.m-host { overflow: hidden }` wherever the two rules stand.
  const own = css.match(/(?:^|\})\s*\.view-popover\.m-host\s*\{([^}]*)\}/);
  assert.ok(own, "a .view-popover.m-host rule");
  assert.match(own[1], /overflow-y:\s*auto/);
});

test("the View sheet takes the wheel and taps itself, not the ride behind it", () => {
  // The HUD it sits in lets the pointer through to the world.
  const own = css.match(/(?:^|\})\s*\.view-popover\.m-host\s*\{([^}]*)\}/);
  assert.match(own[1], /pointer-events:\s*auto/);
});
