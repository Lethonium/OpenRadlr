/**
 * The island's landmarks: per landmark one near mesh and one far twin (lighthouse, castle ruin, sea arch, a row of
 * windmills), shown by the camera's distance (`settings.buildings`). The windmills' sails turn by `t` within
 * `buildings.near`, the lighthouse lamp glows by `env.night` and is seen from as far as the building reaches. The
 * balloons are loose meshes flown round their loops by the scene's clock (#127's formula): visual only, clients
 * need not agree. A landmark in `frame.asleep` waits for its world project (#91): sails still, lamp dark, no balloons.
 */
import * as THREE from "../../three.js";
import { BUILDINGS } from "../assets/buildings/index.js";
import { createBuildingMaterials, createCollector, createLod, createScratch, createTurners, setGlow } from "./buildingMerge.js";
import { createOwner } from "./tracker.js";
import { GROWN_ONE_OFFS, cinematicBuildings } from "../assets/buildings/cinematic/kit.js";
import { createGrownBuildings, standOf } from "./grownBuildings.js";

/** Balloons are drawn larger than life (about 50 m tall) so they still read from a few kilometres. */
const BALLOON_SIZE = 1.7;
/** A balloon shows its modelled envelope within this many times `buildings.near`, a few cheap rings beyond. */
const BALLOON_NEAR = 2;
/** Metres a balloon bobs up and down, and the clock rates of the bob. */
const BOB = Object.freeze({ height: 3, rate: 0.21, phase: 3 });
/** The sails' turning speed, radians a second: 0.28 to 0.4 by mill. */
const SAILS = Object.freeze({ base: 0.28, spread: 0.12 });
/** The lighthouse beam: lantern height above the member's base, cone length and half-width, seconds a turn takes, and its peak opacity at the lamp. */
const BEAM = Object.freeze({ height: 28, length: 400, radius: 9, turn: 10, opacity: 0.18 });
/** The building each landmark kind stands as. */
const ASSET = Object.freeze({ lighthouse: "lighthouse", castle: "castle", seaArch: "seaArch", windmills: "windmill" });

const BEAM_VERTEX = `
  varying float vAlong; varying float vEdge;
  uniform float uLength;
  #include <fog_pars_vertex>
  void main() {
    vAlong = clamp(position.x / uLength, 0.0, 1.0);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vEdge = abs(dot(normalize(normalMatrix * normal), normalize(-mvPosition.xyz)));
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }`;
const BEAM_FRAGMENT = `
  varying float vAlong; varying float vEdge;
  uniform vec3 uColor; uniform float uOpacity;
  #include <fog_pars_fragment>
  void main() {
    float fade = pow(1.0 - vAlong, 2.0) * smoothstep(0.0, 0.9, vEdge);
    #ifdef USE_FOG
      fade *= exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);
    #endif
    gl_FragColor = vec4(uColor * fade * uOpacity, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/**
 * The beam's material: additive light that is strongest at the lamp, fades to nothing along the length (so there is
 * no end cap) and towards the cone's silhouette (soft edges), and thins with the scene's fog instead of ignoring it.
 */
function beamMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { uLength: { value: BEAM.length }, uColor: { value: new THREE.Color(0xfff2c0) }, uOpacity: { value: BEAM.opacity } }]),
    vertexShader: BEAM_VERTEX,
    fragmentShader: BEAM_FRAGMENT,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
    fog: true,
  });
}

/**
 * Where a balloon is at `t` seconds on the clock, as [x, y, z]: round its loop, bobbing a few metres.
 * @param {{x: number, z: number, y: number, radius: number, phase: number, speed: number}} balloon a balloon member of the plan's landmark
 * @param {number} t
 */
export function balloonAt({ x, z, y, radius, phase, speed }, t) {
  const angle = phase + t * speed;
  return [x + Math.cos(angle) * radius, y + Math.sin(t * BOB.rate + phase * BOB.phase) * BOB.height, z + Math.sin(angle) * radius];
}

/**
 * @param {{landmarks: import("../../world/plan/landmarks.js").Landmark[]}} plan
 * @param {{season?: string, settings: import("../quality.js").QualitySettings, uniforms: object, track: import("./tracker.js").Tracker["track"],
 *   facades?: import("../../three.js").Texture}} options
 */
export function createLandmarkLayer(plan, { season = "summer", settings, uniforms, track, facades }) {
  const { own, disposeAll } = createOwner(track);
  const object = new THREE.Group();
  object.name = "landmarks";
  const materials = createBuildingMaterials({ uniforms, facades, own });
  const reach = settings.buildings;
  const detail = settings.detail;
  const turners = createTurners(object, materials.solid, own);
  const scratch = createScratch();
  const part = (asset, options) => asset.parts({ season, detail, ...options, own: scratch.own });
  // Cinematic: the lighthouse, the castle and the windmills are generative near the camera (grownBuildings.js).
  const grown = cinematicBuildings() ? createGrownBuildings({ parent: object, solid: materials.solid, uniforms, own, far: reach.far, name: "landmarks", budgetMs: settings.buildBudgetMs ?? Infinity }) : null;

  /** Two additive cones back to back, turning once per `BEAM.turn` seconds, standing at the lantern. */
  const makeBeam = (member) => {
    const beam = new THREE.Group();
    beam.name = "lighthouse-beam";
    beam.position.set(member.x, member.y + BEAM.height, member.z);
    beam.visible = false;
    const material = own(beamMaterial());
    for (const turn of [0, Math.PI]) {
      const cone = own(new THREE.ConeGeometry(BEAM.radius, BEAM.length, 24, 1, true));
      cone.translate(0, -BEAM.length / 2, 0).rotateZ(Math.PI / 2).rotateY(turn);
      const mesh = new THREE.Mesh(cone, material);
      mesh.frustumCulled = false;
      beam.add(mesh);
    }
    object.add(beam);
    return beam;
  };

  const landmarks = plan.landmarks.filter((landmark) => ASSET[landmark.kind]).map((landmark, i) => {
    const asset = BUILDINGS[ASSET[landmark.kind]];
    const collector = createCollector();
    landmark.members.forEach((member, k) => {
      const parts = part(asset, { seed: i * 16 + k + 1 });
      const at = { x: member.x, y: member.y, z: member.z, yaw: member.yaw };
      const recipe = grown && GROWN_ONE_OFFS[ASSET[landmark.kind]];
      if (recipe) {
        const spin = parts.movers.sails ? { speed: SAILS.base + SAILS.spread * ((k * 0.37) % 1), phase: k * 1.3 } : null;
        grown.add({ build: (keep) => recipe({ season, seed: i * 16 + k + 1, own: keep }), stand: standOf(parts), at, spin });
        return;
      }
      collector.add(parts, at);
      if (parts.movers.sails) turners.add(parts.movers.sails, at, { speed: SAILS.base + SAILS.spread * ((k * 0.37) % 1), phase: k * 1.3, far: reach.far });
    });
    const lod = createLod(collector.merged(own), { materials, centre: [landmark.x, landmark.z], reach, name: `landmark-${landmark.id}` });
    object.add(lod.object);
    const beam = landmark.kind === "lighthouse" ? makeBeam(landmark.members[0]) : null;
    return { id: landmark.id, kind: landmark.kind, x: landmark.x, z: landmark.z, near: lod.near, far: lod.far, glow: lod.glow, lod, beam };
  });

  const flights = plan.landmarks.filter((landmark) => landmark.kind === "balloons").flatMap((landmark) => landmark.members);
  const shapes = new Map();
  const shapeOf = (palette) => {
    if (!shapes.has(palette)) {
      const parts = BUILDINGS.balloon.parts({ season, detail, seed: palette + 1, own });
      shapes.set(palette, { near: parts.near[0].geometry, far: parts.far[0].geometry, glow: parts.glows[0] });
    }
    return shapes.get(palette);
  };
  const balloons = flights.map((flight) => {
    const shape = shapeOf(flight.palette);
    const mesh = new THREE.Mesh(shape.near, materials.solid);
    mesh.scale.setScalar(BALLOON_SIZE);
    mesh.castShadow = false;
    const burner = new THREE.Mesh(shape.glow, materials.glow);
    burner.visible = false;
    mesh.add(burner);
    object.add(mesh);
    return { mesh, flight, shape, burner };
  });
  scratch.release();

  let lit = false;
  return {
    object,
    landmarks,
    balloons,
    turners: turners.list,
    update(frame) {
      const { x, z } = frame.camera.position;
      const asleep = frame.asleep ?? [];
      const lamp = lit && !asleep.includes("lighthouse");
      const flying = !asleep.includes("balloons");
      const mills = asleep.includes("windmills") ? { ...frame, t: 0 } : frame;
      grown?.update(mills);
      for (const entry of landmarks) {
        entry.lod.update(frame.camera);
        if (entry.kind === "lighthouse" && entry.glow) entry.glow.visible = lamp && Math.hypot(x - entry.x, z - entry.z) < reach.far;
        if (entry.beam) {
          entry.beam.visible = lamp && Math.hypot(x - entry.x, z - entry.z) < reach.far;
          entry.beam.rotation.y = ((frame.t / BEAM.turn) * Math.PI * 2) % (Math.PI * 2);
        }
      }
      for (const balloon of balloons) {
        balloon.mesh.visible = flying;
        if (!flying) continue;
        const [bx, by, bz] = balloonAt(balloon.flight, frame.t);
        balloon.mesh.position.set(bx, by, bz);
        const close = Math.hypot(x - bx, z - bz) < reach.near * BALLOON_NEAR;
        balloon.mesh.geometry = close ? balloon.shape.near : balloon.shape.far;
        balloon.burner.visible = close && lit;
      }
      turners.update(mills, reach);
    },
    pending: () => grown?.pending() ?? 0,
    setEnvironment(env) {
      lit = setGlow(materials.glow, env.night);
      for (const entry of landmarks) entry.lod.light(lit);
    },
    dispose() {
      grown?.dispose();
      object.clear();
      disposeAll();
    },
  };
}
