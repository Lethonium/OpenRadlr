import { test } from "node:test";
import assert from "node:assert/strict";

import { plantKit, setCinematicPlants, setCinematicClose } from "../public/js/view3d/assets/nature/cinematic/kit.js";
import { impostorDither } from "../public/js/view3d/bake/impostorMaterial.js";

/** The vertex and fragment shader texts a material's hooks make from a bare program. */
function compiled(material) {
  const shader = { uniforms: {}, vertexShader: "#include <project_vertex>", fragmentShader: "#include <clipping_planes_fragment>" };
  material.onBeforeCompile?.(shader);
  return [shader.vertexShader, shader.fragmentShader];
}

/** Declarations a shader makes more than once (GLSL rejects them). */
const duplicates = (text) => {
  const lines = text.split("\n").filter((line) => /^(varying|uniform) /.test(line.trim()) || /^\s*float \w+ =/.test(line));
  return lines.filter((line, i) => lines.indexOf(line) !== i);
};

const materialsOf = (parts) => [...new Set(parts.map((part) => part.material))];

for (const [id, season] of [["broadleaf", "autumn"], ["almond", "spring"]]) {
  test(`a grown ${id} in ${season} declares each shader symbol once, with the picture dither on its light version`, () => {
    setCinematicPlants(true);
    setCinematicClose(40);
    try {
      const kit = plantKit({ [id]: { meta: {} } });
      const parts = kit[id].parts({ season });
      for (const part of parts.near) impostorDither(part.material, { near: 100, band: 0.1 });
      for (const material of materialsOf([...parts.near, ...parts.close.parts])) for (const text of compiled(material)) assert.deepEqual(duplicates(text), []);
    } finally {
      setCinematicPlants(false);
    }
  });
}
