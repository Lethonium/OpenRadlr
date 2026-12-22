/**
 * Builds the rider's body from MakeHuman's CC0 base mesh and writes it into the client (`make person`):
 * `person/bodyData.js` (the reduced mesh with every body, build and the grip) and one normal map per body.
 * The same inputs give the same bytes.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { PARTS } from "../../client/public/js/view3d/assets/riders/person/parts.js";
import { RIG_BONES } from "../../client/public/js/view3d/assets/riders/person/bones.js";
import { addExtras, rimOf } from "./extras.mjs";
import { SHORTS_END, SLEEVE_END, SOCK_TOP, alongArm, alongThigh, collarHeight, dress, hemHeight, limbShares, neighboursOf, normalsOf } from "./fabric.mjs";
import { hiddenFaces } from "./hidden.mjs";
import { compact, cutAlong, liftCloth, reduce, toVertices } from "./mesh.mjs";
import { bakeNormals, png } from "./normalMap.mjs";
import { BODY_POINTS, loadSource } from "./source.mjs";
import { add, cross, mix, smooth, sub, turn, unit } from "./vec.mjs";

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), "../../client/public");
/** Triangles for skin and kit, before hems, shoes and eyes. */
const TRIANGLES = 2230;
const NORMAL_MAP = 512;
/** The shoes' soles lift the bare foot this far, in body heights. */
const SOLE = 0.012;
/** Kit over skin, in body heights (1.78 m: 6 mm for the jersey). */
const LIFT = Object.freeze({ jersey: 0.0035, sleeve: 0.0035, shorts: 0.0035, sock: 0.0016 });

const face = (corners) => [["expression/units/caucasian/mouth-corner-puller", corners], ["expression/units/caucasian/mouth-compression", 0.35], ["expression/units/caucasian/eye-left-closure", 0.16], ["expression/units/caucasian/eye-right-closure", 0.16]];
const macro = (who, muscle, weight, amount) => [`macrodetails/universal-${who}-young-${muscle}-${weight}`, amount];
/** Each body's shapes by build. MakeHuman's own light and heavy are mild (6 mm on average), hence the large shares. */
const SHAPES = {
  woman: {
    average: [["macrodetails/caucasian-female-young", 1], macro("female", "averagemuscle", "averageweight", 0.7), macro("female", "maxmuscle", "averageweight", 0.3), ["breast/nipple-point-decr", 1], ["breast/female-young-averagemuscle-averageweight-maxcup-averagefirmness", 0.58], ...face(0.22)],
    lean: [macro("female", "averagemuscle", "minweight", 1.6)],
    heavy: [macro("female", "averagemuscle", "maxweight", 2.6), ["stomach/stomach-pregnant-incr", 0.16], ["stomach/stomach-tone-decr", 0.7]],
  },
  man: {
    average: [["macrodetails/caucasian-male-young", 1], macro("male", "averagemuscle", "averageweight", 0.65), macro("male", "maxmuscle", "averageweight", 0.35), ["breast/nipple-point-decr", 1], ...face(0.18)],
    lean: [macro("male", "averagemuscle", "minweight", 1.6)],
    heavy: [macro("male", "averagemuscle", "maxweight", 2.6), ["stomach/stomach-pregnant-incr", 0.24], ["stomach/stomach-tone-decr", 0.8]],
  },
};
const WHO = ["woman", "man"];
const BUILDS = ["average", "lean", "heavy"];

const degrees = (value) => (value * Math.PI) / 180;
/** Finger bends at the three knuckles, relaxed and holding a bar; the thumb's follow. */
const RELAXED = { finger: [12, 14, 8].map(degrees), thumb: [0, 4, 4].map(degrees) };
const HOLDING = { finger: [50, 62, 30].map(degrees), thumb: [8, 18, 18].map(degrees) };

const raise = (point) => [point[0] * (1 - SOLE), point[1] * (1 - SOLE) + SOLE, point[2] * (1 - SOLE)];

/** The rig's joints on a MakeHuman body, the arms out as modelled. */
function jointsOf(body) {
  const at = (bone, end) => raise(body.bone(bone, end));
  const hip = at("upperleg01.L");
  const joints = { hips: [hip[0] - 0.002, hip[1] + 0.02, 0], spine: at("spine04"), chest: mix(at("spine02"), at("spine01"), 0.15), neck: at("neck01"), head: mix(at("neck03"), at("head"), 0.6) };
  joints.headEnd = [joints.head[0] + 0.004, 1, 0];
  for (const side of ["L", "R"]) {
    const ankle = at(`foot.${side}`);
    Object.assign(joints, {
      [`clav_${side}`]: at(`clavicle.${side}`), [`shoulder_${side}`]: at(`upperarm01.${side}`), [`elbow_${side}`]: at(`lowerarm01.${side}`),
      [`wrist_${side}`]: at(`wrist.${side}`), [`handEnd_${side}`]: at(`finger3-2.${side}`, "tail"),
      [`hip_${side}`]: at(`upperleg01.${side}`), [`knee_${side}`]: at(`lowerleg01.${side}`), [`ankle_${side}`]: ankle,
      [`ball_${side}`]: [ankle[0] + 0.09, 0.014, ankle[2] + (side === "R" ? 0.004 : -0.004)],
    });
  }
  return joints;
}

/** Bends the fingers of a body about their own knuckles. */
function curl(points, body, boneWeights, { finger, thumb }) {
  const pulls = new Map();
  for (const [bone, list] of Object.entries(boneWeights)) {
    if (!/^(finger|wrist|metacarpal)/.test(bone)) continue;
    for (const [point, weight] of list) if (point < BODY_POINTS) pulls.set(point, [...(pulls.get(point) ?? []), [bone, weight]]);
  }
  const at = (bone, end) => raise(body.bone(bone, end));
  const axisOf = (digit, side) => unit(cross(unit(sub(at(`finger${digit}-1.${side}`, "tail"), at(`finger${digit}-1.${side}`))), unit(sub(at(`finger${digit}-3.${side}`, "tail"), at(`finger${digit}-3.${side}`)))));
  const out = points.slice();
  for (const [index, list] of pulls) {
    let sum = [0, 0, 0];
    let total = 0;
    for (const [bone, weight] of list) {
      const [, digit, knuckle, side] = bone.match(/^finger(\d)-(\d)\.([LR])$/) ?? [];
      let point = points[index];
      if (digit) {
        const axis = axisOf(digit === "1" ? 2 : digit, side);
        const bends = digit === "1" ? thumb : finger;
        for (let k = Number(knuckle); k >= 1; k -= 1) point = turn(point, at(`finger${digit}-${k}.${side}`), axis, bends[k - 1]);
      }
      sum = add(sum, point, weight);
      total += weight;
    }
    const share = Math.min(1, total);
    out[index] = mix(points[index], sum.map((value) => value / total), share);
  }
  return out;
}

/** Moves the shorts' hem of a cut body along the thigh to where `SHORTS_END` is on that body, easing out around it. */
function levelShorts(points, joints) {
  const hem = new Set();
  const [bare, covered] = [true, false].map((side) => new Set(mesh.triangles.filter(({ flags }) => !flags.arm && flags.bareLeg === side).flatMap(({ corners }) => corners.map(({ point }) => point))));
  for (const point of bare) if (covered.has(point)) hem.add(point);
  const round = ([x, , z], side) => Math.atan2(z - joints[`knee_${side}`][2], x - joints[`knee_${side}`][0]);
  const moved = [];
  for (const side of ["L", "R"]) {
    const long = joints[`hip_${side}`][1] - joints[`knee_${side}`][1];
    const ring = [...hem].filter((i) => (points[i][2] < 0) === (side === "L")).map((i) => ({ turn: round(points[i], side), off: (alongThigh(points[i], joints) - SHORTS_END) * long }));
    points.forEach((point, i) => {
      if ((point[2] < 0) !== (side === "L") || !(bare.has(i) || covered.has(i))) return;
      const turn = round(point, side);
      let total = 0;
      let off = 0;
      for (const one of ring) {
        const weight = Math.exp(-((Math.atan2(Math.sin(one.turn - turn), Math.cos(one.turn - turn)) / 0.15) ** 2));
        total += weight;
        off += weight * one.off;
      }
      if (total < 1e-9) return;
      off /= total;
      const ease = 1 - smooth(0.01, 0.07, Math.abs((alongThigh(point, joints) - SHORTS_END) * long - off));
      if (ease > 0) moved.push([i, [point[0], point[1] + off * ease, point[2]]]);
    });
  }
  for (const [i, point] of moved) points[i] = point;
}

const source = await loadSource();
const shares = limbShares(source.weights);
const neighbours = neighboursOf(source.quads, BODY_POINTS);
const allTriangles = source.quads.flatMap(([a, b, c, d]) => [[a, b, c], [a, c, d]]);
const pointTriangles = allTriangles.map((t) => t.map(([point]) => point));

// Every body and build, dressed; then the hands, relaxed in all of them and holding in one more layer each.
const layers = [];
const names = [];
const bodies = {};
for (const who of WHO) {
  const average = source.body(SHAPES[who].average);
  const joints = jointsOf(average);
  const eyes = average.eyes.map(({ centre, radius }) => ({ centre: raise(centre), radius: radius * (1 - SOLE) }));
  bodies[who] = { joints, eyes };
  for (const build of BUILDS) {
    const body = build === "average" ? average : source.body([...SHAPES[who].average, ...SHAPES[who][build]]);
    const dressed = dress({ points: body.points.map(raise), joints: build === "average" ? joints : jointsOf(body) }, { triangles: pointTriangles, neighbours, shares });
    names.push(`${who} ${build}`);
    layers.push(curl(dressed, body, source.boneWeights, RELAXED));
    if (build === "average") {
      names.push(`${who} grip`);
      layers.push(curl(dressed, body, source.boneWeights, HOLDING));
    }
  }
}
const layer = (name) => names.indexOf(name);

// The insides of mouth, nose and eye sockets are never seen: leave them out on every body.
const insideHead = [...WHO.map((who) => hiddenFaces(layers[layer(`${who} average`)], pointTriangles.map((t, i) => (t.every((point) => shares.head[point] > 0.5) ? i : -1)).filter((i) => i >= 0), pointTriangles))];
/** The line between the lips: its height in the middle, and the corner's height and distance from the middle. */
function mouthOf(points, eye) {
  const hidden = insideHead.reduce((all, one) => new Set([...all].filter((i) => one.has(i))));
  const seen = new Set(pointTriangles.filter((_, i) => !hidden.has(i)).flat());
  const slit = [...new Set([...hidden].flatMap((i) => pointTriangles[i]))].filter((i) => seen.has(i)).map((i) => points[i]).filter(([x, y]) => x > eye.centre[0] && y < eye.centre[1] - 0.034 && y > eye.centre[1] - 0.055);
  const corner = slit.reduce((most, point) => (Math.abs(point[2]) > Math.abs(most[2]) ? point : most));
  const middle = slit.filter(([, , z]) => Math.abs(z) < 0.004);
  return { y: middle.reduce((sum, [, y]) => sum + y, 0) / middle.length, corner: [Math.abs(corner[2]), corner[1]] };
}
for (const who of WHO) bodies[who].mouth = mouthOf(layers[layer(`${who} average`)], bodies[who].eyes[0]);

const mesh = {
  layers,
  perPoint: { weights: source.weights.map((pairs) => pairs), arm: shares.arm.slice(), head: shares.head.slice(), hand: shares.hand.slice() },
  triangles: allTriangles
    .filter((_, i) => !insideHead.every((hidden) => hidden.has(i)))
    .map((t) => ({ corners: t.map(([point, corner]) => ({ point, u: source.uvs[corner][0], v: source.uvs[corner][1] })), flags: {} })),
};

// The kit's lines become edges. Each is where a number changes sign; `along` is measured on the man, and holds for all.
const joints = bodies.man.joints;
let armhole = mesh.perPoint.arm.map((share) => share - 0.5);
for (let i = 0; i < 6; i += 1) armhole = armhole.map((value, point) => (Math.abs(value) < 0.49 ? (value + neighbours[point].reduce((sum, k) => sum + armhole[k], 0) / neighbours[point].length) / 2 : value));
const field = (measure) => layers[layer("man average")].map((point, i) => measure(point, mesh.perPoint.arm[i] > 0.5));
cutAlong(mesh, "arm", armhole);
cutAlong(mesh, "bareArm", field((point, arm) => (arm ? alongArm(point, joints) - SLEEVE_END : -1)));
cutAlong(mesh, "neck", field((point, arm) => (arm ? -1 : point[1] - collarHeight(point, joints))));
cutAlong(mesh, "belowHem", field((point, arm) => (arm ? -1 : hemHeight(point) - point[1])));
cutAlong(mesh, "bareLeg", field((point, arm) => (arm ? -1 : alongThigh(point, joints) - SHORTS_END)));
cutAlong(mesh, "sock", field((point, arm) => (arm ? -1 : SOCK_TOP - point[1])));
// The foot ends inside the shoe, along a plane that rises with the instep.
cutAlong(mesh, "inShoe", field((point, arm) => (arm ? -1 : 0.057 + (point[0] - joints.ankle_L[0]) * 0.11 - point[1])));
mesh.triangles = mesh.triangles.filter(({ flags }) => !flags.inShoe);
const partOf = ({ flags }) => (flags.arm ? (flags.bareArm ? "arm" : "sleeve") : flags.neck ? "head" : flags.sock ? "sock" : flags.bareLeg ? "leg" : flags.belowHem ? "shorts" : "jersey");

// The shorts' hem was measured on the man: slide it level on every other body, and what is near it along.
for (const [index, points] of layers.entries()) levelShorts(points, bodies[names[index].split(" ")[0]].joints);

const fullTriangles = mesh.triangles.map(({ corners }) => corners.map(({ point }) => point));
const normals = layers.map((points) => normalsOf(points, fullTriangles));
// The head is judged larger than life, so it keeps more of its triangles; the hands a little smaller.
const neck = joints.neck;
const space = (point) => {
  const grow = 1 + 0.75 * smooth(0.2, 0.9, mesh.perPoint.head[point]) - 0.12 * smooth(0.4, 0.9, mesh.perPoint.hand[point]);
  return add(neck, sub(layers[layer("man average")][point], neck), grow);
};
const judged = ["man average", "woman average", "man heavy", "woman heavy"].map((name) => normals[layer(name)]);
const reduced = await reduce(compact(toVertices(mesh, partOf)), { count: TRIANGLES, space, normals: judged, weight: 0.2 });
const body = liftCloth(reduced, layers, normals, LIFT);
const pointCount = layers[0].length;
for (const vertex of body.vertices) vertex.weights = mesh.perPoint.weights[vertex.point % pointCount];
// The neckline: the points jersey and neck share, in order round it.
const partsAt = new Map();
for (const { point, part } of reduced.vertices) partsAt.set(point, new Set([...(partsAt.get(point) ?? []), part]));
const neckline = [...partsAt].filter(([, parts]) => parts.has("head") && parts.has("jersey")).map(([point]) => point);
for (const who of WHO) {
  const points = layers[layer(`${who} average`)];
  const middle = neckline.reduce((sum, i) => add(sum, points[i], 1 / neckline.length), [0, 0, 0]);
  const round = (i) => Math.atan2(points[i][2] - middle[2], points[i][0] - middle[0]);
  bodies[who].collar = [...neckline].sort((a, b) => round(a) - round(b)).map((i) => points[i]);
}
const { mouth, eyes: [eye] } = bodies.man;
const atMouth = (point) => {
  const [x, y, z] = layers[layer("man average")][point % pointCount];
  return x > eye.centre[0] - 0.01 && Math.abs(y - mouth.y) < 0.008 && Math.abs(z) < mouth.corner[0] + 0.004;
};
addExtras(body, names.map((name) => bodies[name.split(" ")[0]]), rimOf(body, atMouth));

// ---------- write it down

const pointIds = new Map();
for (const { point } of body.vertices) if (!pointIds.has(point)) pointIds.set(point, pointIds.size);
const base64 = (array) => Buffer.from(array.buffer, array.byteOffset, array.byteLength).toString("base64");
const steps = (values) => {
  const scale = Math.max(1e-6, values.reduce((most, value) => Math.max(most, Math.abs(value)), 0));
  return { data: base64(Int16Array.from(values, (value) => Math.round((value / scale) * 32767))), scale: Number(scale.toPrecision(9)) };
};
const rounded = (value) => (Array.isArray(value) ? value.map(rounded) : Number(value.toFixed(5)));
const offsets = (name, from) => body.positions[layer(name)].flatMap((point, i) => sub(point, body.positions[layer(from)][i]));
const skin = body.vertices.map(({ weights }) => {
  const four = [...weights, ...Array.from({ length: 4 - weights.length }, () => ["hips", 0])];
  const bytes = four.map(([, weight]) => Math.round(weight * 255));
  bytes[0] += 255 - bytes.reduce((a, b) => a + b, 0);
  return { bones: four.map(([bone]) => RIG_BONES.indexOf(bone)), bytes };
});
const data = {
  index: base64(Uint16Array.from(body.index)),
  uv: steps(body.vertices.flatMap(({ u, v }) => [u, v])),
  skinIndex: base64(Uint8Array.from(skin.flatMap(({ bones }) => bones))),
  skinWeight: base64(Uint8Array.from(skin.flatMap(({ bytes }) => bytes))),
  point: base64(Uint16Array.from(body.vertices, ({ point }) => pointIds.get(point))),
  part: base64(Uint8Array.from(body.vertices, ({ part }) => PARTS.indexOf(part))),
  bodies: Object.fromEntries(WHO.map((who) => [who, {
    position: steps(body.positions[layer(`${who} average`)].flat()),
    lean: steps(offsets(`${who} lean`, `${who} average`)),
    heavy: steps(offsets(`${who} heavy`, `${who} average`)),
    grip: steps(offsets(`${who} grip`, `${who} average`)),
    joints: Object.fromEntries(Object.entries(bodies[who].joints).map(([name, at]) => [name, rounded(at)])),
    mouth: { y: rounded(bodies[who].mouth.y), corner: rounded(bodies[who].mouth.corner) },
    collar: rounded(bodies[who].collar),
    eyes: bodies[who].eyes.map(({ centre, radius }) => ({ centre: rounded(centre), radius: rounded(radius) })),
  }])),
};
mkdirSync(join(PUBLIC, "assets/person"), { recursive: true });
writeFileSync(
  join(PUBLIC, "js/view3d/assets/riders/person/bodyData.js"),
  `/** Generated by tools/person/build.mjs (\`make person\`) from MakeHuman's base mesh and shapes (CC0). Do not edit. */\nexport const BODY_DATA = ${JSON.stringify(data)};\n`,
);

for (const who of WHO) {
  const positions = body.positions[layer(`${who} average`)];
  const triangles = Array.from({ length: body.index.length / 3 }, (_, i) => body.index.slice(i * 3, i * 3 + 3));
  const byPoint = body.vertices.map(({ point }) => pointIds.get(point));
  const places = [];
  byPoint.forEach((point, i) => (places[point] = positions[i]));
  const shown = normalsOf(places, triangles.map((t) => t.map((i) => byPoint[i])));
  const [points, own] = [layers[layer(`${who} average`)], normals[layer(`${who} average`)]];
  const map = bakeNormals(
    mesh.triangles.map(({ corners }) => ({ corners, normals: corners.map(({ point }) => own[point]) })),
    triangles.filter((t) => !["shoe", "eye", "mouth"].includes(body.vertices[t[0]].part)).map((t) => ({ corners: t.map((i) => body.vertices[i]), points: t.map((i) => positions[i]), normals: t.map((i) => shown[byPoint[i]]) })),
    NORMAL_MAP,
  );
  const file = png(map, NORMAL_MAP);
  writeFileSync(join(PUBLIC, `assets/person/${who}-normal.png`), file);
  console.log(`${who}: normal map ${Math.round(file.length / 1000)} kB, ${points.length} full points`);
}
const used = {};
for (let i = 0; i < body.index.length; i += 3) used[body.vertices[body.index[i]].part] = (used[body.vertices[body.index[i]].part] ?? 0) + 1;
console.log(`${body.index.length / 3} triangles, ${body.vertices.length} vertices`, used);
