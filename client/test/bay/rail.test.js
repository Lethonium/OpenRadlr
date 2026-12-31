import test from "node:test";
import assert from "node:assert/strict";
import { BIKE } from "../../public/bay/src/bike-model.js";
import { LOOP_LENGTH, placeAt } from "../../public/js/bay/pathLoop.js";
import { Rail, wheelsOn } from "../../public/js/bay/rail.js";
import { RouteGeometry } from "../../public/js/route/geometry.js";
import { wayAlong, wayOf } from "../../public/js/bay/ways.js";

const rail = () => new Rail({ way: wayOf("bay"), ground: (x, z, near) => near });
const told = (news) => {
  const r = rail();
  r.tell({ s: 100, lane: 0, speed: 8, power: 200, ...news });
  return r;
};
const run = (r, seconds) => {
  for (let t = 0; t < seconds; t += 1 / 30) r.step(1 / 30);
};

test("the first news puts the bike on the path at once", () => {
  const r = told();
  const place = placeAt(100);
  assert.ok(Math.hypot(r.x - place.x, r.z - place.z) < 0.5);
  assert.equal(r.jumped, true);
});

test("between two messages the bike rides on at its speed", () => {
  const r = told();
  run(r, 1);
  assert.ok(Math.abs(r.s - 108) < 1, `at ${r.s}`);
});

test("small differences are ridden out, not jumped", () => {
  const r = told();
  r.jumped = false;
  r.tell({ s: 104, lane: 0, speed: 8, power: 200 });
  assert.equal(r.s, 100);
  assert.equal(r.jumped, false);
});

test("who rides on along another way stays where they are and the camera does not jump", () => {
  const [r, road] = [told({ s: 60 }), new RouteGeometry({ id: "x", name: "x", loop: false, lanes: 2, seed: 1, points: Array.from({ length: 50 }, (_, i) => [placeAt(60 + i * 2).x, -placeAt(60 + i * 2).z, 3]), markers: [] })];
  r.jumped = false;
  const before = [r.x, r.z];
  r.follow(wayAlong(road));
  r.tell({ s: 0, lane: 0, speed: 8, power: 200 });
  r.step(1 / 60);
  assert.equal(r.jumped, false);
  assert.ok(Math.hypot(r.x - before[0], r.z - before[1]) < 0.6);
  run(r, 1);
  assert.ok(Math.abs(r.s - 8) < 1, `${r.s}`);
});

test("where another way keeps riders closer to the middle the bike gets there bit by bit", () => {
  const climb = wayOf("the-climb"), at = (s) => climb.placeAt(1000 + s);
  const road = new RouteGeometry({ id: "x", name: "x", loop: false, lanes: 2, seed: 1, points: Array.from({ length: 50 }, (_, i) => [at(i * 2).x, -at(i * 2).z, climb.heightAt(1000 + i * 2)]), markers: [] });
  const r = new Rail({ way: climb, ground: (x, z, near) => near });
  r.tell({ s: 1000, lane: 1, speed: 8, power: 200 });
  const right = () => (r.x - r.way.placeAt(r.s).x) * -r.way.placeAt(r.s).dz + (r.z - r.way.placeAt(r.s).z) * r.way.placeAt(r.s).dx;
  let before = right();
  const start = before;
  r.follow(wayAlong(road));
  r.tell({ s: 0, lane: 1, speed: 8, power: 200 });
  for (let i = 0; i < 180; i++) {
    r.step(1 / 60);
    assert.ok(Math.abs(right() - before) < 0.03, `${(right() - before).toFixed(2)} m to the side in one picture`);
    before = right();
  }
  assert.ok(start - before > 0.3, "it does get there");
});

test("a teleport jumps", () => {
  const r = told();
  r.jumped = false;
  r.tell({ s: 900, lane: 0, speed: 8, power: 200 });
  assert.ok(Math.abs(r.s - 900) < 0.001);
  assert.equal(r.jumped, true);
});

test("the lap's end is no jump", () => {
  const r = told({ s: LOOP_LENGTH - 3 });
  r.jumped = false;
  r.tell({ s: LOOP_LENGTH + 2, lane: 0, speed: 8, power: 200 });
  assert.equal(r.jumped, false);
});

test("without news for long the bike does not run away", () => {
  const r = told();
  run(r, 10);
  const far = r.s;
  run(r, 2);
  assert.ok(far < 100 + 8 * 6, `ran to ${far}`);
});

test("legs turn only while there is power", () => {
  const pedalling = told({ power: 200 });
  const coasting = told({ power: 0 });
  run(pedalling, 1);
  run(coasting, 1);
  assert.ok(pedalling.state.crank > 5);
  assert.equal(coasting.state.crank, 0);
});

test("on the humpback bridge the bike follows the road, not the steps walkers stand on", () => {
  const way = wayOf("bay");
  const step = (y) => Math.round(y / 0.17) * 0.17;
  const r = new Rail({ way, ground: (x, z, near) => step(near + (x + z) * 0.01) });
  const { zr, zf } = BIKE;
  for (const s of [1035, 1040, 1080, 1090]) {
    assert.equal(way.placeAt(s).kind, "bridge");
    r.tell({ s, lane: 0, speed: 0 });
    run(r, 2);
    const grade = Math.atan2(way.heightAt(s - zf) - way.heightAt(s - zr), zr - zf);
    assert.ok(Math.abs(r.pitch - grade) < 0.01, `at ${s} m the bike tilts ${r.pitch}, the road ${grade}`);
  }
});

test("a recording has the wheels where riders have them: on the road over decks and the bridge, on the ground elsewhere", () => {
  const land = wheelsOn({ solid: false }, () => 3);
  assert.deepEqual(["deck", "bridge", undefined].map((kind) => land(0, 0, 5, kind)), [5, 5, 3]);
  const road = wheelsOn({ solid: true }, () => 3);
  assert.equal(road(0, 0, 5), 5, "a road of its own height");
});
