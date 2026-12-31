import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { restSpot } from "../../public/js/bay/restSpots.js";
import { RestVisit, restPlace, restWalk } from "../../public/js/bay/restVisit.js";
import { PAUSE } from "../../public/js/ride/ridePause.js";

const DT = 1 / 30;
const GROUND = 282.9;
const BIKE = { x: -1998, y: GROUND, z: -799, yaw: -1, speed: 0 };
const { seats } = restSpot("summit");
const visit = (seat = 0, more) => new RestVisit("summit", seat, { ground: () => GROUND, ...more });
/** Lets time pass; returns what the figure did, each once. */
const pass = (who, seconds, bike = BIKE) => {
  const did = [];
  for (let t = 0; t < seconds && !who.done; t += DT) {
    who.step(DT, bike);
    const now = who.on > 0 ? "ride" : who.mode;
    if (did.at(-1) !== now) did.push(now);
  }
  return did;
};

describe("a break at a rest spot", () => {
  test("the rider gets off, walks over, stretches and sits down", () => {
    assert.deepEqual(pass(visit(), 40), ["ride", "walk", "stretch", "sit"]);
  });

  test("they end up on their seat and look at the view", () => {
    const who = visit(1);
    pass(who, 40);
    assert.deepEqual([who.x, who.y, who.z, who.yaw], [seats[1].x, seats[1].y, seats[1].z, seats[1].yaw]);
  });

  test("nobody gets off while the bike still rolls", () => assert.deepEqual(pass(visit(), 3, { ...BIKE, speed: 4 }), ["ride"]));

  test("who finds no seat stands beside the bench", () => {
    const who = visit(seats.length);
    pass(who, 25);
    assert.equal(who.mode, "stand");
    assert.ok(seats.every(({ x, z }) => Math.hypot(x - who.x, z - who.z) > 0.8));
  });

  test("whoever sat there before we came sits there at once", () => {
    const who = visit(0, { seated: true });
    assert.deepEqual([who.on, who.mode, who.x], [0, "sit", seats[0].x]);
  });
});

describe("riding on", () => {
  for (const [when, seconds] of [["from the bench", 40], ["while stretching", 12], ["on the way there", 2.5], ["while getting off", 0.4]]) {
    test(`${when}, the rider is on the bike before the ride goes on`, () => {
      const who = visit();
      pass(who, seconds);
      who.leave(BIKE);
      pass(who, PAUSE.getUpS);
      assert.ok(who.done && who.on === 1);
    });
  }

  test("from every seat", () => {
    for (let seat = 0; restPlace("summit", seat); seat++) {
      const who = visit(seat, { seated: true });
      who.leave(BIKE);
      pass(who, PAUSE.getUpS);
      assert.ok(who.done, `seat ${seat}`);
    }
  });

  test("a bike that sets off takes them along at once", () => {
    const who = visit(0, { seated: true });
    who.leave(BIKE);
    who.step(DT, { ...BIKE, speed: 3 });
    assert.ok(who.done);
  });
});

test("nobody walks through their own bike", () => {
  for (const yaw of [-1, 2]) {
    const line = restWalk("summit", 0, { ...BIKE, yaw });
    const along = [-Math.sin(yaw), -Math.cos(yaw)];
    for (let i = 1; i < line.length; i++) {
      for (let k = 0; k <= 1; k += 0.05) {
        const [x, z] = [0, 1].map((axis) => line[i - 1][axis] + (line[i][axis] - line[i - 1][axis]) * k - [BIKE.x, BIKE.z][axis]);
        const ahead = Math.max(-0.9, Math.min(0.9, x * along[0] + z * along[1]));
        assert.ok(Math.hypot(x - along[0] * ahead, z - along[1] * ahead) > 0.3, `yaw ${yaw}, leg ${i}`);
      }
    }
  }
});
