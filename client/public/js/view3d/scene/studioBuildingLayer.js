/**
 * The spin studio in the valley: the shell (plinth, a storey per floor, roof with its sign) and one room per storey,
 * stacked at the studio's site, one dark floor from the start. The floor count follows the frame (`frame.studio = {floors, open}`: the studio's rooms,
 * or more where a rider sits higher), so nothing of it is baked into the world; the shell and rooms are rebuilt only
 * when the count changes. Floors below `open` are lit, the others dark behind darker glass. The riders and the coaches
 * are ordinary entries of the rider layer.
 */
import * as THREE from "../../three.js";
import { GLASS_LOOK, createStudioRoom, createStudioShell } from "../assets/buildings/spinStudio.js";
import { FLOOR_HEIGHT, SLAB } from "../../world/studioLayout.js";
import { createOwner } from "./tracker.js";

/** The glass of an open floor, and of a closed one. */
const OPEN_GLASS = Object.freeze({ opacity: GLASS_LOOK.opacity, colour: new THREE.Color(GLASS_LOOK.colour).getHex() });
const CLOSED_GLASS = Object.freeze({ opacity: 0.75, colour: 0x405060 });

/**
 * @param {{position: number[], yaw: number}} site from `studioSite`
 * @param {{settings: import("../quality.js").QualitySettings, uniforms?: object, track: import("./tracker.js").Tracker["track"]}} options
 */
export function createStudioBuildingLayer(site, { settings, uniforms, track }) {
  const object = new THREE.Group();
  object.name = "studio";
  object.position.fromArray(site.position);
  object.rotation.y = site.yaw;

  let built = null;
  /**
   * The building before the last rebuild, out of the scene but not yet freed: freeing a material frees its compiled
   * shader once nothing else uses it, and the new building's materials, of the same kinds, would compile again the
   * first time it came into view (a stutter mid-ride). Freed at the next rebuild.
   */
  let retired = null;
  let floors = 0;
  let open = -1;

  const free = (building) => building?.owner.disposeAll();
  const clear = () => {
    if (!built) return;
    object.remove(built.group);
    free(retired);
    retired = built;
    built = null;
  };

  const build = (count) => {
    clear();
    const owner = createOwner(track);
    const group = new THREE.Group();
    group.name = "studio-building";
    const shell = createStudioShell({ floors: count, own: owner.own, uniforms });
    group.add(shell.object);
    const panes = shell.glass.map((pane) => {
      pane.material = owner.own(pane.material.clone());
      return pane;
    });
    const rooms = [];
    for (let floor = 0; floor < count; floor += 1) {
      const room = createStudioRoom({ own: owner.own, uniforms });
      room.object.name = `room-${floor}`;
      room.object.position.y = floor * FLOOR_HEIGHT + SLAB;
      group.add(room.object);
      rooms.push(room);
    }
    group.traverse((child) => {
      if (child.isMesh) child.castShadow = child.castShadow && settings.shadows;
    });
    object.add(group);
    built = { group, owner, rooms, panes };
    floors = count;
    open = -1;
  };

  const light = (count) => {
    open = count;
    built.rooms.forEach((room, floor) => room.setOpen(floor < count));
    built.panes.forEach((pane, floor) => {
      const look = floor < count ? OPEN_GLASS : CLOSED_GLASS;
      pane.material.opacity = look.opacity;
      pane.material.color.setHex(look.colour);
    });
  };

  // One dark floor from the start: the world's shaders are warmed when the layer is made, before its first frame,
  // and a building made only then compiled its own the first time it came into view (a stutter mid-ride). A frame
  // with more floors builds them again from the same kinds of material, whose shaders are ready.
  build(1);
  light(0);

  return {
    object,
    /** @param {{studio?: {floors: number, open: number}}} frame */
    update(frame) {
      const state = frame.studio;
      if (!state) return;
      if (!built || state.floors !== floors) build(state.floors);
      if (state.open !== open) light(state.open);
    },
    setEnvironment() {},
    dispose() {
      clear();
      free(retired);
      retired = null;
      object.clear();
    },
  };
}
