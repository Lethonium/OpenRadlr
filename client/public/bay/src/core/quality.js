// Picture settings. Every setting is one row of OPTIONS; low, medium, high and ultra are only named sets of them (PRESETS).
// getQuality() turns the name of a preset into the flat numbers the engine reads; js/bay/ picks the preset for OpenRadlr's quality level.
// maxPx = most pixels of the finished picture: a 5K display has 13 million, and the browser enlarges a smaller picture at no cost.
// dpr = highest output pixel ratio, scale = share of it that is really rendered before temporal upscaling (changes with the load).
const F = { // what each value means for the engine
  sharpness: { low: { maxPx: 1.6e6, dpr: 1.25, scale: 0.55, minScale: 0.42, blurTaps: 5 }, medium: { maxPx: 3.0e6, dpr: 1.5, scale: 0.6, minScale: 0.45, blurTaps: 8 }, high: { maxPx: 5.6e6, dpr: 2, scale: 0.6, minScale: 0.5, blurTaps: 12 }, ultra: { maxPx: 9e6, dpr: 2, scale: 0.77, minScale: 0.5, blurTaps: 12 },
    l1: { maxPx: 0.75e6, dpr: 1.5, scale: 1, minScale: 0.6 }, l2: { maxPx: 1.2e6, dpr: 2, scale: 1, minScale: 0.6 }, l3: { maxPx: 2.1e6, dpr: 2.5, scale: 1, minScale: 0.6 } }, // l1, l2, l3: the lean way of drawing (lean.js)
  // shadowEvery = frames over which the shadows of everything that stands still are renewed; people, boats and animals are always drawn fresh
  shadows: { low: { shadow: 1024, shadowExtent: 45, shadowEvery: 6, shadowTaps: 1 }, medium: { shadow: 2048, shadowExtent: 50, shadowEvery: 4, shadowTaps: 4 }, high: { shadow: 4096, shadowExtent: 60, shadowEvery: 4, shadowTaps: 4 }, ultra: { shadow: 4096, shadowExtent: 75, shadowEvery: 3, shadowTaps: 4 },
    l1: { shadow: 1024, shadowExtent: 32, shadowEvery: 12, shadowTaps: 1 }, l2: { shadow: 1024, shadowExtent: 32, shadowEvery: 8, shadowTaps: 4 }, l3: { shadow: 2048, shadowExtent: 45, shadowEvery: 8, shadowTaps: 4 } },
  // mirrorEvery = frames between two mirror pictures while the camera is calm; the picture in between is looked up from where it was taken
  reflections: { off: { reflect: 0, mirrorEvery: 1 }, low: { reflect: 0.3, mirrorEvery: 3 }, medium: { reflect: 0.42, mirrorEvery: 2 }, high: { reflect: 0.5, mirrorEvery: 2 }, ultra: { reflect: 0.7, mirrorEvery: 1 } },
  water: { low: { water: 0 }, medium: { water: 1 }, high: { water: 2 }, l1: { water: 0, probe: 0, probeEvery: 30 }, l2: { water: 1, probe: 256, probeEvery: 11 } },
  contact: { off: { ao: 0 }, medium: { ao: 1 }, high: { ao: 2 } },
  shafts: { off: { rays: 0 }, medium: { rays: 1 }, high: { rays: 2 } },
  glow: { off: { glow: 0 }, medium: { glow: 1 }, high: { glow: 2 } },
  plants: { low: { veg: 0.35 }, medium: { veg: 0.65 }, high: { veg: 1 }, ultra: { veg: 1.4 }, l1: { veg: 0.12 }, l2: { veg: 0.22 }, l3: { veg: 0.35 } },
  // lod = factor on the distance at which finer versions of trees, rocks and houses are used
  detail: { low: { detail: 0.4, aniso: 2, lod: 0.7 }, medium: { detail: 0.7, aniso: 4, lod: 1 }, high: { detail: 1, aniso: 8, lod: 1 }, ultra: { detail: 1.3, aniso: 16, lod: 1 }, l1: { detail: 0.3, aniso: 2, lod: 0.4, lamps: 1 }, l2: { detail: 0.35, aniso: 4, lod: 0.55, lamps: 2 }, l3: { detail: 0.4, aniso: 4, lod: 0.75, lamps: 2 } },
};
const O = (id, label, live, values, note) => ({ id, label, note, live, values });
export const OPTIONS = [
  O('sharpness', 'Sharpness', true, [['low', 'Soft'], ['medium', 'Normal'], ['high', 'Sharp'], ['ultra', 'Very sharp']], 'How many pixels are drawn. Costs the most of all.'),
  O('shadows', 'Shadows', true, [['low', 'Simple'], ['medium', 'Good'], ['high', 'Fine'], ['ultra', 'Fine and far']], 'How crisp shadows are, and how far away they stay crisp.'),
  O('reflections', 'Reflections', true, [['off', 'Sky only'], ['low', 'Simple'], ['medium', 'Good'], ['high', 'Fine'], ['ultra', 'Finest']], 'Shore, boats and people mirrored in the water.'),
  O('water', 'Water', true, [['low', 'Simple'], ['medium', 'Good'], ['high', 'Fine']], 'Small ripples and the light under the surface.'),
  O('contact', 'Contact shadows', true, [['off', 'Off'], ['medium', 'Simple'], ['high', 'Fine']], 'Soft darkening in corners and under things.'),
  O('shafts', 'Light in the air', true, [['off', 'Off'], ['medium', 'Simple'], ['high', 'Fine']], 'Beams of sunlight between trees and houses.'),
  O('glow', 'Glow', true, [['off', 'Off'], ['medium', 'Simple'], ['high', 'Fine']], 'Halo around lamps, fire and the sun.'),
  O('plants', 'Plants', false, [['low', 'Few'], ['medium', 'Some'], ['high', 'Many'], ['ultra', 'Lush']], 'How much grows on the ground. Loads the world again.'),
  O('detail', 'Details', false, [['low', 'Few'], ['medium', 'Some'], ['high', 'Many'], ['ultra', 'All']], 'Fine parts of houses, rocks and boats, and how far away they are drawn. Loads the world again.'),
];
// Phones and headsets draw in one go (lean.js). They have fewer settings, with their own values.
const LEAN = ['mobile', 'vr'], LEAN_OPTIONS = [
  O('sharpness', 'Sharpness', true, [['l1', 'Soft'], ['l2', 'Normal'], ['l3', 'Sharp']], 'How many pixels are drawn. Costs the most of all.'),
  O('shadows', 'Shadows', true, [['l1', 'Simple'], ['l2', 'Good'], ['l3', 'Fine']], 'How crisp shadows are, and how far they reach.'),
  O('water', 'Water', true, [['l1', 'Simple'], ['l2', 'Good']], 'Small ripples, foam and mirrored shores.'),
  O('plants', 'Plants', false, [['l1', 'Few'], ['l2', 'Some'], ['l3', 'Many']], 'How much grows on the ground. Loads the world again.'),
  O('detail', 'Details', false, [['l1', 'Few'], ['l2', 'Some'], ['l3', 'Many']], 'Fine parts, and how far away they are drawn. Loads the world again.'),
];
export const isLean = (name) => LEAN.includes(name);
// The options that make sense for the running quality. A headset has its own idea of sharpness.
export const optionsFor = (q) => (!q?.lean ? OPTIONS : q.name === 'vr' ? LEAN_OPTIONS.filter((o) => o.id !== 'sharpness') : LEAN_OPTIONS);
const all = (v, x = {}) => Object.fromEntries(OPTIONS.map((o) => [o.id, x[o.id] ?? v]));
export const PRESETS = {
  low: all('low', { contact: 'off', shafts: 'off', glow: 'medium' }),
  medium: all('medium'),
  high: all('high'),
  ultra: all('ultra', { water: 'high', contact: 'high', shafts: 'high', glow: 'high' }),
  mobile: all('l2', { reflections: 'off', contact: 'off', shafts: 'off', glow: 'off', plants: 'l2' }),
  vr: all('l2', { shadows: 'l1', reflections: 'off', contact: 'off', shafts: 'off', glow: 'off', plants: 'l2' }),
};
const NAMES = Object.keys(PRESETS), nameOf = (n) => (NAMES.includes(n) ? n : 'high'), known = (id, v) => !!F[id] && Object.hasOwn(F[id], v);
// Only what exists and differs from the preset survives, so old or broken entries do no harm.
export function cleanOptions(name, over) { const P = PRESETS[nameOf(name)], out = {}; if (over && typeof over === 'object') for (const o of OPTIONS) if (typeof over[o.id] === 'string' && known(o.id, over[o.id]) && over[o.id] !== P[o.id]) out[o.id] = over[o.id]; return out; }
// { option: value } of everything
export function getSettings(name, over) { return { ...PRESETS[nameOf(name)], ...cleanOptions(name, over) }; }
export function presetOf(set) { return NAMES.find((n) => OPTIONS.every((o) => PRESETS[n][o.id] === set?.[o.id])) || 'custom'; }
export function getQuality(name, over) { const n = nameOf(name), set = getSettings(n, over), q = { name: n, lean: isLean(n), set, built: { ...set }, taa: !isLean(n), samples: { low: 0, medium: 2 }[n] ?? 4 }; for (const o of OPTIONS) Object.assign(q, F[o.id][set[o.id]]); if (n === 'vr') Object.assign(q, { xrScale: 0.9, foveation: 0.5 }); return q; }
export const QUALITY = Object.fromEntries(NAMES.map((n) => [n, getQuality(n)]));
// Changes one live setting while the world runs. W = the world (or { ctx, pipes, water, resize, pacer }). Returns false when the world has to be loaded again for it.
export function applyOption(W, id, value) {
  const o = OPTIONS.find((x) => x.id === id), q = W.ctx.quality; if (!o || !known(id, value)) return false; q.set[id] = value; if (!o.live) return false; Object.assign(q, F[id][value]);
  if (id === 'sharpness') { W.pacer?.limits?.(); for (const p of W.pipes || [W.ctx.pipeline]) p.setScale(q.scale); W.resize?.(); }
  else if (id === 'shadows') W.ctx.sky.setQuality(q); else if (id === 'reflections' || id === 'water') W.water?.setQuality?.(q);
  return true;
}
// Several at once, for a preset chosen in the menu. Returns the options that need a rebuild.
export function applyAll(W, set) { return OPTIONS.filter((o) => W.ctx.quality.set[o.id] !== set[o.id] && !applyOption(W, o.id, set[o.id])).map((o) => o.id); }
