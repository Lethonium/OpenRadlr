// Woods and houses of the areas that are not held in full: every tree as the same picture that it is from some way off up close, every house as
// a plain block with its roof and windows. When an area's own plants and buildings appear, its things from afar make way.
import * as THREE from '../../lib/three.module.min.js';
import { TREE, unpack } from './packed.js';

const ROOF = [0.36, 0.18, 0.095], WINDOW = [0.07, 0.085, 0.085], WALL = [0.5, 0.45, 0.37], BASE = 3.1, EAVES = 0.4, PITCH = 0.42, FLOOR = 2.75;

/** The houses of an area as one shape. @param {object[]} blocks areaLayout.js; color and ridge ('x', 'z') as in the village's plan */
export function houseForms(blocks) {
  const P = [], N = [], C = [], I = [], a = new THREE.Vector3(), b = new THREE.Vector3();
  for (const { x, y, z, yaw, w, l, h, ridge = 'z', color = WALL } of blocks) {
    const c = Math.cos(yaw), s = Math.sin(yaw), at = ([u, v, t]) => [x + c * u + s * t, y + v, z - s * u + c * t], X = w / 2, Z = l / 2;
    const face = (points, col) => { const q = points.map(at), n = P.length / 3; a.fromArray(q[1]).sub(b.fromArray(q[0])); b.fromArray(q[2]).sub(new THREE.Vector3(...q[0])); a.cross(b).normalize(); for (const p of q) { P.push(...p); N.push(a.x, a.y, a.z); C.push(...col); } for (let i = 2; i < q.length; i++) I.push(n, n + i - 1, n + i); };
    // turn(p): the house looked at along its ridge, so that both kinds of roof are the same
    const along = ridge === 'x', A = along ? X : Z, B = along ? Z : X, turn = ([u, v, t]) => (along ? [u, v, t] : [t, v, -u]), top = h + B * PITCH, low = h - EAVES * PITCH, wall = (points, col) => face(points.map(turn), col);
    for (const e of [1, -1]) {
      wall([[-A * e, -BASE, B * e], [A * e, -BASE, B * e], [A * e, h, B * e], [-A * e, h, B * e]], color); wall([[A * e, -BASE, B * e], [A * e, -BASE, -B * e], [A * e, h, -B * e], [A * e, top, 0], [A * e, h, B * e]], color);
      wall([[-(A + EAVES) * e, low, (B + EAVES) * e], [(A + EAVES) * e, low, (B + EAVES) * e], [(A + EAVES) * e, top + 0.1, 0], [-(A + EAVES) * e, top + 0.1, 0]], ROOF);
      for (let f = 0; f + 1 <= h / FLOOR + 0.1; f++) for (let i = 0, n = Math.max(1, Math.floor((w - 0.7) / 2.3)); i < n; i++) { const u = (w * (i + 0.5)) / n - X, v = 0.95 + f * FLOOR, d = (Z + 0.1) * e; face([[u - 0.5 * e, v, d], [u + 0.5 * e, v, d], [u + 0.5 * e, v + 1.25, d], [u - 0.5 * e, v + 1.25, d]], WINDOW); }
    }
  }
  return shape({ position: P, normal: N, color: C, index: I });
}
function shape({ index, ...lists }) { const g = new THREE.BufferGeometry(); for (const [name, list] of Object.entries(lists)) g.setAttribute(name, new THREE.Float32BufferAttribute(list, 3)); g.setIndex(index); return g; }

const read = (steps) => { let step; do step = steps.next(); while (!step.done); return step.value; };
/** The trees of the far form (areaMaker.js) as lists. */
export const openCrowns = (packed = {}) => Object.fromEntries(Object.entries(packed).map(([id, list]) => [id, read(unpack(list, TREE))]));

export class FarThings {
  #areas = new Map(); #material = new THREE.MeshLambertMaterial({ vertexColors: true });
  /**
   * @param {object} ctx core/context.js
   * @param {Record<string, object[]>} crowns the trees of each area
   * @param {Record<string, import('./areaLayout.js').AreaLayout>} layouts
   * @param {{distant: (trees: object[]) => THREE.Object3D}} vegetation the bay's: it has the pictures of all trees
   */
  constructor(ctx, crowns, layouts, vegetation) {
    this.object = new THREE.Group(); this.object.name = 'island-far-things';
    for (const [id, { blocks, afar }] of Object.entries(layouts)) {
      const things = []; if (crowns[id]?.length) things.push(vegetation.distant(crowns[id]));
      if (blocks.length) { const houses = new THREE.Mesh(houseForms(blocks), this.#material); houses.name = `far-houses-${id}`; things.push(houses); }
      for (const form of afar) { const one = new THREE.Mesh(shape(form()), this.#material); one.name = `far-shape-${id}`; things.push(one); }
      this.#areas.set(id, things); for (const one of things) if (one.isObject3D) this.object.add(one);
    }
  }
  /** What there is of an area. */
  of(id) { return this.#areas.get(id) ?? []; }
  /** near: how much of the area its near form shows, 0...1 */
  setNear(id, near) { for (const one of this.of(id)) one.visible = near < 0.5; }
  update(dt) { for (const things of this.#areas.values()) for (const one of things) if (one.visible) one.levels?.update(dt); }
  dispose() { for (const things of this.#areas.values()) for (const one of things) { one.geometry?.dispose(); if (one.isBatchedMesh) one.dispose(); } this.#material.dispose(); }
}
