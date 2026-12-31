/** What can stand between the drone (droneCamera.js) and its rider in the bay's world: leaves, the land, houses and bridges. */
import { skeleton } from "../../bay/src/worlds/bay/vegetation-pines.js";

/** Metres of air it wants around the leaves. */
const AIR = 0.4;
/** And around itself, so that no twig fills the picture. */
const ROOM = 2.5;
/** The furthest a crown reaches from its trunk (metres): trees further away than this from the line of sight are not asked. */
const WIDEST = 10;
/** How many places on the line of sight are looked at for land and walls. */
const PLACES = 12;

/** Of every kind of tree at size 1: how far its crown reaches from the trunk, its top, and its parts as [x, y, z, width, height]. */
const shapes = new Map();
function shapeOf(v) {
  let shape = shapes.get(v);
  if (!shape) {
    const parts = skeleton(v).puffs.map(({ c, r }) => [c.x, c.y, c.z, Math.max(r.x, r.z), r.y]);
    shape = { parts, reach: Math.max(...parts.map(([x, , z, wide]) => Math.hypot(x, z) + wide)), top: Math.max(...parts.map(([, y, , , high]) => y + high)) };
    shapes.set(v, shape);
  }
  return shape;
}

/** Whether the crown of a tree (`{v, x, y, z, s, yaw}`, as they are sown) comes closer than `air` metres to the line from `a` to `b`. */
export function crownHides({ v, x, y, z, s, yaw }, a, b, air = AIR) {
  const { parts, reach, top } = shapeOf(v);
  const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
  const [ax, ay, az] = [a.x - x, a.y - y, a.z - z];
  // most trees are too far to the side, or the line passes over them
  const flat = dx * dx + dz * dz || 1e-9;
  const side = Math.min(1, Math.max(0, -(ax * dx + az * dz) / flat));
  const wide = reach * s + air;
  if ((ax + side * dx) ** 2 + (az + side * dz) ** 2 > wide * wide) return false;
  const span = wide / Math.sqrt(flat);
  const lowest = ay + dy * (dy < 0 ? Math.min(1, side + span) : Math.max(0, side - span));
  if (lowest > top * s + air) return false;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  for (const [px, py, pz, r, h] of parts) {
    // measured in its own size every part of the crown is a ball of radius 1
    const w = 1 / (r * s + air);
    const u = 1 / (h * s + air);
    const fx = (ax - (px * cos + pz * sin) * s) * w;
    const fy = (ay - py * s) * u;
    const fz = (az - (pz * cos - px * sin) * s) * w;
    const lx = dx * w;
    const ly = dy * u;
    const lz = dz * w;
    const at = Math.min(1, Math.max(0, -(fx * lx + fy * ly + fz * lz) / (lx * lx + ly * ly + lz * lz || 1)));
    if ((fx + at * lx) ** 2 + (fy + at * ly) ** 2 + (fz + at * lz) ** 2 < 1) return true;
  }
  return false;
}

/** Whether a tree is in the drone's way: before the rider, or right beside the drone. */
export const leavesBetween = (tree, eye, at) => crownHides(tree, eye, at) || crownHides(tree, eye, eye, ROOM);

/** @param {object} world the bay's (bay/src/world.js) @returns {{sees: (eye: object, at: object) => boolean, floorAt: (x: number, z: number) => number}} */
export function droneSight(world) {
  const floorAt = (x, z) => Math.max(world.hf.heightAt(x, z), world.waterAt(x, z));
  const solid = ({ x, y, z }) =>
    y < world.hf.heightAt(x, z) + AIR || world.col.near(x, z).some((c) => !c.disabled && (c.kind === "obb" || c.r > 0.6) && y > c.y0 && y < c.y1 && world.col.inside(c, x, z, AIR));
  const sees = (eye, at) => {
    for (let i = 0; i < PLACES; i++) {
      const k = i / PLACES;
      if (solid({ x: eye.x + (at.x - eye.x) * k, y: eye.y + (at.y - eye.y) * k, z: eye.z + (at.z - eye.z) * k })) return false;
    }
    const reach = Math.hypot(eye.x - at.x, eye.z - at.z) / 2 + WIDEST;
    return !world.parts.vegetation?.someTree((eye.x + at.x) / 2, (eye.z + at.z) / 2, reach, (tree) => leavesBetween(tree, eye, at));
  };
  return { sees, floorAt };
}
