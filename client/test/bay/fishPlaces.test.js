import assert from "node:assert/strict";
import { test } from "node:test";

import * as BAY from "../../public/bay/src/worlds/bay/layout.js";
import { Shoal } from "../../public/bay/src/worlds/bay/life-fish.js";

/** The fish of a sea that is 9 m deep everywhere, with one swimmer in it. */
function sea(x, z = 0) {
  const shoal = new Shoal({ ground: { heightAt: () => -9 }, layout: BAY, quality: { veg: 1 } }, { d: new Float32Array(620 * 16) }, null);
  shoal.D.set([x, -4, z]);
  shoal.nd = shoal.np = 1;
  return shoal;
}
const swim = (shoal, seconds) => { for (let i = 0; i < seconds * 20; i++) shoal.step(0.05, i * 0.05); };
const place = (x, k) => ({ x, y: -9, z: 0, k, up: 3 });
const swarm = (shoal) => shoal.groups.find(({ sp, on }) => sp === "anthias" && on);

test("a swarm of anthias stands above a coral garden that comes near", () => {
  const shoal = sea(2500);
  swim(shoal, 5);
  assert.equal(swarm(shoal), undefined);
  shoal.addSites([place(2530, "coral")]);
  swim(shoal, 5);
  assert.ok(Math.hypot(swarm(shoal).x - 2530, swarm(shoal).z) < 2);
  assert.ok(Math.abs(swarm(shoal).y - -6) < 0.6, `${swarm(shoal).y}`);
});

test("other fish leave the corals to them", () => {
  const shoal = sea(2500);
  shoal.addSites([place(2510, "coral")]);
  swim(shoal, 10);
  assert.deepEqual(shoal.groups.filter(({ site }) => site).map(({ sp }) => sp), ["anthias"]);
});

test("a group whose place is gone looks for another", () => {
  const shoal = sea(2500), [first, second] = [place(2505, "group"), place(2525, "group")];
  shoal.addSites([first]);
  swim(shoal, 5);
  const group = shoal.groups.find(({ site }) => site === first);
  shoal.addSites([second]);
  shoal.dropSites([first]);
  swim(shoal, 5);
  assert.notEqual(group.site, first);
  assert.ok(shoal.groups.some(({ site }) => site === second));
});

test("schools pass by far from the bay, too", () => {
  const shoal = sea(2500, 800);
  swim(shoal, 60);
  const school = shoal.groups.find(({ sp }) => sp === "salema");
  assert.ok(school.on && Math.hypot(school.x - 2500, school.z - 800) < 62);
});

test("whoever dives in right above the corals finds the swarm there", () => {
  const shoal = sea(2500);
  shoal.addSites([place(2505, "coral"), place(2905, "coral")]);
  swim(shoal, 15);
  shoal.nd = 0;
  swim(shoal, 5);
  shoal.D[0] = 2900;
  shoal.nd = 1;
  swim(shoal, 1);
  assert.ok(Math.abs(swarm(shoal).x - 2905) < 2);
});

test("a swarm does not appear out of nothing beside a swimmer", () => {
  const shoal = sea(2500);
  swim(shoal, 15);
  shoal.addSites([place(2505, "coral")]);
  swim(shoal, 5);
  assert.equal(swarm(shoal), undefined);
});
