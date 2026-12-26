// What grows on Beach Island and on the islet that carries the stone bridges: grass on the foremost dunes, pines that the wind has bent behind them, open
// pine wood with a view on the ridge, scrub on the cape, dry meadows with single trees on the plain. Forest Island's wood goes on over its own tail.
import { clamp, lerp, makeNoise, smoothstep } from '../../core/noise.js';
import { FLATS, nearSand, sandy } from '../../island/beachLand.js';
import { islandAt, shoreDist } from '../../island/coast.js';
import { nearRoad } from '../../island/roads.js';
import { withForest } from '../forest/wood.js';
const N = makeNoise(977);

const onBeach = (x, z) => islandAt(x, z) === 'beach';
/** 0...1 how open to the sea wind a place is. */
const exposed = (x, z) => smoothstep(44, 12, shoreDist(x, z) + 10 * N.n2(x * 0.03, z * 0.03));
/** 0...1 how open the wood is: wide glades, wider than those of Forest Island. */
const glade = (x, z) => smoothstep(0.02, 0.3, N.fbm(x * 0.0095 + 11, z * 0.0095, 2));
/** 0...1 on the low, bare north: the cape with the lighthouse. */
const cape = (x, z) => smoothstep(-40, -170, z) * smoothstep(1840, 1700, x);
/** 0...1 on one of the level grounds: the salt pans, the farm's plain, the harbour. */
const flat = ([fx, fz, r]) => (x, z) => smoothstep(1.35, 0.95, Math.hypot(x - fx, z - fz) / r + 0.18 * N.n2(x * 0.02, z * 0.02));
const [pans, plain, harbour] = FLATS.map(flat);
/** Metres behind the edge of the dry sand, or null away from the beaches. */
const behind = (x, z) => { const sand = nearSand(x, z); return sand && sand.own > 0.3 ? sand.d - sand.beach.wide : null; };
/** 0...1 how much a dune is held by woody plants: the foremost row by grass alone. */
const held = (x, z) => { const d = behind(x, z); return d === null ? 1 : smoothstep(26, 62, d); };

/** Grass on the dunes, close on their crests and thin where the wind blows out the hollows between them. */
export function dune(x, z, h) {
  if (h < 2.2) return 0; const d = behind(x, z); if (d === null) return 0;
  return smoothstep(-5, 5, d + 4 * N.n2(x * 0.06, z * 0.06)) * smoothstep(2.2, 3, h) * smoothstep(-0.32, 0.18, N.fbm(x * 0.055, z * 0.055 + 3, 2) + 0.09 * (h - 4)) * lerp(1, 0.4, smoothstep(40, 80, d)) * smoothstep(0.2, 0.5, sandy(x, z, h));
}
/** Rows of olives and almonds have their place in the farm's layout; the wild wood keeps out of all level ground. */
const wild = (x, z) => 1 - Math.max(pans(x, z), 0.97 * plain(x, z), 0.9 * harbour(x, z));

const beach = {
  wood: (x, z, h) => 0.9 * clamp((1 - 0.86 * glade(x, z)) * lerp(1, 0.45, exposed(x, z)) * lerp(1, 0.06, cape(x, z)) * wild(x, z) * held(x, z) * lerp(1, 0.55, sandy(x, z, h))),
  scrub: (x, z, h) => clamp(0.42 + 0.6 * N.fbm(x * 0.03 + 20, z * 0.03, 3) + 0.3 * exposed(x, z)) * lerp(1, 0.32, plain(x, z)) * lerp(1, 0.3, pans(x, z)) * lerp(1, 0.4, harbour(x, z)) * held(x, z) * lerp(1, 0.6, sandy(x, z, h)),
  stony: (x, z, h) => clamp(0.08 + 0.55 * N.fbm(x * 0.017 + 9, z * 0.017, 3) + 0.5 * cape(x, z) + 0.22 * exposed(x, z)) * lerp(1, 0.25, Math.max(plain(x, z), pans(x, z), harbour(x, z))) * held(x, z) * (1 - sandy(x, z, h)),
  green: (x, z, h) => lerp(1, 0.12, sandy(x, z, h)) * lerp(1, 0.35, pans(x, z)) * lerp(1, 0.8, cape(x, z)),
  oaks: (x, z) => clamp(0.12 + 0.35 * N.fbm(x * 0.008 + 60, z * 0.008, 2) + 0.75 * plain(x, z)),
  tall: (x, z, h) => lerp(1.05, 1.3, smoothstep(40, 150, shoreDist(x, z))) * lerp(1, 0.62, Math.max(exposed(x, z), 0.8 * cape(x, z))) * lerp(1, 0.86, sandy(x, z, h)),
  seen: () => [30, 150], apart: (x, z) => (nearRoad(x, z, 45) ? 0.72 : 1), closed: (x, z) => 0.45 * (1 - glade(x, z)) * (1 - exposed(x, z)) * (1 - cape(x, z)),
  wind: (x, z) => clamp(0.9 * exposed(x, z) + 0.35 * cape(x, z)), clad: () => 0, sandy, dune,
};
/** Bridge Island and the other islets: a few bent pines over low scrub and grey rock. */
const islet = {
  ...beach, wood: (x, z) => 0.3 * smoothstep(8, 26, shoreDist(x, z)) * smoothstep(-0.1, 0.25, N.fbm(x * 0.02, z * 0.02 + 8, 2)), scrub: (x, z) => clamp(0.62 + 0.5 * N.fbm(x * 0.04, z * 0.04, 2)), stony: (x, z) => clamp(0.35 + 0.5 * N.fbm(x * 0.02 + 9, z * 0.02, 3)),
  green: () => 0.85, oaks: () => 0.15, tall: () => 0.72, closed: () => 0, wind: () => 0.85, sandy: () => 0, dune: () => 0,
};
const own = Object.fromEntries(Object.keys(beach).map((kind) => [kind, (x, z, h) => (onBeach(x, z) ? beach : islet)[kind](x, z, h)]));
/** Part of an area's layout (island/areaLayout.js): all of this, and Forest Island's wood where that reaches into the square. */
export const withBeach = () => ({ ...withForest(own), sandy: own.sandy, dune: own.dune });
