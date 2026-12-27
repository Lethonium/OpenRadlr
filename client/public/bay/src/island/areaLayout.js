// What every finished area says about itself besides its ground: where things may grow, and what was put there by hand.
import { besideRoad } from './roads.js';

/**
 * @typedef {{id: string, x: number, z: number, yaw: number}} Place somewhere worth stopping: the eye and where it looks (yaw 0 = north, turning left)
 * @typedef {{x: number, z: number, r: number, at: (x: number, z: number) => number}} Trod
 * @typedef {object} AreaLayout
 * @property {string} id the area
 * @property {(x: number, z: number, h: number) => number} wood 0...1 how close the trees stand
 * @property {(x: number, z: number, h: number) => number} scrub 0...1 how much of the ground bushes cover
 * @property {(x: number, z: number, h: number) => number} stony 0...1 how much bare rock there is
 * @property {(x: number, z: number, h: number) => number | null} [oaks] 0...1 how many of the trees are holm oaks; without it that goes by height
 * @property {(x: number, z: number, h: number) => number} [tall] how tall they are, 1 = as on the mountain
 * @property {(x: number, z: number) => number} [apart] how far they keep from each other, 1 = their crowns just touch
 * @property {(x: number, z: number) => number} [closed] 0...1 how much more trees there are beside its ways, so that the crowns meet above them
 * @property {(x: number, z: number) => number[]} [seen] between how many metres from a way its trees get as few as they are where nobody comes
 * @property {(x: number, z: number, h: number) => number} [wind] 0...1 how many the wind has bent
 * @property {(x: number, z: number, h: number) => number} [clad] 0...1 how much of a steep wall broken rock covers
 * @property {(x: number, z: number, h: number) => number} [green] 0...1 how much of the usual grass there is
 * @property {(x: number, z: number, h: number) => number} [sandy] 0...1 how much the ground is sand
 * @property {(x: number, z: number, h: number) => number} [dune] 0...1 how close the dune grass stands
 * @property {(x: number, z: number) => number} [rich] 0...1 how much of its plants and rocks a place keeps where no road is near
 * @property {{x: number, z: number, r: number, grass?: boolean}[]} free circles in which nothing is sown; grass: except grass and herbs
 * @property {[name: string, seed: number, build: Function, ...args: any[]][]} sites what is built (island/sites.js)
 * @property {{p: number[][]}[]} [edges] lines [x, z] at which the ground steps down behind a wall: drawn exactly, so that no slope of earth shows in front
 * @property {Place[]} places
 * @property {object[]} rocks set by hand: like those of sow.js, their height read from the ground
 * @property {object[]} trees set by hand: { v, x, z, s, yaw }
 * @property {(ctx: object, ground: object, parts: object) => {object: object, update: (dt: number) => void, dispose: () => void}} [life] what moves there, made on the page
 * @property {(x: number, z: number) => boolean} [paved] whether one walks on stone there
 * @property {Trod | Trod[]} [trod] 0...1 how bare people's feet have made the ground, within r of a place
 * @property {{x: number, y: number, z: number, w: number, l: number, h: number, yaw: number}[]} blocks its houses as seen from another area
 * @property {(() => {position: number[], normal: number[], color: number[], index: number[]})[]} afar what else of it is seen from another area
 */
const AHEAD = 40;
/** @returns {AreaLayout & {isClear: (x: number, z: number, margin: number) => boolean, isGreen: (x: number, z: number, margin: number) => boolean, inView: (x: number, z: number, r: number) => boolean}} */
export function areaLayout({ free = [], sites = [], places = [], rocks = [], trees = [], blocks = [], afar = [], sandy = () => 0, dune = () => 0, ...own }) {
  const views = places.map(({ x, z, yaw }) => ({ x, z, dx: -Math.sin(yaw), dz: -Math.cos(yaw) }));
  return Object.freeze({
    free, sites, places, rocks, trees, blocks, afar, sandy, dune, ...own,
    isClear: (x, z, margin = 0) => free.every((f) => Math.hypot(x - f.x, z - f.z) > f.r + margin) && besideRoad(x, z, 0.31 + margin) > 0.3 + margin,
    /** Whether grass may stand there. */
    isGreen: (x, z, margin = 0) => free.every((f) => f.grass || Math.hypot(x - f.x, z - f.z) > f.r + margin) && blocks.every((b) => { const a = x - b.x, c = z - b.z, n = Math.cos(b.yaw), s = Math.sin(b.yaw); return Math.abs(a * n - c * s) > b.w / 2 + margin || Math.abs(a * s + c * n) > b.l / 2 + margin; }),
    /** Whether something of radius r would stand between a composed place and its view. */
    inView: (x, z, r) => views.some((v) => { const a = x - v.x, b = z - v.z, far = a * v.dx + b * v.dz; return Math.hypot(a, b) < 6 + r || (far > 0 && far < AHEAD && Math.abs(a * v.dz - b * v.dx) < 2.5 + r + far * 0.12); }),
  });
}
