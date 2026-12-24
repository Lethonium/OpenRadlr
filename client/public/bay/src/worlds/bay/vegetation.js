// The plants of the bay: Aleppo pines, maquis, rock samphire, prickly pear, and what lies under the trees.
import * as THREE from '../../../lib/three.module.min.js';
import { rng, clamp } from '../../core/noise.js';
import { SPECS, NEAR_LEVELS, buildPine, pineMaterials } from './vegetation-pines.js';
import { place, NearWood, SHRUB_NEAR, Hash } from './vegetation-forest.js';
import { takePictures, farMaterials, farWood } from './vegetation-far.js';
import { GroundCover, coverMaterials } from './vegetation-cover.js';
import { makeSow, subjects } from './vegetation-sow.js';
import { plantCacti } from './vegetation-cactus.js';
import { DriftingNeedles } from './vegetation-air.js';
import { plantGround } from './vegetation-surface.js';

const shared = new WeakMap(); // textures, materials and tree meshes are built once per context
function kit(ctx) {
  let k = shared.get(ctx); if (k) return k; const geos = new Map(); let pine, far, cover, pics;
  k = { get pine() { return (pine ??= pineMaterials(ctx)); }, async pics() { return (pics ??= await takePictures(ctx, this.pine, this.geo, this.cover)); }, async far() { return (far ??= farMaterials(ctx, this.pine, await this.pics())); }, get cover() { return (cover ??= coverMaterials(ctx)); }, geo(v, l) { const id = v * 8 + l; if (!geos.has(id)) geos.set(id, buildPine(v, l)); return geos.get(id); } };
  shared.set(ctx, k); return k;
}
const nearDist = (ctx) => 60 * (0.55 + 0.45 * Math.min(1.4, ctx.quality.veg)), rest = () => new Promise((r) => setTimeout(r));
const colliders = (trees) => trees.flatMap((t) => { const s = SPECS[t.v], y1 = t.y + s.H * t.s * 0.8, c = Math.cos(t.yaw), n = Math.sin(t.yaw); return s.stems.filter((p) => p[0][1] < 0.5).map((p) => ({ kind: 'cyl', x: t.x + (p[0][0] * c + p[0][2] * n) * t.s, z: t.z + (-p[0][0] * n + p[0][2] * c) * t.s, r: clamp(s.r0 * t.s * 1.3, 0.12, 0.35), y0: t.y - 0.6, y1: SPECS[t.v].name.startsWith('Leaning') ? t.y + 1.9 * t.s : y1 })); });

export async function createWorld(ctx, { parts } = {}) {
  const M = kit(ctx), G = plantGround(ctx, parts?.terrain), hf = G.heightfield, stones = parts?.terrain?.props || [], L = ctx.layout, object = new THREE.Group(), D = nearDist(ctx); object.name = 'vegetation'; const P = M.pine; await rest(); const C = M.cover; await rest();
  const plan = place(G, stones), { trees } = plan; await rest(); for (let v = 0; v < SPECS.length; v++) { for (let l = 0; l < NEAR_LEVELS; l++) M.geo(v, l); await rest(); }
  const near = new NearWood(ctx, trees, (v, l) => M.geo(v, l), P, D); await rest(); const far = await farWood(ctx, trees, plan.shrubs, await M.far(), D, SHRUB_NEAR); await rest(); const S = subjects(G, trees);
  const extra = [], r = rng(77), grid = new Hash(8); for (const t of trees) grid.add(t); for (const [id, kind, n] of [['villa', 'agave', 5], ['captain', 'agave', 3], ['villa', 'pear', 2], ['captain', 'pear', 1], ['store', 'pear', 2], ['press', 'agave', 2], ['mill', 'pear', 2]]) { const h = L.HOUSES.find((q) => q.id === id); for (let i = 0, k = 0; i < 300 && k < n; i++) { const a = r() * 6.283, d = Math.max(h.w, h.l) * 0.62 + r.range(2.6, 10), x = h.x + Math.cos(a) * d, z = h.z + Math.sin(a) * d; if (hf.slopeAt(x, z, 0.8) > 0.6 || !L.isClear(x, z, 0.5) || [...S.cactus, ...S.samphire, ...extra].some((q) => Math.hypot(q.x - x, q.z - z) < 2.6) || grid.near(x, z, 3, (t) => Math.hypot(t.x - x, t.z - z) < 1.5)) continue; extra.push({ x, z, kind, s: kind === 'agave' ? r.range(0.75, 1.25) : r.range(0.8, 1.1) }); k++; } }
  const cacti = plantCacti(G, S.cactus, extra), sow = makeSow(G, { ...plan, subjects: { samphire: S.samphire, cactus: [...S.cactus, ...extra] } }), covers = [new GroundCover(ctx, C, sow)], air = new DriftingNeedles(ctx, trees, hf); object.add(near, far, cacti, covers[0].object, air.object); const cam = new THREE.Vector3(), tile = new Hash(25); for (const t of trees) tile.add(t);
  let n = 0, qx = 0, qz = 0, qr = 0; const count = (t) => { if (Math.hypot(t.x - qx, t.z - qz) < qr) n++; };
  const update = (dt = 0) => { ctx.camera.updateMatrixWorld(); cam.setFromMatrixPosition(ctx.camera.matrixWorld); P.uFr.value = ctx.pipeline?.taa ? ctx.pipeline.frameN % 32 : 0; near.levels.update(dt); far.levels.update(dt); cacti.levels.update(dt); const v = ctx.view || 0; if (!covers[v]) object.add((covers[v] = new GroundCover(ctx, C, sow)).object); for (let i = 0; i < covers.length; i++) covers[i].object.visible = i === v; covers[v].update(cam); air.update(cam, treesNear(cam.x, cam.z, 20)); };
  const treesNear = (x, z, R = 25) => { n = 0; qx = x; qz = z; qr = R; tile.near(x, z, R, count); return clamp(n / (R * R * 0.032)); };
  return { object, colliders: colliders(trees), update, trees, shrubs: plan.shrubs, treesNear, subjects: S, dispose() { near.dispose(); far.dispose(); cacti.dispose(); for (const c of covers) c.dispose(); air.dispose(); } };
}
