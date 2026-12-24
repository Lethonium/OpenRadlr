// The Bay: pines, limestone and turquoise water. What the world core (world.js) needs to know about this place.
import * as layout from './layout.js'; import { BAY_GROUND } from './ground.js'; import { clamp } from '../../core/noise.js'; import { SKY } from './sky.js';
const L = layout;
export default {
  id: 'bay', layout, ground: BAY_GROUND, sky: SKY, air: { density: 0.55, radius: 560, top: 150, blur: [110, 1100] }, spawn: L.SPAWN,
  modules: { terrain: () => import('./terrain.js'), vegetation: () => import('./vegetation.js'), water: () => import('./water.js'), buildings: () => import('./buildings.js'), boats: () => import('./boats.js'), life: () => import('./life.js'), character: () => import('../../assets/character.js'), audio: () => import('../../assets/audio.js') },
  // Built in this order: later parts ask the earlier ones where there is room.
  steps: [['terrain'], ['water'], ['buildings'], ['vegetation'], ['life'], ['boats']],
  bound(p) { const m = L.REACH; p.x = clamp(p.x, m.x0, m.x1); p.z = clamp(p.z, m.z0, m.z1); },
  boats: { kayak: { ...L.DINGHY_SPAWN, color: '#d8622a' }, catamaran: { ...L.CAT_SPAWN } },
  bikes: [{ x: -117.2, z: 187.9, yaw: 0.55, color: '#2f7f7a' }, { x: -118.6, z: 188.4, yaw: 0.63, color: '#d0603a' }],
  // Metres to the water's edge, for the sound of the waves.
  shore: (x, z) => Math.abs(L.coastRaw(x, z)),
  // From here everything is drawn once while loading: [from, towards].
  warmViews: [[[-181, 6, 141], [60, 34, -250]], [[-113, 7, 192], [-150, 3, 120]], [[-240, 6, 40], [0, 2, 0]], [[40, -4, 60], [40, -8, 40]], [[230, 9, 318], [150, 3, 356]], [[214, 2, 306], [214, 3, 290]], [[100, 124, -330], [-150, 0, 100]]],
};
