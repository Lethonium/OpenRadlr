// The southern half of Forest Island, with the lower gorge and the pebble cove.
import { areaLayout } from '../../island/areaLayout.js';
import { withForest } from './wood.js';

export default areaLayout({ id: 'forest', ...withForest() });
