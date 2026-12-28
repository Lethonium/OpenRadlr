/**
 * Reads MakeHuman's body (CC0, https://github.com/makehumancommunity/makehuman, `LICENSE.ASSETS.md`): the base mesh,
 * the shapes that make a woman, a man, a lean or a heavy body of it, its joints and its bone weights, folded onto the
 * rider's 19 bones. The files come from one pinned commit, are checked against `files.json` and kept in `tools/.cache`.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const CACHE = join(HERE, "../.cache/person");
const PINNED = join(HERE, "files.json");
const DATA = "makehuman/data/";
/** The mesh's points that are skin; the rest are helpers (eyes, joint markers, clothes hulls). */
export const BODY_POINTS = 13380;
const MAX_WEIGHTS = 4;

/** One MakeHuman bone's name on the rider's rig; the face's many bones are all `head`. */
export function boneFor(bone) {
  const [, name, side] = bone.match(/^(.*?)(?:\.([LR]))?$/);
  if (/^(root|pelvis|spine05)$/.test(name)) return "hips";
  if (/^spine0[34]$/.test(name)) return "spine";
  if (/^(spine0[12]|breast)$/.test(name)) return "chest";
  if (/^neck/.test(name)) return "neck";
  const limbs = [
    [/^(clavicle|shoulder01)$/, "clavicle"], [/^upperarm/, "upperArm"], [/^lowerarm/, "forearm"], [/^(wrist|metacarpal|finger)/, "hand"],
    [/^upperleg/, "thigh"], [/^lowerleg/, "shin"], [/^(foot|toe)/, "foot"],
  ];
  const limb = limbs.find(([pattern]) => pattern.test(name));
  return limb ? `${limb[1]}_${side}` : "head";
}

/** Points, texture corners and quads (`[point, corner]` pairs) of the body, and the points of every other group by name. */
export function parseMesh(text) {
  const mesh = { points: [], uvs: [], quads: [], groups: {} };
  let group = "";
  for (const line of text.split("\n")) {
    const [kind, ...rest] = line.trim().split(/\s+/);
    if (kind === "v") mesh.points.push(rest.slice(0, 3).map(Number));
    else if (kind === "vt") mesh.uvs.push(rest.slice(0, 2).map(Number));
    else if (kind === "g") group = rest[0];
    else if (kind === "f") {
      const corners = rest.map((corner) => corner.split("/").slice(0, 2).map((index) => Number(index) - 1));
      if (group === "body") mesh.quads.push(corners);
      else for (const [point] of corners) (mesh.groups[group] ??= new Set()).add(point);
    }
  }
  return mesh;
}

/** Moves `points` by a MakeHuman target file, `amount` times. */
export function applyShape(points, text, amount) {
  for (const line of text.split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    const [index, ...by] = line.trim().split(/\s+/).map(Number);
    const point = points[index];
    for (let i = 0; i < 3; i += 1) point[i] += by[i] * amount;
  }
}

/** Each point's `[rig bone, weight]` pairs, heaviest first, at most four, adding up to one. */
export function mergeWeights(weights, count = BODY_POINTS) {
  const sums = Array.from({ length: count }, () => new Map());
  for (const [bone, list] of Object.entries(weights)) {
    const name = boneFor(bone);
    for (const [point, weight] of list) if (point < count) sums[point].set(name, (sums[point].get(name) ?? 0) + weight);
  }
  return sums.map((sum) => {
    const kept = [...sum].sort((a, b) => b[1] - a[1]).slice(0, MAX_WEIGHTS);
    const total = kept.reduce((all, [, weight]) => all + weight, 0);
    return total ? kept.map(([name, weight]) => [name, weight / total]) : [["hips", 1]];
  });
}

/** MakeHuman's frame (facing +z, its left at +x) to the rig's: forward +x, right +z, `low` at 0 and `high` at 1. */
export function toRig(low, high) {
  const scale = 1 / (high - low);
  return ([x, y, z]) => [z * scale, (y - low) * scale, -x * scale];
}

export function checkHash(name, bytes, expected) {
  const actual = createHash("sha256").update(bytes).digest("hex");
  if (actual !== expected) throw new Error(`${name} is not the pinned file (sha256 ${actual}, expected ${expected})`);
}

/** A file of the pinned commit, from the cache or the network. */
async function read(pinned, name) {
  const file = join(CACHE, pinned.commit, name.replaceAll("/", "_"));
  if (!existsSync(file)) {
    const response = await fetch(`https://raw.githubusercontent.com/makehumancommunity/makehuman/${pinned.commit}/${DATA}${name}`);
    if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
  }
  const bytes = readFileSync(file);
  checkHash(name, bytes, pinned.files[name]);
  return bytes.toString("utf8");
}

/**
 * @typedef {object} SourceBody a body in body heights in the rig's frame, bare feet at 0, crown at 1
 * @property {number[][]} points the skin
 * @property {(bone: string, end?: "head" | "tail") => number[]} bone where a MakeHuman bone starts or ends
 * @property {{centre: number[], radius: number}[]} eyes left, right
 */

/** Everything the generator needs from MakeHuman. */
export async function loadSource() {
  const pinned = JSON.parse(readFileSync(PINNED, "utf8"));
  const text = {};
  for (const name of Object.keys(pinned.files)) text[name] = await read(pinned, name);
  const mesh = parseMesh(text["3dobjs/base.obj"]);
  const skeleton = JSON.parse(text["rigs/default.mhskel"]);
  const boneWeights = JSON.parse(text["rigs/default_weights.mhw"]).weights;
  return {
    quads: mesh.quads,
    uvs: mesh.uvs,
    weights: mergeWeights(boneWeights),
    boneWeights,
    /** @param {[string, number][]} shapes target files under `targets/` (without the ending) and how much of each */
    body(shapes) {
      const points = mesh.points.map((point) => [...point]);
      for (const [name, amount] of shapes) applyShape(points, text[`targets/${name}.target`], amount);
      let low = Infinity;
      let high = -Infinity;
      for (let i = 0; i < BODY_POINTS; i += 1) [low, high] = [Math.min(low, points[i][1]), Math.max(high, points[i][1])];
      const place = toRig(low, high);
      const middle = (indices) => place([0, 1, 2].map((axis) => indices.reduce((sum, i) => sum + points[i][axis], 0) / indices.length));
      return {
        points: points.slice(0, BODY_POINTS).map(place),
        bone: (bone, end = "head") => middle(skeleton.joints[skeleton.bones[bone][end]]),
        eyes: ["l", "r"].map((side) => {
          const ball = [...mesh.groups[`helper-${side}-eye`]].map((i) => place(points[i]));
          const range = [0, 1, 2].map((axis) => [Math.min(...ball.map((p) => p[axis])), Math.max(...ball.map((p) => p[axis]))]);
          const radius = (range[1][1] - range[1][0]) / 2;
          return { radius, centre: [range[0][1] - radius, (range[1][0] + range[1][1]) / 2, (range[2][0] + range[2][1]) / 2] };
        }),
      };
    },
  };
}
