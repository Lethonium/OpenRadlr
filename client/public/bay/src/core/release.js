// A renderer leaves a listener on every shape, picture and material it has drawn. Whatever outlives a world (parts that several worlds share)
// would keep its renderer that way, and with it the whole world. So all those meetings are noted here and undone when the world is left.
import * as THREE from '../../lib/three.module.min.js';
let met = new Set(), sweepAt = 4096; const P = THREE.EventDispatcher.prototype, add = P.addEventListener;
if (!P.noted) { P.noted = true; P.addEventListener = function (type, f) { if (type === 'dispose' && !this._met) { Object.defineProperty(this, '_met', { value: true, configurable: true, writable: true }); met.add(new WeakRef(this)); if (met.size > sweepAt) sweep(); } return add.call(this, type, f); }; }
export function release() { const L = met; met = new Set(); let n = 0; for (const w of L) { const o = w.deref(); if (!o) continue; o._met = false; try { o.dispatchEvent({ type: 'dispose' }); n++; } catch (e) { console.warn('release', e.message); } } return n; }
// Notes on what is gone meanwhile are thrown away now and then, so they do not pile up over a long ride.
function sweep() { for (const w of met) if (!w.deref()) met.delete(w); sweepAt = Math.max(4096, met.size * 2); }
export const metCount = () => met.size; // for tests
