/**
 * The road's furniture from the placements the world's worker made (`world.furniture`): guard rails (a post and a
 * beam per segment, each kind one instanced mesh), the crowd barriers (a post and a striped board per segment), the warning triangles and village boards (a post mesh and a
 * painted-face mesh per kind) and the flamme rouge over the road. Static. The painted faces glow a little more at
 * dusk and night (`env.night`). Their colours are the biome's palette.
 */
import * as THREE from "../../three.js";
import { addHook, cloudShadows, heightFog } from "../assets/materials.js";
import { box, merge, paint } from "../assets/geom.js";
import { chevronSignParts, createFaceMaterial, flammeRougeParts, villageSignParts, warningSignParts } from "../assets/props/roadSigns.js";
import { shadowReach } from "../quality.js";
import { createNearShadows } from "./nearShadows.js";
import { createOwner } from "./tracker.js";

/** Side (metres) of the areas the furniture is grouped in, so the camera culls the far ones. */
const CELL = 300;

/** How much a sign face gives off of its own colour by day, and the most it adds at night. */
const GLOW = Object.freeze({ day: 0.1, night: 0.6 });
/** A rail's beam: height and depth (metres), and how high it floats above the road. */
const BEAM = Object.freeze({ height: 0.3, depth: 0.06, lift: 0.55 });
/** A rail's post: width, height and how far its centre stands over the road. */
const POST = Object.freeze({ width: 0.12, height: 1.4, lift: -0.05 });
/** A barrier's board: height, depth and how high it floats; its post's width and height. */
const BOARD = Object.freeze({ height: 0.28, depth: 0.04, lift: 0.85 });
const BARRIER_POST = Object.freeze({ width: 0.07, height: 1.0 });
const UP = new THREE.Vector3(0, 1, 0);

const linear = ([r, g, b]) => new THREE.Color().setRGB(r, g, b);

// Neighbouring spans share a post. Include the far end of each run, even
// where a junction cut a gap or the two sides alternate in the input.
function supports(segments) {
  const unique = new Map();
  for (const { a, b, footA, footB } of segments) {
    for (const end of [a, b]) {
      const key = end.map((n) => Math.round(n * 1000)).join(",");
      unique.set(key, { a: end, b: end === a ? b : a, foot: end === a ? footA : footB, terminal: !unique.has(key) });
    }
  }
  return [...unique.values()];
}

// Fold the two faces of a unit beam into a corrugated steel profile.
function guardBeam(color) {
  const shape = new THREE.BoxGeometry(1, BEAM.height, BEAM.depth, 1, 4, 1);
  const points = shape.attributes.position;
  for (let i = 0; i < points.count; i++) {
    const row = Math.round(points.getY(i) * 4 / BEAM.height);
    if (Math.abs(row) === 1) points.setZ(i, points.getZ(i) * 2.4);
  }
  const beam = paint(shape, color);
  beam.computeVertexNormals();
  return beam.translate(0, BEAM.lift, 0);
}


/**
 * @param {{furniture?: {rails: {a: number[], b: number[]}[], signs: {kind: string, position: number[], yaw: number}[],
 *   flammeRouge: {position: number[], yaw: number, halfWidth: number}|null}}} world
 * @param {{biome: import("../biomes/index.js").Biome, settings: import("../quality.js").QualitySettings, uniforms?: object, track: import("./tracker.js").Tracker["track"]}} options
 */
export function createFurnitureLayer(world, { biome, settings, uniforms, track }) {
  const { own, disposeAll } = createOwner(track);
  const { rails = [], signs = [], flammeRouge = null, barriers = [] } = world.furniture ?? {};
  const palette = biome.palette;
  const object = new THREE.Group();
  object.name = "furniture";
  const hook = (material) => (uniforms ? addHook(addHook(material, cloudShadows(uniforms)), heightFog(uniforms)) : material);
  const solid = () => hook(own(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 })));
  const faces = hook(createFaceMaterial(own));
  const scratch = { matrix: new THREE.Matrix4(), along: new THREE.Vector3(), across: new THREE.Vector3(), at: new THREE.Vector3(), size: new THREE.Vector3(1, 1, 1), turn: new THREE.Quaternion(), angles: new THREE.Euler(0, 0, 0, "YXZ") };

  /** Each kind's instanced meshes, one per area: the camera culls the ones out of view or beyond `reach`, and their
   * shadows are cast from near the rider only (nearShadows.js). The route's furniture in one mesh was drawn whole,
   * every frame, wherever the rider was. */
  const byKind = [];
  /**
   * Instanced meshes of `geometry`, one per `CELL` area, with one matrix per entry (`matrixOf(entry, matrix)` writes
   * it) and, given `colorOf(entry, color)`, a colour.
   */
  const instanced = (name, geometry, material, entries, matrixOf, colorOf = null) => {
    own(geometry);
    const areas = new Map();
    for (const entry of entries) {
      const elements = matrixOf(entry, scratch.matrix).elements.slice();
      const key = `${Math.floor(elements[12] / CELL)},${Math.floor(elements[14] / CELL)}`;
      if (!areas.has(key)) areas.set(key, []);
      areas.get(key).push({ entry, elements });
    }
    const meshes = [];
    const color = new THREE.Color();
    for (const list of areas.values()) {
      const mesh = new THREE.InstancedMesh(geometry, material, list.length);
      mesh.name = name;
      list.forEach(({ entry, elements }, i) => {
        mesh.instanceMatrix.array.set(elements, i * 16);
        if (colorOf) mesh.setColorAt(i, colorOf(entry, color));
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
      object.add(mesh);
      meshes.push(mesh);
    }
    byKind.push(meshes);
    return meshes;
  };

  if (rails.length > 0) {
    // The beam is a unit box along x, so the matrix stretches it from a to b; the post stands at a, unstretched.
    const beams = guardBeam(linear(palette.metal));
    const posts = merge([box(POST.width, POST.height, POST.width, linear(palette.pole), 0, POST.lift, 0)]);
    const { along, across, at } = scratch;
    instanced("rails", beams, solid(), rails, ({ a, b }, matrix) => {
      along.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      across.crossVectors(along, UP).normalize();
      return matrix.makeBasis(along, UP, across).setPosition(at.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2));
    }, ({ a }, color) => color.setScalar(0.91 + 0.09 * Math.cos(a[0] * 0.07 + a[2] * 0.11)));
    const feet = supports(rails);
    const cap = paint(new THREE.SphereGeometry(0.16, 8, 6), linear(palette.metal));
    instanced("rail-ends", cap, solid(), feet.filter((foot) => foot.terminal), ({ a }, matrix) =>
      matrix.makeTranslation(a[0], a[1] + BEAM.lift, a[2]));
    instanced("rail-posts", posts, solid(), feet, ({ a, b, foot }, matrix) => {
      along.set(b[0] - a[0], 0, b[2] - a[2]).normalize();
      across.crossVectors(along, UP);
      const top = POST.lift + POST.height / 2;
      const stretch = Math.max(1, (a[1] + top - (foot ?? a[1]) + 0.1) / POST.height);
      return matrix.makeBasis(along, UP, across).scale(scratch.size.set(1, stretch, 1)).setPosition(at.set(a[0], a[1] + top * (1 - stretch), a[2]));
    });
  }

  if (barriers.length > 0) {
    // The board is a unit box along x like a rail's beam; its stripe colour is the instance's.
    const stripe = new THREE.Color();
    instanced("barriers", merge([box(1, BOARD.height, BOARD.depth, new THREE.Color().setRGB(1, 1, 1), 0, 0, 0)]), solid(), barriers, ({ a, b }, matrix) => {
      const { along, across, at } = scratch;
      along.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      // Where the road's start cuts a segment to nothing there is nothing to draw.
      if (along.lengthSq() < 1e-9) return matrix.makeScale(0, 0, 0);
      across.crossVectors(along, UP).normalize();
      return matrix.makeBasis(along, UP, across).setPosition(at.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + BOARD.lift, (a[2] + b[2]) / 2));
    }, ({ color }, out) => out.copy(stripe.setRGB(...color)));
    const post = box(BARRIER_POST.width, BARRIER_POST.height, BARRIER_POST.width, linear(biome.road.barrier.post), 0, BARRIER_POST.height / 2, 0);
    instanced("barrier-posts", merge([post]), solid(), supports(barriers), ({ a }, matrix) => matrix.makeTranslation(a[0], a[1], a[2]));
  }

  scratch.size.set(1, 1, 1);
  const placeSign = ({ position, yaw }, matrix) => {
    scratch.angles.y = yaw;
    return matrix.compose(scratch.at.fromArray(position), scratch.turn.setFromEuler(scratch.angles), scratch.size);
  };
  for (const [kind, parts] of [["chevron", chevronSignParts], ["warning", warningSignParts], ["village", villageSignParts]]) {
    const placed = signs.filter((sign) => sign.kind === kind);
    if (placed.length === 0) continue;
    const { geometry, glow } = parts(palette);
    instanced(`${kind}-posts`, geometry, solid(), placed, placeSign);
    instanced(`${kind}-faces`, glow, faces, placed, placeSign);
  }

  if (flammeRouge) {
    const { geometry, glow } = flammeRougeParts(flammeRouge.halfWidth, palette);
    const group = new THREE.Group();
    group.name = "flamme-rouge";
    const frame = new THREE.Mesh(own(geometry), solid());
    frame.castShadow = settings.shadows;
    group.add(frame, new THREE.Mesh(own(glow), faces));
    group.position.fromArray(flammeRouge.position);
    group.rotation.y = flammeRouge.yaw;
    object.add(group);
  }

  const shadows = createNearShadows({ own });
  for (const meshes of byKind) {
    if (settings.shadows) shadows.add(meshes, object);
    else for (const mesh of meshes) mesh.castShadow = false;
  }
  /** How far (metres) the furniture is drawn: the level's posts and rails. */
  const reach = settings.roadDetail?.posts ?? Infinity;
  return {
    object,
    update(frame) {
      const eye = frame.camera?.position;
      shadows.update(frame.focus ?? [eye?.x ?? 0, 0, eye?.z ?? 0], shadowReach(settings));
      if (!eye) return;
      for (const meshes of byKind) {
        for (const mesh of meshes) {
          const { center, radius } = mesh.boundingSphere;
          mesh.visible = Math.hypot(center.x - eye.x, center.y - eye.y, center.z - eye.z) - radius <= reach;
        }
      }
    },
    setEnvironment(env) {
      faces.emissiveIntensity = GLOW.day + GLOW.night * Math.min(1, Math.max(0, env.night ?? 0));
    },
    dispose() {
      object.clear();
      disposeAll();
    },
  };
}
