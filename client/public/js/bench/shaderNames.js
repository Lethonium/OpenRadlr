// Which shaders a bench stretch compiled, by the layer and mesh they were compiled for: a first compile in the middle
// of a ride is a stutter, and the name says what to compile ahead. English labels on purpose (// i18n-ok): a dev
// report.

/**
 * The programs in `programs` not in `seen`, which then counts them as seen.
 * @template T
 * @param {readonly T[]} programs
 * @param {Set<T>} seen
 * @returns {T[]}
 */
export function newPrograms(programs, seen) {
  const fresh = programs.filter((program) => !seen.has(program));
  for (const program of fresh) seen.add(program);
  return fresh;
}

/**
 * The first mesh in `scene` whose material uses `program`, as `layer/mesh`, or the shader's name when none does.
 * @param {{name?: string}} program
 * @param {import("../three.js").Object3D} scene
 * @param {(material: object) => object | null | undefined} programOf a material's program now
 */
export function programOwner(program, scene, programOf) {
  for (const layer of scene.children) {
    let found = null;
    layer.traverse((object) => {
      if (found || !object.material) return;
      if ([].concat(object.material).some((material) => programOf(material) === program)) found = object;
    });
    if (found) return `${layer.name || layer.type}/${found.name || found.type}`;
  }
  return program.name || "?";
}

/** How many compiled shaders the line names. */
const NAMED = 6;

/**
 * The report's line of the shaders a level's stretches compiled, each once where it first came, or null.
 * @param {readonly {compiled?: {at: number, name: string}[]}[]} spots
 */
export function compiledLine(spots) {
  const first = new Map();
  for (const spot of spots) for (const { at, name } of spot.compiled ?? []) if (!first.has(name)) first.set(name, at);
  if (first.size === 0) return null;
  const named = [...first].slice(0, NAMED).map(([name, at]) => `${name} at ${(at / 1000).toFixed(1)} km`);
  return `compiled: ${named.join(" · ")}${first.size > NAMED ? ` · +${first.size - NAMED}` : ""}`;
}
