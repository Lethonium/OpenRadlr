// Trees, bushes and rocks of a finished area. Every cell of 16 m draws its lots from its own seed and only looks at the cells beside it, so a place
// keeps its plants whatever is changed elsewhere, and what a weaker device leaves out leaves the rest where it is.
import { clamp, lerp, makeNoise, rng, smoothstep } from '../core/noise.js';
import { HOLM_OAK, skeleton } from '../worlds/bay/vegetation-pines.js';
import { areaOf, HALF } from './grid.js';
import { beltAt } from './massif.js';
import { nearRoad, ROAD_HALF } from './roads.js';

export const CELL = 16;
const SPOTS = 3, CLOSED = 22, PITCH = CELL / SPOTS, BUSHES = 8, STONES = 4, FACES = 6, CLAD = 30, BANKS = 14;
const TRUNK = 3, EDGE_OF_ROCK = ROAD_HALF + 0.65, HEAD = 3.2; // metres from the lane's middle; leaves higher than HEAD may hang over it
/** The wind that has shaped the trees of the open slopes, as in the bay. */
const LEAN = -Math.atan2(0.35, 0.8);
/** Height and reach of a rock of size 1 (worlds/bay/terrain-rocks.js). */
const HIGH = { slab: 0.72, block: 0.82, ledge: 0.44, crag: 1 }, WIDE = { slab: 1.35, block: 1.1, ledge: 1.5, crag: 1.45 }, SHAPES = { slab: 4, block: 4, ledge: 3, crag: 4 };
const RUN = makeNoise(815); // where the lane is cut into rock rather than earth
/** Of the trees that could stand somewhere, the share that does with so many plants (veg). */
export const shareAt = (veg) => 0.5 + 0.5 * Math.min(1, veg);
/** A tree's colour from how yellow (g, 0...1) and how bright (k) it is, and back. */
export const tintOf = (g, k) => [lerp(0.7, 1.14, g) * k, lerp(0.82, 1.1, g) * k, lerp(0.84, 0.8, g) * k];
export const tint = ([red, , blue]) => { const g = clamp(((0.84 * red) / blue - 0.7) / (0.44 + (0.04 * red) / blue)); return { g, k: blue / lerp(0.84, 0.8, g) }; };
const seedOf = (i, j, layer) => (Math.imul(i, 73856093) ^ Math.imul(j, 19349663) ^ Math.imul(layer, 83492791)) >>> 0;

const lowest = new Map(); // of every kind of tree the height of its lowest leaf
const leafAt = (v) => { if (!lowest.has(v)) lowest.set(v, Math.min(...skeleton(v).puffs.map((p) => p.c.y - p.r.y))); return lowest.get(v); };
const reaches = new Map(); // and how far it reaches from its trunk: many crowns hang to one side
const reachOf = (v) => { if (!reaches.has(v)) reaches.set(v, Math.max(...skeleton(v).puffs.map(({ c, r }) => Math.hypot(c.x, c.z) + Math.max(r.x, r.z)))); return reaches.get(v); };

/** Whether a tree would stand in a road's way: with its trunk, close by with low leaves, or with a part of its crown that hangs low over the lane. */
function inTheWay(x, z, y, v, s, w, yaw) {
  const road = nearRoad(x, z, Math.max(TRUNK, reachOf(v) * s + ROAD_HALF)); if (!road) return false;
  if (road.d < TRUNK || (road.d < w + 1 && leafAt(v) * s + Math.min(0, y - road.y) < HEAD)) return true;
  // each part asks for itself: in a bend the road it hangs over may be another than the one at the trunk
  const sin = Math.sin(yaw), cos = Math.cos(yaw); return skeleton(v).puffs.some(({ c, r }) => { const lane = nearRoad(x + (c.x * cos + c.z * sin) * s, z + (c.z * cos - c.x * sin) * s, Math.max(r.x, r.z) * s + ROAD_HALF); return !!lane && y + (c.y - r.y) * s < lane.y + HEAD; });
}

/**
 * @param {import('./areaLayout.js').AreaLayout} layout
 * @param {import('../core/heightfield.js').Heightfield} field the area's heights
 * @param {{veg?: number, detail?: number}} options the level's (core/quality.js)
 * @returns {{cell: (i: number, j: number) => {trees: object[], shrubs: object[], rocks: object[]}}} what grows in cell (i, j), counted from the island's middle
 */
export function sower(layout, field, { veg = 1, detail = 1 } = {}) {
  const area = areaOf(layout.id), share = shareAt(veg), bushy = Math.min(1.2, Math.max(0.3, veg)), stones = clamp(detail, 0.5, 1);
  const ours = (i, j) => { const x = (i + 0.5) * CELL - area.x, z = (j + 0.5) * CELL - area.z; return Math.abs(x) < HALF && Math.abs(z) < HALF; };
  const kept = (make) => { const all = new Map(); return (i, j) => { if (!ours(i, j)) return []; const k = i * 4096 + j; let list = all.get(k); if (!list) all.set(k, (list = make(i, j))); return list; }; };
  const around = (of, i, j, hit) => { for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const one of of(i + a, j + b)) if (hit(one)) return true; return false; };
  const grade = (x, z, e) => { const a = field.heightAt(x + e, z) - field.heightAt(x - e, z), b = field.heightAt(x, z + e) - field.heightAt(x, z - e); return { a, b, g: Math.hypot(a, b) / (2 * e) }; };
  // Plants are spent where riders see them: all of them beside the road, fewer further away.
  const worth = (i, j, far, from, to) => Math.max(layout.rich?.((i + 0.5) * CELL, (j + 0.5) * CELL) ?? 0, lerp(1, far, smoothstep(from, to, nearRoad((i + 0.5) * CELL, (j + 0.5) * CELL, to)?.d ?? to)));
  const byHand = (list) => { const cells = new Map(); for (const one of list) { const k = Math.floor(one.x / CELL) * 4096 + Math.floor(one.z / CELL); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(one); } return (i, j) => cells.get(i * 4096 + j) ?? []; };
  // a rock of the bank lies along the lane, so only its own outline counts
  const offLane = ({ kind, x, z, s, yaw }) => { const n = Math.sin(yaw), c = Math.cos(yaw); for (let k = 0; k < 12; k++) { const a = (k * Math.PI) / 6, u = Math.cos(a) * WIDE[kind] * 1.2 * s, v = Math.sin(a) * 1.2 * s; if (nearRoad(x + u * c + v * n, z - u * n + v * c, EDGE_OF_ROCK)) return false; } return true; };
  const handRocks = byHand(layout.rocks), handTrees = byHand(layout.trees);

  // ---- rocks ----
  const rockDraft = kept((i, j) => {
    const drawn = rng(seedOf(i, j, 1)), out = [], near = worth(i, j, 0.16, 35, 130);
    let r = drawn; const put = (kind, x, z, s, { sink, yaw = r() * 6.2832, high = r.range(0.85, 1.15), rank = r(), bank = false, clad = false, y: own }) => {
      const t = kind === 'slab' ? 0.1 : 0.22, y = own ?? field.heightAt(x, z) + s * HIGH[kind] * (1 - sink);
      out.push({ kind, x, z, s, y, yaw, tx: r.range(-t, t), tz: r.range(-t, t), sx: r.range(0.85, 1.2), sy: high, sz: r.range(0.85, 1.2), shape: Math.floor(r() * SHAPES[kind]), rank, bank, clad });
    };
    for (const own of handRocks(i, j)) put(own.kind, own.x, own.z, own.s, { sink: own.sink ?? 0.3, yaw: own.yaw, high: own.high, y: own.y, rank: -1 });
    for (let k = 0; k < STONES; k++) {
      const x = (i + r()) * CELL, z = (j + r()) * CELL, lot = r(), kindOf = r(), size = r(), sink = r(), turn = r(), h = field.heightAt(x, z); if (h < 2 || lot > near * stones) continue;
      const { a, b, g } = grade(x, z, 2.2), bare = layout.stony(x, z, h);
      if (g > lerp(0.8, 1.2, kindOf)) { // a crag in the steep face, with its back in the slope
        const s = lerp(1.6, 5, size) * lerp(1.35, 1, near), l = Math.hypot(a, b); if (k < 2) put('crag', x + (a / l) * 0.12 * s, z + (b / l) * 0.12 * s, s, { yaw: Math.atan2(-a, -b) + lerp(-0.35, 0.35, turn), sink: lerp(0.6, 0.95, sink), high: r.range(0.75, 1.3) }); continue;
      }
      let above = 0; for (const [u, v] of [[5, 0], [-5, 0], [0, 5], [0, -5]]) above = Math.max(above, field.heightAt(x + u, z + v) - h);
      if (above > 3.6 && g < 0.95) { put(kindOf < 0.7 || beltAt(h) > 200 ? 'block' : 'slab', x, z, Math.min(1.5, 0.24 / (size + 0.05) ** 0.6), { sink: lerp(0.3, 0.6, sink) }); continue; } // what has fallen off it
      if (kindOf > bare * 0.5) continue; const flat = turn < 0.45; put(flat ? 'ledge' : 'block', x, z, Math.min(beltAt(h) > 240 ? 2.4 : 1.6, 0.36 / (size + 0.03) ** 0.5) * (flat ? 1.35 : 1), { sink: lerp(0.55, 0.85, sink) });
    }
    // the faces that the land has (sketch.js), dressed with crags; they are what one sees of the mountain from far off
    r = rng(seedOf(i, j, 6)); const seen = worth(i, j, 0.55, 60, 400);
    for (let k = 0; k < FACES; k++) {
      const x = (i + r()) * CELL, z = (j + r()) * CELL, lot = r(), size = r(), turn = r(), sink = r(), h = field.heightAt(x, z); if (h < 40 || lot > seen * stones) continue; const { a, b, g } = grade(x, z, 2.2); if (g < 0.95) continue;
      const s = lerp(1.7, 4.3, size), l = Math.hypot(a, b); put('crag', x + (a / l) * 0.42 * s, z + (b / l) * 0.42 * s, s, { yaw: Math.atan2(-a, -b) + lerp(-0.2, 0.2, turn), sink: lerp(0.8, 1.15, sink), high: r.range(0.9, 1.5) });
    }
    // a gorge's walls, covered with them from the floor up, the large ones first
    r = rng(seedOf(i, j, 8)); if (layout.clad) for (let k = 0; k < CLAD; k++) {
      const x = (i + r()) * CELL, z = (j + r()) * CELL, lot = r(), size = r(), turn = r(), sink = r(), h = field.heightAt(x, z); if (lot > layout.clad(x, z, h) * stones) continue; const { a, b, g } = grade(x, z, 1.6); if (g < 0.95) continue;
      const s = lerp(1.3, 3.9, size), l = Math.hypot(a, b); if (s < 2.2 && layout.clad(x, z, h) < 0.85) continue; put('crag', x + (a / l) * 0.38 * s, z + (b / l) * 0.38 * s, s, { yaw: Math.atan2(-a, -b) + lerp(-0.25, 0.25, turn), sink: lerp(0.85, 1.2, sink), high: r.range(0.95, 1.6), rank: 0.95 - 0.9 * size, bank: true, clad: true });
    }
    // and rock in the bank where the lane is cut into the slope
    r = rng(seedOf(i, j, 7)); if (nearRoad((i + 0.5) * CELL, (j + 0.5) * CELL, 22)) for (let k = 0; k < BANKS; k++) {
      const x = (i + r()) * CELL, z = (j + r()) * CELL, lot = r(), size = r(), turn = r(), sink = r(), road = nearRoad(x, z, 15), h = field.heightAt(x, z); if (!road || road.d < 3.2 || h - road.y < 0.6) continue;
      const { a, b, g } = grade(x, z, 1.2); if (g < 0.5 || lot > Math.max(0.8, stones) * lerp(0.6 * smoothstep(60, 140, h), 1, smoothstep(-0.1, 0.25, RUN.n2(road.s * 0.021, 3.3) + 0.25 * smoothstep(90, 200, h)))) continue; const l = Math.hypot(a, b), s = lerp(0.5, 1.6, size * size) * lerp(0.75, 1.5, smoothstep(3, 13, road.d));
      put(size < 0.25 ? 'block' : 'crag', x, z, s, { yaw: Math.atan2(-a, -b) + lerp(-0.3, 0.3, turn), sink: lerp(0.45, 0.75, sink), high: r.range(0.7, 1.15), bank: true });
    }
    return out.filter((o) => { const reach = o.s * WIDE[o.kind] * 1.2; return o.rank < 0 || (layout.sandy(o.x, o.z, field.heightAt(o.x, o.z)) < 0.3 && layout.isClear(o.x, o.z, 0) && (o.bank ? offLane(o) : !nearRoad(o.x, o.z, EDGE_OF_ROCK + reach)) && layout.free.every((f) => Math.hypot(o.x - f.x, o.z - f.z) > f.r + reach) && !(o.s > 0.8 && layout.inView(o.x, o.z, reach * 0.5))); });
  });
  const rocks = kept((i, j) => rockDraft(i, j).filter((o) => !around(rockDraft, i, j, (p) => p !== o && p.rank < o.rank && Math.hypot(p.x - o.x, p.z - o.z, p.clad && o.clad ? p.y - o.y : 0) < (p.s + o.s) * (p.kind === 'crag' && o.kind === 'crag' ? 0.5 : 0.7))));
  const stone = (i, j, x, z, margin) => around(rocks, i, j, (o) => Math.hypot(o.x - x, o.z - z) < o.s * 0.85 + margin);

  // ---- trees ----
  const colour = (r, x, z) => { const g = clamp(0.5 + 0.4 * Math.sin(x * 0.031 + z * 0.017) + r.range(-0.5, 0.5)), k = r.range(0.84, 1.12); return tintOf(g, k); };
  const tree = (r, { v, x, z, s, yaw, rank, lot = 0 }) => ({ kind: 'pine', v, x, z, y: field.heightAt(x, z) - 0.05, s, yaw, col: colour(r, x, z), w: skeleton(v).wide * s, rank, lot }); // lot: the share (shareAt) from which on it stands there
  const treeDraft = kept((i, j) => {
    const r = rng(seedOf(i, j, 2)), out = handTrees(i, j).map((own) => tree(rng(seedOf(Math.round(own.x * 10), Math.round(own.z * 10), 5)), { ...own, rank: -1 })), near = worth(i, j, 0.27, ...(layout.seen?.((i + 0.5) * CELL, (j + 0.5) * CELL) ?? [30, 170])), far = lerp(1.3, 1, near); // the few of the distance are the tall ones
    // where the layout wants the wood closed beside its ways, a second round of trees with high crowns fills the gaps
    const beside = layout.closed && nearRoad((i + 0.5) * CELL, (j + 0.5) * CELL, CLOSED);
    for (let k = 0; k < SPOTS * SPOTS * (beside ? 2 : 1); k++) {
      const more = k >= SPOTS * SPOTS, x = i * CELL + ((k % SPOTS) + r.range(0.1, 0.9)) * PITCH, z = j * CELL + (Math.floor((k % (SPOTS * SPOTS)) / SPOTS) + r.range(0.1, 0.9)) * PITCH, rank = r(), kindOf = more ? r.range(0.42, 0.76) : r(), size = r(), turn = r(), lean = r(), h = field.heightAt(x, z), own = rng(seedOf(i, j, 100 + k));
      const full = layout.wood(x, z, h) * (more ? layout.closed(x, z) : 1) * near * lerp(0.48, 1, smoothstep(190, 260, beltAt(h))); if (h < 2 || rank > full * share || grade(x, z, 1.4).g > 1.5) continue; // the wood thins out by rank, so the last to come are the first to go
      const open = Math.max(smoothstep(205, 262, beltAt(h)), layout.wind?.(x, z, h) ?? 0), oak = kindOf < (layout.oaks?.(x, z, h) ?? lerp(0.42, 0.25, open)), v = oak ? HOLM_OAK : turn < open * 0.8 ? (lean < 0.6 ? 6 : 7) : kindOf < 0.48 ? 0 : kindOf < 0.52 ? 1 : kindOf < 0.62 ? 2 : kindOf < 0.7 ? 3 : kindOf < 0.86 ? 4 : 5;
      const s = lerp(0.78, 1.2, size) * far * lerp(1, 0.68, smoothstep(170, 300, beltAt(h))) * (layout.tall?.(x, z, h) ?? 1), w = skeleton(v).wide * s, yaw = v === 6 || v === 7 ? LEAN + lerp(-0.6, 0.6, lean) : turn * 6.283;
      if (inTheWay(x, z, h, v, s, w, yaw) || !layout.free.every((f) => Math.hypot(x - f.x, z - f.z) > f.r + w * 0.6) || layout.inView(x, z, w)) continue;
      out.push(tree(own, { v, x, z, s, yaw, rank, lot: rank / full }));
    }
    return out;
  });
  const trees = kept((i, j) => treeDraft(i, j).filter((t) => t.rank < 0 || (!stone(i, j, t.x, t.z, 0.3) && !around(treeDraft, i, j, (o) => o !== t && o.rank < t.rank && Math.hypot(o.x - t.x, o.z - t.z) < (o.w + t.w) * 0.5 * (layout.apart?.(t.x, t.z) ?? 1)))));

  // ---- bushes ----
  const shrubs = kept((i, j) => {
    const r = rng(seedOf(i, j, 3)), out = [], near = worth(i, j, 0.14, 45, 130);
    for (let k = 0; k < BUSHES; k++) {
      const x = (i + r()) * CELL, z = (j + r()) * CELL, lot = r(), q = r(), size = r(), group = r(), own = rng(seedOf(i, j, 200 + k)), h = field.heightAt(x, z); if (h < 2 || lot > layout.scrub(x, z, h) * near * bushy * 0.78 || grade(x, z, 0.8).g > 1.5) continue;
      const wood = layout.wood(x, z, h), high = smoothstep(235, 300, beltAt(h)), kind = q < 0.42 * (1 - high) + 0.2 * wood ? 'lentisk' : q < 0.52 * (1 - high) + 0.08 ? 'olive' : q < 0.72 ? 'rosemary' : q < 0.86 ? 'heather' : q < 0.94 ? 'spurge' : q < 0.97 ? 'dead' : 'palm';
      const s = { lentisk: lerp(1.1, 2.4, size), olive: lerp(1, 1.9, size), rosemary: lerp(0.7, 1.3, size), heather: lerp(0.7, 1.35, size), dead: lerp(0.8, 1.5, size), spurge: lerp(0.55, 1.05, size), palm: lerp(0.8, 1.4, size) }[kind] * lerp(1, 0.62, high), sp = kind !== 'palm' && kind !== 'dead' && group < 0.25 + 0.4 * wood ? s * lerp(0.62, 0.95, own()) : 0;
      if (nearRoad(x, z, ROAD_HALF + 0.35 + s * 0.42 + sp) || !layout.isClear(x, z, 0.3 + s * 0.4 + sp) || stone(i, j, x, z, -0.1) || around(trees, i, j, (t) => Math.hypot(t.x - x, t.z - z) < 0.6) || (s * 0.75 > 0.9 && layout.inView(x, z, s * 0.4))) continue;
      const c = own.range(0.84, 1.14), sy = { olive: own.range(1.15, 1.6), dead: own.range(0.9, 1.4), palm: 1, lentisk: own.range(0.75, 1.1) }[kind] ?? own.range(0.85, 1.15) * lerp(1, 0.75, high);
      out.push({ kind, x, z, y: h, s, sy, yaw: own() * 6.283, col: [c * own.range(0.93, 1.08), c, c * own.range(0.85, 1.1)], n: sp ? 4 + Math.floor(own() * 3) : 0, sp, wd: wood });
    }
    return out;
  });
  return { cell: (i, j) => ({ trees: trees(i, j), shrubs: shrubs(i, j), rocks: rocks(i, j) }) };
}

/** Everything that grows in an area, and its rocks. At veg 1 never more than 7,000 trees, 8,000 bushes and 4,000 rocks. */
export function sowArea(layout, field, options) {
  const { x, z } = areaOf(layout.id), { cell } = sower(layout, field, options), n = (2 * HALF) / CELL, out = { trees: [], shrubs: [], rocks: [] };
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const own = cell((x - HALF) / CELL + i, (z - HALF) / CELL + j); for (const kind in out) out[kind].push(...own[kind]); }
  return out;
}
