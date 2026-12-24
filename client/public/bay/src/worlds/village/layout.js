// The village's square of the island: so far its upper slope, where the climb winds up to the mountain.
import { areaLayout } from '../../island/areaLayout.js';
import { balcony, BALCONY, snowPit, SNOW_PIT } from '../mountain/buildings.js';
import { slopeGreen, slopeScrub, slopeStony, slopeWood } from '../mountain/slopes.js';

export default areaLayout({
  id: 'village', wood: slopeWood, scrub: slopeScrub, stony: slopeStony, green: slopeGreen,
  free: [{ x: BALCONY.x, z: BALCONY.z, r: 6, grass: true }, { x: SNOW_PIT.x, z: SNOW_PIT.z, r: SNOW_PIT.r + 1.5 }],
  sites: [['balcony', 1301, balcony], ['snow-pit', 1311, snowPit]],
  places: [{ id: 'balcony', x: BALCONY.x, z: BALCONY.z, yaw: BALCONY.yaw }, { id: 'snow-pit', x: SNOW_PIT.x, z: SNOW_PIT.z, yaw: SNOW_PIT.yaw }],
});
