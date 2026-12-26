// What moves in the village: washing in the wind, three cats that move their tails, and by day swallows around the bell. Made on the page, one mesh
// for the washing and the cats and one for the birds; both share a small material that moves their corners.
import * as THREE from '../../../lib/three.module.min.js';
import { clamp, lerp, rng } from '../../core/noise.js';
import { CHURCH, from, LINES, SQUARE } from './plan.js';

const CLOTH = 1, TAIL = 2, WING = 3, FAR = 110;
const LINEN = [[.80, .78, .72], [.76, .74, .68], [.36, .46, .58], [.70, .36, .28], [.80, .78, .72], [.74, .62, .36], [.42, .52, .42], [.80, .76, .70]];
const FUR = { ginger: [[.50, .24, .08], [.74, .62, .48]], black: [[.035, .032, .03], [.05, .045, .04]], grey: [[.24, .23, .21], [.62, .60, .56]] };
/** Where the cats are: u, v from the square's middle, up = metres above the ground there (or at v = from), turn = where they look (0 = up the lane). */
export const CATS = [
  { u: 17.4, v: 6.9, up: 0, turn: 2.2, pose: 'lies', fur: 'ginger' },
  { u: 6.4 + 1.78 * Math.cos(2.62), v: 6.1 + 1.78 * Math.sin(2.62), up: .74, turn: 1.4, pose: 'sits', fur: 'grey' },
  { u: 9.4, v: -10.35, from: -9.6, up: .62, turn: -1.2, pose: 'lies', fur: 'black' },
];

/** Collects corners with colour and how they move: kind, how much, phase. */
class Mould {
  constructor() { this.p = []; this.c = []; this.m = []; this.i = []; }
  v(p, c, kind = 0, much = 0, phase = 0) { this.p.push(...p); this.c.push(...c); this.m.push(kind, much, phase); return this.p.length / 3 - 1; }
  skin(rows, wrap) { for (let j = 1; j < rows.length; j++) { const a = rows[j - 1], b = rows[j], n = a.length; for (let i = 0; i < n - (wrap ? 0 : 1); i++) { const k = (i + 1) % n; this.i.push(a[i], a[k], b[k], a[i], b[k], b[i]); } } }
  /** A tube along points [x, y, z, radius]; at: how it moves by its share of the length. */
  tube(P, n, colour, at = () => []) {
    this.skin(P.map(([x, y, z, r], j) => { const a = P[Math.max(0, j - 1)], b = P[Math.min(P.length - 1, j + 1)], t = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), s = new THREE.Vector3(1, 0, 0).cross(t); if (s.lengthSq() < .01) s.set(0, 0, 1).cross(t); s.normalize(); const w = t.clone().cross(s); return Array.from({ length: n }, (_, i) => { const q = (i / n) * 2 * Math.PI, c = Math.cos(q) * r, d = Math.sin(q) * r, o = [x + s.x * c + w.x * d, y + s.y * c + w.y * d, z + s.z * c + w.z * d]; return this.v(o, colour(o, j / (P.length - 1)), ...at(j / (P.length - 1))); }); }), true);
  }
  place(from, to, M) { const p = new THREE.Vector3(); for (let k = from; k < to; k++) { p.fromArray(this.p, k * 3).applyMatrix4(M).toArray(this.p, k * 3); } }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('move', new THREE.Float32BufferAttribute(this.m, 3)); g.setIndex(this.i); g.computeVertexNormals(); g.computeBoundingSphere(); return g; }
  get count() { return this.p.length / 3; }
}

function washing(G, { a, b, sag }, r) {
  const at = (t) => [lerp(a.x, b.x, t), lerp(a.y, b.y, t) - sag * 4 * t * (1 - t), lerp(a.z, b.z, t)], L = Math.hypot(b.x - a.x, b.z - a.z), rope = [.55, .50, .42]; G.tube(Array.from({ length: 13 }, (_, i) => [...at(i / 12), .008]), 4, () => rope);
  for (let u = .35 + .3 * r(); u < L - .7;) {
    const w = Math.min(L - .25 - u, r() < .35 ? 1.3 + .4 * r() : .45 + .35 * r()), h = w > 1 ? .95 + .25 * r() : .5 + .5 * r(), col = LINEN[Math.floor(r() * LINEN.length)], stripe = r() < .3, phase = r() * 6.28, nx = Math.max(3, Math.round(w / .16)), ny = Math.max(3, Math.round(h / .17));
    G.skin(Array.from({ length: ny + 1 }, (_, j) => Array.from({ length: nx + 1 }, (_, i) => { const s = i / nx, k = j / ny, p = at((u + s * w) / L); p[1] -= k * h + .012 * Math.sin(s * 9.4) * k; const c = stripe && (j >> 1) & 1 ? col.map((v) => v * .62) : col; return G.v(p, c, CLOTH, k * h, phase + s * 1.4); })), false);
    for (const s of [.06, .94]) { const p = at((u + s * w) / L); G.tube([[p[0], p[1] + .035, p[2], .009], [p[0], p[1] - .05, p[2], .007]], 4, () => [.50, .36, .20]); } u += w + .08 + .25 * r();
  }
}
function cat(G, { pose, fur }, M) {
  const first = G.count, [coat, light] = FUR[fur], paint = ([x, y, z]) => { const band = fur === 'black' ? 1 : .82 + .26 * Math.sin(z * 62 + Math.sin(x * 40)); return y < .055 && fur !== 'black' ? light : coat.map((c) => c * band); }, dark = () => [.03, .028, .025], sits = pose === 'sits';
  // it looks to -z; lying: paws under the chest, sitting: upright on its haunches
  const head = sits ? [0, .285, -.10] : [0, .145, -.215];
  if (sits) { G.tube([[0, .015, .10, .02], [0, .055, .085, .082], [0, .11, .055, .088], [0, .17, .005, .07], [0, .225, -.045, .054], [0, .26, -.075, .04]], 10, paint); for (const e of [-1, 1]) { G.tube([[e * .035, .18, -.055, .026], [e * .036, .09, -.085, .019], [e * .036, .02, -.09, .017], [e * .036, .012, -.115, .015]], 6, paint); G.tube([[e * .068, .07, .06, .045], [e * .075, .035, .0, .034], [e * .07, .014, -.045, .016]], 7, paint); } }
  else { G.tube([[0, .045, .20, .012], [0, .065, .17, .062], [0, .078, .09, .082], [0, .08, 0, .078], [0, .085, -.09, .068], [0, .115, -.165, .046]], 10, paint); for (const e of [-1, 1]) { G.tube([[e * .035, .05, -.12, .028], [e * .036, .018, -.19, .018], [e * .034, .016, -.25, .016]], 6, paint); G.tube([[e * .06, .065, .12, .05], [e * .072, .03, .06, .032], [e * .07, .015, .015, .015]], 7, paint); } }
  const [hx, hy, hz] = head; G.tube([[hx, hy - .004, hz + .052, .018], [hx, hy, hz + .035, .040], [hx, hy + .004, hz, .050], [hx, hy - .002, hz - .035, .037], [hx, hy - .012, hz - .058, .017]], 10, paint);
  for (const e of [-1, 1]) { G.tube([[hx + e * .030, hy + .030, hz + .004, .018], [hx + e * .037, hy + .075, hz + .006, .002]], 4, (p, t) => (t ? coat : coat.map((c) => c * .8))); G.tube([[hx + e * .019, hy + .013, hz - .038, .0085], [hx + e * .021, hy + .013, hz - .048, .003]], 5, () => [.42, .44, .08]); G.tube([[hx + e * .0195, hy + .013, hz - .0465, .004], [hx + e * .020, hy + .013, hz - .050, .001]], 4, dark); }
  G.tube([[hx, hy - .008, hz - .056, .006], [hx, hy - .009, hz - .063, .003]], 5, () => [.36, .15, .13]);
  const tail = sits ? [[0, .025, .13, .017], [.07, .02, .15, .016], [.13, .018, .10, .015], [.15, .018, .02, .013], [.12, .018, -.05, .009]] : [[0, .05, .19, .018], [.04, .025, .26, .016], [.11, .018, .29, .015], [.18, .018, .26, .013], [.21, .018, .19, .009]]; G.tube(tail, 6, paint, (t) => [TAIL, t * t * .06, hy * 20]);
  G.place(first, G.count, M);
}
function swallow() {
  const G = new Mould(), back = [.035, .045, .075], belly = [.62, .56, .48]; G.tube([[0, 0, -.085, .006], [0, .002, -.065, .018], [0, 0, -.01, .021], [0, 0, .045, .012], [0, 0, .07, .004]], 6, ([, y]) => (y < -.004 ? belly : back));
  for (const e of [-1, 1]) { const row = (x, z, w, much) => [G.v([e * x, .004, z - w / 2], back, WING, much, 0), G.v([e * x, .004, z + w / 2], back, WING, much, 0)]; G.skin([row(.012, -.012, .065, 0), row(.075, -.032, .06, .3), row(.14, -.012, .036, .75), row(.205, .045, .006, 1)], false); G.skin([[G.v([0, 0, .05], back), G.v([e * .014, 0, .055], back)], [G.v([e * .014, 0, .10], back), G.v([e * .021, 0, .098], back)], [G.v([e * .036, 0, .165], back), G.v([e * .037, 0, .165], back)]], false); }
  return G.geometry();
}
const MOVE = /* glsl */`{ float kind = move.x, much = move.y, t = uTime;
  if (kind > .5 && kind < 1.5) { float gust = .55 + .45 * sin(t * .31 + position.x * .05) * sin(t * .23); vec3 n = normalize(vec3(uAway.x, 0., uAway.y)); transformed += n * much * gust * (.16 + .15 * sin(t * 2.1 + move.z) + .06 * sin(t * 4.7 + move.z * 2.7 + position.y * 5.)); transformed.y += much * much * .035 * gust; }
  else if (kind > 1.5 && kind < 2.5) { transformed.x += much * sin(t * .9 + move.z) * smoothstep(-.2, .6, sin(t * .37 + move.z)); transformed.z += much * .6 * cos(t * .7 + move.z); }
  #ifdef USE_INSTANCING
  else if (kind > 2.5) { float own = instanceColor.r * 40., glide = smoothstep(-.25, .35, sin(t * .8 + own)); float beat = sin(t * 34. + own) * glide; transformed.y += much * (.075 * beat + .035 * (1. - glide)); }
  #endif
}`;
function material(ctx, Kind, options) {
  const m = new Kind(options), away = new THREE.Vector2(.8, .35); m.onBeforeCompile = (s) => { s.uniforms.uTime = ctx.uniforms.uTime; s.uniforms.uAway = { value: away }; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 move;uniform float uTime;uniform vec2 uAway;').replace('#include <begin_vertex>', `#include <begin_vertex>\n${MOVE}`).replace('#include <color_vertex>', 'vColor=color;'); }; m.customProgramCacheKey = () => `village-${m.type}`; return m;
}

/** What moves in the village. @param {object} ctx core/context.js @param {{heightAt: (x: number, z: number) => number}} ground */
export const villageLife = (ctx, ground) => townLife(ctx, { name: 'village', middle: SQUARE, lines: LINES, birds: { ...CHURCH, n: 14 }, cats: CATS.map((c) => { const [x, z] = from(c.u, c.v); return { ...c, x, y: ground.heightAt(...from(c.u, c.from ?? c.v)) + c.up, z, yaw: Math.atan2(-SQUARE.dx, -SQUARE.dz) + c.turn }; }) });
/**
 * @param {object} ctx core/context.js
 * @param {{name: string, middle: {x: number, z: number}, lines: object[], cats: {x: number, y: number, z: number, yaw: number, pose: string, fur: string}[], birds: {x: number, y: number, z: number, n: number}}} town birds: what they circle
 * @returns {{object: THREE.Object3D, update: (dt: number) => void, dispose: () => void}}
 */
export function townLife(ctx, { name, middle, lines, cats, birds: around }) {
  const object = new THREE.Group(), r = rng(4711), G = new Mould(), up = new THREE.Vector3(0, 1, 0); object.name = `${name}-life`;
  for (const line of lines) washing(G, line, r);
  for (const c of cats) cat(G, c, new THREE.Matrix4().compose(new THREE.Vector3(c.x, c.y, c.z), new THREE.Quaternion().setFromAxisAngle(up, c.yaw), new THREE.Vector3(1.12, 1.12, 1.12)));
  const lit = { vertexColors: true, side: THREE.DoubleSide }, cloth = material(ctx, THREE.MeshLambertMaterial, lit), depth = material(ctx, THREE.MeshDepthMaterial, { depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide }), things = new THREE.Mesh(G.geometry(), cloth); things.name = `${name}-washing`; things.castShadow = things.receiveShadow = true; things.customDepthMaterial = depth; things.layers.set(1); object.add(things);
  const N = around.n, birds = new THREE.InstancedMesh(swallow(), cloth, N), flock = Array.from({ length: N }, (_, i) => ({ a: r() * 6.28, R: r.range(7, 24), h: r.range(7.5, 17), v: r.range(7, 11) * (i % 4 ? 1 : -1), own: r() * 40 })); birds.name = `${name}-swallows`; birds.frustumCulled = false; birds.layers.set(1); flock.forEach((b, i) => birds.setColorAt(i, new THREE.Color(b.own / 40, 0, 0))); object.add(birds);
  const M = new THREE.Matrix4(), P = new THREE.Vector3(), Q = new THREE.Quaternion(), E = new THREE.Euler(), S = new THREE.Vector3(1, 1, 1); let time = 0;
  return {
    object,
    update(dt) {
      const p = ctx.camera.position, far = Math.hypot(p.x - middle.x, p.z - middle.z); object.visible = far < FAR; if (!object.visible) return; birds.visible = ctx.uniforms.uNight.value < .35 && far < 90; if (!birds.visible) return; time += dt;
      for (const [i, b] of flock.entries()) { // rounds about the bell, wider and narrower, higher and lower
        const R = b.R * (1 + .3 * Math.sin(time * .21 + b.own)), turn = (b.v / b.R) * time + b.a, sway = .9 * Math.sin(time * .9 + b.own), climb = Math.cos(time * .43 + b.own) * .43 * 3.2; P.set(around.x + Math.cos(turn) * R, around.y + b.h + 3.2 * Math.sin(time * .43 + b.own), around.z + Math.sin(turn) * R * .8);
        E.set(clamp(climb / Math.abs(b.v), -.6, .6), Math.atan2(Math.sin(turn) * Math.sign(b.v), -Math.cos(turn) * Math.sign(b.v)) + sway * .25, Math.sign(b.v) * -.55 + sway * .3, 'YXZ'); birds.setMatrixAt(i, M.compose(P, Q.setFromEuler(E), S)); }
      birds.instanceMatrix.needsUpdate = true;
    },
    dispose() { object.removeFromParent(); things.geometry.dispose(); birds.geometry.dispose(); birds.dispose(); cloth.dispose(); depth.dispose(); },
  };
}
