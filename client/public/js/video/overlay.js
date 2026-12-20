/**
 * The Video view's overlay (#174): riders and lemons drawn live over a route's recorded video, with the camera of the
 * frame on screen (its track, bench/filmRun.js), lit by the recording's sun and casting real shadows onto a strip of
 * road that shows nothing but them (video/shadowStrip.js), and the boards' posters (video/posterLayer.js). Arches,
 * trees and the boards themselves are in the video.
 *
 * Riders are placed as View3D places road riders: on the riding line in their lane, wheels on the drawn asphalt,
 * leaning into bends, dressed in their looks. Vehicles, the gym and riders on other routes are not drawn.
 */
import * as THREE from "../three.js";
import { createRiderLayer } from "../view3d/scene/riderLayer.js";
import { createLemonLayer } from "../view3d/scene/lemonLayer.js";
import { createOwner } from "../view3d/scene/tracker.js";
import { createSharedUniforms } from "../view3d/assets/materials.js";
import { videoOverlaySettings } from "../view3d/quality.js";
import { RiderLooks } from "../view3d/riderLooks.js";
import { LeanEaser, leanAngle } from "../view3d/lean.js";
import { botTint, hexToRgb, linearOf } from "../view3d/tints.js";
import { riddenSurface } from "../view3d/world.js";
import { bikeOnRoad, riderPosition, roadHalfWidth } from "../world/roads.js";
import { TIME_PRESETS, environmentAt } from "../world/daylight.js";
import { isRemote } from "../view/remoteRiders.js";
import { roadStrip } from "./shadowStrip.js";
import { createPosterLayer } from "./posterLayer.js";
import { goalGroundAt } from "./goalGround.js";
import { createBoardLayer } from "../view3d/scene/boardLayer.js";
import { GoalFrames } from "../view3d/goalFrames.js";

/** How dark the riders' shadows fall on the recorded road (tuned against the recording, see the match test). */
export const SHADOW_OPACITY = 0.45;
/** The strip is rebuilt once the shown road has moved this far from where it was built (m). */
const STRIP_REBUILD_M = 20;
/** Lemons in reach of my rider (m), as in View3D. */
const LEMON_REACH = Object.freeze({ behind: 30, ahead: 400 });
/** Goal boards are drawn this far ahead at most (the overlay can't tell which hill hides one further on) (m). */
const GOAL_AHEAD_M = 300;
/** Where the sun sits above the riders, for its shadow camera (m). */
const SUN_DISTANCE = 80;

/** A screen's pixels count at most this many per CSS pixel: sharper is not seen over a video, and costs a weak device. */
const MAX_PIXEL_RATIO = 2;

/**
 * The overlay's drawing size: the recording's shape at the pixels its box shows (`object-fit: cover`, so the box's
 * longer side decides), never sharper than the recording or the quality played (`maxHeight`). A box not laid out
 * yet (0×0) gets the quality played.
 * @param {{width: number, height: number}} recording
 * @param {{width: number, height: number}} box CSS px
 * @param {{pixelRatio: number, maxHeight: number}} screen
 */
export function overlaySize(recording, box, { pixelRatio, maxHeight }) {
  const top = Math.min(recording.height, maxHeight);
  const scale = Math.max(box.width / recording.width, box.height / recording.height) * Math.min(pixelRatio, MAX_PIXEL_RATIO);
  const height = scale > 0 ? Math.min(top, Math.round(recording.height * scale)) : top;
  return { width: Math.round((height * recording.width) / recording.height), height };
}

/**
 * Draws onto `canvas` (sized like the video by CSS, `object-fit: cover`) at the pixels it shows (`overlaySize`).
 * @param {HTMLCanvasElement} canvas
 * @param {{route: object, track: object, maxHeight?: number, pixelRatio?: number, antialias?: boolean, renderer?: object}} options
 *   `maxHeight` the quality played; `renderer` for tests
 */
export function createOverlay(canvas, { route, track, maxHeight = track.height, pixelRatio = globalThis.devicePixelRatio || 1, antialias = true, renderer = null }) {
  const settings = videoOverlaySettings();
  const { own, disposeAll } = createOwner();
  // The layers free what they make themselves.
  const tracker = (resource) => resource;
  const gl = renderer ?? new THREE.WebGLRenderer({ canvas, alpha: true, antialias, premultipliedAlpha: true, powerPreference: "low-power" });
  gl.setPixelRatio(1);
  let size = null;
  /** Follows the box the canvas is shown in (a turned phone, a resized window). */
  const fit = () => {
    const next = overlaySize(track, { width: canvas?.clientWidth ?? 0, height: canvas?.clientHeight ?? 0 }, { pixelRatio, maxHeight });
    if (size && size.width === next.width && size.height === next.height) return;
    size = next;
    gl.setSize(size.width, size.height, false);
  };
  // Measured again only once the box was resized: reading its size every frame can force a layout after the HUD's
  // DOM writes. Without a ResizeObserver it is measured every frame.
  let resized = false;
  const observer = canvas && globalThis.ResizeObserver ? new ResizeObserver(() => (resized = true)) : null;
  observer?.observe(canvas);
  fit();
  gl.setClearColor(0x000000, 0);
  gl.toneMapping = THREE.ACESFilmicToneMapping;
  gl.outputColorSpace = THREE.SRGBColorSpace;
  gl.shadowMap.enabled = true;
  gl.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera((track.fovY * 180) / Math.PI, track.width / track.height, 0.5, 1500);
  // The recording's light: the Day preset in summer, as filmed (bench/filmRun.js).
  const env = environmentAt(TIME_PRESETS[track.timeMode] ?? TIME_PRESETS.day, track.season ?? "summer", { haze: 1 });
  gl.toneMappingExposure = env.exposure;
  const hemisphere = new THREE.HemisphereLight(new THREE.Color(...env.hemiSky), new THREE.Color(...env.hemiGround), env.hemiIntensity);
  const sun = new THREE.DirectionalLight(new THREE.Color(...env.sunColor), env.sunIntensity);
  const sunDirection = new THREE.Vector3(...env.sun).normalize();
  sun.castShadow = true;
  sun.shadow.mapSize.set(settings.shadowMapSize, settings.shadowMapSize);
  Object.assign(sun.shadow.camera, { left: -settings.shadowHalf, right: settings.shadowHalf, top: settings.shadowHalf, bottom: -settings.shadowHalf, near: 1, far: SUN_DISTANCE * 2 });
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  scene.add(hemisphere, sun, sun.target);

  const uniforms = createSharedUniforms();
  const riders = createRiderLayer({ settings, uniforms, track: tracker });
  const lemons = createLemonLayer({ settings, uniforms, track: tracker });
  const posters = createPosterLayer(track.boards ?? []);
  // Goal boards aren't in the recording: drawn whole, frame and poster, on the ground the recorder sampled.
  const goalBoards = createBoardLayer({ boards: [] }, { settings, track: tracker });
  goalBoards.setEnvironment({ night: 0 });
  let goalCount = 0;
  const overlay = {};
  const goals = new GoalFrames((slot, text) => overlay.onGoalPoster?.(slot, text));
  scene.add(riders.object, lemons.object, posters.object, goalBoards.object);

  const stripMaterial = own(new THREE.ShadowMaterial({ opacity: SHADOW_OPACITY, side: THREE.DoubleSide }));
  const strip = new THREE.Mesh(new THREE.BufferGeometry(), stripMaterial);
  strip.receiveShadow = true;
  strip.frustumCulled = false;
  scene.add(strip);
  let stripAt = null;
  const placeStrip = (shown) => {
    if (stripAt !== null && Math.abs(route.signedGap(stripAt, shown)) < STRIP_REBUILD_M) return;
    stripAt = shown;
    const { positions, indices } = roadStrip(route, shown, { halfWidth: roadHalfWidth(route.lanes) });
    // Not owned: each one is freed here when the next replaces it (owning them would keep every one till the end).
    strip.geometry.dispose();
    strip.geometry = new THREE.BufferGeometry();
    strip.geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    strip.geometry.setIndex(new THREE.BufferAttribute(indices, 1));
    strip.geometry.computeVertexNormals();
  };

  const looks = new RiderLooks();
  const leans = new LeanEaser();
  const surface = riddenSurface(route);
  let lastT = null;

  return Object.assign(overlay, {
    /** Called with `(slot, text)` when a goal poster needs painting into the sheet that `setGoalPosters` takes. */
    onGoalPoster: null,
    /** The goal boards of this ride, as View3D takes them (view3d/goalFrames.js). */
    setGoalPlan(planned) {
      goals.setPlan(planned);
    },
    setGoalRide(ride) {
      goals.setRide(ride);
    },
    /** The canvas with the two goal posters side by side. */
    setGoalPosters(canvas) {
      goalBoards.setGoalPosters(canvas);
    },
    setMyLook(code, tan) {
      looks.setMine(code, tan);
    },
    /** The boards' posters: the atlas canvas and each of the track's boards' slot in it. */
    setPosters(atlas, slotOf) {
      posters.setPosters(atlas, slotOf);
    },
    /**
     * Draws frame `frame` (showing `shown` m): `riders` as the ride has them (distances already moved onto the shown
     * road, video/playback.js `overlayDistances`), my cadence (riders' states carry none), my lemons, the scene's
     * clock. Returns the riders as drawn.
     */
    draw({ frame, shown, riders: all, myId, myCadence = 0, lemons: myLemons = [], timeS, colors, colourCode = false }) {
      const row = track.frames[Math.min(track.frames.length - 1, frame)];
      camera.position.set(row[1], row[2], row[3]);
      camera.lookAt(row[4], row[5], row[6]);
      camera.updateMatrixWorld();
      const dt = lastT === null ? 0 : Math.min(0.1, Math.max(0, timeS - lastT));
      lastT = timeS;

      const tints = { me: hexToRgb(colors.me), human: hexToRgb(colors.human), bot: hexToRgb(colors.bot), remote: hexToRgb(colors.remote ?? colors.human) };
      const entries = [];
      for (const rider of all) {
        if (rider.studio || rider.vehicle || (rider.route && rider.route !== route.id) || rider.route === null) continue;
        const at = bikeOnRoad(route, rider.distance, rider.lane, surface);
        const mine = rider.id === myId;
        const tint = rider.ghost ? [0.85, 0.9, 1] : mine ? tints.me : isRemote(rider) ? tints.remote : rider.is_bot ? botTint(rider, tints) : tints.human;
        const dressed = looks.of(rider, mine && !rider.ghost);
        const ownLook = dressed.chosen && !colourCode && !rider.ghost;
        entries.push({
          id: rider.id,
          me: mine,
          position: at.position,
          forward: at.forward,
          lean: leans.update(rider.id, leanAngle(rider.speed ?? 0, at.curvature ?? 0), dt),
          cadence: mine ? myCadence : rider.power > 0 ? 85 : 0,
          speed: rider.speed ?? 0,
          power: rider.power ?? 0,
          grade: route.gradeAt(rider.distance),
          ghost: Boolean(rider.ghost),
          ...dressed,
          tint: linearOf(ownLook ? hexToRgb(dressed.look.primary) : tint),
        });
      }
      leans.forget(new Set(entries.map((e) => e.id)));

      const lemonFrames = [];
      for (const lemon of myLemons) {
        if (lemon.collected) continue;
        const gap = route.signedGap(shown, lemon.distance);
        if (gap < -LEMON_REACH.behind || gap > LEMON_REACH.ahead) continue;
        const { position } = riderPosition(route, lemon.distance, lemon.lane);
        const bob = Math.sin(timeS * 2.2 + lemon.distance) * 0.1;
        lemonFrames.push({ position: [position[0], position[1] + 1.25 + bob, position[2]], yaw: timeS * 1.6 + lemon.distance });
      }

      // The sun's shadow box follows my rider (or the camera's road).
      const focus = entries.find((e) => e.me)?.position ?? riderPosition(route, shown, track.lane ?? 0).position;
      sun.target.position.set(...focus);
      sun.position.copy(sun.target.position).addScaledVector(sunDirection, SUN_DISTANCE);
      sun.target.updateMatrixWorld();
      placeStrip(shown);
      posters.update(row.slice(7));
      const goalFrames = goals.active
        ? goals
            .frames({ distance: shown, route: route.id }, route, null)
            .filter((g) => route.signedGap(shown, g.distance) <= GOAL_AHEAD_M)
            .map((g) => (track.goalGround ? { ...g, position: [g.position[0], goalGroundAt(track.goalGround, g.distance, route), g.position[2]] } : g))
        : [];
      goalCount = goalFrames.length;
      goalBoards.update({ goalBoards: goalFrames });

      const layerFrame = { riders: entries, vehicles: [], lemons: lemonFrames, camera, dt, t: timeS };
      riders.update(layerFrame);
      lemons.update(layerFrame);
      if (resized || !observer) {
        resized = false;
        fit();
      }
      gl.render(scene, camera);
      return entries;
    },
    /** What the last frame drew: riders (full and cheap) and lemons. */
    stats: () => ({ riders: riders.stats(), lemons: lemons.stats(), goals: goalCount }),
    dispose() {
      observer?.disconnect();
      riders.dispose();
      lemons.dispose();
      posters.dispose();
      goalBoards.dispose();
      strip.geometry.dispose();
      disposeAll();
      if (!renderer) gl.dispose();
    },
  });
}
