/** The browser side of `sheet.mjs`: draws one row of views of a workbench rider in plain daylight. */
import * as THREE from "/js/three.js";
import { createSharedUniforms } from "/js/view3d/assets/materials.js";
import { create } from "/js/view3d/assets/riders/rider.js";
import { onNormalMap } from "/js/view3d/assets/riders/person/body.js";
import { create as createCyclist } from "/js/view3d/assets/riders/cyclist.js";

/** Four views round a point `y` high: front, three-quarter, side, back. */
const round = (pose, y, distance, fov) =>
  [[1, 0.08, 0], [0.7, 0.35, 0.7], [0, 0.08, 1], [-1, 0.12, 0]].map(([x, lift, z]) => ({ pose, at: [0, y, 0], from: [x * distance, y + lift, z * distance], fov }));

/** The views of each row; heights are shares of the rider's own. */
const ROWS = {
  tpose: round("tpose", 0.5, 7, 17),
  body: round("stand", 0.5, 7, 17),
  head: round("stand", 0.915, 2.4, 11),
  chest: round("stand", 0.72, 3.2, 13),
  bike: [
    { pose: "beside", at: [0.1, 0.48, -0.3], from: [4.4, 1.5, 4.4], fov: 27 },
    { pose: "ride", at: [0.05, 0.46, 0], from: [0.05, 1.1, 5.4], fov: 26 },
    { pose: "ride", at: [0.05, 0.46, 0], from: [3.4, 1.7, 3.4], fov: 25 },
    { pose: "ride", at: [0.05, 0.46, 0], from: [-4.2, 2, 1.8], fov: 24 },
  ],
};

export function createSheet(canvas, { width, height }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height);
  renderer.setScissorTest(true);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#b9c4c9");
  scene.add(new THREE.HemisphereLight("#e4eefa", "#8a8272", 1.6));
  const sun = new THREE.DirectionalLight("#fff1dc", 3);
  sun.position.set(5, 7, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.015;
  Object.assign(sun.shadow.camera, { left: -2, right: 2, top: 2, bottom: -2 });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: "#a9aaa4", roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(sun, ground);
  const uniforms = createSharedUniforms();

  const build = (options, pose) => {
    if (pose !== "ride") return create({ ...options, pose, uniforms });
    const cyclist = createCyclist({ speed: 30, ...options, uniforms });
    for (let i = 0; i < 20; i += 1) cyclist.update(0.05, i * 0.05);
    return cyclist;
  };
  const triangles = (object) => {
    let count = 0;
    object.traverse((mesh) => {
      if (mesh.isMesh && mesh.visible) count += (mesh.geometry.index ?? mesh.geometry.attributes.position).count / 3;
    });
    return count;
  };

  return {
    /** Draws row `name` for the workbench options `options`; returns the standing rider's triangles for rows without a bike. */
    async draw(options, name) {
      const views = ROWS[name];
      const tall = options.height ?? 1.78;
      let count = 0;
      const across = width / views.length;
      for (const [i, view] of views.entries()) {
        const rider = build(options, view.pose);
        // Its surface detail, if it has any: pictures arrive a moment after the rider.
        await onNormalMap(options.body ?? "man", () => {});
        rider.object.traverse((mesh) => mesh.isMesh && Object.assign(mesh, { castShadow: true, receiveShadow: true }));
        scene.add(rider.object);
        if (view.pose === "stand") count = triangles(rider.object);
        const camera = new THREE.PerspectiveCamera(view.fov, across / height, 0.05, 100);
        const lift = view.at[1] * tall;
        camera.position.set(view.from[0], view.pose === "ride" || view.pose === "beside" ? view.from[1] : view.from[1] - view.at[1] + lift, view.from[2]);
        camera.lookAt(view.at[0], lift, view.at[2]);
        renderer.setViewport(i * across, 0, across, height);
        renderer.setScissor(i * across, 0, across, height);
        renderer.render(scene, camera);
        scene.remove(rider.object);
        rider.dispose();
      }
      return count;
    },
  };
}
