// A finished site as geometry for four distances. Needs no graphics card, so the areas' worker uses it too.
import * as THREE from '../../../lib/three.module.min.js';
import { simplify } from '../../assets/lod.js';
export function join(list) { // several indexed geometries with the same attributes -> one
  const L = list.filter(Boolean); if (L.length < 2) return L[0] || null; const g = new THREE.BufferGeometry(); let nv = 0, ni = 0; for (const q of L) { nv += q.attributes.position.count; ni += q.index.count; } for (const k in L[0].attributes) { const a = L[0].attributes[k], A = new a.array.constructor(nv * a.itemSize); let o = 0; for (const q of L) { A.set(q.attributes[k].array, o); o += q.attributes[k].array.length; } g.setAttribute(k, new THREE.BufferAttribute(A, a.itemSize, a.normalized)); } const I = new (nv > 65535 ? Uint32Array : Uint16Array)(ni); let o = 0, v = 0; for (const q of L) { const x = q.index.array; for (let i = 0; i < x.length; i++) I[o + i] = x[i] + v; o += x.length; v += q.attributes.position.count; } g.setIndex(new THREE.BufferAttribute(I, 1)); g.computeBoundingSphere(); return g;
}
/** The site's solid things, fine to coarse, all with the same bounding sphere; null when there are none. rooms: all rooms by number. */
export function siteLevels(K, rooms = {}) {
  const geo = (k) => k.geometry('solid', rooms), s = geo(K.s), a = geo(K.a), b = geo(K.b), c = geo(K.c), keep = { keep: ['color'] };
  const s1 = s && simplify(s, .035, keep), s2 = s && simplify(s, .10, keep), s3 = s && simplify(s, .28, { keep: ['color'], hard: .4 }), L = [join([s, a]), join([s1, b]), join([s2, c]), join([s3, c])]; if (!L[0]) return null;
  for (let i = 1; i < 4; i++) L[i] ||= L[i - 1]; const sphere = L[0].boundingSphere; for (const g of L) g.boundingSphere = sphere.clone(); return L;
}
