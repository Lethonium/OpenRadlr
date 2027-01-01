/** Riders of both lanes, on the ground as it is in the files and on the boardwalks' planks. */
import assert from "node:assert/strict";
import { test } from "node:test";

import { areaAt } from "../../public/bay/src/island/grid.js";
import { nearDeck } from "../../public/bay/src/worlds/bay/decks.js";
import { Rail } from "../../public/js/bay/rail.js";
import { wayOf } from "../../public/js/bay/ways.js";
import { asNow, fieldOf } from "./land.js";

const fields = {};
async function fieldAt(x, z) {
  const { id } = areaAt(x, z);
  fields[id] ??= id === "bay" ? asNow(await fieldOf(id)) : await fieldOf(id);
  return fields[id];
}
/** What the wheels stand on beside the way at s; close to a bridge that is its deck. */
async function groundAt(way, s) {
  const { x, z } = way.placeAt(s);
  if ([-1.5, 0, 1.5].some((m) => ["deck", "bridge"].includes(way.placeAt(s + m).kind))) return (_x, _z, near) => near;
  const field = await fieldAt(x, z);
  return (u, v, near) => {
    const { d, under } = nearDeck(u, v);
    return Math.max(field.heightAt(u, v), d < 0 && under < near + 0.75 ? under : -Infinity);
  };
}

for (const id of ["bay", "over-the-bridge", "forest-round", "beach-round", "island-hopping", "grand-tour"]) {
  test(`nobody drops into a hole or hops over a step on ${id}, not at its corners either`, async () => {
    const way = wayOf(id);
    const bad = [];
    for (let s = 0; s < way.length; s += 0.5) {
      const ground = await groundAt(way, s);
      for (const lane of [0, 1]) {
        const rail = new Rail({ way, ground });
        rail.tell({ s, lane, speed: 0 });
        const off = rail.y - way.heightAt(s);
        if (Math.abs(off) > 0.24) bad.push(`${off.toFixed(2)} m at ${s} (${rail.x.toFixed(0)}, ${rail.z.toFixed(0)}) in lane ${lane}`);
      }
    }
    assert.deepEqual(bad, []);
  });
}
