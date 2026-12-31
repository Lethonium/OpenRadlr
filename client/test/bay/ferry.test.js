/** The two ferries in the bay's world (js/bay/ferry.js): their way, and the places on deck. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, test } from "node:test";

import * as THREE from "../../public/bay/lib/three.module.min.js";
import { createShip } from "../../public/bay/src/worlds/bay/boats-ship.js";
import { BIKE_PLACES, DECK_PLACES, Ferries, inQueue, pierFinder } from "../../public/js/bay/ferry.js";
import { Rail } from "../../public/js/bay/rail.js";
import { RouteGeometry } from "../../public/js/route/geometry.js";
import { CROSSING_S, ROUND_S } from "../../public/js/ride/ferryTimetable.js";

const DT = 1 / 30;
const [file] = JSON.parse(readFileSync(new URL("../../../routes/maps/bay-island.json", import.meta.url), "utf8")).ferries;
const roads = new Map(file.ends.map(({ place, pier }) => [place, new RouteGeometry({ id: place, name: place, loop: false, points: pier })]));
const network = { ferries: [{ ...file, ends: file.ends.map((end) => ({ ...end, road: end.place })) }], piers: roads, road: (id) => roads.get(id) };
/** As much of a world as boats need. */
const world = () => ({ ctx: { quality: { detail: 0.3 }, uniforms: {}, camera: { position: new THREE.Vector3() } }, scene: new THREE.Scene(), time: 0, boats: [], mods: { boats: { createShip } }, afloat() {}, extraMovers: () => [], movers() {} });
const ferries = (roundS = 0) => {
  const all = new Ferries(world(), network);
  all.tell(roundS);
  all.step(0);
  return all;
};
const turn = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
/** Where a boat is, and which way it points. */
const pose = (all, boat) => {
  const { x, z, floor } = all.deck(boat, 0);
  return { x: floor.position.x, z: floor.position.z, yaw: floor.rotation.y, seat: { x, z } };
};
/** Half the hull's width at the deck, by the ship's own boxes. */
const ship = createShip(world().ctx);
const halfAt = (z) => Math.min(...ship.local.filter((b) => b.x === 0 && b.hx > 0.3 && b.y < 0.2 && Math.abs(z - b.z) <= b.hz).map((b) => b.hx));
/** No more places than riders the server can put there. */
const COUNT = DECK_PLACES.length;

test("a boat follows its line, bow first, and never jumps", () => {
  const all = ferries();
  for (const boat of [0, 1]) {
    all.tell(0);
    all.step(0);
    let before = pose(all, boat);
    for (let t = DT; t < ROUND_S; t += DT) {
      all.tell(t);
      all.step(DT);
      const now = pose(all, boat);
      const [dx, dz] = [now.x - before.x, now.z - before.z];
      const went = Math.hypot(dx, dz);
      assert.ok(went <= 0.5, `${went.toFixed(2)} m at ${t.toFixed(1)} s`);
      assert.ok(turn(now.yaw, before.yaw) <= 0.02, `${turn(now.yaw, before.yaw).toFixed(3)} rad at ${t.toFixed(1)} s`);
      if (went > 0.05) assert.ok(turn(Math.atan2(-dx, -dz), now.yaw) < 0.3, `sideways at ${t.toFixed(1)} s`);
      before = now;
    }
  }
});

test("after the page slept the boat is where the clock says", () => {
  const all = ferries(10);
  all.tell(170);
  all.step(DT);
  const [here, there] = [pose(all, 0), pose(ferries(170), 0)];
  assert.ok(Math.hypot(here.x - there.x, here.z - there.z) < 1);
});

test("news a little early or late doesn't push the boat", () => {
  const all = ferries(100);
  const steps = [];
  for (let i = 1, before = pose(all, 0); i < 60; i++) {
    all.tell(100 + i * DT + (i % 2 ? 0.3 : -0.3));
    all.step(DT);
    const now = pose(all, 0);
    steps.push(Math.hypot(now.x - before.x, now.z - before.z));
    before = now;
  }
  assert.ok(Math.max(...steps) < 0.6 && Math.min(...steps) > 0.2, `${Math.min(...steps).toFixed(2)} to ${Math.max(...steps).toFixed(2)} m`);
});

test("without news the boats sail on by themselves", () => {
  const all = ferries(100);
  for (let t = 0; t < 10; t += DT) all.step(DT);
  const [here, there] = [pose(all, 0), pose(ferries(110), 0)];
  assert.ok(Math.hypot(here.x - there.x, here.z - there.z) < 1);
});

describe("places on deck", () => {
  test("all of them are on the deck and inside the hull", () => {
    for (const [i, { x, z }] of DECK_PLACES.entries()) assert.ok(Math.abs(x) <= halfAt(z) - 0.25, `place ${i}: ${(halfAt(z) - Math.abs(x)).toFixed(2)} m from the side`);
  });

  test("nobody stands in another's way", () => {
    DECK_PLACES.forEach((a, i) => DECK_PLACES.slice(0, i).forEach((b, k) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 0.5, `places ${k} and ${i}`)));
  });

  test("nobody who stands is close to a wall, a post, a bench or the stairs", () => {
    for (const [i, { x, y, z, sit }] of DECK_PLACES.entries()) {
      if (sit) continue;
      const solid = ship.local.filter((b) => b.kind === "obb" && !b.yaw && b.y + b.hy > y + 0.1 && b.y - b.hy < y + 1.7 && Math.hypot(Math.max(0, Math.abs(x - b.x) - b.hx), Math.max(0, Math.abs(z - b.z) - b.hz)) < 0.35);
      assert.deepEqual(solid, [], `place ${i}`);
    }
  });

  test("the first six sit, the others stand", () => {
    const all = ferries();
    assert.deepEqual(DECK_PLACES.map((_, i) => all.deck(0, i).mode), [...Array(6).fill("sit"), ...Array(COUNT - 6).fill("stand")]);
  });

  test("beyond the last the standing places are shared", () => {
    const all = ferries();
    const local = (place) => all.deck(0, place).local;
    assert.deepEqual(local(COUNT), local(6));
    assert.deepEqual(local(16), local(8));
    assert.deepEqual(local(255), local(6 + ((255 - 6) % (COUNT - 6))));
  });

  test("a place moves with its boat", () => {
    const all = ferries(100);
    const { x, y, z, floor, local } = all.deck(0, 7);
    const at = new THREE.Vector3(local.x, local.y, local.z).applyMatrix4(floor.matrixWorld);
    assert.ok(Math.hypot(at.x - x, at.y - y, at.z - z) < 1e-9);
  });
});

describe("the riders' bikes on board", () => {
  test("the first ten have a place of their own, inside the hull and out of everybody's way", () => {
    BIKE_PLACES.forEach((a, i) => {
      assert.ok(Math.abs(a.x) <= halfAt(a.z) - 0.05, `bike ${i}`);
      BIKE_PLACES.slice(0, i).forEach((b, k) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) >= 0.3, `bikes ${k} and ${i}`));
      DECK_PLACES.forEach((p, k) => assert.ok(Math.hypot(a.x - p.x, a.z - p.z) >= 0.5, `bike ${i} and place ${k}`));
    });
  });

  test("there is none for later riders", () => {
    const all = ferries();
    assert.deepEqual([0, 9, 10, 40].map((place) => all.bike(0, place) !== null), [true, true, false, false]);
  });

  test("mine always has a place: the first one, when the others are taken", () => {
    const all = ferries();
    all.board({ boat: 0, place: 12 });
    const first = { ...all.bike(0, 12) };
    assert.equal(all.bike(0, 0), null);
    assert.notEqual(all.bike(1, 0), null);
    all.board(null);
    const { x, y, z } = all.bike(0, 0);
    assert.deepEqual([first.x, first.y, first.z], [x, y, z]);
  });
});

describe("the queue on the pier", () => {
  const all = ferries();
  const ends = file.ends.map(({ place, pier }) => ({ road: place, x: pier.at(-1)[0], z: -pier.at(-1)[1] }));
  /** Where somebody stands who waits on a pier (dir 1) or has landed there (dir -1). */
  const standing = ({ road }, dir, place) => {
    const way = all.way(`${road}:${dir}`);
    const rail = new Rail({ way, ground: () => 0 });
    rail.tell({ speed: 0, ...inQueue(all, { lane: 0, ferry: { place, ...(dir < 0 && { ashore: true }) } }, dir > 0 ? way.length : 0) });
    return rail;
  };

  test("two stand side by side behind the pier's end, the next ones behind them", () => {
    for (const end of ends) for (const dir of [1, -1]) {
      const places = [0, 1, 2, 3].map((place) => standing(end, dir, place));
      const away = places.map(({ x, z }) => Math.hypot(x - end.x, z - end.z));
      assert.ok(away[0] < 2 && away[1] < 2 && away[2] > away[0] + 1.5, `${away.map((m) => m.toFixed(1))}`);
      const apart = Math.hypot(places[0].x - places[1].x, places[0].z - places[1].z);
      assert.ok(apart > 0.7 && apart < 1.2, `${apart.toFixed(2)} m between them`);
    }
  });

  test("who waits looks towards the water, who has landed the other way", () => {
    for (const end of ends) {
      const [waits, landed] = [1, -1].map((dir) => standing(end, dir, 2));
      assert.ok(turn(waits.yaw, Math.atan2(waits.x - end.x, waits.z - end.z)) < 0.5);
      assert.ok(turn(landed.yaw, waits.yaw) > 3);
    }
  });

  test("a rider on their way out keeps their own lane, and so does who is at sea", () => {
    assert.deepEqual(inQueue(all, { lane: 2 }, 30), { s: 30, lane: 2 });
    assert.deepEqual(inQueue(all, { lane: 2, ferry: { place: 1, boat: 0 } }, 30), { s: 30, lane: 2 });
  });

  test("riders keep to the middle of a pier: it is narrower than a path", () => {
    const way = all.way(`${ends[0].road}:1`);
    assert.ok(way.aside(3, 40) < 0.9);
  });

  test("the places of the piers are known, and the road beside them isn't one", () => {
    const onPier = pierFinder(network);
    assert.deepEqual([onPier(ends[0].x, ends[0].z), onPier(ends[1].x, ends[1].z), onPier(ends[0].x + 5, ends[0].z)], [true, true, false]);
  });
});

test("the boats lie still between two crossings", () => {
  const [a, b] = [CROSSING_S + 5, CROSSING_S + 60].map((t) => pose(ferries(t), 0));
  assert.deepEqual([a.x, a.z], [b.x, b.z]);
});
