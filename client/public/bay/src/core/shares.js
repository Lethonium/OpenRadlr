/** How long each step of building the bay takes, next to the others. */
const LONG = { modules: 2, terrain: 3, warm: 5 };

/**
 * Where on a loading bar each step begins.
 * @param {string[]} ids the steps in order
 * @returns {number[]} 0 ... below 1
 */
export function shares(ids) {
  const sizes = ids.map((id) => LONG[id] ?? 1), all = sizes.reduce((sum, size) => sum + size, 0);
  let before = 0;
  return sizes.map((size) => { const at = before / all; before += size; return at; });
}
