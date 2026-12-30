// Computes the bay's sound bank away from the game.
import { jobs } from './audio-bay-jobs.js';
import { work } from './audio-worker-run.js';
work(jobs());
