// What the View popover offers on this ride: cameras, layouts, 3D, map, side, time of day, season, graphics level,
// the frame rate readout and its limit. Pure: no DOM; labels come translated from i18n.
import { t } from "../i18n/i18n.js";
import { CAMERA_MODES } from "../view3d/chaseCamera.js";
import { TIME_MODES } from "../world/daylight.js";
import { STUDIO_CAMERAS } from "../view3d/studioCamera.js";
import { LAYOUT_CHOICES, LAYOUT_LABELS } from "./hud.js";
import { seasonChoices } from "./seasonPicker.js";
import { CINEMATIC, QUALITY_LEVELS } from "../view3d/quality.js";
import { VIDEO_QUALITY_CHOICES } from "../video/quality.js";
import { MAX_FPS_CHOICES } from "./frameCap.js";

const CAMERA_KEYS = {
  chase: "camera.chase", close: "camera.close", drone: "camera.drone", side: "camera.side",
  seat: "camera.seat", pov: "camera.pov", wide: "camera.wide", coach: "camera.coach",
};
const TIME_KEYS = { auto: "viewPopover.timeAuto", day: "drawer.timeDay", golden: "drawer.timeGolden", dusk: "drawer.timeDusk", night: "drawer.timeNight" };

const GRAPHICS_KEYS = { auto: "viewPopover.timeAuto", low: "graphics.low", medium: "graphics.medium", high: "graphics.high", ultra: "graphics.ultra", cinematic: "graphics.cinematic" };

const option = (id, label) => ({ id, label });
const MAX_FPS_KEYS = { screen: "viewPopover.maxFpsScreen", 120: "viewPopover.maxFps120", 60: "viewPopover.maxFps60", 30: "viewPopover.maxFps30" };

/**
 * `{ cameras, layouts, modes, minimap, showTime, times, seasons, graphics, videoQuality, fps, maxFps }`. The spin studio
 * has its own cameras, no layouts, only a 3D view, no mini map, no time of day and no season.
 */
export function viewControls({ studio }) {
  const cameraIds = studio ? STUDIO_CAMERAS : Object.keys(CAMERA_MODES);
  return {
    cameras: cameraIds.map((id) => option(id, t(CAMERA_KEYS[id]))),
    layouts: studio ? null : LAYOUT_CHOICES.map((id) => option(id, LAYOUT_LABELS[id])),
    modes: studio ? [] : [option("3d", t("view.mode3d")), option("map", t("view.map")), option("side", t("view.side")), option("video", t("view.video"))],
    minimap: studio ? [] : [option("off", t("viewPopover.fpsOff")), option("on", t("viewPopover.fpsOn"))],
    showTime: !studio,
    times: studio ? [] : TIME_MODES.map((id) => option(id, t(TIME_KEYS[id]))),
    // In a row headed "Season", "Season: auto" says it twice.
    seasons: studio ? [] : seasonChoices().map(({ id, label }) => option(id, t(id === "auto" ? "viewPopover.timeAuto" : label))),
    // Picked directly: stepping through the levels rebuilt the world once per step. Cinematic (experimental) is a
    // road world: the studio has none.
    graphics: ["auto", ...QUALITY_LEVELS, ...(studio ? [] : [CINEMATIC])].map((id) => option(id, t(GRAPHICS_KEYS[id]))),
    // "save" is an action, not a state: it downloads the performance log.
    // The Video view's quality (#174), shown only in that view.
    videoQuality: studio ? [] : VIDEO_QUALITY_CHOICES.map((id) => option(id, id === "auto" ? t("viewPopover.timeAuto") : id === "2160" ? "4K" : `${id}p`)),
    fps: [option("off", t("viewPopover.fpsOff")), option("on", t("viewPopover.fpsOn")), option("save", t("viewPopover.saveLog"))],
    maxFps: MAX_FPS_CHOICES.map((id) => option(id, t(MAX_FPS_KEYS[id]))),
  };
}
