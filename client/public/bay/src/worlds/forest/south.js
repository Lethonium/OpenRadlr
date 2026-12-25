// The square south of the bay: Bay Island's southern point with the lane over it, the timber bridge, and the northern half of Forest Island.
import { areaLayout } from '../../island/areaLayout.js';
import { TIMBER_FREE, TIMBER_SITES, timberForm } from '../crossing/timber.js';
import { withForest } from './wood.js';

export default areaLayout({ id: 'bay-south', ...withForest(), free: TIMBER_FREE, sites: TIMBER_SITES, afar: [timberForm] });
