/**
 * The rider's body: one connected mesh for woman and man, made by `tools/person/build.mjs` from MakeHuman's CC0 base
 * mesh. All numbers are in body heights in the rig's frame (forward +x, up +y, right +z, soles at 0, crown at 1), the
 * arms held out in an A as the mesh was modelled.
 */
import { BODY_DATA } from "./bodyData.js";

export { PARTS } from "./parts.js";

const bytesOf = (text) => Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
/** 16-bit steps back to floats: `scale` is the largest value stored. */
const floats = ({ data, scale }) => Float32Array.from(new Int16Array(bytesOf(data).buffer), (value) => (value / 32767) * scale);

function decode(data) {
  const body = ({ position, lean, heavy, grip, joints, eyes }) => ({ position: floats(position), lean: floats(lean), heavy: floats(heavy), grip: floats(grip), joints, eyes });
  return {
    index: new Uint16Array(bytesOf(data.index).buffer),
    uv: floats(data.uv),
    skinIndex: bytesOf(data.skinIndex),
    skinWeight: Float32Array.from(bytesOf(data.skinWeight), (value) => value / 255),
    /** The point of the body each vertex sits on: vertices on one point share a normal. */
    point: new Uint16Array(bytesOf(data.point).buffer),
    part: bytesOf(data.part),
    bodies: { woman: body(data.bodies.woman), man: body(data.bodies.man) },
  };
}

export const BODY = Object.freeze(decode(BODY_DATA));
