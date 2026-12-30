// Long lists of small things as one block of numbers: it goes from the worker to the page without being copied, and is read there piece by piece.

/** What a list's entries are made of. words: names, kept as their number; triples: arrays of three. */
export const TREE = { words: {}, numbers: ['v', 'x', 'y', 'z', 's', 'yaw', 'w'], triples: ['col'] };
export const SHRUB = { words: { kind: ['lentisk', 'olive', 'rosemary', 'heather', 'dead', 'spurge', 'palm'] }, numbers: ['x', 'y', 'z', 's', 'sy', 'yaw', 'n', 'sp', 'wd'], triples: ['col'] };
export const ROCK = { words: { kind: ['slab', 'block', 'ledge', 'crag'] }, numbers: ['shape', 'x', 'y', 'z', 's', 'yaw', 'tx', 'tz', 'sx', 'sy', 'sz'], triples: [] };
export const COLLIDER = { words: { kind: ['cyl', 'obb'] }, numbers: ['x', 'y', 'z', 'r', 'y0', 'y1', 'hx', 'hy', 'hz', 'yaw'], triples: [] };

const widthOf = ({ words, numbers, triples }) => Object.keys(words).length + numbers.length + 3 * triples.length;

/** @returns {{data: Float32Array, count: number}} */
export function pack(list, form) {
  const { words, numbers, triples } = form, names = Object.entries(words), data = new Float32Array(list.length * widthOf(form)); let o = 0;
  for (const one of list) { for (const [name, all] of names) data[o++] = all.indexOf(one[name]); for (const name of numbers) data[o++] = one[name] ?? 0; for (const name of triples) for (const v of one[name]) data[o++] = v; }
  return { data, count: list.length };
}
/** Reads such a list, a few hundred at a time. @returns {Iterator} the list */
export function* unpack({ data, count }, form, chunk = 500) {
  const { words, numbers, triples } = form, names = Object.entries(words), out = []; let o = 0;
  for (let i = 0; i < count; i++) {
    const one = {}; for (const [name, all] of names) one[name] = all[data[o++]]; for (const name of numbers) one[name] = data[o++]; for (const name of triples) { one[name] = [data[o], data[o + 1], data[o + 2]]; o += 3; }
    out.push(one); if (i % chunk === chunk - 1) yield;
  }
  return out;
}
