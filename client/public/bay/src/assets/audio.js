// Sound of the bay. Everything is computed: audio-bay-bank.js holds the recipes, audio-bay-worker.js computes them on the side, audio-store.js copies the
// result into AudioBuffers. audio-engine.js holds the machinery, audio-bay.js plays the place, audio-space.js puts sounds around the listener.
export { BayAudio } from './audio-bay.js'; import { BayAudio } from './audio-bay.js';
export const createAudio = (opts) => new BayAudio(opts);
