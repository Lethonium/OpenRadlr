// The high bridge over the strait between Mountain Island and Bay Island: a viaduct of hewn limestone with tall slender piers, and one great arch
// over the deep channel. Measures along it (s) begin at its western end, across it (w) right of the way to the bay is above 0.
import { clamp, lerp } from '../../core/noise.js';
import { CROSSING } from '../../island/roads.js';
import { stoneBridge } from './viaduct.js';

const { points, bridge: B } = CROSSING, A = points.find(({ s }) => s >= B.from), Z = points.find(({ s }) => s >= B.to);
// The line of arches, from the west: small ones on the slope, then a row of tall ones up to the great one.
const START = 14, THICK = 3.2, GREAT = 31, AT_GREAT = 379;
const ROW = (() => { const from = START + 12 + 3 + 17 + THICK, n = 12, r = (AT_GREAT - 5 - from - (n - 1) * THICK) / (2 * n); return [[6, 3], [8.5, THICK], ...Array.from({ length: n }, (_, i) => (i < n - 1 ? [r, THICK] : [r, 5, true])), [GREAT, 5, true], [12.1, THICK], [12.1, THICK], [12.1, 0]]; })();

export const HIGH_BRIDGE = stoneBridge({
  name: 'high-bridge', seed: 2101, from: A, to: Z, height: (s, length) => lerp(A.y, Z.y, clamp(s / length)), half: 2.6, parapet: 0.35, high: 0.95, start: START, arches: ROW, crown: 1.7, refuge: { deep: 1.15, in: 0.7 },
  colours: { stone: [0.61, 0.53, 0.415], hewn: [0.64, 0.56, 0.44] },
});
export const { LENGTH, HALF_WIDTH, ARCHES, PIERS, on: onBridge, deckAt, airUnder, sites: BRIDGE_SITES, free: BRIDGE_FREE, form: bridgeForm } = HIGH_BRIDGE;
