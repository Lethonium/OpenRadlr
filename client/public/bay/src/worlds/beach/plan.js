// Where things are on Beach Island, before anything is built there. Numbers only: the way's picture (worlds/road/make.js) and the riders' line
// (js/bay/beachLoop.js) need some of them too.
import { smoothstep } from '../../core/noise.js';

/** Where the way round the island runs on boards through the dunes: from and to in metres along it. */
export const BOARDS = Object.freeze([[290, 426], [560, 694], [800, 922], [1214, 1322], [4306, 4414]]);
/** How high the boards lie above the ground (m). */
export const BOARD_Y = 0.07;
const RAMP = 0.9;
/** The same at a place s metres along the way: the first and last board rise from the sand. */
export const boardLift = (s) => { for (const [from, to] of BOARDS) if (s > from && s < to) return BOARD_Y * smoothstep(from, from + RAMP, s) * smoothstep(to, to - RAMP, s); return 0; };
