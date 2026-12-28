// Detail levels and culling per render pass, shared by trees, village, dome, terrain and rocks.
// Big static meshes are cut into tiles, every tile gets a few simplified versions, and one BatchedMesh per material draws them.
// Levels picks a version per tile and pass (main view, near shadow, crater-wide shadow, water mirror) without allocating anything.
import * as THREE from '../../lib/three.module.min.js';
export const MAIN = 0, NEAR = 1, FAR = 2, MIRROR = 3;
// Which pass a camera belongs to. The water announces its mirror camera in ctx.mirror = { camera, crop, on }.
export function passOf(ctx, cam) { return cam.isOrthographicCamera ? (cam.right > 200 ? FAR : NEAR) : ctx.mirror?.camera === cam ? MIRROR : MAIN; }
const _m = new THREE.Matrix4(), _v = new THREE.Vector3(), _s = new THREE.Sphere(), PL = new Float64Array(24);
function planes(ctx, cam, pass, world) {
  _m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); if (pass === MIRROR && ctx.mirror.crop) _m.premultiply(ctx.mirror.crop); if (world) _m.multiply(world); const e = _m.elements;
  for (let k = 0; k < 6; k++) { const a = k >> 1, s = k & 1 ? 1 : -1, x = e[3] + s * e[a], y = e[7] + s * e[4 + a], z = e[11] + s * e[8 + a], w = e[15] + s * e[12 + a], l = 1 / (Math.hypot(x, y, z) || 1); PL[k * 4] = x * l; PL[k * 4 + 1] = y * l; PL[k * 4 + 2] = z * l; PL[k * 4 + 3] = w * l; }
}
const BUCKETS = 128, head = new Int32Array(BUCKETS + 1);
// ids[i] = geometry ids of item i, fine to coarse (equal to the instance number). dist[l] = metres (to the surface of the bounding sphere,
// or in units of scale[i] when given) up to which level l is used; behind the last entry an item is not drawn.
// shift = { near, far, mirror }: [factor on the distance, lowest level, farthest distance]. fade = seconds a level change is dithered
// (the shader has to include FADE_VS and FADE_FS). cull(i, d, pass) -> true skips an item. centre: measure to the centre instead of the surface.
// steady[i]: on lower detail settings only the finest version of item i is for closer by, the others keep their distances (a wall's stones must not appear late).
// until: nothing nearer than this disappears early on lower detail settings. hide: a level that the main view never shows (it only casts shadows); the one before it fades out.
export class Levels {
  constructor(ctx, mesh, ids, { dist, shift = {}, fade = 0, sort = false, cull = null, scale = null, centre = false, until = dist[dist.length - 1], hide = -1, steady = null }) {
    const n = ids.length, cap = fade ? n * 2 : n; Object.assign(this, { ctx, mesh, ids, dist, fade, cull, scale, n, sort, centre, until, hide, steady, force: -1, first: true, ready: false }); mesh.levels = this;
    this.shift = [[1, 0, 1e9], shift.near || [1, 0, 1e9], shift.far || [1, 9, 1e9], shift.mirror || [2.5, 1, 1e9]];
    this.start = Int32Array.from(mesh._geometryInfo, (g) => g.start); this.count = Int32Array.from(mesh._geometryInfo, (g) => g.count); this.bytes = mesh.geometry.index.array.BYTES_PER_ELEMENT;
    this.c = new Float32Array(n * 4); for (let i = 0; i < n; i++) this.place(i); this.d = new Float32Array(n).fill(1e9); this.lod = new Int8Array(n); this.old = new Int8Array(n); this.t = new Float32Array(n).fill(1);
    const S = Math.ceil(Math.sqrt(cap)); this.lists = [0, 1, 2, 3].map(() => { const tex = new THREE.DataTexture(new Uint32Array(S * S), S, S, THREE.RedIntegerFormat, THREE.UnsignedIntType); tex.needsUpdate = true; return { starts: new Int32Array(cap), counts: new Int32Array(cap), n: 0, tex }; });
    mesh._indirectTexture.dispose(); this.use(MAIN); this.key = new Int32Array(cap); this.next = new Int32Array(cap); this.tmp = [new Int32Array(cap), new Uint32Array(cap)]; this.eye = new THREE.Vector3(1e9, 0, 0); this.view = new Float64Array(6);
    mesh.frustumCulled = false; mesh.perObjectFrustumCulled = false; mesh.sortObjects = false; mesh.onBeforeRender = (r, sc, cam) => this.draw(cam); const free = mesh.dispose; mesh.dispose = () => { for (const l of this.lists) l.tex.dispose(); free.call(mesh); };
  }
  // Bounding sphere of one item in the space of the mesh; call it again after moving the item.
  place(i) { const g = this.mesh._geometryInfo[this.ids[i].find((k) => k >= 0)]; if (!g.boundingSphere) this.mesh.getBoundingSphereAt(this.ids[i].find((k) => k >= 0), _s); else _s.copy(g.boundingSphere); this.mesh.getMatrixAt(i, _m); _s.applyMatrix4(_m); this.c.set([_s.center.x, _s.center.y, _s.center.z, _s.radius], i * 4); }
  level(d) { const D = this.dist; let l = 0; while (l < D.length && d >= D[l]) l++; return l; }
  // Once per frame, after the camera has moved. The list of the main view is built and uploaded here, before any render pass is open.
  update(dt = 0) {
    const cam = this.ctx.camera, p = cam.position, { c, d, lod, old, t, dist: D, scale, n } = this, max = D.length, k0 = 1 / (this.ctx.quality.lod || 1), end = this.until; const snap = this.first || this.eye.distanceToSquared(p) > 100; this.first = false; this.eye.copy(p);
    for (let i = 0, o = 0; i < n; i++, o += 4) {
      let q = Math.hypot(c[o] - p.x, c[o + 1] - p.y, c[o + 2] - p.z); if (!this.centre) q = Math.max(0, q - c[o + 3]); if (scale) q /= scale[i]; if (k0 !== 1 && q < end) q = k0 > 1 && this.steady?.[i] && q * k0 > D[0] ? Math.max(q, D[0] + (q * k0 - D[0]) * (D[1] - D[0]) / (D[1] * k0 - D[0])) : Math.min(q * k0, end * 0.95); /* lower detail settings look at everything from further away, but nothing disappears earlier */ d[i] = q; const k = lod[i]; let l = this.level(q); if (this.force >= 0) l = this.force;
      else if (!snap && l !== k) { if (l > k && q < D[k] * 1.05) l = k; else if (l < k && q > D[l] * 0.96) l = k; }
      if (l !== k) { if (snap || !this.fade || l === max || k === max) t[i] = 1; else if (t[i] >= 1) { old[i] = k; t[i] = 0; } lod[i] = l; } else if (t[i] < 1) t[i] = Math.min(1, t[i] + dt / this.fade);
      if (snap) t[i] = 1;
    }
    cam.updateMatrixWorld(); this.collect(MAIN, cam); this.ready = true; const L = this.lists[MAIN]; if (L.dirty) { L.dirty = false; this.ctx.renderer.initTexture(L.tex); }
  }
  collect(pass, cam) {
    const mesh = this.mesh, W = mesh.matrixWorld.elements, { c, d, lod, old, t, ids, start, count, bytes, n } = this, L = this.lists[pass], [mul, low, reach] = this.shift[pass], max = this.dist.length, main = pass === MAIN, [ks, kv] = this.tmp; planes(this.ctx, cam, pass, W[0] === 1 && W[12] === 0 && W[14] === 0 && W[5] === 1 ? null : mesh.matrixWorld); if (main) { const e = cam.matrixWorld.elements, v = this.view; for (let k = 0; k < 3; k++) { v[k] = e[12 + k]; v[3 + k] = e[8 + k]; } }
    let m = 0; const near = this.sort && main; for (let i = 0, o = 0; i < n; i++, o += 4) {
      const q = d[i]; if (q > reach) continue; let l = main ? lod[i] : this.force >= 0 ? this.force : q * mul >= this.dist[max - 1] && this.dist[max - 1] < 1e8 ? max : Math.max(low, this.level(q * mul)); if (l >= max && (main || !(low > 8))) continue; const G = ids[i]; if (l >= G.length) l = G.length - 1; let g = G[l]; if (g < 0) continue;
      if (main && l === this.hide && t[i] >= 1) continue; if (this.cull && this.cull(i, q, pass)) continue; const x = c[o], y = c[o + 1], z = c[o + 2], r = -c[o + 3]; let out = false; for (let k = 0; k < 24; k += 4) if (PL[k] * x + PL[k + 1] * y + PL[k + 2] * z + PL[k + 3] < r) { out = true; break; } if (out) continue;
      if (main && t[i] < 1) { const f = (Math.round(t[i] * 254) + 1) << 16, h = G[Math.min(old[i], G.length - 1)]; if (h >= 0 && h !== g) { if (old[i] !== this.hide) { ks[m] = h; kv[m] = i | f; if (near) this.key[m] = q; m++; } if (l === this.hide) continue; ks[m] = g; kv[m] = i | f | (1 << 24); if (near) this.key[m] = q; m++; continue; } }
      ks[m] = g; kv[m] = i; if (near) this.key[m] = q; m++;
    }
    // near to far in steps of two metres, by a bucket sort
    const D = L.tex.image.data, N = this.next, B = near ? BUCKETS : 1; let same = m === L.n, w = 0; if (near) { const K = this.key; head.fill(-1); for (let j = m - 1; j >= 0; j--) { const b = Math.min(BUCKETS - 1, K[j] >> 1); N[j] = head[b]; head[b] = j; } } else { head[0] = m ? 0 : -1; for (let j = 0; j < m; j++) N[j] = j + 1 < m ? j + 1 : -1; }
    for (let b = 0; b < B; b++) for (let j = head[b]; j >= 0; j = N[j]) { const v = kv[j], g = ks[j]; if (D[w] !== v) { D[w] = v; same = false; } L.starts[w] = start[g] * bytes; L.counts[w++] = count[g]; }
    L.n = m; if (!same) { L.tex.needsUpdate = true; L.dirty = true; }
  }
  use(pass) { const L = this.lists[pass], M = this.mesh; M._multiDrawStarts = L.starts; M._multiDrawCounts = L.counts; M._multiDrawCount = L.n; M._indirectTexture = L.tex; }
  draw(cam) {
    const pass = passOf(this.ctx, cam), e = cam.matrixWorld.elements, v = this.view; let ok = pass === MAIN && this.ready; if (ok && (v[0] !== e[12] || v[1] !== e[13] || v[2] !== e[14] || v[3] !== e[8] || v[4] !== e[9] || v[5] !== e[10])) ok = false;
    if (!ok) this.collect(pass, cam); if (this.fadeFrame) this.fadeFrame.value = this.ctx.pipeline?.taa ? this.ctx.pipeline.frameN % 32 : 0; this.use(pass);
  }
}
// Dithered change of level. The CPU packs the progress into the upper bits of the per-draw instance number.
export const FADE_VS = (src) => src.replace('#include <batching_pars_vertex>', () => `varying float vFd;\n${THREE.ShaderChunk.batching_pars_vertex.replace('return float( texelFetch( batchingIdTexture, ivec2( x, y ), 0 ).r );', 'uint q = texelFetch( batchingIdTexture, ivec2( x, y ), 0 ).r;vFd = float( ( q >> 16u ) & 255u ) / 255. + ( ( q >> 24u ) > 0u ? 2. : 0. );return float( q & 65535u );')}`).replace('void main() {', 'void main() {\nvFd=0.;');
// The same where frames are not smoothed together, for a material whose alpha is coverage: put it behind everything that sets the alpha. The new shape is
// whole before the old one goes, so nothing shows through.
export const FADE_SOFT_FS = 'if(vFd>0.){diffuseColor.a*=clamp(2.*(vFd<1.5?1.-vFd:vFd-2.),0.,1.);if(diffuseColor.a<=0.)discard;}';
export const FADE_FS = 'if(vFd>0.){float fq=fract(52.9829189*fract(dot(gl_FragCoord.xy+uFr*5.588238,vec2(.06711056,.00583715))));if(vFd<1.5?fq<vFd:fq>=vFd-2.)discard;}';

// ---------- meshes ----------
const hash = (a, b, c) => { let h = Math.imul(a, 73856093) ^ Math.imul(b, 19349663) ^ Math.imul(c, 83492791); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return (h ^ (h >>> 13)) >>> 0; };
class Table { // open-addressing map from three integers to one
  constructor(n) { let s = 16; while (s < n * 2) s *= 2; this.m = s - 1; this.k = new Int32Array(s * 3); this.v = new Int32Array(s).fill(-1); }
  slot(a, b, c) { let i = hash(a, b, c) & this.m; const { k, v, m } = this; while (v[i] >= 0 && (k[i * 3] !== a || k[i * 3 + 1] !== b || k[i * 3 + 2] !== c)) i = (i + 1) & m; k[i * 3] = a; k[i * 3 + 1] = b; k[i * 3 + 2] = c; return i; }
  get(a, b, c) { let i = hash(a, b, c) & this.m; const { k, v, m } = this; while (v[i] >= 0) { if (k[i * 3] === a && k[i * 3 + 1] === b && k[i * 3 + 2] === c) return v[i]; i = (i + 1) & m; } return -1; }
}
const Q = 2048; // positions closer than half a millimetre are the same point
function points(P, n) { const T = new Table(n), id = new Int32Array(n); let m = 0; for (let i = 0; i < n; i++) { const s = T.slot(Math.round(P[i * 3] * Q), Math.round(P[i * 3 + 1] * Q), Math.round(P[i * 3 + 2] * Q)); if (T.v[s] < 0) T.v[s] = m++; id[i] = T.v[s]; } return { id, m }; }
function subset(g, verts, index) { const o = new THREE.BufferGeometry(); for (const k in g.attributes) { const a = g.attributes[k], s = a.itemSize, A = new a.array.constructor(verts.length * s); for (let i = 0; i < verts.length; i++) for (let j = 0; j < s; j++) A[i * s + j] = a.array[verts[i] * s + j]; o.setAttribute(k, new THREE.BufferAttribute(A, s, a.normalized)); } o.setIndex(new THREE.BufferAttribute(verts.length > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1)); return o; }
// Cuts an indexed mesh by key(x, y, z) of the triangle centres. Points shared by two pieces are listed in userData.lock, so that simplified
// neighbours still meet.
export function split(g, key) {
  const P = g.attributes.position.array, I = g.index.array, nT = I.length / 3, { id, m } = points(P, P.length / 3), own = new Int32Array(m).fill(-1), shared = new Uint8Array(m), parts = new Map();
  for (let t = 0; t < nT; t++) { const a = I[t * 3], b = I[t * 3 + 1], c = I[t * 3 + 2], k = key((P[a * 3] + P[b * 3] + P[c * 3]) / 3, (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3, (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3); let p = parts.get(k); if (!p) parts.set(k, (p = { n: parts.size, i: [] })); p.i.push(a, b, c); for (const v of [a, b, c]) { const u = id[v]; if (own[u] < 0) own[u] = p.n; else if (own[u] !== p.n) shared[u] = 1; } }
  const at = new Int32Array(P.length / 3).fill(-1), out = []; for (const p of parts.values()) { const vs = []; for (let i = 0; i < p.i.length; i++) { const v = p.i[i]; if (at[v] < 0) { at[v] = vs.length; vs.push(v); } p.i[i] = at[v]; } const o = subset(g, vs, p.i); o.userData.lock = Uint8Array.from(vs, (v) => shared[id[v]]); for (const v of vs) at[v] = -1; out.push(o); } return out;
}
// Vertex clustering: points within r of each other fall together, triangles that collapse disappear. Hard edges and vertices that differ in
// one of the attributes `keep` stay apart. solid: thin parts are allowed to vanish; everything else keeps its outline within about r.
export function simplify(g, r, { keep = [], hard = 0.6 } = {}) {
  const P = g.attributes.position.array, N = g.attributes.normal?.array, ns = g.attributes.normal?.itemSize || 3, nk = g.attributes.normal?.normalized ? 1 / 127 : 1, n = P.length / 3, { id, m } = points(P, n), lock = g.userData.lock, seed = new Int32Array(m).fill(-1), rep = new Int32Array(m).fill(-1), lk = new Uint8Array(m), K = keep.map((k) => g.attributes[k]).filter(Boolean);
  for (let i = 0; i < n; i++) { if (rep[id[i]] < 0) rep[id[i]] = i; if (lock?.[i]) lk[id[i]] = 1; } const T = new Table(m), next = new Int32Array(m).fill(-1), R2 = r * r;
  for (let pass = 0; pass < 2; pass++) for (let u = 0; u < m; u++) { if (lk[u] !== 1 - pass) continue; const v = rep[u] * 3, x = P[v], y = P[v + 1], z = P[v + 2], i = Math.floor(x / r), j = Math.floor(y / r), k = Math.floor(z / r); let best = -1, bd = R2; if (pass) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (let c = -1; c < 2; c++) for (let s = T.get(i + a, j + b, k + c); s >= 0; s = next[s]) { const w = rep[s] * 3, dx = P[w] - x, dy = P[w + 1] - y, dz = P[w + 2] - z, d = dx * dx + dy * dy + dz * dz; if (d < bd) { bd = d; best = s; } }
    if (best < 0) { const s = T.slot(i, j, k); next[u] = T.v[s]; T.v[s] = u; best = u; } seed[u] = best; }
  const first = new Int32Array(m).fill(-1), link = [], src = [], to = new Int32Array(n), pos = [];
  for (let i = 0; i < n; i++) { const s = seed[id[i]]; let e = first[s]; for (; e >= 0; e = link[e]) { const q = src[e]; if (N && (N[i * ns] * N[q * ns] + N[i * ns + 1] * N[q * ns + 1] + N[i * ns + 2] * N[q * ns + 2]) * nk * nk < hard) continue; let same = true; for (const a of K) for (let c = 0; c < a.itemSize && same; c++) if (Math.abs(a.array[i * a.itemSize + c] - a.array[q * a.itemSize + c]) > 1e-3) same = false; if (same) break; }
    if (e < 0) { e = src.length; src.push(i); pos.push(rep[s]); link.push(first[s]); first[s] = e; } to[i] = e; }
  const I = g.index.array, out = [], seen = new Table(I.length / 3 + 8); for (let t = 0; t < I.length; t += 3) { const a = I[t], b = I[t + 1], c = I[t + 2], A = seed[id[a]], B = seed[id[b]], C = seed[id[c]]; if (A === B || B === C || A === C) continue; const x = to[a], y = to[b], z = to[c], lo = Math.min(x, y, z), hi = Math.max(x, y, z), s = seen.slot(lo, x + y + z - lo - hi, hi); if (seen.v[s] >= 0) continue; seen.v[s] = 1; out.push(x, y, z); }
  const o = subset(g, src, out), p = o.attributes.position.array; for (let i = 0; i < pos.length; i++) for (let k = 0; k < 3; k++) p[i * 3 + k] = P[pos[i] * 3 + k]; return compact(o);
}
export function compact(g) { const n = g.attributes.position.count, at = new Int32Array(n).fill(-1), vs = [], ix = Array.from(g.index.array, (v) => { if (at[v] < 0) { at[v] = vs.length; vs.push(v); } return at[v]; }); return vs.length === n ? g : subset(g, vs, ix); }
export function bake(g, m) { const o = g.clone(); o.applyMatrix4(m); return o; }
// One mesh that carries its simplified versions behind its own vertices, for bodies that move (people, canoes). userData.ranges[l] = [start, count].
export function indexLevels(g, radii, opt = { hard: 0.2 }) {
  if (g.userData.ranges) return g; const L = [g, ...radii.map((r) => simplify(g, r, opt))], nv = L.reduce((a, q) => a + q.attributes.position.count, 0), ni = L.reduce((a, q) => a + q.index.count, 0), I = new (nv > 65535 ? Uint32Array : Uint16Array)(ni), ranges = [], A = {}; for (const k in g.attributes) { const a = g.attributes[k]; A[k] = new THREE.BufferAttribute(new a.array.constructor(nv * a.itemSize), a.itemSize, a.normalized); }
  let v = 0, o = 0; for (const q of L) { for (const k in A) A[k].array.set(q.attributes[k].array, v * A[k].itemSize); const x = q.index.array; for (let i = 0; i < x.length; i++) I[o + i] = x[i] + v; ranges.push([o, x.length]); o += x.length; v += q.attributes.position.count; }
  for (const k in A) g.setAttribute(k, A[k]); g.setIndex(new THREE.BufferAttribute(I, 1)); g.setDrawRange(0, ranges[0][1]); g.userData.ranges = ranges; return g;
}
// Level of a moving body: dist = metres at which the next level begins. Shadows and the mirror look twice as far away.
export function rangeHooks(ctx, mesh, dist) {
  const R = mesh.geometry.userData.ranges, b0 = mesh.onBeforeRender, pick = (cam) => { const pass = passOf(ctx, cam), p = ctx.camera.position; mesh.getWorldPosition(_v); const d = _v.distanceTo(p) * (pass === MAIN ? 1 : pass === NEAR ? 2 : 3); let l = 0; while (l < dist.length && d > dist[l]) l++; if (pass === FAR) l = R.length - 1; else if (pass !== MAIN) l = Math.max(1, l); const r = R[Math.min(l, R.length - 1)]; mesh.geometry.setDrawRange(r[0], r[1]); };
  mesh.onBeforeRender = function (r, s, cam, ...a) { pick(cam); b0.call(this, r, s, cam, ...a); }; mesh.onBeforeShadow = (r, o, c, cam) => pick(cam); return mesh;
}
// items: [{ levels: [geometry | null, ...], matrix? }] -> BatchedMesh with .levels. Geometry in the lists is freed.
export function batch(ctx, items, material, opts) {
  const all = new Set(items.flatMap((it) => it.levels).filter((g) => g?.index.count)), at = new Map(); let nv = 0, ni = 0; for (const g of all) { nv += g.attributes.position.count; ni += g.index.count; } /* a shape that many items share is stored once */ const M = new THREE.BatchedMesh(items.length, nv, ni, material), ids = items.map((it) => { return it.levels.map((g) => { if (!g || !g.index.count) return -1; if (!at.has(g)) { if (!g.boundingSphere) g.computeBoundingSphere(); at.set(g, M.addGeometry(g)); } return at.get(g); }); });
  for (const g of all) for (const k in g.attributes) if (g.attributes[k].isFloat16BufferAttribute) M.geometry.attributes[k].isFloat16BufferAttribute = true; // three.js makes the batch's own arrays without this mark
  ids.forEach((l, i) => { M.addInstance(l.find((k) => k >= 0)); M.setMatrixAt(i, items[i].matrix || _m.identity()); }); M.castShadow = M.receiveShadow = true; for (const g of all) g.dispose(); if (opts.name) M.name = opts.name; new Levels(ctx, M, ids, opts); return M;
}
/** The highest point (m) of each ground tile. For a batch's `cull`, which lives as long as the batch and must not hold the tiles themselves: their raw shapes would stay in memory. */
export const tops = (tiles) => Float32Array.from(tiles, ({ hi }) => hi);
// A batch with instances of its own that draws the shapes of another one, which has to outlive it. The shapes exist once, in memory and on the graphics card.
export function sibling(of, instances, material = of.material) {
  const M = new THREE.BatchedMesh(Math.max(1, instances), 1, 1, material), free = M.dispose; M.geometry = of.geometry; M._geometryInfo = of._geometryInfo; M._geometryCount = of._geometryCount; M._geometryInitialized = true;
  M.dispose = () => { M.geometry = new THREE.BufferGeometry(); free.call(M); }; return M;
}
// A second material with the same shader. Batched and plain meshes must not share one: three.js would look the program up again at every switch.
export function twin(m) { const c = m.clone(); c.onBeforeCompile = m.onBeforeCompile; if (m.customProgramCacheKey !== THREE.Material.prototype.customProgramCacheKey) c.customProgramCacheKey = m.customProgramCacheKey; c.userData = { ...m.userData }; return c; }
export const DEPTH = () => new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
export const grid = (s) => (x, y, z) => (Math.floor(x / s) + 512) * 1024 + Math.floor(z / s) + 512;

