/**
 * Where the forest gets InstancedMesh2 from, for the bench trial `?off=im2` (quality.js). The library is loaded on
 * demand, not imported, so a page without the trial never loads it nor gets Three's shader chunks patched by it
 * (see instancedMesh2.js). The pages that read `?off=` (main.js, bench.js) call `loadInstancedMesh2` before they
 * build a world with the switch on; the forest layer reads what was loaded.
 */

/** @type {typeof import("../../instancedMesh2.js") | null} */
let library = null;

/** Loads the library (once). */
export async function loadInstancedMesh2() {
  library ??= await import("../../instancedMesh2.js");
  return library;
}

/** The library if `loadInstancedMesh2` has run, else null. */
export const instancedMesh2 = () => library;
