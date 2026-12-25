// The village's square of the island: the slope above the bay's strait, with the climb's first hairpins far above it.
import { areaLayout } from '../../island/areaLayout.js';
import { BALCONY, balcony, SNOW_PIT, snowPit } from '../mountain/buildings.js';
import { slopes } from '../mountain/slopes.js';

export default areaLayout({
  id: 'village', ...slopes,
  free: [{ x: BALCONY.x, z: BALCONY.z, r: 6, grass: true }, { x: SNOW_PIT.x, z: SNOW_PIT.z, r: SNOW_PIT.r + 1, grass: true }],
  sites: [['balcony', 1301, balcony], ['snow-pit', 1311, snowPit]],
  places: [{ id: 'balcony', ...BALCONY }, { id: 'snow-pit', x: SNOW_PIT.x - Math.sin(SNOW_PIT.yaw) * 7, z: SNOW_PIT.z - Math.cos(SNOW_PIT.yaw) * 7, yaw: SNOW_PIT.yaw + Math.PI }],
});
