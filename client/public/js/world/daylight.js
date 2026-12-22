/**
 * Time-of-day presets and the environment (sun, moon, sky, fog, exposure)
 * they make for a season. Pure: colours in, colours out.
 *
 * A preset's `sun` points towards the key light the adapter lights riders
 * and scenery with. At night that key is the moon; the real sun is below
 * the horizon (see `environmentAt`).
 */

import { precipitationAt } from "./weather.js";

const normalize = (v) => {
  const len = Math.hypot(v[0], v[1], v[2]);
  return len > 0 ? [v[0] / len, v[1] / len, v[2] / len] : [0, 0, 0];
};

export const TIME_PRESETS = Object.freeze({
  day: {
    label: "Day", // i18n-ok (English id label; the UI translates by mode)
    sun: normalize([0.55, 0.62, 0.32]),
    sunColor: [1.0, 0.94, 0.82],
    // Deeper than the reference's #2d7ad8 / #bfe3ff: ACES and the grade's warm tint
    // pull a pale sky to grey, so these come out as a clear blue.
    zenith: [0.08, 0.34, 0.8],
    horizon: [0.56, 0.78, 1.0],
    ground: [0.48, 0.42, 0.28],
    cloudTint: [1, 1, 1],
    fog: [260, 4200],
    shadowStrength: 0.62,
  },
  golden: {
    label: "Golden hour", // i18n-ok (English id label; the UI translates by mode)
    sun: normalize([0.8, 0.2, 0.3]),
    sunColor: [1.0, 0.72, 0.45],
    zenith: [0.33, 0.45, 0.72],
    horizon: [0.98, 0.79, 0.6],
    ground: [0.42, 0.33, 0.25],
    cloudTint: [1.0, 0.86, 0.72],
    fog: [220, 3600],
    shadowStrength: 0.68,
  },
  dusk: {
    label: "Dusk", // i18n-ok (English id label; the UI translates by mode)
    sun: normalize([-0.7, 0.16, 0.45]),
    sunColor: [1.0, 0.6, 0.42],
    zenith: [0.3, 0.33, 0.55],
    horizon: [0.9, 0.58, 0.5],
    ground: [0.4, 0.33, 0.36],
    cloudTint: [0.98, 0.72, 0.68],
    fog: [200, 3200],
    shadowStrength: 0.5,
  },
  night: {
    label: "Night", // i18n-ok (English id label; the UI translates by mode)
    // The key light is the moon, high in the south-west.
    sun: normalize([-0.4, 0.7, 0.35]),
    sunColor: [0.56, 0.66, 1.0],
    zenith: [0.03, 0.06, 0.17],
    horizon: [0.06, 0.11, 0.25],
    ground: [0.1, 0.13, 0.25],
    cloudTint: [0.18, 0.22, 0.34],
    fog: [120, 2400],
    shadowStrength: 0.3,
  },
});

export const TIME_MODES = Object.freeze(["auto", "day", "golden", "dusk", "night"]);

/** Picks a preset for a local hour (0–24) when the mode is "auto". */
export function presetForHour(hour) {
  if (hour >= 6.5 && hour < 8.5) return "golden";
  if (hour >= 8.5 && hour < 17.5) return "day";
  if (hour >= 17.5 && hour < 19.5) return "golden";
  if (hour >= 19.5 && hour < 21) return "dusk";
  return "night";
}

export function resolvePreset(mode, date = new Date()) {
  const key = mode === "auto" ? presetForHour(date.getHours() + date.getMinutes() / 60) : mode;
  return { key, ...(TIME_PRESETS[key] ?? TIME_PRESETS.day) };
}

/**
 * A time preset with the biome's optional overrides for that time of day, and
 * the lens's haze applied to the fog. A biome only overrides what it needs:
 * the sun stays where the time of day put it, while the sky, bounce light,
 * tint and visibility can all change with the season.
 */
export function resolvedLight(preset, biome, haze = 1) {
  const merged = { ...preset, ...(biome?.light?.[preset.key] ?? {}) };
  return { ...merged, fog: merged.fog.map((f) => f * haze) };
}

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const linear = (rgb) => Object.freeze(rgb.map(toLinear));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/**
 * How each look is lit in the world scene, from the reference (its hemisphere light is 0.6 of the table's value
 * plus an environment map of the sky at 0.6, which the scene has no map for; the hemisphere here carries both): the exposure
 * (night is lifted), the key and the hemisphere's strength and sky colour
 * (sRGB; the zenith is far too dark and blue to light a night, and the day
 * sky is brighter and whiter than its zenith), and the exponential-squared
 * fog's density per metre, about 2% of the view left at twelve kilometres by day. `bounce` is how
 * many times the ground's own colour lights what faces away from the sky: the sunlit land all round throws light back,
 * without which shaded walls, kerbs and crowns read as black.
 */
export const LOOKS = Object.freeze({
  day: Object.freeze({ exposure: 1.05, sun: 3.1, hemi: 0.95, hemiSky: [0.84, 0.93, 1.0], bounce: 3, fog: 0.00016 }),
  golden: Object.freeze({ exposure: 1.05, sun: 2.6, hemi: 0.9, hemiSky: [1.0, 0.82, 0.67], bounce: 2.4, fog: 0.0002 }),
  dusk: Object.freeze({ exposure: 1.1, sun: 2.0, hemi: 0.6, hemiSky: [0.62, 0.5, 0.62], bounce: 1.5, fog: 0.00024 }),
  night: Object.freeze({ exposure: 1.5, sun: 1.8, hemi: 1.4, hemiSky: [0.25, 0.36, 0.62], bounce: 1, fog: 0.00026 }),
});
/** Winter's air is hazier (the reference adds as much again), and the fog leans this far towards the sky's top colour. */
const WINTER_FOG = 1.8;
const FOG_SKY_MIX = 0.15;

/** How overcast each kind of weather is at full strength, how far cloud cuts the sun, and the grey it pulls the sky towards (linear). */
const OVERCAST = Object.freeze({ showers: 0.5, rain: 0.8, storm: 1, snow: 0.7 });
const SUN_DIM = 0.75;
const MAX_GREY = 0.6;
/** Under cloud the sky carries more of the light (its share grows by this much) and the sun turns to this cool white (linear), by this much. */
const SKY_FILL = 0.5;
const OVERCAST_SUN = Object.freeze([0.7, 0.82, 1].map(toLinear));
const SUN_COOL = 0.6;
const OVERCAST_GREY = Object.freeze([0.5, 0.54, 0.6].map(toLinear));

/**
 * @typedef {object} Environment
 * @property {string} key time-of-day preset key
 * @property {number[]} sun unit vector towards the sun, y up
 * @property {number[]} moon unit vector towards the moon, y up
 * @property {number} night 0 by day, 1 at night
 * @property {number[]} sunColor linear RGB
 * @property {number[]} skyTop linear RGB
 * @property {number[]} skyHorizon linear RGB
 * @property {number[]} skyBottom linear RGB
 * @property {number[]} hemiSky linear RGB
 * @property {number[]} hemiGround linear RGB
 * @property {number[]} fogColor linear RGB
 * @property {number} sunIntensity
 * @property {number} hemiIntensity
 * @property {number} sunShare 1 in clear weather, less as cloud cuts the sun: the scale for shaders' own sun terms
 * @property {number} fogDensity
 * @property {number} exposure
 * @property {number} stars 0..1
 * @property {number} snow 0..1
 * @property {number} overcast 0..1, how much cloud dims the sun and greys the sky
 * @property {number} precipitation 0..1, how hard it rains or snows now
 * @property {number} wetness 0..1, how wet the ground and air look
 * @property {boolean} snowing
 * @property {boolean} storm
 */

// Daytime only. Scale the vertical component before normalising so shadows
// keep the preset's compass direction. Colours are sRGB, like TIME_PRESETS.
// The ground colour supplies reflected light on riders and shaded facades.
const DAYLIGHT = {
  spring: { height: 0.94, sunColor: [1, 0.98, 0.92], horizon: [0.49, 0.82, 0.98], ground: [0.42, 0.55, 0.34] },
  summer: { height: 1.48, sunColor: [1, 0.95, 0.86], horizon: [0.43, 0.72, 0.98], ground: [0.58, 0.51, 0.32] },
  autumn: { height: 0.66, sunColor: [1, 0.84, 0.64], horizon: [0.88, 0.82, 0.73], ground: [0.63, 0.42, 0.27] },
  winter: { height: 0.48, sunColor: [1, 0.97, 0.93], horizon: [0.75, 0.84, 0.97], ground: [0.66, 0.75, 0.88] },
};

/**
 * The environment for a resolved preset in a season, in linear colours.
 * @param {{key: string, sun: number[], sunColor: number[], zenith: number[], horizon: number[], ground: number[], fog: number[]}} preset
 * @param {string} season
 * @param {{haze?: number, weather?: {kind: string, strength: number}, precipitation?: number}} [options]
 *   `haze` above 1 thickens the air; `weather` greys the sky; `precipitation` is how hard it falls now
 *   (default: what the weather gives at time 0, so steady kinds need no clock)
 * @returns {Readonly<Environment>}
 */
export function environmentAt(preset, season, { haze = 1, weather, precipitation } = {}) {
  const night = preset.key === "night" ? 1 : 0;
  const daylight = preset.key === "day" ? DAYLIGHT[season] : null;
  const [x, y, z] = preset.sun;
  const key = daylight ? normalize([x, y * daylight.height, z]) : preset.sun;
  const ground = linear(daylight?.ground ?? preset.ground);
  // At night `key` is the moon; the sun sits opposite, below the horizon.
  const sun = night ? [-key[0], -key[1], -key[2]] : [...key];
  const moon = night ? [...key] : [-key[0], -key[1], -key[2]];
  const horizon = linear(daylight?.horizon ?? preset.horizon);
  const look = LOOKS[preset.key] ?? LOOKS.day;
  const kind = weather?.kind ?? "clear";
  const overcast = Math.min(1, (OVERCAST[kind] ?? 0) * (weather?.strength ?? 0));
  const falling = Math.min(1, Math.max(0, precipitation ?? (weather ? precipitationAt(weather, 0) : 0)));
  const grey = overcast * MAX_GREY;
  const fogDensity = ((look.fog * (season === "winter" ? WINTER_FOG : 1)) / haze) * (1 + overcast);
  const greyed = (c) => Object.freeze(mix(c, OVERCAST_GREY, grey));
  return Object.freeze({
    key: preset.key,
    sun: Object.freeze(sun),
    moon: Object.freeze(moon),
    night,
    sunColor: Object.freeze(mix(linear(daylight?.sunColor ?? preset.sunColor), OVERCAST_SUN, overcast * SUN_COOL)),
    skyTop: greyed(linear(preset.zenith)),
    skyHorizon: greyed(horizon),
    skyBottom: Object.freeze(mix(horizon, ground, 0.6)),
    hemiSky: linear(look.hemiSky),
    // Tint the reflected light without multiplying the full snow albedo by the bounce gain.
    hemiGround: Object.freeze(mix(linear(preset.ground), ground, 0.35).map((v) => v * look.bounce * (1 - 0.5 * overcast))),
    fogColor: greyed(mix(horizon, linear(preset.zenith), FOG_SKY_MIX)),
    sunIntensity: look.sun * (1 - SUN_DIM * overcast),
    sunShare: 1 - SUN_DIM * overcast,
    hemiIntensity: look.hemi * (1 + SKY_FILL * overcast),
    fogDensity,
    exposure: look.exposure,
    stars: night,
    snow: season === "winter" ? 1 : 0,
    overcast,
    precipitation: falling,
    wetness: kind === "snow" ? 0 : Math.min(1, falling + overcast * 0.5 * (kind === "clear" ? 0 : 1)),
    snowing: kind === "snow" && falling > 0,
    storm: kind === "storm",
  });
}
