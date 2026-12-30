import { test } from "node:test";
import assert from "node:assert/strict";
import { RouteGeometry } from "../public/js/route/geometry.js";
import { View2D, ridersInReach } from "../public/js/view2d/view2d.js";
import { SpriteBakerUnavailable } from "../public/js/view3d/bake/spriteBake.js";
import { VIEW_MODES, nextViewMode, viewModeOf } from "../public/js/view2d/viewMode.js";
import { startingViewMode } from "../public/js/view/workoutStudioView.js";
import { buildSceneNow } from "../public/js/view3d/worldScene.js";
import { tinyLoopFile, tinyNetworkFile } from "./helpers.js";
import { fakeCanvas } from "./support/fakeCanvas.js";

const scene = buildSceneNow(tinyLoopFile(), [], tinyNetworkFile());
const route = new RouteGeometry(tinyLoopFile());
const COLORS = { me: "#ff7a1a", human: "#2f7de1", bot: "#888888", remote: "#28b37a" };

/** A fake baker: bakes tiny sprites, records every job, and costs `cost` ms of the fake clock per bake. */
function fakeBaker({ cost = 0 } = {}) {
  const baker = {
    jobs: [],
    clock: 0,
    disposed: 0,
    bake: (job) => {
      baker.jobs.push(job);
      baker.clock += cost;
      return { frames: [{ width: 24, height: 24 }], ox: 12, oy: 12, ppm: 24, bytes: 1 };
    },
    dispose: () => (baker.disposed += 1),
  };
  return baker;
}

function make({ baker = fakeBaker(), unavailable = false, ...options } = {}) {
  const screen = fakeCanvas(800, 600);
  const createBaker = () => {
    baker.created = (baker.created ?? 0) + 1;
    if (unavailable) throw new Error("no webgl2");
    return baker;
  };
  const view = new View2D(screen.canvas, route, scene, {
    season: "summer",
    timeMode: "day",
    createBaker,
    isSupported: () => !unavailable,
    createCanvas: (w, h) => fakeCanvas(w, h).canvas,
    now: () => baker.clock,
    ...options,
  });
  return { view, baker, screen };
}

const rider = (id, distance, extra = {}) => ({ id, name: `r${id}`, distance, lane: 1, route: null, power: 200, ...extra });
const frame = (extra = {}) => {
  const riders = [rider(1, 10), rider(2, 30)];
  return { riders, myId: 1, me: riders[0], draft: null, lemons: [], ghost: null, timeS: 1, utcSeconds: 1e6, colors: COLORS, myCadence: 90, ...extra };
};
const viewsBaked = (baker) => new Set(baker.jobs.map((job) => job.view));

test("a baker that cannot start makes the views unavailable and render draws nothing", () => {
  const { view, screen } = make({ unavailable: true });
  assert.equal(view.available, false);
  view.render(frame());
  assert.deepEqual(screen.calls, { lineTo: 0, fill: 0, fillRect: 0, stroke: 0, arc: 0, fillText: 0 });
  assert.equal(screen.fills.length, 0);
});

test("a baker that fails when first needed makes the views unavailable", () => {
  const { view, baker, screen } = make({ isSupported: () => true, unavailable: true });
  assert.equal(view.available, true, "the support check passed");
  assert.doesNotThrow(() => view.render(frame()));
  assert.equal(view.available, false);
  assert.equal(baker.created, 1);
  assert.equal(screen.calls.fillRect, 0);
});

test("a WebGL context lost after the first sprite makes the views unavailable, and the baker goes", () => {
  // One bake a frame.
  const baker = fakeBaker({ cost: 10 });
  const bake = baker.bake;
  baker.bake = (job) => {
    if (baker.jobs.length >= 1) throw new SpriteBakerUnavailable(new Error("WebGL context lost"));
    return bake(job);
  };
  const { view } = make({ baker });
  view.render(frame());
  assert.equal(baker.jobs.length, 1, "one sprite baked before the loss");
  assert.equal(view.available, true);
  assert.doesNotThrow(() => view.render(frame()));
  assert.equal(view.available, false, "main.js then draws the old map");
  assert.equal(baker.disposed, 1);
});

test("the baker is made on the first 2D frame, once, and not before", () => {
  const { view, baker } = make();
  assert.equal(view.available, true, "known without the baker");
  view.setMode("side");
  view.setRoute(route);
  assert.equal(baker.created ?? 0, 0);
  view.render(frame());
  view.render(frame());
  assert.equal(baker.created, 1);
});

test("render draws the map and bakes what the map asked for", () => {
  const { view, baker, screen } = make();
  assert.equal(view.available, true);
  view.render(frame());
  assert.ok(screen.calls.fillRect > 0);
  assert.deepEqual([...viewsBaked(baker)], ["top"]);
});

test("render pumps the store once a frame", () => {
  const { view, baker } = make({ baker: fakeBaker({ cost: 10 }) });
  view.render(frame());
  assert.equal(baker.jobs.length, 1);
  view.render(frame());
  assert.equal(baker.jobs.length, 2);
});

test("setMode side draws the side view from the next frame", () => {
  const { view, baker } = make();
  view.render(frame());
  view.setMode("side");
  view.render(frame());
  assert.ok(viewsBaked(baker).has("side"));
});

test("an unknown mode keeps the current one", () => {
  const { view, baker } = make();
  view.setMode("sideways");
  view.render(frame());
  assert.deepEqual([...viewsBaked(baker)], ["top"]);
});

test("the night asks for the night bakes", () => {
  const { view, baker } = make();
  view.render(frame());
  assert.equal(baker.jobs.some((job) => job.night), false);
  view.setTimeMode("night");
  view.render(frame());
  assert.equal(baker.jobs.some((job) => job.night), true);
});

test("rain draws more than clear weather", () => {
  const clear = make({ weather: { override: { kind: "clear", strength: 0 } } });
  const rain = make({ weather: { override: { kind: "rain", strength: 1 } } });
  clear.view.render(frame());
  rain.view.render(frame());
  assert.ok(rain.screen.calls.lineTo > clear.screen.calls.lineTo);
  rain.view.setWeather({ override: { kind: "clear", strength: 0 } });
  const before = rain.screen.calls.lineTo;
  rain.view.render(frame());
  assert.equal(rain.screen.calls.lineTo - before, clear.screen.calls.lineTo);
});

test("riders off my route, my ghost and a missing me are handled", () => {
  const { view, screen } = make();
  assert.doesNotThrow(() => view.render(frame({ me: undefined, riders: [] })));
  const ghost = { ...rider(-1, 5), ghost: true };
  assert.doesNotThrow(() => view.render(frame({ ghost })));
  view.setMode("side");
  assert.doesNotThrow(() => view.render(frame({ ghost })));
  assert.ok(screen.calls.fillRect > 0);
});

test("the canvas follows the element's size and a new pixel ratio", () => {
  const { view, screen } = make();
  globalThis.devicePixelRatio = 2;
  try {
    view.render(frame());
    assert.deepEqual([screen.canvas.width, screen.canvas.height], [1600, 1200]);
    globalThis.devicePixelRatio = 1;
    view.render(frame());
    assert.deepEqual([screen.canvas.width, screen.canvas.height], [800, 600]);
  } finally {
    delete globalThis.devicePixelRatio;
  }
});

test("at a pixel ratio of 2 the views draw in CSS pixels through a doubled transform", () => {
  for (const mode of ["map", "side"]) {
    const { view, screen } = make();
    view.setMode(mode);
    globalThis.devicePixelRatio = 2;
    try {
      view.render(frame());
      assert.deepEqual(screen.transforms.at(-1), [2, 0, 0, 2, 0, 0], `${mode}: the draw transform`);
      assert.ok(screen.fonts.length > 0 || mode === "map", "side: labels or none");
      assert.ok(screen.fonts.every((font) => font.includes("12px")), `${mode}: ${screen.fonts}`);
      assert.deepEqual([screen.canvas.width, screen.canvas.height], [1600, 1200]);
    } finally {
      delete globalThis.devicePixelRatio;
    }
  }
});

test("before their sprites are baked riders are dots in their kit colour, mine in mine", () => {
  const { view, screen } = make();
  view.render(frame({ riders: [rider(1, 10), rider(2, 30)] }));
  assert.ok(screen.fills.includes(COLORS.me), "me");
  assert.ok(screen.fills.includes(COLORS.human), "another rider");
});

test("setRoute places the riders on the new route and keeps the store", () => {
  const made = [];
  const far = new RouteGeometry({ ...tinyLoopFile(), id: "far", points: tinyLoopFile().points.map(([x, y, z]) => [x + 5000, y + 5000, z]) });
  const { view, baker } = make({ createCanvas: (w, h) => (made.push([w, h]), fakeCanvas(w, h).canvas) });
  for (let k = 0; k < 3; k += 1) view.render(frame());
  const tiles = made.length;
  view.render(frame());
  assert.equal(made.length, tiles, "a frame on the same route, once the sprites are baked, makes no tile");
  const baked = baker.jobs.length;
  view.setRoute(far);
  view.render(frame());
  assert.ok(made.length > tiles, "tiles for the new route's place");
  view.setMode("side");
  view.render(frame());
  view.setRoute(route);
  assert.doesNotThrow(() => view.render(frame()));
  assert.ok(baker.jobs.length >= baked);
});

test("prepare draws a view off screen and bakes what it asked for: the screen stays untouched", () => {
  const { view, baker, screen } = make();
  view.prepare("side", frame(), { width: 800, height: 600, ratio: 1 });
  assert.ok(viewsBaked(baker).has("side"));
  assert.equal(screen.calls.fillRect, 0);
  assert.equal(screen.canvas.width, 0);
});

test("prepare says how many sprites still wait, and none once they are baked", () => {
  const { view } = make({ baker: fakeBaker({ cost: 10 }) });
  const first = view.prepare("map", frame(), { width: 800, height: 600, ratio: 1 });
  assert.ok(first > 0);
  let left = first;
  for (let i = 0; i < 200 && left > 0; i++) left = view.prepare("map", frame(), { width: 800, height: 600, ratio: 1 });
  assert.equal(left, 0);
});

test("prepare keeps the shown view: the next frame draws the mode that was set", () => {
  const { view, baker } = make();
  view.prepare("side", frame(), { width: 800, height: 600, ratio: 1 });
  baker.jobs.length = 0;
  view.render(frame({ riders: [rider(1, 10), rider(7, 30)], me: rider(1, 10) }));
  assert.ok(baker.jobs.every((job) => job.view !== "side"), "the map is shown");
});

test("a view prepared at the screen's size still sizes the screen on its first frame", () => {
  const { view, screen } = make();
  view.prepare("map", frame(), { width: 800, height: 600, ratio: 1 });
  view.render(frame());
  assert.equal(screen.canvas.width, 800);
  assert.equal(screen.canvas.height, 600);
});

test("prepare without WebGL2 does nothing and leaves nothing waiting", () => {
  const { view } = make({ unavailable: true });
  assert.equal(view.prepare("map", frame(), { width: 800, height: 600, ratio: 1 }), 0);
});

test("dispose frees the baker once", () => {
  const { view, baker } = make();
  view.render(frame());
  view.dispose();
  view.dispose();
  assert.equal(baker.disposed, 1);
});

test("a stored view of the old 2D reads as the map", () => {
  assert.deepEqual(VIEW_MODES, ["3d", "map", "side"]);
  assert.deepEqual(["2d", "map", "side", "3d", null, "x"].map(viewModeOf), ["map", "map", "side", "3d", "3d", "3d"]);
});

test("a workout starts in 3D, a ride in its stored view", () => {
  assert.equal(startingViewMode("side", { workout: true }), "3d");
  assert.equal(startingViewMode("2d"), "map");
  assert.equal(startingViewMode("side"), "side");
  assert.equal(startingViewMode(null), "3d");
});

test("the view key cycles through what is offered", () => {
  const all = { has3d: true, hasSide: true };
  assert.deepEqual(["3d", "map", "side"].map((mode) => nextViewMode(mode, all)), ["map", "side", "3d"]);
  assert.equal(nextViewMode("map", { has3d: true, hasSide: false }), "3d");
  assert.equal(nextViewMode("3d", { has3d: true, hasSide: false }), "map");
  assert.equal(nextViewMode("map", { has3d: false, hasSide: false }), "map");
});

test("the 2D views count the canvas memory they hold: sprites, map tiles and side bands", () => {
  const { view } = make();
  assert.equal(view.canvasBytes(), 0, "nothing before the first frame");
  view.render(frame());
  const mapOnly = view.canvasBytes();
  assert.ok(mapOnly > 0, "the map's tiles and sprites");
  view.setMode("side");
  view.render(frame());
  assert.ok(view.canvasBytes() > mapOnly, "the side view's bands too");
  view.dispose();
  assert.equal(view.canvasBytes(), 0, "nothing after dispose");
});

test("only riders within reach along the road are placed: the rest cost nothing a frame", () => {
  const me = rider(1, 100);
  const near = [rider(2, 40), rider(3, 350)];
  const far = [rider(4, 700), rider(5, 1200)];
  assert.deepEqual(ridersInReach(route, [me, ...near, ...far], me, 300).map((r) => r.id), [1, 2, 3]);
  assert.deepEqual(ridersInReach(route, [me, rider(6, route.length - 50)], me, 300).map((r) => r.id), [1, 6], "across the loop's start");
});

test("a stored Video view is kept, and the toggle never steps into it", () => {
  assert.equal(viewModeOf("video"), "video");
  assert.equal(nextViewMode("video", { has3d: true, hasSide: true }), "3d");
});

/** The 2D views of a world that is only known from pictures (the Bay Islands): no scene, the map alone. */
function pictured({ place = (_route, { distance }) => ({ x: distance, z: 7, heading: 0.5 }), ...options } = {}) {
  const tiles = { sizeM: 128, left: 0, asked: [], cleared: 0, beginFrame() {}, tile: (tx, tz) => (tiles.asked.push([tx, tz]), null), finishFrame() {}, waiting: () => tiles.left, bytes: () => 11, clear: () => (tiles.cleared += 1) };
  const baker = options.baker ?? fakeBaker();
  const screen = fakeCanvas(800, 600);
  const view = new View2D(screen.canvas, route, null, { pictures: { tiles, place }, createBaker: () => baker, isSupported: () => true, createCanvas: (w, h) => fakeCanvas(w, h).canvas, now: () => 0, ...options });
  return { view, tiles, baker, screen };
}

test("over pictures the map is drawn without a scene, where the place function puts the riders", () => {
  const { view, tiles } = pictured();
  const riders = [rider(1, 10_000)];
  view.render(frame({ riders, me: riders[0] }));
  assert.ok(tiles.asked.some(([tx, tz]) => tx === Math.floor(10_000 / 128) && tz === 0));
});

test("over pictures there is no side view", () => {
  const { view, tiles } = pictured();
  assert.equal(view.hasSide, false);
  assert.equal(make().view.hasSide, true);
  view.setMode("side");
  view.render(frame());
  assert.ok(tiles.asked.length > 0, "the map is drawn");
});

test("over pictures the map works without WebGL2: riders stay dots", () => {
  const { view, screen, baker } = pictured({ isSupported: () => false });
  assert.equal(view.available, true);
  view.render(frame());
  assert.ok(screen.fills.includes(COLORS.me));
  assert.equal(baker.jobs.length, 0);
  assert.equal(view.available, true);
});

test("over pictures the map goes on when the sprite baker cannot start or is lost", () => {
  const refusing = pictured({ createBaker: () => { throw new Error("no webgl2"); } });
  refusing.view.render(frame());
  assert.equal(refusing.view.available, true);
  assert.ok(refusing.tiles.asked.length > 0);

  const baker = fakeBaker();
  baker.bake = () => { throw new SpriteBakerUnavailable(new Error("WebGL context lost")); };
  const lost = pictured({ baker });
  lost.view.render(frame());
  assert.equal(lost.view.available, true);
  assert.equal(baker.disposed, 1);
  lost.view.render(frame());
  assert.ok(lost.screen.fills.includes(COLORS.me));
});

test("prepare counts the pictures still to come", () => {
  const { view, tiles } = pictured({ isSupported: () => false });
  tiles.left = 4;
  assert.equal(view.prepare("map", frame(), { width: 800, height: 600, ratio: 1 }), 4);
});

test("people on foot show on the map", () => {
  const { view, screen } = pictured({ isSupported: () => false });
  view.render(frame());
  const before = screen.calls.fillText;
  view.setWalkers([{ id: 5, x: 12, z: 7, name: "Mia" }]);
  view.render(frame());
  assert.equal(screen.calls.fillText - before, before + 1);
});
