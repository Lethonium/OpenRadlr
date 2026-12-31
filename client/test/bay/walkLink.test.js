import test from "node:test";
import assert from "node:assert/strict";
import { WalkLink } from "../../public/js/bay/walkLink.js";

const PLACE = { x: 1, y: 2, z: 3, yaw: 0, mode: "swim", speed: 1 };

class FakeSocket {
  readyState = 1;
  sent = [];
  #on = {};
  addEventListener(type, run) {
    this.#on[type] = run;
  }
  send(text) {
    this.sent.push(JSON.parse(text));
  }
  close() {
    this.closed = true;
  }
  open() {
    this.#on.open({});
  }
  receive(message) {
    this.#on.message({ data: JSON.stringify(message) });
  }
  drop() {
    this.#on.close({});
  }
  types() {
    return this.sent.map((message) => message.type);
  }
}

function setup() {
  const sockets = [];
  const timers = [];
  const heard = { status: [], riders: null, walkers: null };
  const link = new WalkLink({
    url: "ws://test",
    walker: { name: "Ada", routeId: "bay", look: null },
    onStatus: (status) => heard.status.push(status),
    onRiders: (riders, ferryS) => Object.assign(heard, { riders, ferryS }),
    onWalkers: (walkers) => (heard.walkers = walkers),
    createSocket: () => sockets[sockets.push(new FakeSocket()) - 1],
    setTimer: (run) => timers.push(run),
    clearTimer: (id) => (timers[id - 1] = null),
  });
  link.open();
  const join = () => {
    sockets.at(-1).open();
    sockets.at(-1).receive({ type: "welcome" });
    sockets.at(-1).receive({ type: "roaming", walker_id: 4 });
  };
  return { link, sockets, timers, heard, join };
}

test("a walker says hello, then joins on foot", () => {
  const { sockets, heard, join } = setup();
  join();
  assert.deepEqual(sockets[0].types(), ["hello", "roam_join"]);
  assert.deepEqual(sockets[0].sent[1], { type: "roam_join", name: "Ada", route_id: "bay" });
  assert.deepEqual(heard.status, ["joined"]);
});

test("no place is told before the server took the walker in", () => {
  const { link, sockets, join } = setup();
  link.roam(PLACE);
  assert.deepEqual(sockets[0].sent, []);
  join();
  link.roam(PLACE);
  assert.deepEqual(sockets[0].sent.at(-1), { type: "roam", ...PLACE });
});

test("a cheer names its rider", () => {
  const { link, sockets, join } = setup();
  join();
  link.cheer(7);
  assert.deepEqual(sockets[0].sent.at(-1), { type: "cheer", rider_id: 7 });
});

test("riders and other walkers are passed on", () => {
  const { sockets, heard, join } = setup();
  join();
  sockets[0].receive({ type: "state", riders: [{ id: 1 }] });
  sockets[0].receive({ type: "walkers", walkers: [{ id: 2 }] });
  assert.deepEqual(heard.riders, [{ id: 1 }]);
  assert.deepEqual(heard.walkers, [{ id: 2 }]);
});

test("a lost connection comes back by itself", () => {
  const { sockets, timers, heard, join } = setup();
  join();
  sockets[0].drop();
  assert.equal(heard.status.at(-1), "lost");
  timers[0]();
  join();
  assert.equal(sockets.length, 2);
  assert.equal(heard.status.at(-1), "joined");
});

test("a full world is not asked again", () => {
  const { sockets, timers, heard } = setup();
  sockets[0].open();
  sockets[0].receive({ type: "error", code: "server_full", message: "full" });
  assert.deepEqual(heard.status, ["refused"]);
  assert.equal(timers.length, 0);
  assert.equal(sockets[0].closed, true);
});

test("a page too slow for the handshake tries again", () => {
  const { sockets, timers, heard } = setup();
  sockets[0].open();
  sockets[0].receive({ type: "error", code: "timeout", message: "say hello and join" });
  sockets[0].drop();
  assert.deepEqual(heard.status, ["lost"]);
  assert.equal(timers.length, 1);
});

test("leaving tells the server and stays away", () => {
  const { link, sockets, timers, join } = setup();
  join();
  link.close();
  assert.equal(sockets[0].types().at(-1), "leave");
  sockets[0].drop();
  assert.equal(timers.length, 0);
});

/** A walker the server has sent away for standing still too long. */
function sentAway() {
  const all = setup();
  all.join();
  all.link.roam(PLACE);
  all.sockets[0].receive({ type: "error", code: "afk_timeout", message: "still for too long" });
  all.sockets[0].drop();
  return all;
}

test("who was sent away for standing still does not come back by themselves", () => {
  const { link, sockets, timers, heard } = sentAway();
  link.roam(PLACE);
  assert.equal(sockets.length, 1);
  assert.equal(timers.length, 0);
  assert.equal(heard.status.at(-1), "away");
});

test("bobbing in the water is no step", () => {
  const { link, sockets } = sentAway();
  link.roam({ ...PLACE, x: PLACE.x + 0.4, y: PLACE.y - 0.3, yaw: PLACE.yaw + 0.05 });
  assert.equal(sockets.length, 1);
});

test("the next step brings them back", () => {
  const { link, sockets, heard, join } = sentAway();
  link.roam({ ...PLACE, x: 5 });
  join();
  assert.equal(sockets.length, 2);
  assert.equal(heard.status.at(-1), "joined");
});

test("a walker hears where the ferries are, and nothing on a map without one", () => {
  const { sockets, heard, join } = setup();
  join();
  sockets[0].receive({ type: "state", riders: [], ferry: 212.4 });
  assert.equal(heard.ferryS, 212.4);
  sockets[0].receive({ type: "state", riders: [] });
  assert.equal(heard.ferryS, null);
});
