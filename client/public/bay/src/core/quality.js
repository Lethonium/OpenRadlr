// Picture settings. A level (PRESETS) names a value for each of them (F); getQuality() turns it into the flat numbers the engine reads.
// js/bay/ picks the level for OpenRadlr's own.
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
const all = (v, x = {}) => Object.fromEntries(Object.keys(F).map((id) => [id, x[id] ?? v]));
const PRESETS = {
  low: all('low', { contact: 'off', shafts: 'off', glow: 'medium' }),
  medium: all('medium'),
  high: all('high'),
  ultra: all('ultra', { water: 'high', contact: 'high', shafts: 'high', glow: 'high' }),
  mobile: all('l2', { reflections: 'off', contact: 'off', shafts: 'off', glow: 'off' }), // phones and tablets draw in one go (lean.js), with values of their own
};
export function getQuality(name) {
  const n = Object.hasOwn(PRESETS, name) ? name : 'high', lean = n === 'mobile';
  return Object.assign({ name: n, lean, taa: !lean, samples: { low: 0, medium: 2 }[n] ?? 4 }, ...Object.entries(PRESETS[n]).map(([id, value]) => F[id][value]));
}
