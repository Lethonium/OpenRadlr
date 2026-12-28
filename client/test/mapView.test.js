import { test } from "node:test";
import assert from "node:assert/strict";
import { RouteGeometry } from "../public/js/route/geometry.js";
import { buildSceneNow } from "../public/js/view3d/worldScene.js";
import { MAP_SPAN_M, createMapView } from "../public/js/view2d/mapView.js";
import { MAP_TILE_M } from "../public/js/view2d/mapTiles.js";
import { groundSampler } from "../public/js/view2d/groundSampler.js";
import { look2d } from "../public/js/view2d/look2d.js";
import { spriteJobs } from "../public/js/view2d/sprites/catalog.js";
import { indexWorld } from "../public/js/view2d/worldIndex.js";
import { ROAD_KIND } from "../public/js/world/plan/roadStrips.js";
import { tinyLoopFile, tinyNetworkFile } from "./helpers.js";
import { fakeCanvas } from "./support/fakeCanvas.js";

const scene = buildSceneNow(tinyLoopFile(), [], tinyNetworkFile());
const route = new RouteGeometry(tinyLoopFile());
const index = indexWorld(scene);
const flat = { color: () => [0.4, 0.5, 0.3], water: 0, height: () => 1 };
const DAY = look2d({ season: "summer", timeMode: "day" });
const NIGHT = look2d({ season: "summer", timeMode: "night" });

/** A sprite that names itself, 24 px at 24 px/m: one metre across. */
const tiny = (name) => ({ name, frames: [{ width: 24, height: 24, name }], ox: 12, oy: 12, ppm: 24, bytes: 1 });

/** A store that has baked the sprites in `have` (job ids), and records what was wanted. */
function fakeStore(have = null) {
  const jobs = new Map(spriteJobs({ view: "top" }).map((job) => [job.key, job]));
  const baked = new Map();
  const store = {
    wanted: [],
    baked,
    want: (job, priority) => store.wanted.push({ job, priority }),
    get: (key) => baked.get(key) ?? null,
    rider: () => (store.noRiders ? null : tiny("rider")),
    bake: (id) => {
      for (const job of jobs.values()) if (job.id === id) baked.set(job.key, tiny(id));
    },
  };
  for (const id of have ?? [...jobs.values()].map((job) => job.id)) store.bake(id);
  return store;
}

/** A tile is two canvases: the ground, and the scenery over it. */
const tilesOf = (made) => made.length / 2;

function make({ store = fakeStore(), indexOf = index, sampler = flat, tileBudget = Infinity } = {}) {
  const made = [];
  const createCanvas = (w, h) => {
    const canvas = fakeCanvas(w, h);
    made.push(canvas);
    return canvas.canvas;
  };
  const view = createMapView({ scene, route, index: indexOf, sampler, store, createCanvas, tileBudget });
  return { view, made, store };
}

const start = route.positionAt(0);
/** An index with one arch, in the middle of the tile under the start. */
const lonelyArch = () => {
  const arch = { layer: "arch", id: "arch", x: (Math.floor(start.x / MAP_TILE_M) + 0.5) * MAP_TILE_M, y: 0, z: (Math.floor(-start.y / MAP_TILE_M) + 0.5) * MAP_TILE_M, yaw: 0, w: 8 };
  return { query: (x0, z0, x1, z1) => (arch.x >= x0 && arch.x <= x1 && arch.z >= z0 && arch.z <= z1 ? [arch] : []) };
};
const me = { x: start.x, z: -start.y, heading: 0, distance: 0, lane: 1, id: "me" };
const rider = (id, dx, dz, extra = {}) => ({ id, x: me.x + dx, z: me.z + dz, heading: 0, look: { primary: "#e8473f" }, name: id, ...extra });
const frame = (view, extra = {}) => {
  const screen = fakeCanvas(800, 600);
  view.draw(screen.canvas.getContext("2d"), { width: 800, height: 600, me, riders: [], look: DAY, t: 0, ...extra });
  return screen;
};

test("the first draw makes the tiles that cover the rotated view and no others", () => {
  for (const heading of [0, 0.9]) {
    const { view, made } = make();
    frame(view, { me: { ...me, heading } });
    const scale = 600 / MAP_SPAN_M;
    // Every tile centre inside the screen must be made; none whose whole square is beyond the screen's far reach.
    const [w, h] = [800 / scale, MAP_SPAN_M];
    const corner = Math.hypot(w / 2, h);
    const first = Math.floor((me.x - corner) / MAP_TILE_M);
    const last = Math.floor((me.x + corner) / MAP_TILE_M);
    const possible = (last - first + 1) ** 2;
    assert.ok(tilesOf(made) >= 4, `heading ${heading}: ${tilesOf(made)} tiles`);
    assert.ok(tilesOf(made) < possible, `heading ${heading}: ${tilesOf(made)} of at most ${possible}`);
  }
});

test("a view that points along the axes makes exactly the tiles it touches", () => {
  const { view, made } = make();
  frame(view);
  const [halfW, up, down] = [800 / (600 / MAP_SPAN_M) / 2, 0.58 * MAP_SPAN_M, 0.42 * MAP_SPAN_M];
  const span = (lo, hi) => Math.floor(hi / MAP_TILE_M) - Math.floor(lo / MAP_TILE_M) + 1;
  const wanted = span(me.x - halfW, me.x + halfW) * span(me.z - up, me.z + down);
  // a tile whose edge lies exactly on the view's edge would not count, but the fixture does not hit that
  assert.equal(tilesOf(made), wanted);
});

test("a second draw at the same place makes no tiles", () => {
  const { view, made } = make();
  frame(view);
  const count = made.length;
  frame(view);
  assert.equal(made.length, count);
});

/** A sampler that counts the colours asked of it. */
const counting = () => {
  const sampler = { ...flat, colors: 0, color: (...args) => ((sampler.colors += 1), flat.color(...args)) };
  return sampler;
};
const archesDrawn = (made) => made.flatMap((canvas) => canvas.images).filter((entry) => entry.image.name === "route-arch").length;

test("a tile that missed a sprite gets it drawn over its kept ground once the store has it", () => {
  const store = fakeStore([]);
  const sampler = counting();
  const { view, made } = make({ store, indexOf: lonelyArch(), sampler });
  frame(view);
  const [count, colors] = [made.length, sampler.colors];
  const missed = store.wanted.some(({ job }) => job.id === "route-arch");
  assert.ok(missed, "the arch was asked for");
  assert.equal(archesDrawn(made), 0);
  store.bake("route-arch");
  frame(view);
  assert.equal(archesDrawn(made), 1, "only the tile with the arch is redrawn");
  assert.equal(made.length, count, "into the tile it has");
  assert.equal(sampler.colors, colors, "the ground is not painted again");
  frame(view);
  assert.equal(archesDrawn(made), 1, "and once");
});

test("the ground is painted once while sprites arrive one by one", () => {
  const store = fakeStore([]);
  const sampler = counting();
  const { view } = make({ store, sampler });
  frame(view);
  const colors = sampler.colors;
  assert.ok(colors > 0);
  const ids = [...new Set(spriteJobs({ view: "top" }).map((job) => job.id))];
  for (const id of ids) {
    store.bake(id);
    frame(view);
  }
  assert.equal(sampler.colors, colors);
});

test("a sprite evicted from the store does not make its tile ask for it again", () => {
  const store = fakeStore();
  const { view, made } = make({ store, indexOf: lonelyArch() });
  frame(view);
  const [count, asked] = [made.length, store.wanted.length];
  store.baked.clear();
  for (let k = 0; k < 3; k += 1) frame(view);
  assert.equal(made.length, count);
  assert.equal(store.wanted.length, asked, "no sprite is asked for again");
});

test("the sun, quantised, lights every tile alike and remakes them only when it has really moved", () => {
  const sampler = counting();
  const { view } = make({ sampler });
  const sunAt = (shift) => ({ ...DAY, sun: DAY.sun.map((v, i) => (i === 0 ? v + shift : v)) });
  frame(view, { look: sunAt(0) });
  const colors = sampler.colors;
  frame(view, { look: sunAt(0.004) });
  assert.equal(sampler.colors, colors, "a sun that has barely moved changes nothing");
  frame(view, { look: sunAt(0.3) });
  assert.equal(sampler.colors, colors * 2, "a moved sun remakes every tile at once");
});

test("the sprites are asked for by their distance from the rider", () => {
  const store = fakeStore([]);
  const { view } = make({ store });
  frame(view);
  assert.ok(store.wanted.length > 0);
  assert.ok(store.wanted.every(({ priority }) => Number.isFinite(priority) && priority >= 0));
});

test("a change of season or time of day remakes the tiles", () => {
  const { view, made } = make();
  frame(view);
  const count = made.length;
  frame(view, { look: look2d({ season: "winter", timeMode: "day" }) });
  assert.equal(made.length, count * 2);
});

test("a sprite swapped for its night variant remakes the tile that used it", () => {
  const store = fakeStore();
  const { view, made } = make({ store, indexOf: lonelyArch() });
  frame(view);
  const count = made.length;
  for (const [key] of store.baked) if (key.includes(":route-arch:")) store.baked.set(key, tiny("route-arch-night"));
  frame(view);
  assert.equal(made.length, count);
  assert.equal(made.flatMap((canvas) => canvas.images).filter((entry) => entry.image.name === "route-arch-night").length, 1);
});

test("riders are drawn with their sprites at 2.4 times, labels upright", () => {
  const { view } = make();
  const screen = frame(view, { riders: [rider("a", 0, 0, { mine: true, name: "Me" }), rider("b", 3, -6, { name: "Bea" })] });
  const sprites = screen.images.filter((entry) => entry.image.name === "rider");
  assert.equal(sprites.length, 2);
  assert.ok(Math.abs(sprites[0].args[2] - 2.4) < 1e-9, "2.4 m across at a 1 m sprite");
  assert.equal(screen.calls.fillText, 1, "only the other rider has a label");
});

test("labels are drawn outside the rotated world transform", () => {
  const ops = [];
  const stack = [];
  const ctx = new Proxy({}, {
    get: (_, name) => {
      if (name === "measureText") return () => ({ width: 20 });
      if (name === "createRadialGradient") return () => ({ addColorStop() {} });
      return () => {
        if (name === "save") stack.push(false);
        else if (name === "restore") stack.pop();
        else if (name === "rotate") stack[stack.length - 1] = true;
        if (name === "fillText") ops.push({ rotated: stack.some(Boolean) });
      };
    },
    set: () => true,
  });
  const { view } = make();
  view.draw(ctx, { width: 800, height: 600, me: { ...me, heading: 0.7 }, riders: [rider("b", 3, -6, { name: "Bea" })], look: DAY, t: 0 });
  assert.equal(ops.length, 1);
  assert.equal(ops[0].rotated, false);
});

test("a rider whose sprite is not baked yet is still drawn", () => {
  const store = fakeStore();
  store.noRiders = true;
  const { view } = make({ store });
  const screen = frame(view, { riders: [rider("b", 3, -6)] });
  assert.ok(screen.calls.arc >= 1);
});

test("a rider whose sprite is not baked yet is a dot in their own colour", () => {
  const store = fakeStore();
  store.noRiders = true;
  const { view } = make({ store });
  const screen = frame(view, { riders: [rider("b", 3, -6, { color: "#2f7de1" })] });
  assert.ok(screen.fills.includes("#2f7de1"));
});

test("a ghost is drawn see-through", () => {
  const { view } = make();
  const screen = frame(view, { riders: [rider("g", 0, -5, { ghost: true })] });
  assert.ok(screen.alphas.includes(0.35));
});

test("arches are drawn with their sprite and the flamme rouge with a marker", () => {
  const { view, made } = make();
  frame(view);
  assert.ok(made.flatMap((canvas) => canvas.images).some((entry) => entry.image.name === "route-arch"));
  const flamme = scene.furniture.flammeRouge.position;
  const there = make();
  const screen = fakeCanvas(800, 600);
  there.view.draw(screen.canvas.getContext("2d"), { width: 800, height: 600, me: { ...me, x: flamme[0], z: flamme[2] }, riders: [], look: DAY, t: 0 });
  assert.ok(there.made.some((canvas) => canvas.fills.includes("#d8262b")));
});

test("riders sharing a vehicle are drawn as the vehicle", () => {
  const { view } = make();
  const seated = (id, seat, kind, seats) => rider(id, 0, -8, { vehicle: { id: 7, kind, seats, seat, captain: seat === 0 } });
  const screen = frame(view, { riders: [seated("a", 0, "tandem", 2), seated("b", 1, "tandem", 2), seated("c", 0, "beer_bike", 3)].map((r, i) => ({ ...r, vehicle: { ...r.vehicle, id: i < 2 ? 7 : 8 } })) });
  const names = screen.images.map((entry) => entry.image.name);
  assert.equal(names.filter((name) => name === "tandem").length, 1);
  assert.equal(names.filter((name) => name === "beer-bike").length, 1);
  assert.equal(names.filter((name) => name === "rider").length, 0);
});

test("lemons and the draft band are drawn as the old map drew them", () => {
  const { view } = make();
  const screen = frame(view, { lemons: [{ distance: 10, lane: 1, collected: false }, { distance: 12, lane: 1, collected: true }], draft: { gap: 8 }, riders: [] });
  assert.equal(screen.fills.filter((fill) => fill === "#ffcc14").length, 1);
  assert.ok(screen.alphas.includes(0.18));
});

test("at night the lamps, windows and bike lights glow", () => {
  const glowing = (look, extra = {}) => {
    let gradients = 0;
    const base = fakeCanvas(800, 600);
    const real = base.canvas.getContext("2d");
    const ctx = new Proxy(real, { get: (target, name) => (name === "createRadialGradient" ? (...args) => ((gradients += 1), target[name](...args)) : target[name]) });
    const lamps = { query: () => [{ layer: "lamp", x: me.x + 4, y: 0, z: me.z - 4 }, { layer: "house", id: "cottage", x: me.x - 9, y: 0, z: me.z - 9, yaw: 0, w: 8, d: 6, facing: [0, 1], seed: 1 }] };
    const { view } = make({ indexOf: lamps });
    view.draw(ctx, { width: 800, height: 600, me, riders: [rider("a", 0, 0)], look, t: 0, ...extra });
    return gradients;
  };
  assert.equal(glowing(DAY), 0);
  assert.equal(glowing(NIGHT), 4, "lamp, window, headlight and tail light");
});

test("at night each rider's headlight is a beam pointing the way that rider faces", () => {
  const beamAngles = (headings) => {
    const { view } = make({ indexOf: { query: () => [] } });
    const riders = headings.map((heading, k) => rider(`r${k}`, 3 * k, 0, { heading }));
    // The beam is the only wedge: an arc of radius 18 m, from angle - spread to angle + spread.
    const { arcs } = frame(view, { look: NIGHT, riders, me: { ...me, heading: 0.9 } });
    return arcs.filter((arc) => arc[2] === 18).map(([, , , from, to]) => ({ angle: (from + to) / 2, spread: (to - from) / 2 }));
  };
  const beams = beamAngles([0, Math.PI / 2, Math.PI]);
  // Heading 0 faces -z (up the map), a quarter turn faces +x, a half turn faces +z; the map's own rotation is not in the angle.
  assert.deepEqual(beams.map((b) => +b.angle.toFixed(3) + 0), [-1.571, 0, 1.571]);
  assert.ok(beams.every((b) => Math.abs(b.spread - 0.35) < 1e-9));
  assert.equal(frame(make({ indexOf: { query: () => [] } }).view, { look: DAY, riders: [rider("a", 0, 0)] }).arcs.filter((arc) => arc[2] === 18).length, 0);
});

test("it draws on the real ground sampler without a rider sprite or a store hit", () => {
  const { view } = make({ store: fakeStore([]), sampler: groundSampler(scene.ground) });
  const screen = frame(view, { riders: [rider("a", 0, 0)] });
  assert.ok(screen.images.length >= 4);
  assert.ok(Number.isFinite(screen.calls.fillRect));
});

test("a town street's gutter is painted with the road, not left to the ground like a verge", () => {
  const cornersPainted = (kind) => {
    const strips = { ...scene.roads.strips, kinds: scene.roads.strips.kinds.map(() => kind) };
    const made = [];
    const createCanvas = (w, h) => (made.push(fakeCanvas(w, h)), made.at(-1).canvas);
    frame(createMapView({ scene: { ...scene, roads: { ...scene.roads, strips } }, route, index: { query: () => [] }, sampler: flat, store: fakeStore(), createCanvas, tileBudget: Infinity }));
    return made.reduce((sum, canvas) => sum + canvas.calls.lineTo, 0);
  };
  assert.ok(cornersPainted(ROAD_KIND.gutter) > cornersPainted(ROAD_KIND.verge));
});

/** The turns (canvas radians) each tile canvas was rotated by, in order. */
function turnsOf(item) {
  const turns = [];
  const createCanvas = (w, h) => {
    const { canvas } = fakeCanvas(w, h);
    const ctx = canvas.getContext("2d");
    const spy = new Proxy(ctx, { get: (target, name) => (name === "rotate" ? (angle) => turns.push(angle) : target[name]), set: (target, name, value) => Reflect.set(target, name, value) });
    return { ...canvas, getContext: () => spy };
  };
  const placed = { x: (Math.floor(start.x / MAP_TILE_M) + 0.5) * MAP_TILE_M, y: 0, z: (Math.floor(-start.y / MAP_TILE_M) + 0.5) * MAP_TILE_M, ...item };
  const indexOf = { query: (x0, z0, x1, z1) => (placed.x >= x0 && placed.x <= x1 && placed.z >= z0 && placed.z <= z1 ? [placed] : []) };
  const view = createMapView({ scene, route, index: indexOf, sampler: flat, store: fakeStore(), createCanvas, tileBudget: Infinity });
  frame(view);
  return turns;
}

test("farms, cafes and landmarks are turned as the world places them", () => {
  const near = (turns, angle) => turns.some((turn) => Math.abs(turn - angle) < 1e-9);
  assert.ok(near(turnsOf({ layer: "farm", id: "cottage", yaw: 0.4 }), 0.4 - Math.PI / 2), "farm: the world turns it by pi/2 - yaw");
  assert.ok(near(turnsOf({ layer: "cafe", id: "x", yaw: 0.4 }), -0.4 - Math.PI), "cafe: yaw + pi");
  assert.ok(near(turnsOf({ layer: "landmark", id: "turbine", yaw: 0.4 }), -0.4 - Math.PI / 2), "turbine: yaw + pi/2");
  assert.ok(near(turnsOf({ layer: "landmark", id: "windmill", yaw: 0.4 }), -0.4), "landmark: yaw");
});

test("lemons and the draft band lie under the riders", () => {
  const order = [];
  const base = fakeCanvas(800, 600).canvas.getContext("2d");
  const ctx = new Proxy(base, {
    get: (target, name) => (name === "drawImage" ? (image, ...args) => (order.push(`image:${image.name}`), target.drawImage(image, ...args)) : target[name]),
    set: (target, name, value) => (name === "fillStyle" && order.push(`fill:${value}`), Reflect.set(target, name, value)),
  });
  const { view } = make();
  view.draw(ctx, { width: 800, height: 600, me, riders: [rider("a", 0, 0)], look: DAY, t: 0, lemons: [{ distance: 10, lane: 1, collected: false }] });
  const lemon = order.lastIndexOf("fill:#ffcc14");
  const riderAt = order.indexOf("image:rider");
  assert.ok(lemon >= 0 && riderAt >= 0);
  assert.ok(lemon < riderAt, "the lemon is drawn before the rider");
});

test("resize keeps the tiles, which do not depend on the canvas size", () => {
  const { view, made } = make();
  frame(view);
  const count = made.length;
  view.resize();
  frame(view);
  assert.equal(made.length, count);
});

test("a frame paints the ground of at most its budget of tiles, nearest first, and the next frames finish the rest", () => {
  const all = make();
  frame(all.view);
  const total = tilesOf(all.made);
  assert.ok(total > 3);
  const { view, made } = make({ tileBudget: 2 });
  frame(view);
  assert.equal(tilesOf(made), 2, "two tiles in the first frame");
  frame(view);
  assert.equal(tilesOf(made), 4);
  for (let i = 0; i < total; i += 1) frame(view);
  assert.equal(tilesOf(made), total, "all of them in the end, none twice");
});

test("a tile whose look changed keeps its old canvas until its new ground is painted", () => {
  const { view, made } = make({ tileBudget: 2 });
  for (let i = 0; i < 20; i += 1) frame(view);
  const count = made.length;
  const screen = frame(view, { look: NIGHT });
  assert.equal(made.length, count + 4, "only two tiles remade");
  const total = tilesOf(made.slice(0, count));
  assert.equal(screen.images.filter((entry) => made.some((m) => m.canvas === entry.image)).length, total, "every tile is still drawn, the old ones as they were");
});

/** An index with an arch in the middle of every tile around the start. */
const archEverywhere = () => {
  const arches = [];
  const [ti, tj] = [Math.floor(me.x / MAP_TILE_M), Math.floor(me.z / MAP_TILE_M)];
  for (let i = -3; i <= 3; i += 1) {
    for (let j = -3; j <= 3; j += 1) arches.push({ layer: "arch", id: "arch", x: (ti + i + 0.5) * MAP_TILE_M, y: 0, z: (tj + j + 0.5) * MAP_TILE_M, yaw: 0, w: 8 });
  }
  return { query: (x0, z0, x1, z1) => arches.filter((a) => a.x >= x0 && a.x <= x1 && a.z >= z0 && a.z <= z1) };
};

test("tiles redrawn for a new sprite share the frame budget with new ground, the rest keep their old canvas", () => {
  const store = fakeStore([]);
  const { view, made } = make({ store, indexOf: archEverywhere(), tileBudget: 3 });
  for (let k = 0; k < 20; k += 1) frame(view);
  const tiles = tilesOf(made);
  assert.ok(tiles > 3, `${tiles} tiles`);
  store.bake("route-arch");
  let drawn = 0;
  for (let k = 0; drawn < tiles; k += 1) {
    const screen = frame(view);
    const now = archesDrawn(made);
    assert.ok(now - drawn <= 3, `frame ${k} redrew ${now - drawn} tiles`);
    assert.equal(screen.images.length >= tiles, true, "every tile still shows, old or new");
    drawn = now;
    assert.ok(k < 20, "they all get there");
  }
});

test("riders far outside the rotated view ask for no sprite and get no label; one just outside is still fetched", () => {
  const store = fakeStore();
  const asked = [];
  store.rider = (look, view, priority) => (asked.push(priority), tiny("rider"));
  const { view } = make({ store });
  const half = (MAP_SPAN_M * 800) / 600 / 2;
  const screen = frame(view, { riders: [rider("me", 0, 0, { mine: true }), rider("near", half + 5, 0, { name: "Near" }), rider("far", 2000, 0, { name: "Far" })] });
  assert.equal(asked.length, 2, "me and the rider just past the edge");
  assert.ok(asked.every((priority) => priority < 100));
  assert.equal(screen.calls.fillText, 0, "the near one is off screen too: no label drawn");
});

/**
 * A context that follows the transform and records, for each rider sprite drawn, where the sprite's +x (the
 * cyclist's forward: the 3D cyclist faces +x and the top view keeps world x to the right) points on the screen.
 */
function headingCtx() {
  const fronts = [];
  let m = [1, 0, 0, 1, 0, 0];
  const stack = [];
  const times = ([a, b, c, d, e, f], [a2, b2, c2, d2, e2, f2]) => [a * a2 + c * b2, b * a2 + d * b2, a * c2 + c * d2, b * c2 + d * d2, a * e2 + c * f2 + e, b * e2 + d * f2 + f];
  const ctx = new Proxy({}, {
    get: (_, name) => {
      if (name === "measureText") return () => ({ width: 20 });
      if (name === "createRadialGradient" || name === "createLinearGradient") return () => ({ addColorStop() {} });
      if (name === "save") return () => stack.push(m);
      if (name === "restore") return () => (m = stack.pop() ?? m);
      if (name === "translate") return (x, y) => (m = times(m, [1, 0, 0, 1, x, y]));
      if (name === "rotate") return (r) => (m = times(m, [Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]));
      if (name === "scale") return (x, y) => (m = times(m, [x, 0, 0, y, 0, 0]));
      if (name === "setTransform") return (a, b, c, d, e, f) => (m = [a, b, c, d, e, f]);
      if (name === "drawImage") return (image) => {
        if (image?.name !== "rider") return;
        const length = Math.hypot(m[0], m[1]);
        fronts.push([m[0] / length, m[1] / length]);
      };
      return () => {};
    },
    set: () => true,
  });
  return { ctx, fronts };
}

test("a rider on the map faces the way they ride: up the screen along my heading, right when heading east of it", () => {
  for (const heading of [0, 1.1]) {
    const { view } = make();
    const { ctx, fronts } = headingCtx();
    const mine = { ...me, heading };
    view.draw(ctx, { width: 800, height: 600, me: mine, riders: [{ ...rider("a", 0, 0, { mine: true }), heading }, { ...rider("b", 3, -6), heading: heading + Math.PI / 2 }], look: DAY, t: 0 });
    assert.equal(fronts.length, 2);
    const [ahead, east] = fronts;
    assert.ok(Math.abs(ahead[0]) < 1e-9 && Math.abs(ahead[1] + 1) < 1e-9, `heading ${heading}: my rider faces up, not ${ahead}`);
    assert.ok(Math.abs(east[0] - 1) < 1e-9 && Math.abs(east[1]) < 1e-9, `heading ${heading}: a rider a quarter right of me faces right, not ${east}`);
  }
});

/** A view over ready-made pictures instead of painted tiles, as on the Bay Islands. */
function overPictures({ store = fakeStore() } = {}) {
  const asked = [];
  const tiles = { sizeM: 128, beginFrame() {}, tile: (tx, tz) => (asked.push([tx, tz]), { picture: `${tx},${tz}` }), finishFrame() {}, waiting: () => 3, bytes: () => 7, clear() {} };
  return { asked, view: createMapView({ route, index: { query: () => [] }, store, tiles }) };
}

test("a view over pictures needs no scene and draws each square at its size", () => {
  const { view, asked } = overPictures();
  const screen = frame(view);
  const pictures = screen.images.filter(({ image }) => image.picture);
  assert.equal(pictures.length, asked.length);
  const [tx, tz] = asked[0];
  const { args } = pictures.find(({ image }) => image.picture === `${tx},${tz}`);
  assert.deepEqual(args.map((v) => Math.round(v)), [tx * 128, tz * 128, 128, 128]);
  assert.ok(tx * 128 <= me.x + 200 && (tx + 1) * 128 >= me.x - 200);
});

test("a view over pictures passes on what they hold and what is still to come", () => {
  const { view } = overPictures();
  assert.equal(view.bytes(), 7);
  assert.equal(view.waiting(), 3);
});

test("people on foot are marks of their own, with their names", () => {
  const { view } = overPictures();
  const before = frame(view);
  const after = frame(view, { walkers: [{ id: 9, x: me.x + 5, z: me.z - 5, name: "Mia" }, { id: 10, x: me.x + 5000, z: me.z, name: "far" }] });
  assert.equal(after.calls.arc - before.calls.arc, 1, "the one in view");
  assert.equal(after.calls.fillText - before.calls.fillText, 1);
});
