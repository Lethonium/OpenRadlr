// Everything alive in the bay except the plants on land: seagrass, fish, bed life, birds, small animals and the lights of the night.
import * as THREE from '../../../lib/three.module.min.js';
import { fish, turtle, bird, gullSit, shag } from './life-geo.js';
import { octopus, butterfly, dragonfly, lizard, crab } from './life-geo2.js';
import { paint, SEA_SKIN, AIR_SKIN } from './life-paint.js';
import { Herd, herdMaterial, aim, SEA, AIR } from './life-herd.js';
import { Meadow, Bed } from './life-bed.js';
import { Reef, reefShare } from './life-reef.js';
import { Seabed } from './seabed.js';
import { Shoal } from './life-fish.js';
import { Flock } from './life-air.js';
import { Glow } from './life-glow.js';
const tick = () => new Promise((r) => setTimeout(r)), three = (f) => [0, 1, 2].map(f), skins = new Map();
const seaShapes = () => [...['salema', 'bream', 'wrasse', 'chromis', 'grouper', 'garfish'].map((n) => three((l) => fish(n, l))), three(turtle), three(octopus), three((l) => fish('anthias', l))];
const airShapes = () => [three((l) => bird('gull', l)), three(gullSit), three(shag), three((l) => bird('swift', l)), three(butterfly), three(dragonfly), three(lizard), three(crab)];
async function skin(ctx, names) { const k = names === SEA_SKIN ? 'sea' : 'air'; if (!skins.has(k)) skins.set(k, paint(names, Math.min(8, ctx.quality.aniso))); return skins.get(k); }
// Warm walls for lizards, found by looking at the houses from outside; rocks beside the paths as a second choice.
function warmWalls(ctx, parts) {
  const L = ctx.layout, hf = ctx.heightfield, out = [], ray = new THREE.Raycaster(), a = new THREE.Vector3(), b = new THREE.Vector3(), roots = [parts.buildings?.object, parts.terrain?.object].filter(Boolean), nm = new THREE.Matrix3();
  const cast = (x, y, z, dx, dy, dz, far, only) => { a.set(x, y, z); b.set(dx, dy, dz).normalize(); ray.set(a, b); ray.far = far; ray.layers.enableAll(); let best = null; for (const o of only) { o.updateMatrixWorld(true); let H = []; try { H = ray.intersectObject(o, true); } catch { H = []; } for (const h of H) if (h.face && h.object.visible && (!best || h.distance < best.distance)) best = h; } if (!best) return null; const n = b.clone().copy(best.face.normal).applyNormalMatrix(nm.getNormalMatrix(best.object.matrixWorld)).normalize(); if (n.dot(ray.ray.direction) > 0) n.negate(); return { x: best.point.x, y: best.point.y, z: best.point.z, nx: n.x, ny: n.y, nz: n.z }; };
  const B = parts.buildings?.object ? [parts.buildings.object] : []; if (B.length) for (const [id, sides] of [['captain', [[0, -1, 1.7], [0, -1, -3.1], [1, 0, 1.2], [-1, 0, -1.4]]], ['boathouse', [[1, 0, 1], [0, 1, 0.6]]], ['hut', [[0, -1, 1.6]]], ['chapel', [[1, 0, 1], [0, -1, 1.7]]], ['villa', [[0, -1, 3]]]]) { const h = L.HOUSES.find((q) => q.id === id), c = Math.cos(h.yaw), s = Math.sin(h.yaw), R = Math.max(h.w, h.l) / 2 + 5; for (const [u, v, off] of sides) { const lx = u * R + (v ? off : 0), lz = v * R + (u ? off : 0), x = h.x + lx * c + lz * s, z = h.z - lx * s + lz * c, q = cast(x, h.y + 1.25, z, -(u * c + v * s), 0, -(-u * s + v * c), R + 3, B); if (q && Math.abs(q.ny) < 0.5) out.push(q); } }
  { const T = L.TERRACE; for (const ang of [0.5, 1.5, 2.5]) { const R = T.r + 4, x = T.x + Math.sin(ang) * R, z = T.z + Math.cos(ang) * R, q = B.length ? cast(x, T.y - 0.75, z, -Math.sin(ang), 0, -Math.cos(ang), 9, B) : null; if (q && Math.abs(q.ny) < 0.6) out.push(q); } }
  for (const [x0, z0] of [[-104, 205], [-186, 150], [20, -216], [170, 258]]) for (let k = 0; k < 40; k++) { const x = x0 + Math.cos(k * 2.4) * (2 + k * 0.12), z = z0 + Math.sin(k * 2.4) * (2 + k * 0.12); if (hf.heightAt(x, z) > 1 && L.isClear(x, z)) { hf.normalAt(x, z, b, 0.5); out.push({ x, y: hf.heightAt(x, z), z, nx: b.x, ny: b.y, nz: b.z, ground: true }); break; } } return out;
}
export async function createWorld(ctx, { parts = {} } = {}) {
  const U = ctx.uniforms, group = new THREE.Group(); group.name = 'life'; const seaSkin = await skin(ctx, SEA_SKIN), airSkin = await skin(ctx, AIR_SKIN); await tick();
  const share = reefShare(ctx.quality.veg), room = Math.round(2800 * share), bed = new Bed(ctx, { room }); await tick(); const meadow = new Meadow(ctx); await tick();
  const sea = new Herd(ctx, SEA, seaShapes(), 620, herdMaterial(ctx, SEA, seaSkin), { name: 'sea', shadow: ctx.quality.shadow > 0 }); await tick(); const air = new Herd(ctx, AIR, airShapes(), 80, herdMaterial(ctx, AIR, airSkin), { name: 'air', shadow: ctx.quality.shadow > 0 }); await tick();
  const shoal = new Shoal(ctx, sea, bed), reef = new Reef({ land: new Seabed(ctx.ground, ctx.layout), herd: bed.herd, base: bed.base, room, fish: shoal, share }), flock = new Flock(ctx, air, { shags: bed.shags }), glow = new Glow(ctx); group.add(bed.herd.mesh, sea.mesh, air.mesh, meadow.object); await tick();
  const D = shoal.D, eye = new Float32Array(6), last = new THREE.Vector3(1e9, 0, 0), stat = { tris: 0, cpu: 0 }; let n = 0, m = 0; const put = (q) => { const P = flock.P; if (q.y < 0.4 && n < 4) { D[n * 3] = q.x; D[n * 3 + 1] = Math.min(q.y, -0.1); D[n * 3 + 2] = q.z; n++; } if (m < 3) { P[m * 3] = q.x; P[m * 3 + 1] = q.y; P[m * 3 + 2] = q.z; m++; } }; let ready = false, moved = true, found = 0;
  // Looks for what others have built once everything stands: heights of buoys and jetty, walls for lizards.
  const settle = () => { ready = true; const W = warmWalls(ctx, parts); flock.setWalls(W); flock.lizards.forEach((l, i) => (l.ground = !!W[i].ground)); api.seats(); };
  const api = { object: group, overlay: glow.object, colliders: [], meadow, bed, reef, shoal, flock, stat, gulls: flock.gulls,
    // Places for gulls. Buoys and masts move, so the bird follows the node that the boats module gives them.
    seats() { const B = parts.boats?.object, N = B ? B.children.filter((o) => o.name) : []; found = B ? 2 : 1; for (const q of flock.perches) { if (q.ground) q.y = ctx.heightfield.heightAt(q.x, q.z); else if (q.mast) { const o = N.find((k) => k.name === 'sloop' && Math.hypot(k.position.x - q.x, k.position.z - q.z) < 3); if (o) { q.node = o; q.y = q.top = 12.23; q.back = -0.55; } } else if (!q.buoy) q.y = q.base; else { const o = N.find((k) => /buoy/.test(k.name) && Math.hypot(k.position.x - q.x, k.position.z - q.z) < 1.5); if (o) { q.node = o; q.top = { yellow: 0.72, bell: 2.655 }[q.buoy] || 0.385; q.y = q.top; } else q.y = null; } } },
    addPerch(x, y, z) { flock.perches.push({ x, y, z, by: -1 }); },
    /** Gulls that live elsewhere: { gulls: how many, seated: how many of them sit at first, haunts: [x, height, z, radius][], perches: [x, z][] }, on the ground there. */
    colony(ground, birds) {
      const herd = new Herd(ctx, AIR, airShapes().slice(0, 2), birds.gulls + 52, herdMaterial(ctx, AIR, airSkin), { name: 'colony', shadow: ctx.quality.shadow > 0 }), own = new Flock({ ...ctx, ground }, herd, { colony: birds }); let time = 0;
      return { object: herd.mesh, flock: own, update(dt) { const e = ctx.camera.position; time += dt; own.P[0] = e.x; own.P[1] = e.y - 0.9; own.P[2] = e.z; own.np = 1; own.step(Math.min(dt, 0.1), time); aim(ctx); herd.begin(); own.show(ctx.camera, e.y < -1.2); herd.end(true); }, dispose() { herd.mesh.removeFromParent(); herd.mesh.dispose(); herd.mesh.geometry.dispose(); herd.mesh.material.dispose(); } };
    },
    setGlow: (k) => glow.set(k), startle(x, y, z, r = 4) { shoal.startle(x, y, z, r); flock.startle(x, y, z, r); },
    update(dt, time, env) {
      const t0 = performance.now(), cam = ctx.camera, e = cam.position, under = e.y < 0; if (!ready || (found < 2 && parts.boats)) ready ? api.seats() : settle(); const first = dt > 0 || !ctx.view;
      if (first) { n = m = 0; const P = flock.P, pl = env?.player?.pos; if (pl && Math.hypot(pl.x - e.x, pl.z - e.z) < 60) { put(pl); if (env.others) for (let i = 0; i < env.others.length; i++) put(env.others[i]); } shoal.np = n; const out = !pl || Math.hypot(pl.x - e.x, pl.y - e.y, pl.z - e.z) > 0.9; if ((under || !n) && n < 4 && out) { D[n * 3] = e.x; D[n * 3 + 1] = Math.min(e.y, -0.1); D[n * 3 + 2] = e.z; n++; if (!shoal.np) shoal.np = n; } if (!m) { P[0] = e.x; P[1] = e.y - 0.9; P[2] = e.z; m = 1; } shoal.nd = n; flock.np = m; flock.hour = ctx.sky?.time ?? 12; const k = Math.min(dt, 0.1); if (e.y < 30) shoal.step(k, time); flock.step(k, time, env, parts.water); flock.warm = true; moved = true; last.copy(e); }
      aim(ctx); const sun = U.uSunDir.value.y > 0.1 || U.uNight.value > 0.6; sea.begin(); shoal.show(cam, !under, sun); sea.end(moved); air.begin(); flock.show(cam, e.y < -1.2); air.end(moved); moved = false; let nd = 0; for (let i = 0; i < shoal.nd && nd < 2; i++) { eye[nd * 3] = D[i * 3]; eye[nd * 3 + 1] = D[i * 3 + 1]; eye[nd * 3 + 2] = D[i * 3 + 2]; nd++; } meadow.update(cam, eye, under ? nd : 0, !under); reef.update(e, !under, env?.solid); bed.herd.begin(); bed.update(cam, !under); reef.show(cam, !under); bed.herd.end(false); glow.update(cam);
      stat.tris = Math.round(sea.main.tris + (sea.near?.tris || 0) + air.main.tris + (air.near?.tris || 0) + bed.herd.main.tris + meadow.tris); stat.cpu += (performance.now() - t0 - stat.cpu) * 0.05;
    },
    dispose() { for (const h of [sea, air, bed.herd]) { h.mesh.dispose(); h.mesh.geometry.dispose(); h.mesh.material.dispose(); } meadow.dispose(); } };
  // What can be drawn into the logbook: the nearest example to a place (or to the camera), as a point that is reused.
  const point = () => ({ x: 0, y: 0, z: 0 }), pick = (list, far) => { const o = point(); return (p = ctx.camera.position) => { let b = far, hit = false; list((x, y, z) => { const d = Math.hypot(x - p.x, y - p.y, z - p.z); if (d < b) { b = d; hit = true; o.x = x; o.y = y; o.z = z; } }); return hit ? o : null; }; };
  api.subjects = { octopus: pick((f) => shoal.octo.forEach((q) => f(q.x, q.y + 0.08, q.z)), 30), turtle: pick((f) => f(shoal.turtle.x, shoal.turtle.y, shoal.turtle.z), 60), gull: pick((f) => { for (const g of flock.gulls) if (g.sitting) f(g.pos.x, g.pos.y + 0.2, g.pos.z); }, 60), star: pick((f) => { for (const s of bed.stars) f(s[1], s[2] + 0.03, s[3]); }, 20), lizard: pick((f) => { for (const l of flock.lizards) f(l.x, l.y, l.z); }, 20), shag: pick((f) => { for (const s of flock.shags) f(s.x, s.y + 0.5, s.z); }, 60) }; return api;
}
