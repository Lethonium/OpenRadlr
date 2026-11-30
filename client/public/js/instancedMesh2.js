/**
 * The one import path for `@three.ez/instanced-mesh` (InstancedMesh2), the bench trial's forest builder
 * (view3d/scene/plantMeshes.js). Like Three.js it is vendored (`public/vendor/instanced-mesh/`, with `bvh.js` beside
 * it, refreshed by `npm run vendor`) and imported by relative path. Import from here, never from `../vendor/…`.
 *
 * Importing it patches Three's shader chunks once for the whole page (project_vertex, worldpos_vertex,
 * defaultnormal_vertex, batching_*, color_pars_vertex, skinning_pars_vertex, morphinstance_vertex); the patches
 * only add code behind `USE_INSTANCING_INDIRECT` / `USE_INSTANCING_COLOR_INDIRECT`, defines only an InstancedMesh2
 * sets (test/instancedMesh2.test.js checks it). Only the trial's builder loads this module, and only when the bench
 * switch `im2` is on, so the default path never has the patches.
 */
export * from "../vendor/instanced-mesh/index.js";
