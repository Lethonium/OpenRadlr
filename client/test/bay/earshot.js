/** The sound of the islands without a sound card: which recordings are played, where one stands. */
import { BayAudio } from "../../public/bay/src/assets/audio-bay.js";

/** An audio context whose nodes do nothing. */
function silentContext() {
  const param = () => new Proxy({ value: 0 }, { get: (p, k) => (k === "value" ? p.value : () => {}), set: (p, k, v) => { p[k] = v; return true; } });
  const node = () => { const own = {}; return new Proxy(own, { get: (n, k) => (k in n ? n[k] : ["connect", "disconnect", "start", "stop"].includes(k) ? () => {} : k === "setPosition" || k === "setOrientation" ? undefined : (n[k] = param())), set: (n, k, v) => { n[k] = v; return true; } }); };
  return new Proxy({ currentTime: 0, sampleRate: 48000, state: "running", destination: node(), listener: node() }, { get: (c, k) => (k in c ? c[k] : typeof k === "string" && k.startsWith("create") ? node : undefined) });
}

/** Stands at a place for some seconds and writes down what is played: { key, pos, gain }[], and how loud each loop became. */
export function standAt([x, y, z], { land, places, seconds = 60, hour = 12, wind = 0.5, ...more }) {
  const audio = new BayAudio({ land, places, context: silentContext(), bank: {} }), played = [], loops = {};
  audio.play = (key, { pos = null, gain = 1 } = {}) => { played.push({ key, pos, gain }); return null; }; audio.tone = (key, midi, { pos = null, gain = 1 } = {}) => { played.push({ key, pos, gain }); return null; };
  for (const [name, layer] of Object.entries(audio.L)) { const set = layer.set.bind(layer); layer.set = (v, ...rest) => { loops[name] = Math.max(loops[name] ?? 0, v); return set(v, ...rest); }; }
  const state = { listener: { pos: { x, y, z }, forward: { x: 0, y: 0, z: -1 }, up: { x: 0, y: 1, z: 0 } }, mode: "walk", speed: 0, underwater: false, trees: 0, wind, hour, inBoat: false, piece: "", ...more };
  for (let t = 0; t < seconds; t += 0.09) { audio.clock = t; audio.update(0.09, state); audio.tick(t); }
  return { played, loops, heard: new Set(played.map((p) => p.key)) };
}
