/**
 * The colour grade of a level drawn straight onto the canvas (Low), in its materials' own shaders: the other levels
 * end with the grade pass (post.js, `GRADE_GLSL`), which Low skips to save a full-screen pass, and without it Low
 * looked like another game. A canvas frame draws with Three's custom tone mapping, which is ACES here; the clear
 * sky's grade (saturation, warm tint, lift, contrast curve) follows each material's output conversion, as the pass
 * does after its own. Shaders drawing into a target (every other level) have no tone mapping and stay as they are.
 * The vignette needs the screen position, which Three's shaders lack: Low goes without it.
 */
import * as THREE from "../../three.js";

/** The clear-sky grade of the grade pass (postPlan.js `CLEAR_GRADE`, post.js `gradePass`). */
const GRADE = Object.freeze({ saturation: 1.05, tint: [1.03, 1, 0.93], lift: 0.05, curve: 0.28 });

const glslNumber = (value) => value.toFixed(4);

/** The grade after the output conversion, only where a shader tone maps with the custom (canvas) mapping. */
export const CANVAS_GRADE_GLSL = `
#ifdef CUSTOM_TONE_MAPPING
  { vec3 c = gl_FragColor.rgb; float l = dot(c, vec3(0.299, 0.587, 0.114));
    c = mix(vec3(l), c, ${glslNumber(GRADE.saturation)}) * vec3(${GRADE.tint.map(glslNumber).join(", ")});
    c = c * (1.0 - ${glslNumber(GRADE.lift)}) + ${glslNumber(GRADE.lift)} * vec3(0.55, 0.6, 0.7) * 0.25;
    vec3 cc = clamp(c, 0.0, 1.0); c = mix(c, cc * cc * (3.0 - 2.0 * cc), ${glslNumber(GRADE.curve)}); gl_FragColor.rgb = c; }
#endif`;

const MARK = "/* openradlr canvas grade */"; // i18n-ok (a GLSL marker)

/** Teaches Three's shader chunks the canvas grade (once; every shader compiled afterwards has it). */
export function installCanvasGrade(chunks = THREE.ShaderChunk) {
  if (chunks.colorspace_fragment.includes(MARK)) return;
  chunks.tonemapping_pars_fragment = chunks.tonemapping_pars_fragment.replace(
    "vec3 CustomToneMapping( vec3 color ) { return color; }", // i18n-ok (GLSL)
    "vec3 CustomToneMapping( vec3 color ) { return ACESFilmicToneMapping( color ); }", // i18n-ok (GLSL)
  );
  chunks.colorspace_fragment = `${chunks.colorspace_fragment}\n${MARK}${CANVAS_GRADE_GLSL}`;
}

/** The tone mapping a level's frames draw with: the canvas grade's for a level drawn straight onto the canvas. */
export const toneMappingFor = (settings) => (settings.direct ? THREE.CustomToneMapping : THREE.ACESFilmicToneMapping);
