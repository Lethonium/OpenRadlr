// How the climb's road ends: at neither end does it stop, it goes round. At the port it runs down behind the houses onto the quay, along the boats and
// up again; at the top it goes once round the summit and turns back onto itself through a last hairpin. Both are ridden left round, so that whoever
// comes and whoever goes keep to their own side. Lines drawn by hand; the land follows them (shape.js). x east, z south, metres.
import { profile, through } from '../core/line.js';

/** heights: metres along the line and metres above the sea. ground: between these metres it lies on the land, elsewhere on the quay's flags. */
function loop(places, heights, soft, ground) {
  const line = through(places, 1), y = profile(heights, soft), points = []; let s = 0;
  for (const [i, [x, z]] of line.entries()) { if (i) s += Math.hypot(x - line[i - 1][0], z - line[i - 1][1]); points.push(Object.freeze({ x, z, y: y(s), s })); }
  return Object.freeze({ points: Object.freeze(points), length: s, ground: ground ?? [0, s] });
}

/** Metres along the climb where the way up from the quay has come onto it, and where the way down to the quay leaves it. */
export const PORT_JOIN = 32, PORT_LEAVE = 7;
/** From the climb past the old plane tree and round behind the last house, to the middle of the quay. */
export const PORT_DOWN = loop([[-1657.5, 799], [-1658.8, 805], [-1658.8, 813], [-1658, 821], [-1655, 830], [-1648.5, 838.5], [-1639, 843.6], [-1630, 845], [-1624.8, 844.8], [-1620, 842.4], [-1618, 837], [-1618, 828], [-1618, 815]], [[0, 4], [22, 4], [64, 0.9]], 6, [0, 68]);
/** From the middle of the quay up to the climb. */
export const PORT_UP = loop([[-1618, 815], [-1618, 806], [-1618.4, 799.5], [-1620.8, 794.6], [-1626, 792.4], [-1636, 792.6], [-1645, 793.4], [-1652, 793], [-1657.6, 790.4], [-1661.2, 786.2], [-1663.2, 782.4], [-1665, 775.7]], [[0, 0.9], [23, 0.9], [60, 4.2], [66, 4.42], [70, 4.64], [76, 5.07]], 5, [21, 99]);

/** Metres before the climb's end where the way round the summit begins, and where it has come back onto it. */
export const TOP_LEAVE = 6, TOP_JOIN = 43;
/** Round the summit below its chapel: under the cliff in the east, over the open north, back above the road and through a hairpin onto it. */
export const TOP_ROUND = loop([[-2010, -806], [-2003, -803.4], [-1996, -799.6], [-1988, -800], [-1978, -803], [-1966, -805], [-1953.5, -809], [-1943.5, -818], [-1938.5, -831], [-1937.5, -846], [-1937.5, -861], [-1939, -876], [-1942, -891], [-1948, -906], [-1959, -918], [-1974, -926], [-1991, -930], [-2008, -932], [-2026, -934], [-2044, -935], [-2057, -930], [-2066, -920], [-2071, -907], [-2071.5, -892], [-2069, -876], [-2067, -860], [-2062, -846], [-2053, -835.5], [-2042, -829], [-2031, -826], [-2024.8, -823.3], [-2022.3, -817.3], [-2024.8, -811.3], [-2031, -807.6], [-2039.9, -808], [-2045.9, -809.8]],
  [[0, 282.9], [26, 282.9], [60, 285.4], [92, 284.1], [118, 284.3], [165, 287.2], [205, 287.5], [232, 286.9], [280, 288.2], [345, 288.2], [372, 287.4], [430, 282.65], [437, 282.27], [447.5, 281.42], [470, 279.95]], 10);
/** All of them, as pieces of road. */
export const LOOPS = Object.freeze({ 'port-down': PORT_DOWN, 'port-up': PORT_UP, 'top-round': TOP_ROUND });
