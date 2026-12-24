// Temporal upscaling renders fewer pixels than are shown, so textures would pick mip levels that are too coarse. This adds a level-of-detail
// bias to colour and detail lookups in every lit material, at shader upload: texture2D(s, uv) -> texture2D(s, uv, bias), textureGrad(s, uv, dx, dy) -> scaled gradients.
const SKIP = /shadow|depth|envmap|batching|bone|morph|lut|noise3|^tW[nm]$|^tRooms$|^tHeight$|^tHF$|^tIce/i;
export function addMipBias(src, bias) {
  const k = Math.pow(2, bias).toFixed(3), b = bias.toFixed(2); let out = '', i = 0; const re = /\b(texture2D|textureGrad|texture2DGradEXT|texture)\s*\(/g; let m;
  while ((m = re.exec(src))) {
    if (/#define[^\n]*$/.test(src.slice(Math.max(0, m.index - 60), m.index))) continue; // the prefix's own macros
    let d = 0, j = re.lastIndex; const cut = [j]; for (; j < src.length; j++) { const c = src[j]; if (c === '(' || c === '[') d++; else if (c === ')' || c === ']') { if (d === 0) break; d--; } else if (c === ',' && d === 0) cut.push(j + 1); }
    const args = cut.map((a, n) => src.slice(a, n + 1 < cut.length ? cut[n + 1] - 1 : j)); if (SKIP.test(args[0].trim().split(/[^\w]/)[0])) continue; let add = null; const grad = /Grad/.test(m[1]);
    if (grad && args.length === 4) add = `${args[0]},${addMipBias(args[1], bias)},(${args[2]})*${k},(${args[3]})*${k}`; else if (!grad && args.length === 2) add = `${args[0]},${addMipBias(args[1], bias)},${b}`; if (!add) continue;
    out += src.slice(i, re.lastIndex) + add; i = j; re.lastIndex = j;
  }
  return out + src.slice(i);
}
export function installMipBias(renderer, bias) {
  // Alpha-to-coverage needs multisampling; without it the soft edge would be drawn solid, so the plain cut-off is used instead.
  const gl = renderer.getContext(), up = gl.shaderSource.bind(gl); gl.shaderSource = (sh, src) => up(sh, (src = src.replace('#define ALPHA_TO_COVERAGE', '')) && gl.getShaderParameter(sh, gl.SHADER_TYPE) === gl.FRAGMENT_SHADER && /#define (STANDARD|PHYSICAL)\b/.test(src) ? addMipBias(src, bias) : src);
}
