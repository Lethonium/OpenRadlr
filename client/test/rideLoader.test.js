import { test } from "node:test";
import assert from "node:assert/strict";

import { STEPS, loadRideWorld } from "../public/js/ride/rideLoader.js";

/** A view that records its disposal into `log`. */
function fakeView(name, log, quality = "high") {
  return { name, quality, disposed: 0, dispose() {
    this.disposed++;
    log.push(`dispose ${name}`);
  } };
}

/** Fake dependencies recording every call into `log`; `over` replaces any of them. */
function fakeDeps(log, over = {}) {
  return {
    fetchRoute: async (id) => (log.push(`route ${id}`), { id, map: { id: "m" } }),
    fetchNeighbours: async () => (log.push("neighbours"), [{ id: "other" }]),
    fetchNetwork: async () => (log.push("network"), { roads: [] }),
    buildScene: async (file, others, options) => (log.push(`buildScene ${options.detail}`), { plan: {} }),
    createView: () => (log.push("createView"), fakeView("new", log)),
    warmUp: async (view) => log.push(`warmUp ${view.name}`),
    create2d: () => (log.push("create2d"), fakeView("2d", log)),
    warmUp2d: async (view) => log.push(`warmUp2d ${view.name}`),
    onStep: (step) => log.push(`step ${step}`),
    onEvent: () => {},
    ...over,
  };
}

const options = (over = {}) => ({ routeId: "r1", wants3d: true, menuView: null, takeOver: false, sceneOptions: { biome: "temperate", season: "summer", detail: "low" }, ...over });

test("the steps come in their order", () => {
  assert.deepEqual(STEPS, ["route", "world", "scenery", "warm", "join"]);
});

test("loads the route, builds, warms up, in that order", async () => {
  const log = [];
  const result = await loadRideWorld(fakeDeps(log), options());
  assert.deepEqual(
    log.filter((line) => line.startsWith("step") || line.startsWith("warmUp") || line.startsWith("buildScene")),
    ["step route", "step world", "buildScene low", "step scenery", "step warm", "warmUp new"],
  );
  assert.equal(result.view.name, "new");
  assert.equal(result.routeFile.id, "r1");
  assert.deepEqual(result.others, [{ id: "other" }]);
  assert.deepEqual(result.network, { roads: [] });
});

test("the menu's world is disposed before a new one is built", async () => {
  const log = [];
  const menuView = fakeView("menu", log);
  await loadRideWorld(fakeDeps(log), options({ menuView }));
  assert.ok(log.indexOf("dispose menu") >= 0);
  assert.ok(log.indexOf("dispose menu") < log.indexOf("buildScene low"));
});

test("a taken-over menu world skips the build but is warmed", async () => {
  const log = [];
  const menuView = fakeView("menu", log);
  const result = await loadRideWorld(fakeDeps(log), options({ menuView, takeOver: true }));
  assert.equal(log.some((line) => line.startsWith("buildScene")), false);
  assert.ok(log.includes("warmUp menu"));
  assert.equal(result.view, menuView);
  assert.equal(menuView.disposed, 0);
});

test("the map view loads no world and drops the menu's", async () => {
  const log = [];
  const menuView = fakeView("menu", log);
  const result = await loadRideWorld(fakeDeps(log), options({ wants3d: false, menuView }));
  assert.equal(log.some((line) => line.startsWith("buildScene")), false);
  assert.equal(result.view, null);
  assert.equal(menuView.disposed, 1);
});

test("the 2D views build the world's plan and bake their sprites, with no 3D view", async () => {
  const log = [];
  const menuView = fakeView("menu", log);
  const result = await loadRideWorld(fakeDeps(log), options({ wants3d: false, wants2d: true, menuView }));
  assert.deepEqual(
    log.filter((line) => /^(step|buildScene|create|warmUp|dispose)/.test(line)),
    ["step route", "dispose menu", "step world", "buildScene low", "step scenery", "create2d", "step warm", "warmUp2d 2d"],
  );
  assert.equal(result.view, null);
  assert.equal(result.view2d.name, "2d");
  assert.deepEqual(result.scene, { plan: {} });
});

test("2D views that cannot start (no sprite baker) still give the plan", async () => {
  const log = [];
  const result = await loadRideWorld(fakeDeps(log, { create2d: () => null }), options({ wants3d: false, wants2d: true }));
  assert.equal(result.view2d, null);
  assert.deepEqual(result.scene, { plan: {} });
  assert.equal(log.some((line) => line.startsWith("warmUp2d")), false);
});

test("cancel while the 2D sprites bake disposes the 2D views", async () => {
  const log = [];
  const controller = new AbortController();
  let view2d = null;
  const deps = fakeDeps(log, {
    create2d: () => (view2d = fakeView("2d", log)),
    warmUp2d: async () => controller.abort(),
  });
  const result = await loadRideWorld(deps, options({ wants3d: false, wants2d: true, signal: controller.signal }));
  assert.equal(result.aborted, true);
  assert.equal(result.view2d, null);
  assert.equal(view2d.disposed, 1);
});

test("a missing neighbour or network loads without them", async () => {
  const log = [];
  const fail = async () => {
    throw new Error("offline");
  };
  const result = await loadRideWorld(fakeDeps(log, { fetchNeighbours: fail, fetchNetwork: fail }), options());
  assert.deepEqual(result.others, []);
  assert.equal(result.network, null);
  assert.equal(result.view.name, "new");
});

test("a failed build gives no view and the error", async () => {
  const log = [];
  const error = new Error("no worker");
  const result = await loadRideWorld(fakeDeps(log, { buildScene: async () => Promise.reject(error) }), options());
  assert.equal(result.view, null);
  assert.equal(result.error, error);
  assert.equal(result.routeFile.id, "r1");
});

test("cancel during the warm-up disposes the new view", async () => {
  const log = [];
  const controller = new AbortController();
  let view = null;
  const deps = fakeDeps(log, {
    createView: () => (view = fakeView("new", log)),
    warmUp: async () => controller.abort(),
  });
  const result = await loadRideWorld(deps, options({ signal: controller.signal }));
  assert.equal(result.aborted, true);
  assert.equal(result.view, null);
  assert.equal(view.disposed, 1);
});

test("cancel during the build never makes the view", async () => {
  const log = [];
  const controller = new AbortController();
  const deps = fakeDeps(log, {
    buildScene: async () => {
      controller.abort();
      return { plan: {} };
    },
  });
  const result = await loadRideWorld(deps, options({ signal: controller.signal }));
  assert.equal(result.aborted, true);
  assert.equal(log.includes("createView"), false);
});

test("cancel while the route loads disposes the menu's world too", async () => {
  const log = [];
  const controller = new AbortController();
  const menuView = fakeView("menu", log);
  const deps = fakeDeps(log, { fetchRoute: async (id) => (controller.abort(), { id }) });
  const result = await loadRideWorld(deps, options({ signal: controller.signal, menuView, takeOver: true }));
  assert.equal(result.aborted, true);
  assert.equal(menuView.disposed, 1);
});

test("a route that fails to load drops the menu's world and throws", async () => {
  const log = [];
  const menuView = fakeView("menu", log);
  const deps = fakeDeps(log, { fetchRoute: async () => Promise.reject(new Error("404")) });
  await assert.rejects(loadRideWorld(deps, options({ menuView, takeOver: true })), /404/);
  assert.equal(menuView.disposed, 1);
});

test("a newer load makes an older one dispose its view", async () => {
  const log = [];
  let current = true;
  let view = null;
  const deps = fakeDeps(log, {
    createView: () => (view = fakeView("old", log)),
    warmUp: async () => {
      current = false; // a newer load started meanwhile
    },
    isCurrent: () => current,
  });
  const result = await loadRideWorld(deps, options());
  assert.equal(result.view, null);
  assert.equal(result.aborted, true);
  assert.equal(view.disposed, 1);
});

test("a load that is no longer current never builds its view", async () => {
  const log = [];
  let current = true;
  const deps = fakeDeps(log, {
    buildScene: async () => {
      current = false;
      return { plan: {} };
    },
    isCurrent: () => current,
  });
  const result = await loadRideWorld(deps, options());
  assert.equal(result.aborted, true);
  assert.equal(log.includes("createView"), false);
});

test("a warm-up that throws disposes the view and gives the error", async () => {
  const log = [];
  let view = null;
  const error = new Error("context lost");
  const deps = fakeDeps(log, {
    createView: () => (view = fakeView("new", log)),
    warmUp: async () => Promise.reject(error),
  });
  const result = await loadRideWorld(deps, options());
  assert.equal(result.view, null);
  assert.equal(result.error, error);
  assert.equal(view.disposed, 1);
});
