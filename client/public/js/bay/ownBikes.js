/**
 * The app's own bicycles (view3d/assets/riders/bicycle.js) for the bay's engine, which has a Three.js of its own: the
 * shapes are taken over as they are, the colours of frame and trim are left to the material (bay/src/bike-model.js).
 *
 * Ours look along +x with the drive side at +z; the bay's along -z with it at +x. So a bicycle here is ours turned by a
 * quarter, and moved until its wheels stand where the rail (rail.js) puts them.
 */
import * as THREE from "../../bay/lib/three.module.min.js";
import { BIKE, bikeMaterial, shapesOf } from "../../bay/src/bike-model.js";
import { createBike, createSimpleBike } from "../view3d/assets/riders/bicycle.js";
import { colour } from "../view3d/assets/geom.js";

export const OWN_BIKES = Object.freeze(["road", "gravel", "city", "sleigh"]);

/** The bay's figures have shorter legs than our riders: from the bottom bracket to the saddle (metres). */
const SADDLE_M = 0.665;
/** Nearer than this one sees the whole bicycle, up to the second a simple one (metres), as for the touring bicycle. */
const NEAR_M = 15;
const FAR_M = 170;
/** Colours nobody picks: where a shape has them, the material puts the rider's own. */
const FRAME = "#010203";
const TRIM = "#040506";
const FLAGS = [[FRAME, -1], [TRIM, -2]].map(([value, flag]) => [colour(value).toArray().map(Math.fround), flag]);

/** From a hip on the saddle to the shoulder, and from there to the bars with the elbows a little bent (metres). */
const TRUNK_M = 0.47;
const ARMS_M = 0.545;
const HIP_UP_M = 0.1;
/** Swept bars pass this far outside the point our own riders reach for (metres). */
const SWEPT_M = 0.05;
/** How a hand lies: its fingers' and its palm's direction for the right hand, and how far above the bar. */
const ON_HOODS = Object.freeze({ f: [-0.12, -0.5, -0.86], n: [-0.8, -0.52, 0.3], up: 0.008 });
const ON_GRIPS = Object.freeze({ f: [-0.2, -0.68, -0.7], n: [-0.88, -0.2, 0.44], up: 0.004 });

const turned = (v, shift) => [v.z, v.y, shift - v.x];

/** Where the figure sits, holds on and pedals, as character-ride.js asks for it. */
function fitOf(fit) {
  const shift = (BIKE.zf + BIKE.zr) / 2 + (fit.front.x + fit.rear.x) / 2;
  const saddle = turned(fit.saddle, shift);
  const grip = turned(fit.grips[fit.T.grip][1], shift);
  if (fit.T.bar === "swept") grip[0] += SWEPT_M;
  const away = (lean) => Math.hypot(saddle[2] - TRUNK_M * Math.sin(lean) - grip[2], saddle[1] + HIP_UP_M + TRUNK_M * Math.cos(lean) - grip[1], grip[0] - 0.175);
  let lean = 0.15;
  while (lean < 1 && away(lean) > ARMS_M) lean += 0.01;
  return {
    shift, saddle, grip, lean, bb: turned(fit.bb, shift), crank: fit.crankLen, pedal: fit.q, h0: turned(fit.headTop, shift),
    axis: new THREE.Vector3(...turned(fit.up, 0)).normalize(), hold: fit.T.grip === "hoods" ? ON_HOODS : ON_GRIPS,
  };
}

/** One of our shapes for the bay's bicycle material. */
function shapeOf(geometry) {
  const { position, normal, color, surface } = geometry.attributes;
  const finish = surface.array.slice();
  for (let i = 0; i < color.count; i++)
    for (const [[r, g, b], flag] of FLAGS) if (color.getX(i) === r && color.getY(i) === g && color.getZ(i) === b) finish[i * 3 + 2] = flag;
  const shape = new THREE.BufferGeometry();
  for (const [name, array] of [["position", position.array], ["normal", normal.array], ["color", color.array], ["aM", finish]]) shape.setAttribute(name, new THREE.BufferAttribute(array, 3));
  shape.computeBoundingSphere();
  return shape;
}

const shapeIn = (group) => shapeOf(group.children.find((child) => child.isMesh).geometry);

function shapesFor(type) {
  const bike = createBike({ type, frame: FRAME, accent: TRIM, saddleHeight: SADDLE_M });
  const { fit } = bike;
  const lamp = fit.clamp.clone().sub(fit.headTop);
  const shapes = {
    fit: fitOf(fit), radius: fit.wheelRadius, rear: fit.rear, bb: fit.bb, head: fit.headTop, front: fit.front.clone().sub(fit.headTop), up: fit.up, lamp,
    frame: shapeIn(bike.object), rearWheel: shapeIn(bike.rearWheel), steer: shapeIn(bike.steer), frontWheel: shapeIn(bike.frontWheel), crank: shapeIn(bike.crank),
    pedals: bike.pedals.map(shapeIn), far: shapeIn(createSimpleBike({ type, frame: FRAME }).object),
  };
  bike.kit.material.dispose();
  return shapes;
}

/**
 * One of our bicycles with the parts and calls of the bay's (createBike in bay/src/bike-model.js).
 * @param {object} ctx the bay world's
 * @param {{bike: string, frame: string, trim: string}} figure
 */
export function createOwnBike(ctx, { bike: kind, frame, trim }) {
  const S = shapesOf(ctx, kind, () => shapesFor(kind));
  const mat = bikeMaterial(ctx, { paint: frame, trim });
  const object = new THREE.Group();
  object.name = "bicycle";
  const [near, afar] = [new THREE.Group(), new THREE.Group()];
  for (const group of [near, afar]) {
    group.rotation.y = Math.PI / 2;
    group.position.z = S.fit.shift;
    object.add(group);
  }
  const part = (shape, to, at = null) => {
    const mesh = new THREE.Mesh(shape, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.layers.enable(3);
    if (at) mesh.position.copy(at);
    to.add(mesh);
    return mesh;
  };
  part(S.frame, near);
  const wr = part(S.rearWheel, near, S.rear);
  const front = new THREE.Group();
  front.position.copy(S.head);
  near.add(front);
  part(S.steer, front);
  const wf = part(S.frontWheel, front, S.front);
  // The lamp shines along its own -z.
  const lens = new THREE.Object3D();
  lens.position.copy(S.lamp);
  lens.rotation.y = -Math.PI / 2;
  front.add(lens);
  const cr = part(S.crank, near, S.bb);
  const ped = [part(S.pedals[1], near), part(S.pedals[0], near)];
  part(S.far, afar);
  afar.visible = false;
  return {
    kind, object, near, far: afar, mat, lens, lit: mat.lit, front, wf, wr, cr, ped, fit: S.fit, seat: new THREE.Vector3(...S.fit.saddle),
    /** Bars, cranks and wheels in radians, as the touring bicycle has them; its wheels are a little larger. */
    set(steer, crank, roll) {
      front.quaternion.setFromAxisAngle(S.up, steer);
      const angle = Math.PI / 2 - crank;
      cr.rotation.z = angle;
      wf.rotation.z = wr.rotation.z = (-roll * BIKE.r) / S.radius;
      for (const [i, side] of [1, -1].entries()) {
        const a = side > 0 ? angle : angle + Math.PI;
        ped[i].position.set(S.bb.x + Math.cos(a) * S.fit.crank, S.bb.y + Math.sin(a) * S.fit.crank, side * S.fit.pedal);
        ped[i].rotation.z = 0.16 * Math.cos(a);
      }
    },
    lod(d) {
      near.visible = d <= NEAR_M;
      afar.visible = d > NEAR_M && d < FAR_M;
    },
    dispose() {
      mat.dispose();
    },
  };
}
