/**
 * Composition root of the browser client: creates the services, wires them
 * to the DOM and runs the render loop. All logic lives in the imported
 * modules, which are unit-tested; this file only connects them.
 */
import { nativeControl, enrichNativeSample, replayFerry } from "./native/backgroundRide.js";
import { renderAndroidAppLink, renderExternalLink } from "./view/externalLink.js";
import { loadAnalytics } from "./analytics.js";
import { DeviceLog, deviceLogOptions } from "./ble/deviceLog.js";
import { HeartRateMonitor, HeartRateTrainer, PaddleTrainer, PowerMeter, SimulatedTrainer, SmartTrainer, canExportRide, couldControlResistance, deviceKind, hasRealPowerSource, isBluetoothAvailable } from "./ble/devices.js";
import { KnownDevices, grantedDevices, openInRange } from "./ble/knownDevices.js";
import { HEART_POWER_KEY, savedAnchors } from "./ride/heartPower.js";
import { addonsShown, chooseRideMode, connectionHelp, controllerCheck, controllerLine, deviceActions, deviceLine, expectsOtherHalf, heartRateCheck, liveCheck, meterCheck, missingHalfHint, needsDownButton, noTrainerText, remapForDown, rideModes } from "./view/deviceSetup.js";
import { connectController, openController } from "./ble/controllers.js";
import { ControllerInput, MergedControllers, alternatives, controllerNavigates } from "./input/controller.js";
import { activateFocused, focusableIn, moveFocus } from "./input/focusNav.js";
import { createMenuDialog } from "./view/menuDialog.js";
import { FTP_ROW, focusWorkoutRow, IMPORT_ROW, NEW_ROW, ownRows, pickerDetail, resolvePick, pickerRows, renderWorkoutRows, startLabel } from "./view/workoutPicker.js";
import { upgradeSelect } from "./view/selectChoices.js";
import { createDeleteConfirm, deleteTexts } from "./view/deleteConfirm.js";
import { createRiderActions, createTapPicker, riderOfRow } from "./view/riderActions.js";
import { EventReminders, eventCalendar } from "./ride/eventReminders.js";
import { Blocklist } from "./ride/blocklist.js";
import { createPinDialog, PIN_FORGOTTEN } from "./view/pinDialog.js";
import { createRideTips } from "./view/rideTips.js";
import { createWelcomeGuide } from "./view/welcomeGuide.js";
import { PROFILE_PAGES, RIDES_PAGE_SIZE, bestPowerTexts, dataRows, rideExtras, ftpChartLabel, ftpChartModel, overviewLines, paintFtpChart, rideRows, routeName, trainingFormTexts, weeksTexts } from "./view/profilePage.js";
import { adoptSnapshots } from "./profile/snapshotSync.js";
import { backupSnapshot, deleteItem, deleteRiderFromRoster, exportData, exportFileName, inventory, needsReload } from "./profile/localData.js";
import { createTrainingPlan } from "./profile/planSchedule.js";
import { renderPlan } from "./view/planView.js";
import { bestPowers, ftpSeries, hasFtpChart, periodTotals, usualWeek, weeklyVolume } from "./profile/stats.js";
import { createChoiceGroup } from "./view/choiceGroup.js";
import { trainingForm } from "./profile/trainingForm.js";
import { bestEfforts, timeInZones } from "./ride/powerAnalysis.js";
import { renderZoneTimes } from "./view/zoneTimes.js";
import { CHART_DURATIONS, curveKeyPoints, curveModel, drawCurve, drawForm, drawTimeline, drawWeeks, formModel, timelineModel, weeksModel } from "./view/rideCharts.js";
import { rideFile, rideFileFormats } from "./view/rideFiles.js";
import { AchievementWatch, loadAchievements, reconcile, saveAchievements } from "./profile/achievements.js";
import { carriedClassic, encodeLook, loadLook, lookFromChoice, randomChoice, rolledChoice, sanitizeLook, saveLook } from "./profile/riderLook.js";
import { tanSharpened, tanStep } from "./profile/riderTan.js";
import { achievementProgress, lookPageModel, renderLookPage, unlockLine } from "./view/lookPage.js";
import { adventStrip, renderAdvent } from "./view/adventView.js";
import { adventDoors, adventOpen, adventToday } from "./profile/advent.js";
import { lookOf } from "./view3d/assets/riders/look.js";
import { CAFE_STAMPS_KEY, cafeCard, crossedCafe, loadCafeStamps, stampCafe } from "./profile/cafeCards.js";
import { cafeStampHint, cafeStampLine, renderCafeCards } from "./view/cafeCardsView.js";
import { achievementCards } from "./view/achievementsView.js";
import { badgeSvg } from "./view/badges.js";
import { MAX_GOALS, activeGoals, addGoal, endPresets, goalWeek, loadGoals, refreshWeekBest, removeGoal, replaceGoal, saveGoals } from "./profile/seasonGoals.js";
import { finishGoalLine, goalCard, goalsSummary, hudGoal, hudGoalLines, imageGoalLine, parseGoalForm, rotatingGoal } from "./view/goalsView.js";
import { viewControls } from "./view/viewControls.js";
import { createViewPopover } from "./view/viewPopover.js";
import { hiddenInMode, ISLANDS_WITHOUT, mountViewSections, viewArt } from "./view/viewChoices.js";
import { FpsMeter, HitchLog, fpsLine } from "./view/fpsMeter.js";
import { FrameCap, frameLimit, maxFpsInEffect } from "./view/frameCap.js";
import { glMemoryBytes, installGlMemory } from "./util/glMemory.js";
import { PerfLog } from "./view/perfLog.js";
import { createOverviewView, drawPowerChart, liveReading, overviewMode } from "./view/overviewView.js";
import { pageStatus, pageTitle, visiblePages } from "./view/menuPages.js";
import { bindEscape, bindKeyboard } from "./input/keyboard.js";
import { createGpxPicker } from "./view/gpxPicker.js";
import { SoloRide } from "./ride/soloRide.js";
import { categoryOf, raceOfMyWave } from "./ride/raceCategory.js";
import { GameConnection } from "./net/connection.js";
import { Reconnector } from "./net/reconnector.js";
import { RideCapture } from "./ride/rideCapture.js";
import { RidePause } from "./ride/ridePause.js";
import { RestPlan } from "./ride/restPlan.js";
import { restAhead } from "./bay/restSpots.js";
import { suggestWorkout } from "./ride/suggestWorkout.js";
import { bindSuggestion } from "./view/suggestionCard.js";
import { planGoalBoards } from "./ride/goalBoards.js";
import { createGoalSheet } from "./view3d/posters/goalSheet.js";
import { createCanvas, paintPoster } from "./view3d/posters/paint.js";
import { boardPosterPlan, ridePosterPlan } from "./view3d/posters/plan.js";
import { MAX_BOARDS, cropWindow, prepareImage } from "./profile/myBoards.js";
import { dragCrop, initialCrop, zoomCrop } from "./view/boardCrop.js";
import { boardErrorKey, myBoardsLines, thumbSize } from "./view/myBoardsView.js";
import { joinAtMetres } from "./ride/joinAt.js";
import { inviteUrl, readInvite, shareInvite, withoutInvite } from "./ride/inviteLink.js";
import { AfkPrompt } from "./ride/afkPrompt.js";
import { defaultServerUrl } from "./net/protocol.js";
import { BAY_MAP_ID, BAY_ROUTE_ID, bayCrashAction, bayLevel, isBayRoute, loadBayRide, loadBayWalk, sameBayDrawing, slowBayAction, withoutLow } from "./bay/bayRoute.js";
import { startPlace, walkStart, walkStartId } from "./bay/startPlace.js";
import { IntervalsClient, IntervalsUploads, loadConnection } from "./net/intervals.js";
import { StravaClient, appLoginResult, asRider, stravaMessage } from "./net/strava.js";
import { UploadReceipts, uploadKey } from "./net/stravaUpload.js";
import { bindStravaUpload } from "./view/stravaUploadView.js";
import { bindConnection, canSend, mountSend } from "./view/intervalsView.js";
import { levelAfterRace, levelAfterRide, levelLabel, levelOf } from "./profile/level.js";
import { callLabel, eventBanner, eventPill, formatCountdown, groupGapLine, eventResultRows, eventRideName, eventRows, renderEventList, sharingLine, teamLines, waitingWave } from "./view/events.js";
import { Notice } from "./view/notices.js";
import { addRider, isLocked, loadRiders, removeRider, saveRiders, setActive } from "./profile/riders.js";
import { canOpen, unlock } from "./profile/pinLock.js";
import { changePinFlow, removePinFlow, setPinFlow } from "./profile/pinFlows.js";
import { riderRows } from "./view/riderSwitcher.js";
import { Guide } from "./profile/guide.js";
import { deviceStorage, riderDbName, riderIdsInStorage, riderStorage } from "./profile/riderStorage.js";
import { ProfileStore, keepValid, nameProblem, validateProfile } from "./profile/profileStore.js";
import { RiderKey } from "./profile/riderKey.js";
import { draftInfo } from "./ride/draft.js";
import { applyDifficulty } from "./ride/difficulty.js";
import { RideSession } from "./ride/rideSession.js";
import { TrainingControl } from "./ride/trainingControl.js";
import { parseWorkoutFile } from "./ride/ergFile.js";
import { PRESET_WORKOUTS, segmentLabel, workoutName } from "./ride/workout.js";
import { Gearbox, shiftingCommand } from "./ride/virtualShifting.js";
import { climbFeelVisible } from "./ride/climbFeel.js";
import { RiderSmoother } from "./ride/smoothing.js";
import { backAction } from "./input/back.js";
import { createPanelStack } from "./input/panelStack.js";
import { JUNCTION_WINDOW_M, OFF_ROUTE_ID, TURN_SETTLE_M, junctionAhead, leadsOnto, offRouteRoad, stepOption } from "./ride/junction.js";
import { FerryPlan, atOwnFerry, ferryAhead, onFerry, pierRoutes, wayBack, wayRound } from "./ride/ferryPlan.js";
import { ferryMarks } from "./ride/ferryMarks.js";
import { untilDeparture, untilLanding } from "./ride/ferryTimetable.js";
import { continueAllowed, deleteIndexedDb, indexedDbStore, unfinishedLabel } from "./ride/rideAutosave.js";
import { backToMenuWarning, createFinishController } from "./ride/finishController.js";
import { LemonHunt, lemonDay, lemonsFor } from "./ride/lemons.js";
import { BotCalls } from "./ride/botCalls.js";
import { recordSegment } from "./profile/segmentBests.js";
import { SegmentTimer } from "./ride/segments.js";
import { LapRun, formatLapGap, ghostAt, timeAt } from "./ride/ghostLap.js";
import { MilestoneWatch, lifetimeTotals } from "./ride/milestones.js";
import { countsForProgress, rideRecord } from "./ride/rideHistory.js";
import { RideRecorder, rideFileName } from "./ride/rideRecorder.js";
import { BUDDIES, ridingBuddy } from "./ride/ridingBuddy.js";
import { rideStores, riderDbNames, useRideStores } from "./ride/rideStores.js";
import { SPLIT_SETTINGS, computeSplits, resolveSplitMode } from "./ride/splits.js";
import { toLatLon } from "./route/geo.js";
import { RouteGeometry } from "./route/geometry.js";
import { fetchMapNeighbours, fetchMapNetwork, roadNetworkOf } from "./route/worldMap.js";
import { studioBoard } from "./studio/board.js";
import { classWorkout } from "./studio/classClock.js";
import { StudioSession } from "./studio/studioSession.js";
import { displayToKg, distanceUnit, elevationUnit, formatDistance, formatDistanceWithUnit, formatDuration, formatElevation, formatGrade, formatLength, formatNumber, formatSpeed, formatWkg, kgToDisplay, setUnits, speedUnit, unitHeightMetres, unitMetres, weightUnit } from "./util/format.js";
import { prepareCanvas, themeColors } from "./view/canvas.js";
import { mapSizes, mapSpot } from "./view/mapSpot.js";
import { drawMinimap, showsMinimap } from "./view/minimapView.js";
import {
  LAYOUT_LABELS,
  MetricBinder,
  chooseLayout,
  formatPosition,
  formatTimeGap,
  gaugeFraction,
  markerAhead,
  nextLayoutChoice,
  nextMarker,
  powerZone,
  raceStanding,
  segmentLine,
  splitLabel,
  splitLine,
} from "./view/hud.js";
import { appendFeed, describeEvent, inRace, nearbyRiders, onlineSummary, raceCaption, raceStatus, renderResults, renderRiderList, renderWalkerList, riderName, riderSections, showsRaceStatus, wearsColourCode } from "./view/panels.js";
import { PhotoAlbum, canShareFiles, canvasToPng, composePhoto, composeSummary, downloadBlob, grabScene, photoActions, photoFileName, photoStats } from "./view/photos.js";
import { nextViewMode, viewModeOf } from "./view2d/viewMode.js";
import { renderSplits } from "./view/splitsView.js";
import { drawProfile, drawUpcoming } from "./view/profileView.js";
import { ftpProvenance } from "./view/ftpProvenance.js";
import { ftpPromptText } from "./view/ftpPrompt.js";
import { ftpTestState } from "./view/ftpTestView.js";
import { FtpTestSession } from "./ride/ftpTestSession.js";
import { suggestFtp } from "./ride/ftpEstimate.js";
import { drawRaceTimeline } from "./view/raceTimelineView.js";
import { drawMapPreview } from "./view/mapPreview.js";
import { drawBayPreview, pictureOf } from "./view/bayPreview.js";
import { MenuStage } from "./view/menuStage.js";
import { BUILD } from "./build.js";
import { buildLabel, communityDistance, pickRoute, renderRoutes, routesOf, serverStatus, stageHeadline, stageLede, stageStats, workoutRoute, devicesVisible, serverName, joinAction, stravaLine, activityOf, activityTabs, pickForActivity, renderActivityTabs, routesFor, shownActivity, showsCards, sharedNote, rideCards, cardIdOf, cardPick, directionsOf, renderDirections, pacerChoices, renderPacers } from "./view/startMenu.js";
import { exploringNow, goCards, goOf, goOnOpening, inWorld, pickForWorld, renderPictureCards, startCards, worldCards, worldOf, worldsOf } from "./view/worldChoice.js";
import { PRESETS } from "./workout/presets.js";
import { renderWorkoutCards } from "./view/workoutCards.js";
import { WorkoutSession, endAfterAsking } from "./workout/workoutSession.js";
import { startKeepalive } from "./workout/keepalive.js";
import { ownAvatar } from "./workout/ownAvatar.js";
import { createCue } from "./workout/cue.js";
import { AudioMixer } from "./audio/mixer.js";
import { createRideAudio } from "./audio/synthesis.js";
import { createSpeech } from "./audio/speech.js";
import { MARKER_AHEAD_M, SpokenCues } from "./audio/spokenCues.js";
import { renderAudioControls } from "./view/audioControls.js";
import { gymOfRoute } from "./workout/gymSpots.js";
import { statueRows } from "./workout/venues.js";
import { WorkoutStudioView, blockProgress, highlightedFigure, resyncWorkout, startingViewMode, summaryText, workoutHudText } from "./view/workoutStudioView.js";
import { drawWorkout, drawWorkoutPreview } from "./view/workoutView.js";
import { createWorkoutWindow } from "./view/workoutWindow.js";
import { HIGHLIGHT, buildHighlight } from "./view3d/highlight.js";
import { seasonChoices } from "./view/seasonPicker.js";
import { biomeForSeason, seasonFromLocation } from "./world/seasons.js";
import { weatherChoices, weatherInput, weatherMode } from "./world/weather.js";
import { MenuCamera, springTo } from "./view3d/menuCamera.js";
import { CINEMATIC, MENU_PIXEL_SHARE, QUALITY_LEVELS, canvasAntialias, cinematicWorld, graphicsSwitch, graphicsValue, isCinematicChoice, menuQuality, qualityLevel, qualitySettings, setImpostorNear, setQualityOff } from "./view3d/quality.js";
import { menuVideoWanted, mountMenuVideo } from "./video/menuVideo.js";
import { createRideVideo } from "./video/rideVideo.js";
import { pickVideoQuality } from "./video/quality.js";
import { overlayDistances, overlayShift } from "./video/playback.js";
import { QualityProbe, canTakeOverMenuWorld, chooseQuality, firstRunQuality, menuUses3d, rideStartLevel, slowFrameAction, crashStepDown } from "./view3d/qualityPick.js";
import { CAMERA_MODES } from "./view3d/chaseCamera.js";
import { TIME_MODES } from "./world/daylight.js";
import { droneLens, gymLens } from "./view3d/lenses.js";
import { isWebGl2Available } from "./view3d/webgl.js";
import { loadRideWorld } from "./ride/rideLoader.js";
import { warmUp } from "./ride/warmUp.js";
import { LoadingScreen } from "./view/loadingScreen.js";
import { INSTRUCTOR } from "./view3d/studioLayout.js";
import { elsewhereName, onRoute, ridesElsewhere } from "./ride/roadRiders.js";
import { STUDIO_CAMERAS, StudioCamera, cameraModeOf } from "./view3d/studioCamera.js";
import { studioWorld } from "./view/studioWorld.js";
import { ScreenWakeLock } from "./util/wakeLock.js";
import { installNativeApp } from "./native/app.js";
import { PaddleView } from "./view/paddleView.js";
import { SeatEnergy, aboardLine, boardingRoute, elsewhereRoute, isCaptain, kindName, normaliseCode, vehicleErrorLine } from "./ride/vehicle.js";
import { VehicleView } from "./view/vehicleView.js";
import { applyTranslations } from "./i18n/apply.js";
import { getLocale, initLocale, saveLocale, setLocale, t, tn, withoutLang } from "./i18n/i18n.js";
import { languageOptions } from "./i18n/selector.js";
import { displayFrame, rideId, workoutPlanFrame } from "./display/displayFrame.js";
import { PairingSession, claimCode, isPaired, renewScreenKey, screenKey } from "./net/screenPairing.js";
import { createScreensDialog } from "./view/screensDialog.js";
import { AccountClient } from "./net/account.js";
import { createPasskey, getPasskey, passkeysAvailable } from "./net/passkeys.js";
import { AccountFlow } from "./profile/accountFlow.js";
import { Backup } from "./profile/backup.js";
import { loadWorkouts, saveWorkout } from "./profile/workoutLibrary.js";
import { toZwo } from "./ride/workoutBuilder.js";
import { createWorkoutBuilder } from "./view/workoutBuilder.js";
import { accountMenuItem, finishOffer, renderAccount as renderAccountCard, riderBadge } from "./view/accountView.js";

// Every WebGL context from here on (the 3D world, the impostor and sprite bakers) is counted for the memory readout.
installGlMemory(globalThis.HTMLCanvasElement?.prototype);
installGlMemory(globalThis.OffscreenCanvas?.prototype);

// Inside the OpenRadlr app: native Bluetooth, wake lock and file saving (docs/app.md).
const nativeApp = installNativeApp();
const nativeRide = nativeApp?.backgroundRide;
const createRideSocket = nativeRide ? (url) => nativeRide.createSocket(url) : undefined;
function setNativeImmersive(enabled) {
  nativeApp?.setImmersive?.(enabled).catch((error) => console.warn("System bars:", error));
}
setNativeImmersive(false);
const $ = (id) => document.getElementById(id);
const now = () => performance.now() / 1000;
/** How often a ride is written to the browser while it goes on (#73). */
const AUTOSAVE_INTERVAL_MS = 10_000;
// Storage keys keep the old "openride." prefix so saved settings survive the rename.
const VIEW_KEY = "openride.view";
/** Set while a ride loads or runs, cleared when it ends or the page is left: still set on the next visit, the app crashed. */
const RIDE_RUNNING_KEY = "openradlr.rideRunning";
const CAMERA_KEY = "openride.camera";
const TIME_KEY = "openride.time";
const QUALITY_KEY = "openride.quality";
/** "1" while the stored quality was picked for the device and no ride has tested it yet. */
const QUALITY_PROBE_FRAMES = 30;
/** Seconds after the 3D view appears that the probe leaves out: the world's first frames compile shaders and settle. */
const QUALITY_PROBE_WARMUP_S = 6;
/** Seconds after the 3D view stops compiling or rebuilding that the probe still leaves out. */
const QUALITY_PROBE_SETTLE_S = 2;
const QUALITY_AUTO_KEY = "openride.qualityAuto";
/** The automatic level taken down on the Bay Islands, for the rides there only (`bayLevel`). */
const BAY_LEVEL_KEY = "openradlr.bayLevel";

/**
 * The 3D renderer (Three.js) and the world builder, loaded on first use: the
 * menu and its route list come up without them, and a 2D-only device never
 * loads them. The 2D views come with them: their sprites are baked from the
 * 3D assets. `View3D`, `StudioView3D` and `View2D` are set once `load3d` resolves.
 */
let View3D = null;
let StudioView3D = null;
let View2D = null;
let loading3d = null;
function load3d() {
  loading3d ??= Promise.all([import("./view3d/view3d.js"), import("./view3d/studioScene.js"), import("./view3d/worldScene.js"), import("./view2d/view2d.js")]).then(([view, studio, world, view2d]) => {
    View3D = view.View3D;
    StudioView3D = studio.StudioView3D;
    View2D = view2d.View2D;
    return world;
  });
  return loading3d;
}

/**
 * `buildScene` (view3d/worldScene.js) for a ride's world, once the 3D modules are loaded, so a view can be made from
 * its scene right away: live Cinematic when it is picked (or asked for).
 */
async function buildScene(...args) {
  const world = await load3d();
  await syncLiveCinematic(cinematicWorld({ ride: true, asked: LIVE_CINEMATIC, stored: readSetting(QUALITY_KEY) }));
  return world.buildScene(...args);
}

/** `buildScene` for the menu's island and the studio: their normal assets, whatever graphics are picked. */
async function buildPlainScene(...args) {
  const world = await load3d();
  await syncLiveCinematic(false);
  return world.buildScene(...args);
}
/** Before seasons the look was a biome; a saved "winter" still opens in winter. */
const BIOME_KEY = "openride.biome";
const SEASON_KEY = "openride.season";
/** View > Frame rate: "on" shows the frame rate readout. */
const FPS_KEY = "openradlr.fps";
/** Settings > Max frame rate: "screen" (the display's own rate), "120", "60" or "30" (view/frameCap.js). */
const MAX_FPS_KEY = "openradlr.maxFps";
/** The Video view's quality: "auto", "720", "1080" or "2160" (#174). */
const VIDEO_QUALITY_KEY = "openradlr.videoQuality";
/** `?off=ssao,bloom,shadows`: effects turned off to find what costs this device the most (see quality.js). */
/** `?impostorNear=0.5`: the far trees switch to their pictures at half the distance (a test aid, read once; 1 without). */
const IMPOSTOR_NEAR = setImpostorNear(new URLSearchParams(location.search).get("impostorNear") ?? 1);
const QUALITY_OFF = setQualityOff((new URLSearchParams(location.search).get("off") ?? "").split(",").map((name) => name.trim()).filter(Boolean));
/** `?quality=cinematic`: rides at Ultra with the recording's grown world (liveCinematic.js); the saved level stays.
 * Turned on in `load3d`, after `?off=` (which may change the full trees' reach). A test aid: it also shows the frame rate. */
const LIVE_CINEMATIC = new URLSearchParams(location.search).get("quality") === CINEMATIC;
/** Whether rides are live Cinematic: asked in the address, or picked as the graphics (experimental). */
const cinematicRide = () => LIVE_CINEMATIC || isCinematicChoice(readSetting(QUALITY_KEY));
/** Whether the worlds built now are live Cinematic (`syncLiveCinematic` turns it on or off). */
let liveCinematicOn = false;
/** Turns live Cinematic on or off for the worlds built from now on; true when it changed. */
async function syncLiveCinematic(on) {
  if (on === liveCinematicOn) return false;
  const live = await import("./view3d/liveCinematic.js");
  live.enableLiveCinematic(on);
  liveCinematicOn = on;
  return true;
}
/** The level the ride's world is built at: the stored one (Cinematic rides Ultra), or Ultra while `?quality=cinematic`. */
const rideLevel = () => (LIVE_CINEMATIC ? "ultra" : qualityLevel(readSetting(QUALITY_KEY)));
/** The same for `routeId`, which may be on the Bay Islands. */
const levelOn = (routeId, level = rideLevel()) => (isBayRoute(routeId) ? bayLevel({ level, auto: readSetting(QUALITY_AUTO_KEY) === "1", lowered: readSetting(BAY_LEVEL_KEY) }) : level);
const SEASON_PICKERS = ["biome-mode", "start-biome", "menu-biome"];
/** The selects already shown as kit controls: a second ride on this page must not add a second control. */
const upgradedSelects = new WeakSet();
/** "daily" for the map's weather of the day; clear skies otherwise (the default). */
const WEATHER_KEY = "openride.weather";
const WEATHER_PICKERS = ["start-weather", "menu-weather"];
const LAYOUT_KEY = "openride.layout";
/** Whether the small workout window shows its block graph ("0" when folded to a progress bar). */
const WINDOW_CHART_KEY = "openradlr.workoutWindow.chart";
const MINIMAP_KEY = "openradlr.minimap";
/** Seconds from one drawing of the mini map to the next: its dots hardly move. */
const MINIMAP_EVERY_S = 0.2;
/** Seconds between two looks at whether the mini map still has its spot to itself. */
const MINIMAP_SPOT_EVERY_S = 1;
/** What the mini map keeps clear of: the HUD's panels and everything a rider taps. */
const MINIMAP_CLEAR_OF = [".hud-info", ".hud-actions > *", ".hud-gear", ".hud-status > *", ".hud-notices > *", ".hud-ticker", ".lane-button", ".sim-stepper", ".fps-readout", ".cluster", ".upcoming", ".bar", ".nearby", ".strip", ".workout-chip", ".training-actions > *", ".targets", ".band", ".race-top > *", ".groups", ".race-metrics > *"].map((part) => `#hud ${part}`).concat("#paddles .paddle", "#paddles .paddle-meter").join();
const ROUTE_KEY = "openride.route";
const OPENED_INVITE = readInvite(location.search);
const RIDE_MODE_KEY = "openride.rideMode";
/** With a trainer or without on the bay's islands, and where a walk there starts. */
const GO_KEY = "openradlr.go";
const WALK_START_KEY = "openradlr.walkStart";
const WALK_BOTS_KEY = "openradlr.walkBots";
const STUDIO_CAMERA_KEY = "openradlr.studio-camera";
const COACH_VOICE_KEY = "openradlr.coach-voice";
/** "off" when the rider wants no cheers from others (#260). */
const CHEERS_KEY = "openradlr.cheers";
/** The old "Classic rider" setting, carried into the rider look once (#25). */
const CLASSIC_RIDER_KEY = "openride.classicRider";
/** How many golden lemons this browser's rider has collected, all rides together. */
const LEMONS_KEY = "openradlr.lemons";
/** The climbs' tops this browser's rider has been over ("routeId:metres"), for the first-time banner. */
const SUMMITS_KEY = "openradlr.summits";
const INFO_REFRESH_MS = 5000;
const TICKER_ITEMS = 3;
const TICKER_SECONDS = 9;
const readSetting = (key) => {
  try {
    return riderStore.getItem(key);
  } catch {
    return null;
  }
};
const writeSetting = (key, value) => {
  try {
    riderStore.setItem(key, value);
  } catch {
    // Settings are a convenience; ignore unavailable storage.
  }
};

/**
 * The season to draw: `?season=autumn` (or the old `?biome=winter`) previews
 * one (not saved), else the rider's saved pick, else the calendar's.
 */
function seasonState() {
  return seasonFromLocation(location.search, { season: readSetting(SEASON_KEY), biome: readSetting(BIOME_KEY) }, new Date());
}

/** The sky's weather for a view: clear, or with the daily setting today's roll for the map's season; `?weather=storm` previews one. */
function weatherToday() {
  return weatherInput(weatherMode(readSetting(WEATHER_KEY)), location.search, new Date());
}

/** Fills the weather pickers and binds them once. */
function initWeatherPicker() {
  for (const id of WEATHER_PICKERS) {
    const select = $(id);
    if (!select) continue;
    select.replaceChildren(...weatherChoices().map((choice) => new Option(t(choice.label), choice.id)));
    select.value = weatherMode(readSetting(WEATHER_KEY));
    if (!select.weatherListening) {
      select.addEventListener("change", (event) => setWeatherMode(event.target.value));
      select.weatherListening = true;
    }
  }
}

/**
 * The start menu's View settings (#settings-dialog): the ride's view, graphics level, camera, time of day and frame
 * rate readout, on the same stored settings as the ride's View popover.
 */
function initViewSettings() {
  const controls = viewControls({ studio: false });
  const fill = (id, options, value) => {
    const select = $(id);
    select.replaceChildren(...options.map((option) => new Option(option.label, option.id)));
    select.value = value;
  };
  const view = readSetting(VIEW_KEY);
  fill("start-view", controls.modes, controls.modes.some((mode) => mode.id === view) ? view : "3d");
  fill("start-graphics", controls.graphics, !readSetting(QUALITY_KEY) ? "auto" : graphicsChoice());
  fill("start-camera", controls.cameras, CAMERA_MODES[readSetting(CAMERA_KEY)] ? readSetting(CAMERA_KEY) : "chase");
  fill("start-time", controls.times, TIME_MODES.includes(readSetting(TIME_KEY)) ? readSetting(TIME_KEY) : "day");
  $("start-fps").checked = showFps();
  showStartMaxFps();
  const wire = (id, kind) => {
    const element = $(id);
    if (element.viewListening) return;
    element.addEventListener("change", (event) => applyMenuViewSetting(kind, event.target.type === "checkbox" ? event.target.checked : event.target.value));
    element.viewListening = true;
  };
  wire("start-view", "view");
  wire("start-graphics", "graphics");
  wire("start-camera", "camera");
  wire("start-time", "time");
  wire("start-fps", "fps");
  wire("start-max-fps", "maxFps");
  showStartViewFields();
  showCinematicHint();
}

/** The start settings say what Cinematic asks of the computer while it is picked. */
function showCinematicHint() {
  $("start-graphics-hint").hidden = !isCinematicChoice($("start-graphics").value);
}

/** Below the worlds: the islands round the bay have no Low graphics, for whoever is on it. */
function showWorldNote() {
  $("world-note").hidden = !withoutLow(worldOf(pickRoute(routesOf(app.info), app.routeId)), rideLevel());
}

/** The start settings show the Max frame rate the next ride is held at: 30 with Cinematic picked, until the rider picks one. */
function showStartMaxFps() {
  $("start-max-fps").value = maxFps(LIVE_CINEMATIC || isCinematicChoice($("start-graphics").value));
}

/** The start settings hide what the picked view, or the islands, don't use, like the ride's View page. */
function showStartViewFields() {
  const mode = $("start-view").value;
  const bay = worldOf(pickRoute(routesOf(app.info), app.routeId)) === "bay";
  const fields = { mode: "start-view", camera: "start-camera", graphics: "start-graphics", time: "start-time", season: "start-biome", weather: "start-weather" };
  for (const [kind, id] of Object.entries(fields)) $(id).closest(".m-field").hidden = bay ? ISLANDS_WITHOUT.includes(kind) : hiddenInMode(kind, mode);
}

/** A View setting picked in the start menu: stored for the ride, and the island behind the menu follows it. */
function applyMenuViewSetting(kind, value) {
  if (kind === "view") writeSetting(VIEW_KEY, value);
  else if (kind === "graphics") {
    writeSetting(QUALITY_AUTO_KEY, value === "auto" ? "1" : "0");
    writeSetting(BAY_LEVEL_KEY, "");
    writeSetting(QUALITY_KEY, value === "auto" ? deviceQuality() : graphicsValue(value));
  } else if (kind === "camera") writeSetting(CAMERA_KEY, value);
  else if (kind === "time") writeSetting(TIME_KEY, value);
  else if (kind === "fps") setShowFps(Boolean(value));
  else if (kind === "maxFps") setMaxFps(value);
  if (kind === "view") showStartViewFields();
  if (kind === "graphics") {
    showCinematicHint();
    showWorldNote();
    showStartMaxFps();
  }
  if (kind === "view" || kind === "graphics") setMenu3d(menuUses3d(readSetting(QUALITY_KEY), deviceSignals(), readSetting(VIEW_KEY)));
}

/** Turns the island behind the menu on or off; its canvas moves into the menu's background with it. */
function setMenu3d(on) {
  if (!app.menu) return;
  const canvas = $("world3d");
  if (on && canvas.parentElement !== $("menu-world")) $("menu-world").append(canvas);
  $("setup").classList.toggle("world-building", on && !$("setup").classList.contains("world-ready"));
  // The bay shows its picture behind the menu instead.
  app.menu.set3d(on && !$("setup").classList.contains("bay-stage"));
  app.menuUses3d = on;
  syncMenuVideo();
  if (!on) {
    $("setup").classList.remove("world-building");
    const { parent, next } = app.menuCanvasHome;
    if (canvas.parentElement !== parent) parent.insertBefore(canvas, next);
  }
}

/** Changes the weather setting: saved, shown in every picker, and drawn from the next frame on. */
function setWeatherMode(mode) {
  writeSetting(WEATHER_KEY, weatherMode(mode));
  for (const id of WEATHER_PICKERS) {
    const select = $(id);
    if (select) select.value = weatherMode(mode);
  }
  app.view3d?.setWeather?.(weatherToday());
  app.menu?.setWeather(weatherToday());
}

/** Applies a season state to the app: the mode, the resolved season and the biome that goes with it. */
function applySeason({ mode, season }) {
  app.seasonMode = mode;
  app.season = season;
  app.biome = biomeForSeason(season);
}

/** Fills the season pickers and binds them once. */
function initSeasonPicker() {
  initWeatherPicker();
  initViewSettings();
  for (const id of SEASON_PICKERS) {
    const select = $(id);
    if (!select) continue;
    select.replaceChildren(...seasonChoices().map((choice) => new Option(t(choice.label), choice.id)));
    select.value = app.seasonMode;
    // The menu picker stays on the page between rides, so bind it only once.
    if (!select.seasonListening) {
      select.addEventListener("change", (event) => setSeason(event.target.value));
      select.seasonListening = true;
    }
  }
}

/**
 * Changes the season: saved for next time, the menu world rebuilt behind the
 * menu, or the ride's world rebuilt in the background. Only the look changes,
 * never the road, the café or where anything stands.
 */
function setSeason(mode) {
  const state = seasonFromLocation("", { season: mode }, new Date());
  app.perfLog?.event(performance.now(), `season ${state.mode}`);
  applySeason(state);
  writeSetting(SEASON_KEY, state.mode);
  for (const picker of SEASON_PICKERS) {
    const select = $(picker);
    if (select) select.value = state.mode;
  }
  if (app.studio) return;
  if (app.view3d || rideWorldBuilding) rebuildRideWorld(app.viewMode === "map" ? null : app.viewMode);
  else if (app.view2d || ride2dBuilding) rebuildRide2d();
  else app.menu?.biomeChanged();
}

/** The newest ride-world build; a later request makes an earlier one's result stale. */
let rideWorldBuild = 0;
/** Whether a build of the 2D views alone is under way (`rebuildRide2d`). */
let ride2dBuilding = false;
/** Whether a ride-world build is under way (its overlay covers the 3D view). */
let rideWorldBuilding = false;
/** Stops the ride-world build under way (a newer one or the ride's end supersedes it). */
let rideWorldAbort = null;
/** Settles once the last ride-world build has finished and freed whatever it made: the next waits for it. */
let rideWorldDone = Promise.resolve();

/** Whether the ride can load its 3D world on request (a road ride on the map, on a device with WebGL 2). */
/** Whether the ride's route has a recorded video (#174) the Video view can play. */
function routeHasVideo() {
  return Boolean(app.ride && app.routeFile && !app.studio && !app.workout && routeVideoQualities().length);
}

/** The qualities (heights) the ride's route has a video in, as the server lists them. */
function routeVideoQualities() {
  return app.info?.videos?.routes?.find((r) => r.id === app.routeFile?.id)?.qualities ?? [];
}

/** The quality to play: the rider's pick, or Auto by the screen, data saver and memory. */
function rideVideoQuality() {
  const signals = deviceSignals();
  const screen = globalThis.screen ?? { width: 0, height: 0 };
  return pickVideoQuality(routeVideoQualities(), {
    choice: readSetting(VIDEO_QUALITY_KEY) ?? "auto",
    shortSideCss: Math.min(screen.width, screen.height),
    pixelRatio: globalThis.devicePixelRatio || 1,
    coarsePointer: signals.coarsePointer,
    saveData: signals.saveData,
    deviceMemory: signals.deviceMemory,
  });
}

/** A video quality picked in the View menu; a playing video starts again in it at the same spot. */
function setVideoQuality(choice) {
  writeSetting(VIDEO_QUALITY_KEY, choice);
  if (app.viewMode === "video" && (app.rideVideo || app.rideVideoStarting)) {
    stopRideVideo();
    startRideVideo();
  }
  refreshViewChoices();
}

/** Starts the Video view's player on the ride's route; on a failure the ride goes back to the map, saying why. */
function startRideVideo() {
  if (app.rideVideo || app.rideVideoStarting) return;
  app.rideVideoStarting = true;
  const routeId = app.routeFile.id;
  const fail = () => {
    stopRideVideo();
    $("view-note").textContent = t("view.videoFailed");
    if (app.viewMode === "video") setViewMode("map", { remember: false });
  };
  const quality = rideVideoQuality();
  const startDistance = app.state ? (myRider(app.state.riders)?.distance ?? null) : null;
  createRideVideo({ video: $("ride-video-el"), fetch, routeId, routeLength: app.route.length, quality, startDistance, onFail: fail })
    .then((ride) => {
    // Left the view (or the ride) while the track loaded.
    if (!app.rideVideoStarting) return ride?.dispose();
    app.rideVideoStarting = false;
    if (!ride) return;
    app.rideVideo = ride;
    // Three.js and the rider models only load with the view: the map and the menu stay without them (#173).
    import("./video/overlay.js")
      .then(({ createOverlay }) => {
        if (app.rideVideo !== ride) return;
        // A fresh canvas for each overlay: a new renderer on the last one's would take over its GL state.
        const used = $("ride-video-overlay");
        const canvas = used.cloneNode(false);
        used.replaceWith(canvas);
        app.videoOverlay = createOverlay(canvas, { route: app.route, track: ride.track, maxHeight: quality, antialias: worldAntialias() });
        app.videoOverlay.setMyLook(myLookCode(), app.ride?.tan);
        paintVideoPosters(app.videoOverlay, ride.track);
      })
      .catch((error) => {
        console.error(error);
        fail();
      });
    })
    .catch((error) => {
      console.error(error);
      fail();
    });
}

/**
 * The posters on the boards over the video, chosen as on the 3D road (the language, the daily pick, my own boards)
 * and painted at the High atlas size: the video is sharp.
 */
async function paintVideoPosters(overlay, track) {
  if (!track.boards?.length) return;
  let entries = [];
  try {
    entries = await app.boards.list();
  } catch (error) {
    console.error(error);
  }
  try {
    const plan = await ridePosterPlan(track.boards, {
      routeId: track.route,
      uploads: entries,
      dateKey: isoDate(Date.now()),
      atlas: qualitySettings("high").boards.atlas,
      makeCanvas: createCanvas,
      decode: (blob) => createImageBitmap(blob),
      lang: getLocale(),
    });
    // The view (or its quality) changed meanwhile: that overlay paints its own.
    if (app.videoOverlay === overlay) overlay.setPosters(plan.atlas, plan.slotOf);
  } catch (error) {
    console.error(error);
  }
}

function stopRideVideo() {
  app.rideVideoStarting = false;
  app.rideVideo?.dispose();
  app.rideVideo = null;
  app.videoOverlay?.dispose();
  app.videoOverlay = null;
  app.videoScene = null;
}

/** Riders, lemons and arches over the frame the video shows (video/overlay.js). */
function drawVideoOverlay() {
  const scene = app.videoScene;
  if (!app.videoOverlay || !app.rideVideo || !scene || !app.route) return;
  // Every ride frame, with the frame on screen: riders move on smoothly also while the video plays slowly or stands.
  const { frame, shown } = app.rideVideo.current();
  const length = app.route.length;
  const riders = overlayDistances(scene.riders, app.riderId, shown, length);
  const shift = overlayShift(scene.riders, app.riderId, shown, length);
  const lemons = (app.lemonHunt?.lemons ?? []).map((lemon) => ({ ...lemon, distance: app.route.wrap(lemon.distance + shift) }));
  app.videoOverlay.draw({ frame, shown, riders, myId: app.riderId, myCadence: app.session?.freshReading().cadence ?? 0, lemons, timeS: scene.timeS, colors: scene.colors, colourCode: scene.colourCode });
}

/** The bay's ride view, once loaded: its files come only with the first ride there. */
let bayRide = null;
const appVolume = () => ({ muted: audio.settings.muted, level: audio.settings.master / 100 });

/** The bay from above for the start menu's map; null until it is loaded, then the map is drawn again. */
const bayImages = new Map();
function bayPicture({ src }) {
  if (!bayImages.has(src)) {
    const image = new Image();
    image.addEventListener("load", () => app.redrawStage?.());
    image.src = src;
    bayImages.set(src, image);
  }
  const image = bayImages.get(src);
  return image.complete && image.naturalWidth ? image : null;
}

/** The ride's world plan; none for the bay, whose engine builds its own. */
async function buildRideScene(file, ...rest) {
  if (!isBayRoute(file.id)) return buildScene(file, ...rest);
  await syncLiveCinematic(false);
  return null;
}
/** Whether this ride is on the islands round the bay. By the joined route: while turning at a junction `app.route` is a road of its own. */
const inBay = () => isBayRoute(app.routeFile?.id);

/** The other route files on the ride's map: its world is drawn from them, and riders turn onto them at a junction. */
const fetchRideNeighbours = (file) => fetchMapNeighbours(file, routesOf(app.info), fetchRouteFile);

/** The ride's 3D view: the island's, or the bay's on its routes. `screen`: the LoadingScreen over it; `startM`: where on the route the ride begins. */
function createRideView(scene, level, signal, screen, startM = 0) {
  if (inBay()) {
    // Between two routes one rides a road of its own (followMyRoad): the view begins where I left the last route, and is told next.
    const last = isBayRoute(app.route.id) ? null : app.routes.get(app.lastOnRoute?.routeId);
    const route = last ?? app.route;
    const view = new bayRide.BayView($("world-wrap"), { scene, route, routes: routesOf(app.info), startM: last ? app.lastOnRoute.distanceM : startM, quality: level, touch: touchScreen(), look: myLookCode() ?? encodeLook(currentLook()), volume: appVolume, onStep: (id, share) => screen.build(id, share), onRestored: () => rebuildRideWorld(), frameLimit: activeFrameLimit });
    signal.addEventListener("abort", () => view.dispose());
    return view;
  }
  return new View3D($("world3d"), $("labels3d"), app.route, scene, { weather: weatherToday(), quality: level, antialias: worldAntialias(), touch: touchScreen(), onEvent: logWorldEvent, reducedMotion: prefersReducedMotion(), frameLimit: activeFrameLimit });
}

/** Exploring the bay on foot, without a trainer. Leaving it loads the start menu again. */
async function walkInBay() {
  const route = routesOf(app.info).find((entry) => entry.id === BAY_ROUTE_ID);
  if (!route) return;
  const nameError = nameProblem($("name").value);
  if (nameError) {
    showSetupError(nameError);
    // On a phone the field is far below the button.
    return $("name").focus();
  }
  $("setup-error").textContent = "";
  // The menu is not refreshed behind the walk; leaving it loads the page again.
  clearInterval(app.infoTimer);
  $("walk-bay").disabled = true;
  const screen = new LoadingScreen($("loading"), { motion: !prefersReducedMotion(), keyboard: !touchScreen(), place: "islandWalk" });
  $("loading").classList.add("bay-stage");
  screen.show(t(`explore.start.${app.walkStart}`));
  screen.onCancel(() => location.reload());
  closeMenuStage(route.id);
  app.menuView?.dispose();
  app.menuView = null;
  $("setup").hidden = true;
  $("walk").hidden = false;
  try {
    const { Walk } = await loadBayWalk();
    const timeMode = TIME_MODES.includes(readSetting(TIME_KEY)) ? readSetting(TIME_KEY) : "day";
    const walk = new Walk($("walk"), {
      url: defaultServerUrl(),
      walker: { name: $("name").value.trim() || app.profile.name, routeId: route.id, look: myLookCode() ?? encodeLook(currentLook()) },
      routes: routesOf(app.info),
      // For the ferry alone: without the map the walk has none.
      network: fetchNetworkFile(BAY_MAP_ID).then(roadNetworkOf).catch(() => null),
      level: levelOn(route.id),
      touch: touchScreen(),
      timeMode,
      sound: () => audio.settings,
      isBlocked: (name) => app.blocklist.has(name),
      frameDue: frameGate(),
      frameLimit: activeFrameLimit,
      at: startPlace(location.search) ?? walkStart(app.walkStart),
      onTimeMode: (mode) => writeSetting(TIME_KEY, mode),
      mapBots: readSetting(WALK_BOTS_KEY) !== "0",
      onMapBots: (on) => writeSetting(WALK_BOTS_KEY, on ? "1" : "0"),
      onSound: (change) => changeAudio(change),
      onLeave: () => location.reload(),
      onStep: (id, share) => screen.build(id, share),
      onTravel: (id) => {
        screen.show(t(`explore.start.${id}`));
        return () => screen.hide();
      },
    });
    await walk.start();
    app.wakeLock.acquire();
    screen.hide();
  } catch (error) {
    console.error(error);
    screen.fail(t("walk.failed", { reason: error.message }));
  }
}

function canLoadWorld() {
  return Boolean(app.ride && app.routeFile && !app.studio && !app.workout && isWebGl2Available());
}

/** Drops a ride-world build under way: it frees what it made and shows nothing (the ride ended). */
function stopRideWorldBuild() {
  rideWorldAbort?.abort();
  rideWorldAbort = null;
  rideWorldBuild++;
  rideWorldBuilding = false;
  ride2dBuilding = false;
}

/**
 * Builds the ride's world again (another season or graphics level, or the 3D view asked for from the map) under an
 * overlay over the 3D view while the HUD and the ride go on. The old world goes first: two worlds at once are too
 * much for a small device. Only the newest build may show; an older one disposes what it made.
 * @param {string} [mode] the view to show once built ("3d" or "side"); the stored view otherwise
 */
async function rebuildRideWorld(mode = null) {
  const ride = app.ride;
  if (!ride || !app.routeFile || app.studio || !isWebGl2Available()) return;
  const build = ++rideWorldBuild;
  rideWorldBuilding = true;
  // A build of the 2D views alone under way is superseded: this one makes them too.
  ride2dBuilding = false;
  // An older build stops, and this one waits until it has freed its world: never two on the canvas.
  rideWorldAbort?.abort();
  const controller = new AbortController();
  rideWorldAbort = controller;
  const previous = rideWorldDone;
  let finished = () => {};
  rideWorldDone = new Promise((resolve) => (finished = resolve));
  const overlay = new LoadingScreen($("world-loading"), { place: inBay() ? "islandRide" : "main" });
  overlay.show();
  const me = app.state ? myRider(app.state.riders) : null;
  const old = app.view3d;
  app.view3d = null;
  app.view2d?.dispose();
  app.view2d = null;
  old?.dispose();
  if (old) logWorldEvent("world disposed"); // i18n-ok: a performance log line
  // The 3D view's box stays on screen under the overlay: the warm-up draws at its real size.
  $("world-wrap").hidden = false;
  $("ride-map").hidden = true;
  const level = levelOn(app.routeFile?.id);
  const current = () => app.ride === ride && build === rideWorldBuild;
  let result = null;
  try {
    await previous;
    result = await loadRideWorld(
      {
        fetchRoute: async () => app.routeFile,
        fetchNeighbours: fetchRideNeighbours,
        fetchNetwork: (file) => fetchMapNetwork(file, fetchNetworkFile),
        buildScene: buildRideScene,
        createView: (file, scene) => createRideView(scene, level, controller.signal, overlay, me?.distance ?? 0),
        warmUp: (view) => warmUpView(view, { device: deviceKind(app.trainer), startM: me?.distance ?? 0, signal: controller.signal, live: true }),
        onStep: (step) => current() && overlay.step(step),
        onEvent: logWorldEvent,
        isCurrent: current,
      },
      { routeId: app.route.id, wants3d: true, sceneOptions: { biome: app.biome, season: app.season, detail: level }, signal: controller.signal },
    );
  } catch (error) {
    console.error(error);
  } finally {
    finished();
  }
  if (!current()) {
    result?.view?.dispose();
    return;
  }
  rideWorldAbort = null;
  rideWorldBuilding = false;
  overlay.hide();
  if (!result?.view) {
    if (result?.error) console.error(result.error);
    $("view-note").textContent = t("view.unavailable");
    setViewMode("map", { remember: false });
    return;
  }
  if (app.viewMode === "video") {
    // Video was picked while the world was building: it stays. As when it's picked with a world showing, only the 2D
    // views made from the world are kept (the map for a video that fails), and the world is freed.
    show2d(result.view.world, result.view);
    result.view.dispose();
    // The build showed the 3D view's box under its overlay: Video shows its own.
    $("world-wrap").hidden = true;
    logWorldEvent("world disposed for the video"); // i18n-ok: a performance log line
    return;
  }
  show3d(result.scene, result.view, mode);
}

/**
 * Builds the 2D views again for a ride in 2D with no 3D world (another season): the world's plan and the 2D views
 * only. The old views go first (a small device has no memory for two plans); the map keeps its last frame meanwhile.
 */
async function rebuildRide2d() {
  const ride = app.ride;
  if (!ride || !app.routeFile || app.studio || !isWebGl2Available()) return;
  const build = ++rideWorldBuild;
  rideWorldAbort?.abort();
  const controller = new AbortController();
  rideWorldAbort = controller;
  const mode = app.viewMode;
  ride2dBuilding = true;
  app.view2d?.dispose();
  app.view2d = null;
  $("view-note").textContent = t("view.building2d");
  const current = () => app.ride === ride && build === rideWorldBuild;
  let result = null;
  try {
    result = await loadRideWorld(
      {
        fetchRoute: async () => app.routeFile,
        fetchNeighbours: fetchRideNeighbours,
        fetchNetwork: (file) => fetchMapNetwork(file, fetchNetworkFile),
        buildScene,
        createView: () => null,
        warmUp: async () => {},
        create2d: (scene) => make2d(scene),
        warmUp2d: (view2d) => warmUp2d(view2d, { rideNow: liveRide(standInRide(deviceKind(app.trainer), 0)), signal: controller.signal }),
        isCurrent: current,
        onEvent: logWorldEvent,
      },
      { routeId: app.route.id, wants3d: false, wants2d: true, sceneOptions: { biome: app.biome, season: app.season, detail: qualityLevel(readSetting(QUALITY_KEY)) }, signal: controller.signal },
    );
  } catch (error) {
    console.error(error);
  }
  if (!current()) {
    result?.view2d?.dispose();
    return;
  }
  rideWorldAbort = null;
  ride2dBuilding = false;
  $("view-note").textContent = result?.view2d ? "" : t("view.unavailable");
  if (!result?.view2d) return;
  adopt2d(result.view2d);
  setViewMode(mode, { remember: false });
}

$("walk-bay").addEventListener("click", walkInBay);

/** localStorage, or undefined where even touching it throws. */
const rawStorage = (() => {
  try {
    return localStorage;
  } catch {
    return undefined;
  }
})();
/** The welcome guide of a new device (#258): reads the storage before anything is kept there. */
const guide = new Guide(rawStorage);
/** The riders on this device and which one is active (#112). */
/**
 * The roster: `{active, ids}`. Module-level rather than on `app`, because the `app` literal
 * itself reads rider storage (`profiles.load()`) before `app` exists.
 */
let riders = loadRiders(rawStorage, { orphanIds: riderIdsInStorage(rawStorage) });
const activeRider = () => riders.active;
/** The rider whose PIN was entered in this session, or who has none: a locked rider asks again after a reload or a switch (#114). */
let unlockedRider = isLocked(riders, riders.active) ? null : riders.active;

/** Everything that belongs to the active rider; device keys go through `rawStorage`. */
const riderStore = riderStorage(rawStorage, activeRider);
const audio = new AudioMixer({ storage: riderStore, createContext: () => globalThis.AudioContext ? new AudioContext() : null });
const speech = createSpeech({
  synthesis: globalThis.speechSynthesis,
  Utterance: globalThis.SpeechSynthesisUtterance,
  locale: getLocale,
  settings: () => audio.settings,
  hidden: () => document.hidden,
});
/** What this ride says out loud (#217); a new ride starts afresh. */
const spokenCues = () => (app.spokenCues ??= new SpokenCues({ say: speech.say, level: () => audio.settings.spoken }));

/** The key pair of rider `id` (or of whoever is active, for a function), in their own database (ADR 0032). */
const riderKeys = (id) => new RiderKey({ store: indexedDbStore(() => riderDbName("openradlr-keys", typeof id === "function" ? id() : id)) });
const profiles = new ProfileStore({ storage: riderStore, keys: riderKeys(activeRider) });
const trainingPlan = createTrainingPlan({
  storage: riderStore,
  now: Date.now,
  onChange: () => app.account?.backupNow(),
  onError: () => {
    if (app.ride) notify(t("plans.error"), "error");
    else $("profile-plan-error").hidden = false;
  },
});
/** Signs a join for the active rider. */
const signAsRider = (message) => profiles.sign(message);

const deviceLog = new DeviceLog(deviceLogOptions(location.search));
/** Every open panel, so Esc closes the top one. */
const panels = createPanelStack();
let removeDrawerPanel = null;
nativeApp?.onBack?.(goBack);
/** Below this the menu fills the screen and shows its page list first. */
const MENU_NARROW_QUERY = "(max-width: 999px), (max-height: 559px)";

/** The active rider's ride stores (#115); applyRoster builds them again whenever the rider changes. */
const stores = rideStores(activeRider());

const app = {
  /** Riders blocked on this device (report and block, App Store guideline 1.2): their chat never shows. */
  blocklist: new Blocklist({ storage: browserStorage() }),
  /** The rider chose "Later" on the new-version toast; it stays gone until the page reloads. */
  updateDismissed: false,
  /** Counts rider switches: a read that started for an earlier rider must not draw its result (#112). */
  riderGeneration: 0,
  /** The active rider's kept rides for the advent calendar and workout suggestions; null until read. */
  menuRecords: null,
  // What the active rider's kept rides earned, latched alongside `menuRecords`.
  adventEarned: {},
  profile: profiles.load(),
  /** The season goals as stored, and the rides and best laps their weeks are computed from. */
  goals: loadGoals(browserStorage()),
  goalData: null,
  /** The workout card picked in the start menu (a preset id) and the figure chip pressed on it (index or null). */
  workoutPick: null,
  workoutFigure: null,
  /** The gym the workout trains at and the figures of its statue row, in row order (set with the ride's 3D view). */
  workoutGym: null,
  workoutRowFigures: [],
  redrawStage: null,
  trainer: null,
  heartRateMonitor: null,
  /** The bike's own power meter next to the trainer, and its last packet. */
  powerMeter: null,
  lastMeterReading: null,
  lastMeterDataAt: null,
  /** Zwift Click / Play / Ride controllers (a Play pair is two). */
  controllers: [],
  /** Handlers of the current ride's actions, shared by keyboard and controllers. */
  actions: null,
  connection: null,
  session: null,
  /** The "Still riding?" prompt and what it last drew (null outside a ride). */
  afkPrompt: null,
  afkShown: null,
  route: null,
  /** The route file as served (the 3D world is built from it in a worker). */
  routeFile: null,
  /** Every route of my map by id (RouteGeometry), mine included: where other riders ride. */
  routes: new Map(),
  /** The route I joined: names the ride, its files and Strava activity (app.route follows turns). */
  rideRoute: null,
  /** My map's road network (RoadNetwork), for junctions (#15); null without one. */
  network: null,
  /** My road as the server last sent it (`edge`, `dir`, `offset`, `next`). */
  myRoad: null,
  /** My last road on a route, the road before when I turn off every route. */
  lastRoad: null,
  /** Off every route: the road I ride ({key, current, prev, geometry, base}). */
  offRoute: null,
  /** The junction ahead with its options, while it is in reach. */
  junction: null,
  /** The ride is over: Esc, M, lanes, J and junction turns do nothing. */
  finished: false,
  /** Finishes this ride exactly once; made by the first finishRide(). */
  finishController: null,
  /** The server the finished ride was on, kept once its connection is gone. */
  finishedServerName: null,
  /** Shared vehicles (#55): panels, energy per seat for the summary, code to board on joining. */
  vehicleView: null,
  seatsView: null,
  /** A valid vehicle code typed in the start menu: Ride becomes Board. */
  boardCode: null,
  seatEnergy: null,
  vehicleId: null,
  vehicleKind: null,
  /** The in-game menu dialog; created per ride (the ride screen is fresh each ride). */
  menuDialog: null,
  /** The top bar's View popover; created per ride like the menu. */
  viewPopover: null,
  /** The menu's View page: the same view settings as the sheet, all of them. */
  viewPage: null,
  /** The menu's Overview page and phone stat strip; created per ride like the menu. */
  overviewView: null,
  /** Stops the Overview following the phone/wide layout switch. */
  overviewUnwatch: null,
  vehicleCode: null,
  /** The invite link this page was opened with, until a ride starts with it. */
  invite: OPENED_INVITE,
  /** My own link this ride: null (none), "share" (waiting for its code) or "out". */
  inviting: null,
  boardingCode: null,
  pendingBoardCode: null,
  lastVehicleAt: 0,
  lastCaptainHintAt: 0,
  smoother: null,
  state: null,
  riderId: null,
  rideStartedAt: 0,
  rideDistance: 0,
  capture: null,
  /** The pause of this ride (#89), and when (the `now()` clock) its timer stopped. Null in the studio. */
  pause: null,
  pausedFrom: null,
  /** The cards that ask something while riding; each can be minimized (#339). Made with the first ride. */
  notices: null,
  /** The break at a rest spot this ride plans (#335). */
  restPlan: null,
  /** When the ferry is offered (#337), and the boats' round as the server last told it (`{roundS, at}`); null on a map without one. */
  ferryPlan: null,
  /** My lap waits while I take the ferry that is part of its route. */
  lapHeld: false,
  /** What the HUD calls my road, and the route that the way round its ferry leads back to, which goes first. */
  roadName: "",
  boundFor: null,
  ferryClock: null,
  /** Back after a lost connection: the server's next state tells whether it knows of my pause. */
  pauseResync: false,
  /** Per rider id: when it was first seen parked, for the animation system to come (#89). */
  parkedSince: new Map(),
  walkers: [],
  /** Per workout rider id: the exercise last seen and since when (the `now()` clock), for its clip (#77). */
  exerciseSince: new Map(),
  /** Splits (#83): the resolved mode and unit of this ride, the live result, how many closed splits were shown. */
  splitMode: "off",
  splitUnitM: 1000,
  splits: [],
  shownSplits: 0,
  splitToastTimer: null,
  /** Bots' moves near me, called out in the ticker (#64). */
  botCalls: new BotCalls(),
  /** Golden lemons on my route (null off the routes, in the studio and workouts), and how many this ride collected. */
  lemonHunt: null,
  lemonsThisRide: 0,
  /** The all-time lemon count while off the routes (no hunt to hold it). */
  lemonTotal: 0,
  /** Personal milestones (null in the studio and workouts), this ride's climbing as last read, and the banner's timer. */
  milestones: null,
  rideClimbedM: 0,
  milestoneReadAt: 0,
  milestoneTimer: null,
  /** This ride's performance log (View > Frame rate > Save log) and its header. */
  perfLog: null,
  perfHeader: null,
  /** Studio distance ridden before a rejoin, which restarts the room's odometer (#73). */
  distanceOffset: 0,
  /** Where my rider last was on a route: a rejoin starts there (#73). */
  lastOnRoute: null,
  /** The connection dropped and is being restored; the ride goes on. */
  offline: false,
  /** The autosaved ride "Continue" picks up: `{snapshot, photos}`. */
  restored: null,
  /** The ride autosaved in this browser (#73), and the one the start menu offers. */
  autosave: stores.autosave,
  /** Every finished ride, kept locally (#48, #83). */
  history: stores.history,
  /** My best lap per route, ridden again by a ghost. */
  ghosts: stores.ghosts,
  /** Every second of each finished ride, kept to make its files and curves again. */
  streams: stores.streams,
  /** My own board posters: a picture and/or a line, on this device only. */
  boards: stores.boards,
  gpx: stores.gpx,
  /** Laps on my route and its best lap: `{run, best}`; null off the routes, on routes that aren't loops, in the studio and workouts. */
  ghostLap: null,
  finishSplits: [],
  unfinished: null,
  reconnector: null,
  autosaveTimer: null,
  displayTimer: null,
  lastTrainerDataAt: null,
  /** The trainer's last reading, for the start menu's live check. */
  lastReading: null,
  lastHeartRateAt: null,
  lastHeartRate: null,
  /** Per device line: a pick or connect in progress, or the one that just failed (deviceLine() decides what shows). */
  deviceAttempts: { trainer: null, hr: null, meter: null, controller: null },
  /** The open drawer was opened with the controller (+ and − together): its buttons navigate it. */
  drawerByController: false,
  /** All controllers' presses as one stream (MergedControllers), made with the first controller. */
  controllerInput: null,
  /** The last controller press that wasn't a shift, for the controller check. */
  lastControllerPress: null,
  gearbox: null,
  training: null,
  /** The guided FTP ramp test of this ride (null outside a ride). */
  ftpTest: null,
  workouts: [...PRESET_WORKOUTS],
  /** The Training page's picked row: a workout index as a string, or the FTP test row (not `workoutPick`, the start menu's bodyweight card). */
  trainingPick: "0",
  workoutBuilder: null,
  view3d: null,
  /** The 2D views drawn from the 3D world (null where the baker cannot start, or before the world is built). */
  view2d: null,
  /** The start menu's map, profile and drone view (null once riding). */
  menu: null,
  /** The menu's 3D view, handed over to the ride when it was built for the joined route. */
  menuView: null,
  /** Whether the menu draws the island live, and the recorded one playing where it doesn't (#174). */
  menuUses3d: false,
  menuVideo: null,
  /** The Video view's player (video/rideVideo.js) once its track is in, and whether it is being started. */
  rideVideo: null,
  rideVideoStarting: false,
  /** Riders drawn over the video (video/overlay.js), and what the last frame of the ride had for it. */
  videoOverlay: null,
  videoScene: null,
  /** The route the Video button was last shown or hidden for; whether the menu's video failed this session. */
  videoButtonFor: null,
  menuVideoFailed: false,
  /** After a crash on the automatic level: the step down, said when the next ride starts (`stepDownAfterCrash`). */
  crashNotice: null,
  /** The world loaded behind the loading screen (`loadRideWorld3d`), until `initViews` takes it: `{scene, view}`. */
  loadedWorld: null,
  /** "3d", "map" or "side". */
  viewMode: "map",
  /** The selected time of day, also used by the 2D map when there is no 3D view. */
  timeMode: TIME_MODES.includes(readSetting(TIME_KEY)) ? readSetting(TIME_KEY) : "day",
  hud: null,
  layoutChoice: "auto",
  layout: "cockpit",
  /** When the mini map was last drawn (seconds, now()). */
  minimapAt: -Infinity,
  /** Its spot (view/mapSpot.js), when that was last checked, and the screen and layout it is for. */
  minimapSpot: null,
  minimapSpotAt: -Infinity,
  minimapScreen: "",
  standing: null,
  workoutPower: { joules: 0, seconds: 0, lastT: null },
  info: null,
  /** Client time the current `info` arrived, to keep event countdowns running between refreshes. */
  infoAt: 0,
  /** The first /api/info answer (or failure) is in: the start menu's placeholders go. */
  infoLoaded: false,
  /** Docks the start menu's map in the corner once the opening's descent is done. */
  mapDockTimer: null,
  /** Event to join with the connection that is being opened (from the events list). */
  pendingEvent: null,
  /** The event I entered during this ride: names the ride files. */
  eventRide: null,
  /** Client time my event started (for my race average power). */
  eventStartedAt: null,
  /** Text lines of an event's results, kept in the results list. */
  eventResults: null,
  routeId: OPENED_INVITE?.routeId ?? readSetting(ROUTE_KEY),
  pacerWkg: null,
  /** The season picker's choice (auto or a season), the season it shows now and the biome that goes with it; every client may pick its own (cosmetic only). */
  seasonMode: seasonState().mode,
  season: seasonState().season,
  biome: biomeForSeason(seasonState().season),
  /** The start menu's tab ("ride", "studio", "workout", "events"); null: the picked card's. */
  activity: null,
  /** The route the Ride tab goes back to. */
  rideRouteId: readSetting(ROUTE_KEY),
  /** The preferred power source (null: what this browser does best). */
  rideMode: readSetting(RIDE_MODE_KEY),
  /** The bay's islands: "trainer", "free" or nothing chosen yet, and the place a walk starts from. */
  go: goOnOpening({ invitedTo: OPENED_INVITE?.routeId, saved: readSetting(GO_KEY) }),
  walkStart: walkStartId(readSetting(WALK_START_KEY)),
  /** The route last picked in each world. */
  worldRoutes: {},
  infoTimer: null,
  /** The active rider's own Strava connection (#113). */
  strava: new StravaClient({ rider: activeRider() }),
  intervals: new IntervalsUploads({ client: new IntervalsClient(), storage: ownStorage }),
  uploadReceipts: new UploadReceipts(),
  finishUpload: null,
  recoveryUpload: null,
  finishRecoverable: false,
  finishSave: null,
  wakeLock: new ScreenWakeLock(),
  /** undefined = not checked yet, null = not connected. */
  stravaAccount: undefined,
  recorder: null,
  /** Humans on the whole server, refreshed from /api/info during the ride. */
  serverPlayers: null,
  album: new PhotoAlbum(),
  /** Callbacks waiting for the next rendered frame of the world. */
  sceneRequests: [],
  /** The world as it looked when the finish dialog opened (summary image background). */
  finishScene: null,
  /** Set once the ride was downloaded or uploaded, so leaving needs no warning. */
  rideSaved: false,
  /** Spin studio ride (null on a route): class clock, targets, ERG. */
  studio: null,
  studioView: null,
  /** The café workout of this ride (null on a road or in the studio, #77). */
  workout: null,
  /** The plan being worked out (without the get-ready block), its HUD view, beep, latest heart rate, and the heart-rate subscription. */
  workoutPlan: null,
  workoutView: null,
  workoutCue: null,
  workoutHeartRate: null,
  workoutUnsubscribe: null,
  workoutKeepalive: null,
  rideAudio: null,
  spokenCues: null,
  coachVoice: readSetting(COACH_VOICE_KEY) === "on",
  /**
   * The ride being joined or ridden ({unbindKeyboard}), null in the menu.
   * Late callbacks of an ended ride see a different object and stop.
   */
  ride: null,
};

/**
 * The ride screen as the page loaded it. Each ride starts from a fresh copy,
 * so back in the menu nothing of the last ride is left: no listeners, no
 * state in the DOM. Devices live outside it and stay connected (#43).
 */
const rideTemplate = $("ride").cloneNode(true);

/** Renderers of JS-built text; later tasks push theirs here so a language switch refreshes them. */
const relocaliseHooks = [];

/** Translates the page and the pre-cloned ride template and refreshes JS-built text. */
function relocalise() {
  document.documentElement.lang = getLocale();
  applyTranslations(document);
  applyTranslations(rideTemplate);
  renderLanguageSelect();
  for (const hook of relocaliseHooks) hook();
}

/** Fills the language dropdown from the supported locales and selects the current one. */
function renderLanguageSelect() {
  const select = $("lang-select");
  const options = languageOptions(getLocale());
  select.replaceChildren(
    ...options.map(({ code, label, selected }) => {
      const option = new Option(label, code, false, selected);
      option.lang = code;
      return option;
    }),
  );
  select.hidden = options.length < 2;
}

/** The active rider's storage (the roster and device keys live outside it). */
function browserStorage() {
  return riderStore;
}

/** The storage of the rider who is active now, for work that outlasts a switch to another one. */
function ownStorage() {
  const id = riders.active;
  return riderStorage(rawStorage, () => id);
}

function changeLanguage(code) {
  saveLocale(code, browserStorage());
  setLocale(code);
  // The ride screen is built for a ride and holds live state: start clean instead.
  if (!$("ride").hidden) {
    location.reload();
    return;
  }
  relocalise();
}

/** True unless the trainer is known to only report power. */
const canControl = (trainer) => trainer?.canControlResistance !== false;

// ---------------------------------------------------------------- setup ---

/** The learned riding level, shown next to FTP once a ride has moved it. */
function showLevel() {
  const hasLevel = Number.isFinite(app.profile.levelW);
  $("level-label").hidden = !hasLevel;
  if (hasLevel) $("level-label").textContent = levelLabel(levelOf(app.profile), app.profile.weightKg);
}

/**
 * Shows the units setting: unit labels, the toggles and the weight field
 * (which is in lb for imperial riders but stored in kg). Safe to repeat; the
 * ride screen is cloned fresh for every ride and calls it again.
 */
function renderUnits() {
  const labels = { speed: speedUnit(), distance: distanceUnit(), weight: weightUnit() };
  for (const element of document.querySelectorAll("[data-unit]")) element.textContent = labels[element.dataset.unit];
  for (const button of document.querySelectorAll("[data-units]")) {
    button.setAttribute("aria-pressed", String(button.dataset.units === app.profile.units));
  }
  const weight = $("weight");
  weight.min = kgToDisplay(30);
  weight.max = kgToDisplay(200);
  weight.step = app.profile.units === "imperial" ? 1 : 0.5;
  for (const option of $("split-mode").options) {
    if (Number(option.value)) option.textContent = t("rider.split.every", { n: option.value, unit: distanceUnit() });
  }
}

/** Switches between metric and imperial display; data, files and the server stay metric. */
function setUnitSystem(system) {
  if (system === app.profile.units) return;
  // What's typed in the weight field is read in the old units, then shown in the new.
  const typed = Number($("weight").value);
  const kg = typed > 0 ? displayToKg(typed) : app.profile.weightKg;
  setUnits(system);
  app.profile = profiles.save({ ...app.profile, units: system });
  renderUnits();
  $("weight").value = typed > 0 ? kgToDisplay(kg) : kgToDisplay(app.profile.weightKg);
  if (!$("setup").hidden) {
    renderStartMenu();
    app.redrawStage?.();
  }
}

/** Shows the profile's FTP in the setup form together with where it came from. */
function refreshFtpFields() {
  $("ftp").value = app.profile.ftp;
  renderFtpSource();
}

function renderFtpSource() {
  $("ftp-source").textContent = ftpProvenance(app.profile, { locale: getLocale() });
}

/** Makes `ftp` the rider's FTP everywhere it is read: profile, trainer, workouts, studio and the form. */
function applyFtp(ftp, source, extra = {}) {
  app.profile = profiles.save({ ...app.profile, ...extra, ftp }, { ftpSource: source });
  if (app.training) app.training.ftp = ftp;
  if (app.trainer instanceof PaddleTrainer) app.trainer.setFtp(ftp);
  if (app.trainer instanceof HeartRateTrainer) app.trainer.ftp = ftp;
  if (app.studio) app.studio.ftp = ftp;
  refreshFtpFields();
  renderFtpTest();
}

/**
 * After the ride is stored, offers a higher FTP when the history supports one. `history` is
 * the finishing rider's; `generation` drops the offer once that rider is no longer active.
 */
async function offerFtp(history, generation) {
  const prompt = $("ftp-prompt");
  prompt.hidden = true;
  const records = await history.list();
  if (generation !== app.riderGeneration) return;
  if (!records.length || records[0].test || records[0].device === "hr") return;
  // Rides from before a typed or tested FTP was set must not argue it back up
  const { ftp, ftpDismissed: dismissed, ftpSource, ftpDate } = app.profile;
  const since = (ftpSource === "tested" || ftpSource === "typed") && Number.isFinite(ftpDate) ? ftpDate : 0;
  const suggestion = suggestFtp(records, { ftp, dismissed, since }, Date.now());
  if (!suggestion) return;
  const { title, detail } = ftpPromptText(suggestion);
  $("ftp-prompt-title").textContent = title;
  $("ftp-prompt-detail").textContent = detail;
  $("ftp-prompt-use").onclick = () => {
    applyFtp(suggestion.ftp, "estimated", { ftpDismissed: null });
    prompt.hidden = true;
  };
  $("ftp-prompt-dismiss").onclick = () => {
    app.profile = profiles.save({ ...app.profile, ftpDismissed: suggestion.ftp });
    prompt.hidden = true;
  };
  prompt.hidden = false;
}

/** Fills the start menu's rider fields from `app.profile`; again after the rider changes. */
function fillSetupFields() {
  setUnits(app.profile.units);
  $("name").value = app.profile.name;
  renderBuddyChoice();
  $("weight").value = kgToDisplay(app.profile.weightKg);
  renderUnits();
  refreshFtpFields();
  $("split-mode").value = SPLIT_SETTINGS.includes(app.profile.splitMode) ? app.profile.splitMode : "auto";
  $("auto-pause").checked = Boolean(app.profile.autoPause);
  $("show-cheers").checked = readSetting(CHEERS_KEY) !== "off";
  renderSharing();
  showLevel();
  setDifficultyInputs(app.profile.difficulty);
  $("virtual-shifting").checked = app.profile.virtualShifting;
  $("chainring").value = app.profile.chainring;
  $("cog").value = app.profile.cog;
  fillWorkoutSetup();
  applyMyLook();
  refreshMyLook();
}

/** The seed of the active rider's rolled look: their name, so it stays the same ride after ride. */
function lookSeed() {
  let hash = 7;
  for (const char of app.profile?.name ?? "") hash = (Math.imul(hash, 31) + char.charCodeAt(0)) | 0;
  return hash;
}

/** The active rider's look code (#25), only pieces they have unlocked; null before they chose one. */
function myLookCode() {
  const storage = browserStorage();
  const earned = loadAchievements(storage).earned;
  const carried = carriedClassic(loadLook(storage), readSetting(CLASSIC_RIDER_KEY), earned, lookSeed());
  if (carried) {
    // The old Classic rider setting becomes the look's style, once.
    saveLook(storage, carried);
    writeSetting(CLASSIC_RIDER_KEY, "off");
  }
  const kept = loadLook(storage);
  return kept ? encodeLook(sanitizeLook(kept, earned, lookSeed())) : null;
}

/** The active rider's look as the Look page shows it: the kept one, else the one rolled for them, only unlocked pieces. */
function currentLook() {
  const storage = browserStorage();
  return sanitizeLook(loadLook(storage) ?? rolledChoice(lookSeed()), loadAchievements(storage).earned, lookSeed());
}

/** Draws the Look page and its preview; `focus` (`{slot, value}`) is the choice whose control keeps the focus. */
function renderLook(focus = null) {
  const choice = currentLook();
  const { earned } = loadAchievements(browserStorage());
  const onTab = (tab) => {
    app.lookTab = tab;
    renderLook();
    $(`look-tab-${tab}`)?.focus();
  };
  renderLookPage($("look-choices"), lookPageModel(choice, earned, app.profile.units), pickLook, { focus, tab: app.lookTab, onTab });
  $("look-achievements").textContent = t("look.achievements", achievementProgress(earned));
  showLookPreview(choice);
}

/** Keeps a new look, hands it on, redraws the page and keeps the focus on the piece picked. */
function keepLook(choice, focus = null) {
  saveLook(browserStorage(), choice);
  applyMyLook();
  renderLook(focus);
}

function pickLook(slot, value) {
  keepLook({ ...currentLook(), [slot]: value }, { slot, value });
}

/** The turning cyclist on the Look page, loaded with the 3D code; a note instead where WebGL 2 is missing. */
function showLookPreview(choice) {
  const available = isWebGl2Available();
  $("look-preview").hidden = !available;
  $("look-no-preview").hidden = available;
  // The classic rider is one with its bike: it can't stand beside it.
  $("look-stance").hidden = !available || choice.style === "classic";
  if (!available) return;
  import("./view3d/lookPreview.js")
    .then(({ LookPreview }) => {
      if (app.profileDialog?.page !== "look") return;
      const reducedMotion = prefersReducedMotion();
      app.lookPreview ??= new LookPreview($("look-preview"), { reducedMotion });
      const look = lookFromChoice(choice, lookOf(1));
      look.tan = tanStep(app.profileData?.records ?? [], Date.now());
      app.lookPreview.setStance(app.lookStance ?? "ride");
      app.lookPreview.setLook(look, look.classic);
      app.lookPreview.start();
    })
    .catch((error) => console.error(error));
}

/** Gives the views and the server the active rider's look. */
function applyMyLook() {
  const code = myLookCode();
  app.view3d?.setMyLook(code, app.ride?.tan);
  app.videoOverlay?.setMyLook(code, app.ride?.tan);
  app.studioView?.setMyLook(code, app.ride?.tan);
  app.connection?.look(code);
}

/** Latches the achievements from the kept rides (Old School may be earned by rides never opened in the profile), then applies the look. */
function refreshMyLook() {
  const generation = app.riderGeneration;
  app.history
    .list()
    .then((records) => {
      if (generation !== app.riderGeneration) return;
      reconcileAchievements(records);
      applyMyLook();
    })
    .catch(() => {});
}

const gpxPicker = createGpxPicker({
  input: $("gpx-file"), add: $("gpx-add"), remove: $("gpx-remove"), error: $("gpx-error"),
  confirm: (message) => confirm(message),
  redraw: (id) => {
    if (app.ride) return;
    if (id !== undefined) {
      app.routeId = id ?? routesOf(app.info)[0]?.id ?? null;
      app.activity = "ride";
      writeSetting(ROUTE_KEY, app.routeId ?? "");
    }
    renderStartMenu();
  },
});

// Keep local routes out of server-only choices (events, boarding, workout venues).
const rideChoices = () => [...routesOf(app.info), ...gpxPicker.cards];

function renderBuddyChoice() {
  const selected = BUDDIES.includes(app.profile.buddyName) ? app.profile.buddyName : "";
  for (const button of $("buddy-choice").children) button.setAttribute("aria-pressed", String(button.dataset.buddy === selected));
}

function initBuddyChoice() {
  const choices = $("buddy-choice");
  for (const name of BUDDIES) {
    const button = textElement("button", name.split(" ")[0]);
    button.type = "button";
    button.dataset.buddy = name;
    button.setAttribute("aria-label", name);
    choices.append(button);
  }
  choices.addEventListener("click", (event) => {
    const name = event.target.dataset.buddy;
    if (name === undefined || app.ride) return;
    app.profile = profiles.save({ ...app.profile, buddyName: name || null });
    renderBuddyChoice();
  });
}

function initSetup() {
  // The join itself awaits the server and can outlive the browser's user activation.
  for (const event of ["pointerdown", "touchend", "keydown"]) {
    window.addEventListener(event, () => audio.start(), { capture: true, passive: true });
  }
  window.addEventListener("click", () => speech.unlock(), { capture: true, once: true });
  relocaliseHooks.push(renderUnits, showLevel, renderFtpSource, renderDeviceLines, renderWorkoutPick, renderStartMenu, initSeasonPicker);
  $("lang-select").addEventListener("change", (event) => changeLanguage(event.target.value));
  // During a ride its own keys do this (bindKeyboard).
  bindEscape(window, () => !app.ride && panels.closeTop());
  // The start settings: the same controls and pictures as the ride's View page.
  upgradeOnce($("start-biome"), { kind: "cards", art: (id) => viewArt("season", id) });
  upgradeOnce($("start-weather"), { kind: "seg" });
  upgradeOnce($("start-view"), { kind: "cards", art: (id) => viewArt("mode", id) });
  upgradeOnce($("start-graphics"), { kind: "seg" });
  upgradeOnce($("start-max-fps"), { kind: "seg" });
  upgradeOnce($("start-camera"), { kind: "cards", art: (id) => viewArt("camera", id) });
  initBuddyChoice();
  upgradeOnce($("start-time"), { kind: "cards", art: (id) => viewArt("time", id) });
  upgradeOnce($("split-mode"), { kind: "cards" });
  fillSetupFields();
  // Delegated: the ride screen (and its Units buttons) is rebuilt for every ride.
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("[data-units]");
    if (button) setUnitSystem(button.dataset.units);
  });
  initWorkoutSetup();

  if (!isBluetoothAvailable()) {
    $("bluetooth-warning").hidden = false;
    // Buttons that can't work here only get in the way (an iPhone never gets Bluetooth).
    $("profile-form").classList.add("no-bluetooth");
    $("connect-trainer").disabled = true;
    $("connect-hr").disabled = true;
    $("connect-meter").disabled = true;
    $("connect-controller").disabled = true;
  }
  initKnownDevices();

  $("difficulty").addEventListener("input", (e) => setDifficultyInputs(e.target.value / 100));
  // The gears show with a trainer that can change resistance (useTrainer), not before.
  $("gear-settings").hidden = true;
  $("virtual-shifting").addEventListener("change", showShiftingSettings);
  // Name, weight, FTP and settings are kept as they change, not only when riding.
  $("profile-form").addEventListener("change", keepFormEdits);
  $("share-effort").addEventListener("change", (event) => {
    app.profile = profiles.save({ ...app.profile, shareEffort: event.target.checked });
    renderSharing();
  });
  for (const card of document.querySelectorAll(".mode-card")) {
    card.addEventListener("click", () => card.getAttribute("aria-disabled") !== "true" && chooseMode(card.dataset.mode));
  }
  for (const anchor of ["rest", "threshold"]) {
    $(`hr-${anchor}`).addEventListener("click", () => {
      const trainer = app.trainer;
      if (!(trainer instanceof HeartRateTrainer)) return;
      if (trainer.currentBpm() === null) return showSetupError(t("hrPower.missing"));
      if (!trainer.calibrate(anchor)) return showSetupError(t("hrPower.range"));
      writeSetting(HEART_POWER_KEY, JSON.stringify(trainer.anchors));
      $("setup-error").textContent = "";
      renderHeartPower(trainer);
    });
  }
  for (const kind of Object.keys(DEVICES)) {
    // Connecting takes seconds on some phones; a second tap meanwhile would pair a controller twice.
    const pick = async (button, names) => {
      button.disabled = true;
      // What's being looked for goes under the line's name; a connected controller half keeps its name in view.
      const pending = names?.length
        ? t("setup.looking", { names: names.join(" + ") })
        : kind === "controller" && expectsOtherHalf(app.controllers)
          ? t("setup.pickOtherHalf", { label: app.controllers[0].label })
          : t("setup.pickYour", { what: CHOOSER_NAMES()[kind] });
      await connectDevice(() => DEVICES[kind].connect(names), (device) => connected(kind, device), kind, { deviceName: names?.[0] ?? null, pending });
      button.disabled = false;
    };
    $(`connect-${kind}`).addEventListener("click", (event) => pick(event.currentTarget));
    // The chooser lists only the remembered devices: one tap and a confirm.
    $(`reconnect-${kind}`).addEventListener("click", (event) => pick(event.currentTarget, missingDevices(kind).map((entry) => entry.name)));
  }
  // The strong controller focus ring only while a controller drives the focus.
  window.addEventListener("pointerdown", () => {
    document.documentElement.classList.remove("controller-nav");
    app.drawerByController = false;
  });
  initDiagnostics();
  initScreens();
  initStartVehicle();
  gpxPicker.load(app.gpx);
  const submit = (suggested = null) => {
    if ($("join").disabled) return;
    // A locked rider starts nothing until their PIN was entered (#114).
    if (!canOpen(riders, riders.active, unlockedRider)) return;
    const action = $("join").dataset.action;
    // The server rides with Strava accounts only: the button takes the rider there.
    if (action === "strava") return nativeApp?.signIn ? connectStravaInApp() : location.assign(app.strava.loginUrl);
    if (action === "board") return boardFromMenu();
    const typed = $("board-code").value.trim();
    if (typed && action !== "workout" && !$("board-start").hidden) return showSetupError(normaliseCode(typed).error);
    joinRide(null, suggested).catch(joinFailed);
  };
  $("profile-form").addEventListener("submit", (event) => {
    event.preventDefault();
    if ($("join").hidden) walkInBay();
    else submit();
  });
  showSuggestion = bindSuggestion({
    summary: $("suggestion-summary"), start: $("suggestion-start"), other: $("suggestion-other"), onStart: submit,
  });
  initStartMenu();
  initRiderSwitcher();
  initRecovery();
  initProfile();
  initSettingsDialog();
  initWelcome();
  bindAccount();
}

/** The workout cards of the Workout tab: the saved choice preselected, the cue checkbox below. */
function initWorkoutSetup() {
  initWorkoutBuilder();
  $("workout-cards").addEventListener("keydown", (event) => {
    if (event.key === "Escape" /* i18n-ok */ && app.workoutFigure !== null) pickWorkoutFigure(app.workoutPick, null);
  });
}

/** The saved plan and cue choice of the rider; the cards are drawn from them. */
function fillWorkoutSetup() {
  app.workoutPick = PRESETS.some((plan) => plan.id === app.profile.workoutPreset) ? app.profile.workoutPreset : PRESETS[0].id;
  app.workoutFigure = null;
  $("workout-cues").checked = app.profile.workoutCues !== false;
  renderWorkoutPick();
  $("workout-hint").textContent = t("workout.figureHint");
}

/** The picked plan; an unknown saved id falls back to the first preset. */
const pickedWorkout = () => PRESETS.find((plan) => plan.id === app.workoutPick) ?? PRESETS[0];

/** Draws the cards in the current language (also after a language switch); the pick stays. */
function renderWorkoutPick() {
  renderWorkoutCards($("workout-cards"), PRESETS, {
    selectedId: app.workoutPick,
    cafeNames: app.menu?.cafeNames?.() ?? new Map(),
    figureIndex: app.workoutFigure,
    onSelect: pickWorkout,
    onFigure: pickWorkoutFigure,
  });
  $("workout-hint").textContent = t("workout.figureHint");
  renderOwnWorkouts();
}

function pickWorkout(id) {
  app.workoutPick = id;
  app.workoutFigure = null;
  renderWorkoutPick();
  app.menu?.showWorkout?.(pickedWorkout(), null);
}

function pickWorkoutFigure(id, index) {
  app.workoutPick = id;
  app.workoutFigure = index;
  renderWorkoutPick();
  app.menu?.showWorkout?.(pickedWorkout(), index);
}

function setDifficultyInputs(difficulty) {
  const percent = Math.round(difficulty * 100);
  for (const [input, output] of [
    ["difficulty", "difficulty-value"],
    ["ride-difficulty", "ride-difficulty-value"],
  ]) {
    $(input).value = percent;
    $(output).textContent = `${percent} %`;
  }
  app.profile.difficulty = difficulty;
}

// ------------------------------------------------------------ start menu ---

/** Phones: the start menu keeps its last row clear of the Ride bar, however tall the bar gets. */
function watchDockHeight() {
  const dock = document.querySelector(".dock-actions");
  if (!dock || typeof ResizeObserver !== "function") return;
  new ResizeObserver(() => document.documentElement.style.setProperty("--dock-height", `${dock.offsetHeight}px`)).observe(dock);
}

function initStartMenu() {
  stepDownAfterCrash();
  openStartMenu();
  watchDockHeight();
  // Countdowns tick every second between the (slower) info refreshes; so does the trainer check.
  setInterval(() => {
    renderEvents();
    if (app.ride) return;
    // Live checks notice data that stopped.
    renderDeviceLine("trainer");
    renderDeviceLine("hr");
    renderDeviceLine("meter");
    // Nothing sends resistance in the menu: ask a blocked trainer again from here.
    Promise.resolve(app.trainer?.retryControl?.()).catch(() => {});
  }, 1000);
  window.addEventListener("resize", () => app.menu && app.drawMenuStage());
  // Dev readout for draw-call budgets: `?stats` puts the last frame's draw calls and triangles on <body>.
  if (new URLSearchParams(location.search).has("stats")) {
    setInterval(() => {
      const stats = app.view3d?.frameStats ?? app.menu?.frameStats;
      if (!stats) return;
      document.body.dataset.drawCalls = String(stats.calls);
      document.body.dataset.triangles = String(stats.triangles);
    }, 1000);
  }
  // Dev aid: `?shot=<device>` lets the dev machine's bench relay take screenshots and clips here (bench/shots.js).
  const shotDevice = new URLSearchParams(location.search).get("shot");
  if (shotDevice) import("./bench/shots.js").then(({ runShots }) => runShots(shotDevice, { store: riderStore }));

  // Coming back from Strava: show what happened, then tidy the address bar.
  const params = new URLSearchParams(location.search);
  const message = stravaMessage(params.get("strava"));
  if (message) {
    $("strava-message").textContent = message;
    $("strava-message").hidden = false;
    history.replaceState(null, "", location.pathname);
  }
  if (nativeApp?.signIn) {
    $("strava-connect").addEventListener("click", (event) => {
      event.preventDefault();
      connectStravaInApp();
    });
  }
  $("strava-logout").addEventListener("click", async () => {
    const strava = app.strava;
    await strava.logout().catch(() => {});
    if (strava !== app.strava) return; // another rider meanwhile
    app.stravaAccount = null;
    renderStartMenu();
    if (app.unfinished && !$("unfinished-save").hidden) setupRecoveryUpload();
  });
}

/** Shows the start menu: its stage and the server's routes and riders, kept fresh. */
function openStartMenu() {
  const refresh = async () => {
    try {
      const response = await fetch("/api/info", { cache: "no-store" });
      app.info = response.ok ? await response.json() : null;
      app.infoAt = Date.now();
      loadAnalytics(app.info, document);
    } catch {
      app.info = null;
    }
    app.infoLoaded = true;
    // Second screens need a server that relays them (ADR 0026).
    $("screens").hidden = !app.info?.screens;
    syncMenuVideo();
    renderStartMenu();
  };
  initMenuStage();
  // The menu learns the pick, so opening the Workout tab shows its gym.
  app.menu?.showWorkout(pickedWorkout(), app.workoutFigure);
  renderStartMenu();
  refresh();
  clearInterval(app.infoTimer);
  app.infoTimer = setInterval(refresh, INFO_REFRESH_MS);
}

/** What the browser tells about the device, for the graphics level it starts on. */
function deviceSignals() {
  return {
    webgl2: isWebGl2Available(),
    deviceMemory: globalThis.navigator?.deviceMemory,
    saveData: Boolean(globalThis.navigator?.connection?.saveData),
    coarsePointer: Boolean(globalThis.matchMedia?.("(pointer: coarse)").matches),
  };
}

/** First run only: store a graphics level (or the 2D view) that suits this device; a stored choice stays. */
function applyFirstRunQuality() {
  if (readSetting(QUALITY_KEY)) return;
  const pick = firstRunQuality(null, deviceSignals(), readSetting(VIEW_KEY));
  if (!pick) return;
  writeSetting(QUALITY_KEY, pick.quality);
  if (pick.auto) writeSetting(QUALITY_AUTO_KEY, "1");
  if (pick.view) writeSetting(VIEW_KEY, pick.view);
  if (pick.notice) notify(t("quality.picked2d"));
}

/**
 * The last visit stopped during a ride or its loading (most likely out of memory): on the automatic level, one level
 * down for the next ride, and after Low the 2D map; said once.
 */
function stepDownAfterCrash() {
  const marker = readSetting(RIDE_RUNNING_KEY) === "1";
  writeSetting(RIDE_RUNNING_KEY, "0");
  const stored = readSetting(QUALITY_KEY);
  if (!stored) return;
  const auto = readSetting(QUALITY_AUTO_KEY) === "1";
  // The islands round the bay are ridden in 3D whatever view is stored, and look the same at every level on a phone.
  if (isBayRoute(readSetting(ROUTE_KEY))) {
    const action = bayCrashAction({ crashed: marker, level: levelOn(readSetting(ROUTE_KEY)), auto, touch: touchScreen() });
    if (action?.level) writeSetting(BAY_LEVEL_KEY, action.level);
    if (action) app.crashNotice = action.level ? t("quality.crashStepDown", { level: t(GRAPHICS_LABELS[action.level]) }) : t("quality.crashBay");
    return;
  }
  const level = crashStepDown({ marker, level: qualityLevel(stored), auto, view: readSetting(VIEW_KEY) });
  if (level === "2d") {
    // Low crashed too: the map, which builds no 3D world, until the rider switches back.
    writeSetting(QUALITY_AUTO_KEY, "0");
    writeSetting(VIEW_KEY, "map");
    app.crashNotice = t("quality.crashMap");
    return;
  }
  if (!level || level === qualityLevel(stored)) return;
  writeSetting(QUALITY_KEY, level);
  // Said in the next ride's feed (the menu has none).
  app.crashNotice = t("quality.crashStepDown", { level: t(GRAPHICS_LABELS[level]) });
}

/** The 3D canvas's own antialiasing, chosen once for its WebGL context (see `canvasAntialias`). */
function worldAntialias() {
  return canvasAntialias({ level: rideLevel(), coarsePointer: Boolean(globalThis.matchMedia?.("(pointer: coarse)").matches) });
}

/** Whether the screen is a touch screen (a phone or a tablet): it draws its level's share of the pixels (`renderPixelRatio`). */
function touchScreen() {
  return Boolean(globalThis.matchMedia?.("(pointer: coarse)").matches);
}

/** Whether the rider asked the system for less motion. */
function prefersReducedMotion() {
  return Boolean(globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
}

/** The probe of automatically picked levels (see `probeRideQuality`). */
function qualityProbe() {
  return (app.qualityProbe ??= new QualityProbe({ frames: QUALITY_PROBE_FRAMES, cooldownS: 6 }));
}

/**
 * Rides on an automatically picked level: whenever a window of frames runs
 * slowly the level steps down (at Low, to 2D), again after a cooldown if it is
 * still too slow. Each ride and each return to 3D starts a fresh sample; a
 * hidden page's time never counts. Picking a level by hand ends it.
 */
function probeRideQuality(time) {
  const probe = qualityProbe();
  const active = !liveCinematicOn && readSetting(QUALITY_AUTO_KEY) === "1" && app.viewMode === "3d" && Boolean(app.view3d);
  if (!active || app.qualityProbeRide !== app.ride) {
    probe.reset();
    app.qualityProbeRide = active ? app.ride : null;
  }
  if (!active) return;
  // Compiling shaders or rebuilding layers (after a step, too) is slow by itself: those frames and the next moments do not count.
  if (app.view3d.busy) return probe.settle(time, QUALITY_PROBE_SETTLE_S);
  const view = app.view3d;
  // Gaps the rider's Max frame rate makes are no slow frames.
  const next = probe.frame(time, view.quality, activeFrameLimit());
  if (next === null) return;
  if (inBay()) return slowOnBay(view);
  // Slow: fewer pixels first (live, no rebuild); at the floor the map for this ride and a lower level for the next.
  const action = slowFrameAction({ level: view.quality, share: view.pixelShare });
  if (action.share) {
    view.pixelShare = action.share;
    app.perfLog?.event(performance.now(), `pixel share ${action.share}`); // i18n-ok: a performance log line
    return;
  }
  if (action.nextLevel === "2d") {
    writeSetting(QUALITY_AUTO_KEY, "0");
    setViewMode("map");
    notify(t("quality.picked2d"));
  } else {
    writeSetting(QUALITY_KEY, action.nextLevel);
    app.perfLog?.event(performance.now(), `graphics ${view.quality} -> ${action.nextLevel} from the next ride`); // i18n-ok: a performance log line
    setViewMode("map", { remember: false });
    notify(t("quality.nextRide", { level: t(GRAPHICS_LABELS[action.nextLevel]) }));
  }
}

/** Frames are slow on the islands round the bay: said once a ride, with a lower level for the next one where that helps. */
function slowOnBay(view) {
  if (app.slowBayRide === app.ride) return;
  app.slowBayRide = app.ride;
  const nextLevel = slowBayAction(view.quality, touchScreen());
  if (!nextLevel) return notify(t("quality.bayTooSlow"));
  writeSetting(BAY_LEVEL_KEY, nextLevel);
  app.perfLog?.event(performance.now(), `graphics ${view.quality} -> ${nextLevel} from the next ride`); // i18n-ok: a performance log line
  notify(t("quality.bayNext", { level: t(GRAPHICS_LABELS[nextLevel]) }));
}

/**
 * The menu's stage: map and profile of the picked route and, where the device
 * can afford it, the 3D island behind the menu. The ride's 3D canvas lives in
 * the menu's background until joining, so the built world carries over.
 */
function initMenuStage() {
  initSeasonPicker();
  // The island by default (a reduced-motion camera holds still over it), wherever the rider rides in 3D.
  const reducedMotion = prefersReducedMotion();
  const use3d = menuUses3d(readSetting(QUALITY_KEY), deviceSignals(), readSetting(VIEW_KEY));
  const canvas = $("world3d");
  const home = { parent: canvas.parentElement, next: canvas.nextSibling };
  app.menuCanvasHome = home;
  if (use3d) $("menu-world").append(canvas);
  $("setup").classList.toggle("world-building", use3d);
  let shown = { route: null, routes: [] };
  // Where the stage sits on screen: measured when the layout changes (not on every
  // frame), and eased, so a reflow or a scroll glides the view instead of jerking it.
  let stageGoal = null;
  let stageEased = null;
  const measureStage = () => {
    stageGoal = stageOffset($("menu-stage"));
    app.menuVideo?.setOffset(stageGoal);
  };
  new ResizeObserver(measureStage).observe($("setup"));
  window.addEventListener("resize", measureStage);
  window.addEventListener("scroll", measureStage, { passive: true });
  const drawStage = () => {
    const { route, routes } = shown;
    $("menu-profile").hidden = !route;
    // Docked in the corner, the map points at the picked route; with none (Workout, Studio) it is an empty box.
    $("menu-map").hidden = !route && $("setup").classList.contains("map-docked");
    if (isBayRoute(route?.id)) drawBayPreview($("menu-map"), { route, picture: bayPicture(pictureOf(route.id)), ferry: shown.network && ferryMarks(roadNetworkOf(shown.network), null) });
    else drawMapPreview($("menu-map"), { routes, selectedId: route?.id ?? null, network: shown.network ?? null, biome: app.biome, timeMode: app.timeMode });
    if (route) drawProfile($("menu-profile"), { route, riders: [], myId: null, colors: themeColors() });
  };
  app.redrawStage = drawStage;
  // A canvas drawn while hidden (the Events tab, the start screen during a ride) has no
  // size and stays blank once shown: draw again whenever the map or profile changes size.
  // Their size comes from CSS, so drawing never resizes them again.
  let stageRedraw = 0;
  const resized = new ResizeObserver(() => {
    cancelAnimationFrame(stageRedraw);
    stageRedraw = requestAnimationFrame(drawStage);
  });
  resized.observe($("menu-profile"));
  resized.observe($("menu-map"));
  app.menu = new MenuStage({
    frameDue: frameGate(),
    fetchRouteFile,
    fetchNetwork: fetchNetworkFile,
    // Always given: the menu's settings can turn the island on later (`set3d`). Never live Cinematic.
    buildScene: buildPlainScene,
    biome: () => app.biome,
    season: () => app.season,
    createView: (route, scene) => {
      // The menu's drone view is drawn at the ride's level (at most High), built so from the start; the canvas
      // is smoothed as that level wants it.
      const quality = menuQuality(rideStartLevel(readSetting(QUALITY_KEY), readSetting(VIEW_KEY), deviceSignals()));
      const antialias = canvasAntialias({ level: quality, coarsePointer: Boolean(globalThis.matchMedia?.("(pointer: coarse)").matches) });
      const view = new View3D(canvas, $("labels3d"), route, scene, { weather: weatherToday(), quality, antialias, touch: touchScreen(), onEvent: logWorldEvent, reducedMotion: prefersReducedMotion(), progressive: true, frameLimit: activeFrameLimit });
      view.lens = droneLens(scene.overview);
      view.pixelShare = MENU_PIXEL_SHARE;
      paintBoardPosters(view, route.id ?? null, []);
      view.setTimeMode(TIME_MODES.includes(readSetting(TIME_KEY)) ? readSetting(TIME_KEY) : "day");
      return view;
    },
    lensFor: (kind, overview) => (kind === "gym" || kind === "statue" || kind === "studio" ? gymLens(overview) : droneLens(overview)),
    // The first world opens with a descent from high over the island.
    createCamera: (overview) => new MenuCamera(overview, { reducedMotion, intro: true }),
    highlights: (route, others) => [
      ...others.map((other) => ({ band: buildHighlight(other, { color: HIGHLIGHT.other, width: 6, beacon: 0 }), glow: 0.35 })),
      { band: buildHighlight(route), glow: 1 },
    ],
    onCafes: () => {
      renderWorkoutPick();
      if (app.profileDialog?.isOpen) renderProfileCafes();
    },
    onRoute: (stage) => {
      shown = stage;
      drawStage();
    },
    onWorld: (ready) => {
      const setup = $("setup");
      setup.classList.remove("world-building");
      setup.classList.toggle("world-ready", ready);
      // The island fades in while the full map fades out; the map docks in the corner
      // once the camera has come down (the opening's descent), not in the same frame.
      clearTimeout(app.mapDockTimer);
      if (!ready) setup.classList.remove("map-docked");
      else if (!setup.classList.contains("map-docked")) {
        app.mapDockTimer = setTimeout(() => {
          setup.classList.add("map-docked");
          drawStage();
        }, reducedMotion ? 0 : 1800);
      }
      // The map changes size (full stage or the corner inset): draw it again.
      drawStage();
    },
    render: (view, dt, timeS) => {
      stageGoal ??= stageOffset($("menu-stage"));
      stageEased ??= { value: stageGoal.slice(), velocity: [0, 0] };
      view.viewOffset = reducedMotion ? stageGoal : springTo(stageEased, stageGoal, 0.35, dt).value.slice();
      view.render({ riders: [], myId: null, timeS, utcSeconds: Date.now() / 1000, colors: themeColors() });
    },
  });
  // Off on Low, in the 2D view and wherever the device has not shown it draws 3D smoothly (see `menuUses3d`).
  app.menuUses3d = use3d;
  if (!use3d) app.menu.set3d(false);
  app.drawMenuStage = drawStage;
}

/**
 * The recorded island behind the menu (#174) where it isn't drawn live: started once the server says it has the video,
 * put away when the live island comes back or the menu closes.
 */
function syncMenuVideo() {
  const wanted = Boolean(app.menu) && menuVideoWanted({ use3d: app.menuUses3d, saveData: deviceSignals().saveData, videos: app.info?.videos, failed: app.menuVideoFailed });
  if (wanted === Boolean(app.menuVideo)) return;
  if (!wanted) {
    app.menuVideo.dispose();
    app.menuVideo = null;
    // The live island takes over (or the menu closes): it shows "building" until its first frame, as on a fresh menu.
    $("setup").classList.remove("world-ready", "map-docked");
    $("setup").classList.toggle("world-building", Boolean(app.menu) && app.menuUses3d);
    return;
  }
  app.menuVideo = mountMenuVideo($("menu-video"), {
    onShown: () => {
      const setup = $("setup");
      setup.classList.add("world-ready");
      // The route map docks beside the island, as it does over the live one.
      clearTimeout(app.mapDockTimer);
      app.mapDockTimer = setTimeout(() => {
        setup.classList.add("map-docked");
        app.drawMenuStage?.();
      }, 1800);
    },
    onFail: () => {
      app.menuVideo = null;
      // Not again this session: the next refresh of the server's info would fetch it anew.
      app.menuVideoFailed = true;
      $("setup").classList.remove("world-ready", "map-docked");
    },
  });
  app.menuVideo.setOffset(stageOffset($("menu-stage")));
}

/** Where the stage sits on screen, as an offset that centres the 3D view on it. */
function stageOffset(stage) {
  const rect = stage.getBoundingClientRect();
  const clamp = (v) => Math.max(-0.85, Math.min(0.85, v));
  return [clamp(((rect.left + rect.width / 2) / window.innerWidth) * 2 - 1), clamp(1 - ((rect.top + rect.height / 2) / window.innerHeight) * 2)];
}

/** The rider stand-in the loading screen's warm-up frames follow (never a server id). */
const WARM_UP_RIDER = "warm-up";

/**
 * The loading screen: the menu stops, then the ride's world is built, baked and warmed up behind the screen, before
 * the rider joins. Sets `app.loadedWorld` (its view null in 2D or when the world could not be built) and returns the
 * loader's result, or null when the rider cancelled (the menu is back then).
 * @param {object} ride the join's ride record
 * @param {{device: string, startM: number, workout?: boolean}} options where the warm-up camera follows the rider
 */
async function loadRideWorld3d(ride, { device, startM, workout = false }) {
  // A first ride picks its level (and the map without WebGL 2) now: the world is built at it.
  applyFirstRunQuality();
  writeSetting(RIDE_RUNNING_KEY, "1");
  // A rebuild from the last ride may still be freeing its world: never two on the canvas.
  await rideWorldDone;
  // About 60 MB of the islands that no other world has a use for.
  if (!inBay()) bayRide?.forgetIslands();
  const screen = new LoadingScreen($("loading"), { motion: !prefersReducedMotion(), keyboard: !touchScreen(), place: isBayRoute(app.route.id) ? "islandRide" : "main" });
  screen.show(app.route.name);
  const controller = new AbortController();
  // Back to the menu at once; a build still under way is dropped when it lands (the loader disposes what it made).
  screen.onCancel(() => {
    controller.abort();
    if (app.ride === ride) endRide();
  });
  const signal = controller.signal;
  closeMenuStage(app.route.id, app.routeFile.map?.id ?? null);
  const menuView = app.menuView;
  app.menuView = null;
  // The ride's screen comes up behind the loading screen: the warm-up draws into the real canvas at its real size.
  $("setup").hidden = true;
  $("ride").hidden = false;
  // A ride in 2D builds the world's plan and its 2D views, never a 3D view (a small device has no memory for both).
  const wants3d = isWebGl2Available() && (workout || isBayRoute(app.route.id) || viewModeOf(readSetting(VIEW_KEY)) === "3d");
  $("world-wrap").hidden = !wants3d;
  $("ride-map").hidden = wants3d;
  const level = levelOn(app.route.id);
  let result;
  try {
    if (isBayRoute(app.route.id)) bayRide ??= await loadBayRide();
    result = await loadRideWorld(
      {
        fetchRoute: async () => app.routeFile,
        fetchNeighbours: fetchRideNeighbours,
        fetchNetwork: (file) => fetchMapNetwork(file, fetchNetworkFile),
        buildScene: buildRideScene,
        createView: (file, scene) => createRideView(scene, level, signal, screen, startM),
        warmUp: (view) => warmUpView(view, { device, startM, signal }),
        create2d: (scene) => make2d(scene),
        warmUp2d: (view2d) => warmUp2d(view2d, { rideNow: standInRide(device, startM), signal }),
        onStep: (step) => !signal.aborted && screen.step(step),
        onEvent: logWorldEvent,
      },
      {
        routeId: app.route.id,
        wants3d,
        wants2d: isWebGl2Available() && !wants3d,
        menuView,
        takeOver: !isBayRoute(app.route.id) && canTakeOverMenuWorld({ viewLevel: menuView?.quality, rideLevel: level, deviceMemory: globalThis.navigator?.deviceMemory }),
        sceneOptions: { biome: app.biome, season: app.season, detail: level },
        signal,
      },
    );
  } catch (error) {
    screen.hide();
    throw error;
  }
  if (result.aborted || app.ride !== ride) {
    result.view?.dispose();
    result.view2d?.dispose();
    // A newer Join may show its own loading screen meanwhile: leave it.
    if (app.ride === ride) endRide();
    else if (!app.ride) screen.hide();
    return null;
  }
  if (result.error) {
    console.error(result.error);
    $("view-note").textContent = t("view.unavailable");
  }
  app.loadedWorld = { scene: result.scene, view: result.view, view2d: result.view2d };
  screen.step("join");
  // Joining cannot be taken back halfway: the server has the rider in a moment.
  screen.cancellable(false);
  return result;
}

/** Most the 2D views' sprites may take to bake behind the loading screen (ms); the rest bake as they show. */
const WARM_UP_2D_CAP_MS = 6000;

/**
 * Draws `view`'s first frames behind the loading screen until the view is ready and its frames are steady (see
 * ride/warmUp.js): dressed first (my look, the gyms' statues, the boards' posters), so nothing is made after it shows.
 * Before joining it follows a stand-in of my rider where the ride starts; `live` (a rebuild mid-ride) draws the ride
 * as it is, my rider and the others where they are now. Then the 2D views are made and their sprites baked, so the
 * first switch to the map or the side view has nothing left to make.
 */
async function warmUpView(view, { device, startM, signal, live = false }) {
  // The bay builds itself after its view was made.
  if (view.loading) await view.loading;
  if (signal?.aborted) return;
  view.rideMode();
  if (view.route !== app.route) view.setRoute(app.route);
  const camera = readSetting(CAMERA_KEY);
  if (CAMERA_MODES[camera]) view.setCameraMode(camera);
  view.setTimeMode(TIME_MODES.includes(readSetting(TIME_KEY)) ? readSetting(TIME_KEY) : "day");
  await dressRideView(view);
  if (signal?.aborted) return;
  const rideNow = live ? liveRide(standInRide(device, startM)) : standInRide(device, startM);
  const colors = themeColors();
  const clock = { now: () => performance.now(), nextFrame: () => new Promise((resolve) => requestAnimationFrame(resolve)), signal };
  const result = await warmUp({
    render: () => {
      const { riders, myId } = rideNow();
      view.render({ riders, myId, myCadence: 0, timeS: performance.now() / 1000, utcSeconds: Date.now() / 1000, colors });
    },
    ready: () => view.ready,
    ...clock,
  });
  logWorldEvent(`warm-up ${result.frames} frames, ${Math.round(result.ms)} ms${result.steady ? "" : " (cap)"}`); // i18n-ok: a performance log line
  if (result.aborted || !view.world) return;
  const view2d = make2d(view.world);
  if (!view2d) return;
  own2d(view, view2d);
  await warmUp2d(view2d, { rideNow, signal, box: $("world3d") });
}

/** Before joining: a stand-in of my rider where the ride starts. */
function standInRide(device, startM) {
  const standIn = { id: WARM_UP_RIDER, name: app.profile.name ?? "", route: app.route.id, distance: startM, lane: 1, speed: 0, power: 0, cadence: 0, device, exercise: null };
  return () => ({ riders: [standIn], myId: WARM_UP_RIDER, me: standIn });
}

/** Mid-ride: the ride as it is, my rider and the others where they are now (`fallback` until my rider is there). */
function liveRide(fallback) {
  return () => {
    const riders = app.smoother ? app.smoother.sample(now()) : [];
    const me = riders.find((rider) => rider.id === app.riderId);
    return me ? { riders, myId: app.riderId, me } : fallback();
  };
}

/**
 * Bakes the 2D views' sprites for their first frames (at most `WARM_UP_2D_CAP_MS`), drawn at the size of `box` (where
 * they will show), so the first switch to the map or the side view has nothing left to make.
 */
async function warmUp2d(view2d, { rideNow, signal, box = $("ride-map") }) {
  const colors = themeColors();
  const size = { width: box.clientWidth, height: box.clientHeight };
  let waiting = Infinity;
  const baked = await warmUp({
    render: (i) => {
      const { riders, myId, me } = rideNow();
      waiting = view2d.prepare(i % 2 ? "side" : "map", { riders: riders.filter(onMyRoute), myId, me, timeS: performance.now() / 1000, utcSeconds: Date.now() / 1000, colors }, size);
    },
    ready: () => waiting === 0,
    capMs: WARM_UP_2D_CAP_MS,
    now: () => performance.now(),
    nextFrame: () => new Promise((resolve) => requestAnimationFrame(resolve)),
    signal,
  });
  logWorldEvent(`2D sprites ${baked.frames} frames, ${Math.round(baked.ms)} ms${baked.steady ? "" : `, ${waiting} left`}`); // i18n-ok: a performance log line
}

/** The 2D views made for a 3D view while it loaded; they go with it unless `show2d` took them. */
const prepared2d = new WeakMap();

/** Ties `view2d` to `view`: disposing the 3D view (a cancelled load, a rebuild, the ride's end) frees it too. */
function own2d(view, view2d) {
  prepared2d.set(view, view2d);
  const dispose = view.dispose.bind(view);
  view.dispose = () => {
    prepared2d.get(view)?.dispose();
    prepared2d.delete(view);
    dispose();
  };
}

/** The statue rows each view was given, so showing it does not make them again. */
const dressedStatues = new WeakMap();
const statueKey = (rows) => JSON.stringify(rows.map((row) => [row.gym.cafeId, row.figures, row.material]));

/**
 * The gyms' statue rows for the ride's view (#77). A workout whose café this route does not start at shows its
 * figures at the gym here.
 */
function rideStatueRows(view) {
  const rideGym = gymOfRoute(view.gyms, app.route);
  const plan = app.workoutPlan;
  const override = app.workout && rideGym && plan && rideGym.cafeId !== plan.venue ? { gym: rideGym, plan } : null;
  return statueRows(view.gyms, PRESETS, override);
}

/** Gives the ride's view my look, the statues and the posters (before its warm-up: made then, not in the ride). */
async function dressRideView(view) {
  view.setMyLook(myLookCode(), app.ride?.tan);
  const rows = rideStatueRows(view);
  view.setStatues(rows);
  dressedStatues.set(view, statueKey(rows));
  await paintRideBoardPosters(view, { isCurrent: () => true });
}

/** Ends the menu; keeps its 3D view for the ride if it shows `routeId` or a route of `map`. */
function closeMenuStage(routeId, map = null) {
  if (!app.menu) return;
  app.menuView = app.menu.takeView(routeId, map);
  app.menu = null;
  syncMenuVideo();
  clearTimeout(app.mapDockTimer);
  $("setup").classList.remove("world-ready", "map-docked", "world-building");
  const canvas = $("world3d");
  const { parent, next } = app.menuCanvasHome;
  if (canvas.parentElement !== parent) parent.insertBefore(canvas, next);
}

/**
 * In the app, Strava signs in through the system sign-in sheet (Google and
 * Apple sign-in don't work in the web view), and this page then claims the
 * session (docs/app.md#strava-sign-in). No reload: connected devices stay.
 */
async function connectStravaInApp() {
  const showMessage = (text) => {
    $("strava-message").textContent = text;
    $("strava-message").hidden = !text;
  };
  showMessage("");
  const strava = app.strava;
  try {
    const start = await strava.startAppLogin();
    const { result, ticket } = appLoginResult(await nativeApp.signIn(new URL(start, location.href).href));
    if (result !== "connected" || !ticket) return showMessage(stravaMessage(result) ?? stravaMessage("failed"));
    await strava.claimAppLogin(ticket);
    if (strava === app.strava) await loadStravaAccount();
  } catch (error) {
    if (error.code === "too_many_riders") return showMessage(stravaMessage("too_many"));
    if (error.name !== "AbortError") showMessage(t("strava.connectFailed", { message: error.message }));
  }
}

async function loadStravaAccount() {
  const strava = app.strava;
  const account = await strava.me().catch(() => null);
  if (strava !== app.strava) return; // another rider meanwhile
  app.stravaAccount = account;
  // A connected Strava account fills an empty name.
  if (app.stravaAccount && !$("name").value.trim()) $("name").value = app.stravaAccount.name;
  renderStartMenu();
  if (app.finished) setupFinishUpload();
  if (app.unfinished && !$("unfinished-save").hidden) setupRecoveryUpload();
}

// -------------------------------------------------------- rider switcher ---

/** The name a rider has in their own profile (the active rider's included). */
function nameOf(id) {
  return new ProfileStore({ storage: riderStorage(rawStorage, () => id) }).load().name;
}

/** The start menu's rider button, and the list under it while it is open. */
function renderRiderSwitcher() {
  const rows = riderRows(riders, nameOf);
  const current = rows.find((row) => row.active) ?? rows[0];
  $("rider-switch-initial").textContent = current.initial;
  $("rider-switch-initial").classList.toggle("unnamed", current.unnamed);
  $("rider-switch-name").textContent = current.name;
  // Where this rider's progress is kept (ADR 0032), on the row's second line.
  const badge = app.account ? riderBadge(app.account.state) : null;
  $("rider-switch-status").hidden = !badge;
  $("rider-switch-status").textContent = badge ? t(badge.key, badge.params) : "";
  $("rider-switch-status").classList.toggle("ok", Boolean(badge?.ok));
  const open = !$("rider-picker").hidden;
  $("rider-switch").setAttribute("aria-expanded", String(open));
  const button = (label, mark, onClick, { checked, markClass = "rider-initial", highlight = false, unnamed = false } = {}) => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = highlight ? "secondary highlight" : "secondary";
    if (checked !== undefined) {
      item.setAttribute("role", "radio");
      item.setAttribute("aria-checked", String(checked));
    }
    const icon = document.createElement("span");
    icon.className = unnamed ? `${markClass} unnamed` : markClass;
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = mark;
    const text = document.createElement("span");
    text.className = "rider-picker-label";
    text.textContent = label;
    item.append(icon, text);
    item.addEventListener("click", onClick);
    return item;
  };
  const row = (...children) => {
    const item = document.createElement("li");
    item.append(...children);
    return item;
  };
  // Leaving for a page of the profile closes the menu first.
  const go = (page) => () => {
    toggleRiderPicker(false);
    openProfile(page);
  };
  const actions = [];
  // Until the rider is saved the menu offers it; afterwards the account is a page of the profile.
  const offer = app.account ? accountMenuItem(app.account.state) : null;
  if (offer) actions.push(row(button(t(offer.key, offer.params), "", go("account"), { markClass: "picker-icon picker-icon-account", highlight: true })));
  actions.push(row(button(t("profilePage.open"), "", go(undefined), { markClass: "picker-icon picker-icon-profile" })));
  const separator = document.createElement("li");
  separator.setAttribute("role", "separator");
  separator.className = "rider-picker-separator";
  const others = document.createElement("ul");
  others.className = "rider-picker-riders";
  others.setAttribute("role", "radiogroup");
  others.setAttribute("aria-label", t("riders.switch"));
  others.replaceChildren(...rows.map((entry) => row(button(entry.name, entry.initial, () => requestSwitch(entry.id), { checked: entry.active, unnamed: entry.unnamed }))));
  // With one rider the list would only repeat the row above it: just the offer to add one.
  const riderList = rows.length > 1 ? [row(others)] : [];
  $("rider-picker").replaceChildren(...actions, separator, ...riderList, row(button(t("riders.add"), "+", () => addNewRider())));
}

function toggleRiderPicker(open = $("rider-picker").hidden) {
  $("rider-picker").hidden = !open;
  renderRiderSwitcher();
}

function initRiderSwitcher() {
  $("rider-switch").addEventListener("click", () => toggleRiderPicker());
  relocaliseHooks.push(renderRiderSwitcher);
  renderRiderSwitcher();
}

/** Riders change only from the start menu: not mid-ride, and not with a dialog open. */
const canSwitchRider = () => !app.ride && !panels.isOpen && !$("setup").hidden;

/**
 * Makes `roster`'s active rider the one the page shows: every rider's data is read again from the
 * rider-scoped storage, without a reload, so Bluetooth devices stay connected.
 */
function applyRoster(roster) {
  riders = roster;
  // A locked rider stays locked unless their PIN was just entered; a rider with no PIN is open.
  unlockedRider = canOpen(roster, roster.active, unlockedRider) ? roster.active : null;
  saveRiders(rawStorage, riders);
  // The ride stores follow the active rider; those of the previous one stay with the
  // saves still using them (#115).
  useRideStores(app, roster.active);
  gpxPicker.load(app.gpx);
  // A picture half added belongs to the previous rider.
  clearBoardDraft();
  // Reads that started for the previous rider are dropped when they finish (loadProfile, refreshUnfinished).
  app.riderGeneration += 1;
  app.profile = profiles.load();
  // Their own Strava account: the start menu asks for it when it is drawn below.
  app.strava = new StravaClient({ rider: roster.active });
  app.stravaAccount = undefined;
  $("strava-message").hidden = true;
  // Progress: the season goals, and what the profile and goals pages read from the history.
  loadGoalsState();
  // The calendar waits for the new rider's rides, not the last rider's doors.
  app.menuRecords = null;
  app.adventEarned = {};
  app.profileData = null;
  app.goalData = null;
  app.lemonHunt = null;
  app.lemonTotal = 0;
  app.milestones = null;
  audio.reload();
  // Settings of the rider (the view, camera, layout and quality are read when a ride starts).
  const time = readSetting(TIME_KEY);
  app.timeMode = TIME_MODES.includes(time) ? time : "day";
  $("time-mode").value = app.timeMode;
  app.pacerWkg = null;
  app.routeId = readSetting(ROUTE_KEY);
  app.rideRouteId = app.routeId;
  // How this rider goes to the Bay Islands, and where their walk starts.
  app.worldRoutes = {};
  app.go = readSetting(GO_KEY);
  app.walkStart = walkStartId(readSetting(WALK_START_KEY));
  if (app.trainer instanceof HeartRateTrainer) dropTrainer();
  app.rideMode = readSetting(RIDE_MODE_KEY);
  app.coachVoice = readSetting(COACH_VOICE_KEY) === "on";
  app.minimapChoice = undefined;
  const season = app.season;
  applySeason(seasonState());
  // The rider's own language wins over the browser's; the text is drawn again like after changeLanguage.
  initLocale({ storage: browserStorage(), languages: navigator.languages });
  fillSetupFields();
  toggleRiderPicker(false);
  // The hooks draw the start menu, the pickers and the units; then the parts that read stores.
  relocalise();
  if (app.season !== season) app.menu?.biomeChanged();
  else app.redrawStage?.();
  renderRideModes();
  app.unfinished = null;
  renderUnfinished();
  refreshUnfinished();
  app.account?.riderChanged();
}

/** Switches to rider `id` in place; false when a ride or a dialog is open or the rider is unknown. */
function switchRider(id) {
  if (!canSwitchRider() || !riders.ids.includes(id) || !canOpen(riders, id, unlockedRider)) return false;
  if (id !== riders.active) applyRoster(setActive(riders, id));
  else toggleRiderPicker(false);
  unlockedRider = id;
  $("rider-switch").focus();
  return true;
}

/** The picker's choice: a locked rider asks for the PIN first. */
async function requestSwitch(id) {
  if (!canOpen(riders, id, unlockedRider)) {
    const answer = await askForPin(id);
    if (answer === PIN_FORGOTTEN) {
      await forgetRider(id);
      return;
    }
    if (answer === null) return;
  }
  // Only a rider that really opens counts as unlocked.
  const before = unlockedRider;
  unlockedRider = id;
  if (!switchRider(id)) unlockedRider = before;
}

/**
 * Asks for rider `id`'s PIN: resolves to the PIN once it is right, to null when the rider backs
 * out, or to PIN_FORGOTTEN. The forgot link needs another rider to remain after the delete.
 */
function askForPin(id, { canForget = true } = {}) {
  return app.pinDialog.ask({
    title: t("pin.ask.title", { name: nameOf(id) }),
    hint: t("pin.ask.hint"),
    action: t("pin.ask.action"),
    failed: t("pin.error.failed"),
    forgot: canForget ? t("pin.forgot") : "",
    check: async (pin) => ((await unlock(riders, id, pin, pinDeps())) ? null : t("pin.error.wrong")),
  });
}

/**
 * "Forgot your PIN": deletes rider `id` without the PIN, after the usual confirmation. That is
 * the only way out of a forgotten PIN. If it was the active rider, the next one takes over; if it
 * was the only rider, a new rider with defaults takes their place (the last rider can't go).
 */
async function forgetRider(id) {
  if (!canSwitchRider() || !riders.ids.includes(id)) return;
  const alone = riders.ids.length === 1;
  const own = riderStorage(rawStorage, () => id);
  // No export offer: a locked rider's data leaves only with their PIN.
  await app.deleteConfirm.ask({
    texts: deleteTexts("rider", { name: nameOf(id) }),
    onConfirm: async () => {
      let fresh = null;
      if (alone) {
        const locale = getLocale();
        fresh = addRider(riders);
        riders = fresh.roster;
        saveLocale(locale, browserStorage());
        applyRoster(fresh.roster);
      } else if (id === riders.active) {
        applyRoster(setActive(riders, removeRider(riders, id).active));
      }
      const { roster, ok } = await deleteRiderFromRoster(riders, id, { storage: own, dbNames: riderDbNames(id), deleteDb: deleteIndexedDb });
      if (ok) {
        riders = roster;
        saveRiders(rawStorage, riders);
        renderRiderSwitcher();
        leaveStrava(id);
      }
      if (fresh) {
        // Like a fresh install: stored defaults and a key pair for the new rider.
        const generation = app.riderGeneration;
        const store = new ProfileStore({ storage: riderStorage(rawStorage, () => fresh.id), keys: riderKeys(fresh.id) });
        const profile = await store.ensureKeys(store.save(store.load()));
        if (generation === app.riderGeneration) app.profile = profile;
      }
      return ok;
    },
  });
}

/**
 * A locked active rider opens only with their PIN: at startup, and after a delete lands on one.
 * The card covers the page meanwhile. Backing out opens another rider that has no PIN; with
 * none, the card asks again.
 */
async function gateActiveRider() {
  if (canOpen(riders, riders.active, unlockedRider)) return;
  coverPage(true);
  try {
    while (!canOpen(riders, riders.active, unlockedRider)) {
      const id = riders.active;
      const answer = await askForPin(id);
      if (answer === PIN_FORGOTTEN) {
        await forgetRider(id);
      } else if (typeof answer === "string") {
        unlockedRider = id;
      } else {
        const open = riders.ids.find((other) => canOpen(riders, other, unlockedRider));
        if (open) await requestSwitch(open);
      }
    }
  } finally {
    coverPage(false);
  }
}

/** Hides and disables the start menu, so a locked rider's data is never in view or usable meanwhile. */
function coverPage(on) {
  if (on) app.workoutBuilder?.close();
  $("setup").inert = on;
  document.body.classList.toggle("pin-gate", on);
}

const pinDeps = () => ({ subtle: globalThis.crypto?.subtle });

const pinTexts = () => ({
  newTitle: t("pin.new.title"),
  newHint: t("pin.new.hint"),
  next: t("pin.new.next"),
  confirmTitle: t("pin.confirm.title"),
  confirmHint: t("pin.confirm.hint"),
  save: t("pin.confirm.save"),
  invalid: t("pin.error.invalid"),
  mismatch: t("pin.error.mismatch"),
  currentTitle: t("pin.current.title"),
  wrong: t("pin.error.wrong"),
  failed: t("pin.error.failed"),
  removeTitle: t("pin.remove.title"),
  remove: t("pin.remove.action"),
});

/** The PIN controls on the "Your data" page: set when the rider has none, change and remove when it has. */
function renderPinSettings() {
  const locked = isLocked(riders, riders.active);
  $("pin-status").textContent = t(locked ? "pin.settings.on" : "pin.settings.off");
  $("pin-set").hidden = locked;
  $("pin-change").hidden = !locked;
  $("pin-remove").hidden = !locked;
}

/** Runs one of the PIN flows for the active rider and keeps the result. */
async function changeRiderPin(flow) {
  const id = riders.active;
  const next = await flow({ roster: riders, id, ask: (options) => app.pinDialog.ask(options), deps: pinDeps(), texts: pinTexts() });
  if (!next || id !== riders.active) return;
  riders = next;
  saveRiders(rawStorage, riders);
  // The rider just set or proved their PIN, so this rider stays open for the session.
  unlockedRider = id;
  renderPinSettings();
}

/** Adds a rider with the current language and defaults, switches to them and asks for their name. */
async function addNewRider() {
  if (!canSwitchRider()) return;
  const locale = getLocale();
  const { roster, id } = addRider(riders);
  riders = roster;
  saveLocale(locale, browserStorage());
  applyRoster(roster);
  // Like a fresh install: stored defaults and a key pair, written for this rider even if the rider switches meanwhile.
  const own = new ProfileStore({ storage: riderStorage(rawStorage, () => id), keys: riderKeys(id) });
  const generation = app.riderGeneration;
  const profile = await own.ensureKeys(own.save(own.load()));
  if (generation !== app.riderGeneration) return;
  app.profile = profile;
  $("name").focus();
  $("name").select();
}

/** A deleted rider's Strava login goes too. Offline it runs out by itself: nobody gets this rider id again. */
function leaveStrava(id) {
  if (app.info?.strava?.enabled) new StravaClient({ rider: id }).logout().catch(() => {});
}

function renderAccount() {
  const strava = app.info?.strava;
  if (strava?.enabled && app.stravaAccount === undefined) {
    app.stravaAccount = null;
    loadStravaAccount();
  }
  const line = stravaLine(app.info, app.stravaAccount);
  $("account").hidden = !line.shown;
  if (!line.shown) return;
  $("account").classList.toggle("required", line.required);
  $("strava-connected").hidden = !line.connected;
  $("strava-logout").hidden = !line.connected;
  $("strava-disconnected").hidden = line.connected;
  // Where Strava is required, the Ride button is the way to connect: no second button.
  $("strava-connect").hidden = line.connected || line.required;
  $("strava-connect").href = app.strava.loginUrl;
  if (line.connected) $("strava-name").textContent = line.text;
  else $("strava-disconnected").textContent = line.required ? t("strava.accountNeeded") : line.text;
  $("strava-hint").hidden = !line.required;
  $("strava-hint").textContent = line.required ? line.text : "";
}

function renderStartMenu() {
  renderAccount();
  initAccount();
  // Until the first answer: connecting, not "unreachable".
  const status = app.infoLoaded ? serverStatus(app.info) : { text: t("menu.server.connecting"), full: false, phoneFull: false, online: false };
  $("server-label").textContent = serverName(app.info);
  $("server-players").textContent = status.text;
  const build = buildLabel(app.info, BUILD);
  renderExternalLink($("privacy-link"), app.info?.privacy_url);
  renderExternalLink($("discord-link"), app.info?.discord_url);
  renderAndroidAppLink($("android-app-link"), { native: Boolean(nativeApp) });
  renderAndroidAppLink($("android-app-help"), { native: Boolean(nativeApp) });
  $("build-label").textContent = build.text;
  $("build-label").title = t("menu.build.tapToCopy", { details: build.details });
  $("update-banner").hidden = !build.stale || app.updateDismissed;
  $("server-dot").className = `status-dot${status.online ? (status.full ? " full" : " online") : ""}`;


  const routes = rideChoices();
  const selected = pickRoute(routes, app.routeId);
  // Placeholders until the server first answers (or doesn't), so nothing jumps in.
  $("setup").classList.toggle("loading", !app.infoLoaded);
  $("routes-empty").hidden = routes.length > 0 || !app.infoLoaded;
  const community = communityDistance(app.info);
  $("community-distance").hidden = !community;
  $("community-distance").textContent = community ?? "";
  // Tabs split the cards by what you do there; the last route ridden is kept for the Ride tab.
  if (activityOf(selected) === "ride" && selected) app.rideRouteId = selected.id;
  const world = worldOf(selected);
  if (world) app.worldRoutes[world] = selected.id;
  const events = menuEventRows();
  const tabs = activityTabs(routes, events);
  const activity = shownActivity(tabs, app.activity, selected);
  $("setup").dataset.activity = activity;
  const riding = activity === "ride";
  const go = riding ? goOf({ picked: selected, routes, saved: app.go, bluetooth: isBluetoothAvailable() }) : null;
  const exploring = go === "free";
  $("setup").classList.toggle("exploring", exploring);
  $("gpx-picker").hidden = !riding || world === "bay";
  gpxPicker.show(selected);
  $("buddy-field").hidden = activity !== "ride" || !selected || selected.shared === true || selected.crossing === true;
  $("activity-tabs").hidden = tabs.length < 2;
  renderActivityTabs($("activity-tabs"), tabs, activity, (id) => {
    app.activity = id;
    // Events are ridden on routes: that tab goes back to the last route, like the Ride tab.
    const card = pickForActivity(routes, id === "events" ? "ride" : id, id === "ride" || id === "events" ? app.rideRouteId : app.routeId);
    if (card) {
      app.routeId = card.id;
      writeSetting(ROUTE_KEY, card.id);
    }
    renderStartMenu();
  });
  $("stage-stats").textContent = activity === "events" ? "" : exploring ? exploringNow(routes) : stageStats(selected);
  renderSharing(selected);
  const cards = rideCards(riding && world ? inWorld(world, routes) : routesFor(activity, routes));
  $("route-list").hidden = !showsCards(activity, cards);
  const pick = (id) => {
    app.routeId = id;
    writeSetting(ROUTE_KEY, id);
    renderStartMenu();
  };
  renderPictureCards($("world-cards"), worldCards(riding ? worldsOf(routes) : []), world, (id) => pick(pickForWorld(routes, id, app.worldRoutes[id]).id));
  showWorldNote();
  renderPictureCards($("go-cards"), go ? goCards() : [], go, (id) => {
    app.go = id;
    writeSetting(GO_KEY, id);
    renderStartMenu();
  });
  renderPictureCards($("walk-start-cards"), exploring ? startCards() : [], app.walkStart, (id) => {
    app.walkStart = id;
    writeSetting(WALK_START_KEY, id);
    renderStartMenu();
  });
  renderRoutes($("route-list"), cards, cardIdOf(selected, routes), (id) => pick(cardPick(id, selected, routes)));
  // A track ridden both ways round: which way, under its name.
  const directions = activity === "events" ? [] : directionsOf(selected, routes);
  $("route-directions").hidden = directions.length === 0;
  renderDirections($("route-directions"), directions, pick);
  // A wheel picks its loop, so only one in this world is offered.
  const pacers = pacerChoices(world ? inWorld(world, routes) : routes, activity, selected, app.pacerWkg);
  app.pacerWkg = pacers.find((choice) => choice.picked)?.pace ?? null;
  $("pace-partners").hidden = pacers.length === 0;
  renderPacers($("pacer-options"), pacers, ({ pace, routeId }) => {
    app.pacerWkg = pace;
    pick(routeId);
  });
  app.menu?.select(routes, selected?.id ?? null);
  renderEvents(events);
  renderUnfinished();
  renderAdventMenu(routes);
  // The workout needs no trainer: its preset picker replaces the devices, bar the heart-rate row.
  const workout = selected?.kind === "workout";
  $("profile-form").classList.toggle("workout", workout);
  $("workout-setup").hidden = !workout;
  $("routes-title").textContent = exploring ? t("walk.start") : stageHeadline(selected, activity);
  $("routes-lede").textContent = exploring ? t("explore.lede") : stageLede(selected, activity);
  $("devices").hidden = !devicesVisible(selected, isBluetoothAvailable());
  renderRideModes();
  // Vehicles are on the roads: no boarding from the workout card.
  const bay = isBayRoute(selected?.id);
  $("board-start").hidden = workout || bay || Boolean(selected?.local);
  $("invite-start").hidden = !selected || app.invite?.routeId !== selected.id;
  $("walk-bay").hidden = !exploring;
  $("join").hidden = exploring;
  $("setup").classList.toggle("bay-stage", bay);
  $("loading").classList.toggle("bay-stage", bay);
  showStartViewFields();
  // A picture of the bay behind the menu: the drone flies over the island only.
  if (app.menu) app.menu.set3d(app.menuUses3d && !bay);
  const join = $("join");
  const needsStrava = Boolean(app.info?.strava?.required) && !app.stravaAccount;
  if (!join.dataset.busy) {
    // A rider on a phone takes a phone seat, so the trainer seats being gone doesn't stop them.
    const full = deviceKind(app.trainer) === "paddle" ? status.phoneFull : status.full;
    const action = joinAction({ selected, full, needsStrava, boardCode: app.boardCode });
    join.disabled = action.disabled;
    join.textContent = action.label;
    join.dataset.action = action.kind;
  }
  renderSuggestion();
}

let showSuggestion;
function renderSuggestion() {
  const join = $("join");
  const card = $("training-suggestion");
  card.hidden = !app.menuRecords || $("setup").dataset.activity !== "ride" || !canOpen(riders, riders.active, unlockedRider);
  const canStart = !join.disabled && join.dataset.action === "ride" && Boolean(app.info);
  showSuggestion(card.hidden ? null : suggestWorkout(app.menuRecords, app.profile.ftp, app.goals, Date.now()), canStart);
}

function renderSharing(route = pickRoute(routesOf(app.info), app.routeId)) {
  const shareEffort = app.profile.shareEffort !== false;
  const note = sharedNote(route, shareEffort);
  $("shared-options").hidden = !note;
  $("share-effort").checked = shareEffort;
  $("shared-note").textContent = note;
}

/** The doors, worked out again only when the rides or the day changed (the menu redraws every few seconds). */
let adventCache = { records: null, today: -1, doors: [] };
function adventDoorsNow(records, nowMs) {
  const today = adventToday(nowMs);
  if (adventCache.records !== records || adventCache.today !== today) adventCache = { records, today, doors: adventDoors(records, nowMs) };
  return adventCache.doors;
}

/** The advent calendar over the route stage in December, once the active rider's rides are known. */
function renderAdventMenu(routes = routesOf(app.info)) {
  const nowMs = Date.now();
  const section = $("advent");
  section.hidden = !adventOpen(nowMs) || !app.menuRecords;
  if (section.hidden) return;
  const rideRoutes = routes.filter((route) => activityOf(route) === "ride");
  const strip = adventStrip({
    doors: adventDoorsNow(app.menuRecords, nowMs),
    nowMs,
    offered: new Set(rideRoutes.map((route) => route.id)),
    names: new Map(rideRoutes.map((route) => [route.id, route.name])),
    earned: app.adventEarned,
  });
  renderAdvent(section, strip, (routeId) => {
    app.activity = "ride";
    app.routeId = routeId;
    writeSetting(ROUTE_KEY, routeId);
    renderStartMenu();
  });
}

/** The scheduled events from the last /api/info, with the server's clock carried forward. */
function menuEventRows() {
  const info = app.info;
  return info?.events?.length && Number.isFinite(info.now_s) ? eventRows({ ...info, now_s: info.now_s + (Date.now() - app.infoAt) / 1000 }, Date.now(), { canRace: !(app.trainer instanceof HeartRateTrainer), reminded: (event) => eventReminders().has(event), category: categoryOf(levelOf(app.profile), app.profile.weightKg), live: app.ride ? app.state?.event : null }, enteredEventId()) : [];
}

/** The scheduled events in the start menu's Events tab and the ride menu. */
function renderEvents(rows = menuEventRows()) {
  const riding = Boolean(app.ride) && !$("ride").hidden;
  $("events").hidden = rows.length === 0 || riding || $("setup").dataset.activity !== "events";
  if (!$("events").hidden) renderEventList($("event-list"), rows, { onJoin: joinEventFromMenu, onRemind: toggleReminder });
  $("events-panel").hidden = rows.length === 0 || !riding;
  // Each second while riding: rebuilt only while the menu that shows it is open (opening it renders it).
  if (!$("events-panel").hidden && app.menuDialog?.isOpen) renderEventList($("ride-event-list"), rows, { onJoin: joinEventFromRide, onLeave: leaveEventFromRide, onRemind: toggleReminder });
  app.menuDialog?.refreshPages(menuPages(rows));
}

/** The active rider's marks; read again after a switch of riders. */
function eventReminders() {
  if (app.eventReminders?.rider !== riders.active) app.eventReminders = { rider: riders.active, marks: new EventReminders({ storage: browserStorage() }) };
  return app.eventReminders.marks;
}

/** "Remind me": marks the event and hands out its calendar file, or takes the mark back. */
function toggleReminder(row) {
  const marks = eventReminders();
  if (row.reminded) marks.remove(row);
  else {
    marks.add(row);
    // The page the rider uses the app at; in the apps that is the server, not the bundled page.
    const url = new URL("/", defaultServerUrl().replace(/^ws/, "http")).href;
    const text = eventCalendar(row, { url, description: row.routeName, nowMs: Date.now() });
    saveFiles([{ blob: new Blob([text], { type: "text/calendar" }), name: `openradlr-${row.id}.ics` }]);
  }
  const hint = row.reminded ? t("events.remind.removed") : t("events.remind.added", { name: row.name });
  for (const id of ["event-hint", "ride-event-hint"]) $(id).textContent = hint;
  const list = document.activeElement?.closest?.(".event-list");
  const index = [...(list?.children ?? [])].findIndex((item) => item.contains(document.activeElement));
  renderEvents();
  list?.children[index]?.querySelector(".event-remind")?.focus();
}

/** True while a scheduled event holds my route (lobby or running). */
const eventBlocksRace = (event) => Boolean(event && (event.phase === "lobby" || event.phase === "running"));

/** The scheduled event I'm entered in, or null. */
const enteredEventId = () => (app.state?.event?.entered ? app.state.event.id : null);

function leaveEventFromRide() {
  app.connection?.leaveEvent();
}

/** Start menu: ride the event's route, then enter the event once connected. */
function joinEventFromMenu(row) {
  if ($("join").dataset.busy) return;
  app.routeId = row.routeId;
  writeSetting(ROUTE_KEY, row.routeId);
  app.pendingEvent = row;
  renderStartMenu();
  joinRide().catch(joinFailed);
}

/** Ride menu: on my route just enter; on another one, restart there. */
function joinEventFromRide(row) {
  if (!app.connection) return;
  if (row.routeId === app.route?.id) {
    app.connection.joinEvent(row.id, row.teamCode, row.raceUp);
    if (row.teamCode) closeMenu();
    return;
  }
  if (leaveRide()) joinEventFromMenu(row);
}

/**
 * Connects a device of `kind`, its line saying so meanwhile. A cancelled
 * picker leaves the line as it was; a failure says what to try. Of two
 * attempts at once (a remembered device found while the rider picks), each
 * only clears its own.
 * @returns {Promise<boolean>} true once connected
 */
async function connectDevice(connect, onConnected, kind, { pending = t("devices.connecting"), deviceName = null } = {}) {
  const attempt = { state: "pending", text: pending };
  const settle = (next) => {
    if (app.deviceAttempts[kind] === attempt) app.deviceAttempts[kind] = next;
    renderDeviceLines();
  };
  app.deviceAttempts[kind] = attempt;
  renderDeviceLines();
  try {
    const device = await connect();
    settle(null);
    onConnected(device);
    return true;
  } catch (error) {
    // Given up quietly (another device was connected meanwhile) or the picker was closed: nothing to say.
    const cancelled = error.name === "AbortError" || /cancel/i.test(error.message ?? "");
    settle(cancelled ? null : { state: "error", ...connectionHelp(error, { native: Boolean(nativeRide), deviceName }) });
    if (!cancelled && error.name !== "NotFoundError") deviceLog.error(`Connecting failed: ${error.message}`);
    return false;
  }
}

// -------------------------------------------------------- known devices ---

const knownDevices = new KnownDevices();
const hasController = (id) => app.controllers.some((c) => c.id === id);

/** Each kind of device: through the chooser (`names`: only these) or, already granted, without it. */
const DEVICES = {
  trainer: {
    connect: (names) => SmartTrainer.connect(undefined, { log: deviceLog, names, isTaken: (device) => device.id === app.powerMeter?.id }),
    open: (device) => SmartTrainer.open(device, { log: deviceLog }),
    use: (trainer) => useTrainer(trainer),
    has: () => Boolean(app.trainer),
  },
  hr: {
    connect: (names) => HeartRateMonitor.connect(undefined, { log: deviceLog, names }),
    open: (device) => HeartRateMonitor.open(device, { log: deviceLog }),
    use: (monitor) => useHeartRateMonitor(monitor),
    has: () => Boolean(app.heartRateMonitor),
  },
  meter: {
    connect: (names) => PowerMeter.connect(undefined, { log: deviceLog, names, isTaken: (device) => device.id === app.trainer?.id }),
    open: (device) => PowerMeter.open(device, { log: deviceLog }),
    use: (meter) => usePowerMeter(meter),
    has: () => Boolean(app.powerMeter),
  },
  controller: {
    connect: (names) => connectController(undefined, { log: deviceLog, names, isConnected: (device) => hasController(device.id) }),
    open: (device) => openController(device, { log: deviceLog }),
    use: (controller) => useController(controller),
    // Any trainer or strap will do; controllers count one by one (a Play is two).
    has: (id) => hasController(id),
  },
};

/** Remembered devices of `kind` that aren't connected now. */
function missingDevices(kind) {
  const entries = knownDevices.of(kind);
  return kind === "controller" ? entries.filter((entry) => !hasController(entry.id)) : DEVICES[kind].has() ? [] : entries;
}

/** A device was picked or found again: remember it for the next start. */
function connected(kind, device) {
  knownDevices.remember(kind, device);
  DEVICES[kind].use(device);
  renderDeviceLines();
}

/** What the browser's device window should list, for the line's hint while it is open. */
const CHOOSER_NAMES = () => ({ trainer: t("setup.chooser.trainer"), hr: t("setup.chooser.hr"), meter: t("setup.chooser.meter"), controller: t("setup.chooser.controller") });

/** The real trainer on the line (paddles and the simulator aren't Bluetooth devices). */
const lineTrainer = () => (app.trainer && deviceKind(app.trainer) === "trainer" ? app.trainer : null);

/** The power meter counts next to a real trainer only. */
const ridingMeter = () => (lineTrainer() ? app.powerMeter : null);

/** Remembered devices of `kind` that aren't connected, by name. */
const rememberedNames = (kind) => (isBluetoothAvailable() ? [...new Set(missingDevices(kind).map((entry) => entry.name))] : []);

/** Everything a device line is worked out from (deviceLine() in view/deviceSetup.js). */
function deviceLineInput(kind) {
  const base = { kind, remembered: rememberedNames(kind), attempt: app.deviceAttempts[kind] };
  const since = (at) => (at === null ? null : (now() - at) * 1000);
  if (kind === "trainer") {
    const trainer = lineTrainer();
    if (!trainer) return base;
    const live = liveCheck({ sinceDataMs: since(app.lastTrainerDataAt), power: app.lastReading?.power, cadence: app.lastReading?.cadence });
    return { ...base, device: { label: trainerLabel(trainer), connected: trainer.connected !== false }, live };
  }
  if (kind === "hr") {
    const monitor = app.heartRateMonitor;
    if (!monitor) return base;
    return { ...base, device: { label: monitor.label, connected: monitor.connected !== false }, live: heartRateCheck({ sinceDataMs: since(app.lastHeartRateAt), heartRate: app.lastHeartRate }) };
  }
  if (kind === "meter") {
    const meter = app.powerMeter;
    if (!meter) return base;
    const live = meterCheck({ sinceDataMs: since(app.lastMeterDataAt), power: app.lastMeterReading?.power, cadence: app.lastMeterReading?.cadence });
    return { ...base, device: { label: meter.label, connected: meter.connected !== false }, live };
  }
  const controllers = app.controllers;
  if (!controllers.length) return base;
  // + and − confirmed one by one, or which Click half is missing.
  const missing = lonelyHalfHint();
  const seen = new Set(controllers.flatMap((c) => [...c.seen]));
  const live = { state: missing ? "silent" : seen.size ? "live" : "idle", text: missing ?? controllerCheck({ seen, last: app.lastControllerPress ?? null }) };
  return { ...base, device: { label: controllerLine(controllers), connected: controllers.every((c) => c.connected) }, live };
}

/** One device line: its dot, name and what it's doing, from deviceLine() alone. */
function renderDeviceLine(kind) {
  const line = deviceLine(deviceLineInput(kind));
  if (kind === "hr" && line.state === "idle" && app.trainer instanceof HeartRateTrainer && $("workout-setup").hidden) line.detail = t("hrPower.missing");
  const row = $(kind === "trainer" ? "line-trainer" : `addon-${kind}`);
  if (row.dataset.state !== line.state) row.dataset.state = line.state;
  const title = $(`${kind}-title`);
  if (title.textContent !== line.title) {
    title.textContent = line.title;
    title.title = line.title;
  }
  const detail = $(`${kind}-status`);
  if (detail.textContent !== line.detail) {
    detail.textContent = line.detail;
    // The whole sentence where a narrow screen cuts it short.
    detail.title = line.detail;
  }
}

/** Every device line with its actions: Reconnect a known device (the chooser then reads "Other"), else connect, change or add. */
function renderDeviceLines() {
  const help = Object.values(app.deviceAttempts).find((attempt) => attempt?.settings);
  const settings = $("bluetooth-settings");
  settings.hidden = !nativeRide || !help;
  if (help) {
    settings.textContent = t(help.settings === "bluetooth" ? "setup.bluetoothSettings" : "setup.appPermissions");
    settings.onclick = () => nativeRide.openSettings(help.settings).catch(() => notify(t("setup.settingsUnavailable"), "error"));
  }

  const connectedNow = { trainer: Boolean(lineTrainer()), hr: Boolean(app.heartRateMonitor), meter: Boolean(app.powerMeter), controller: app.controllers.length > 0 };
  for (const kind of Object.keys(DEVICES)) {
    renderDeviceLine(kind);
    const names = rememberedNames(kind);
    const reconnect = $(`reconnect-${kind}`);
    const actions = deviceActions({ kind, connected: connectedNow[kind], remembered: names.length > 0, otherHalf: kind === "controller" && expectsOtherHalf(app.controllers) });
    reconnect.hidden = !actions.reconnect;
    reconnect.textContent = t("devices.reconnectShort");
    reconnect.title = t("devices.reconnect", { names: names.join(" + ") });
    const connect = $(`connect-${kind}`);
    connect.textContent = actions.other;
    // The trainer's first connect is the card's main action; so is the missing half of a Click.
    const main = (kind === "trainer" && actions.other === t("setup.action.connect")) || (kind === "controller" && lonelyHalfHint() !== null);
    connect.className = main ? "primary-small" : "secondary small";
    // Both halves of a pair are in: nothing more to add.
    connect.hidden = kind === "controller" && app.controllers.length >= 2;
  }
}

/** The rider picked how they ride: a card on the start menu, or in the welcome guide. */
function chooseMode(mode) {
  app.rideMode = mode;
  writeSetting(RIDE_MODE_KEY, mode);
  renderRideModes();
  renderEvents();
}

/** The welcome on a first visit (#258); the settings show it again. It fills in the start menu's own fields. */
function initWelcome() {
  const root = $("welcome");
  const modes = () => rideModes({ info: app.info, picked: pickRoute(rideChoices(), app.routeId), bluetooth: isBluetoothAvailable() });
  const icon = (id) => {
    const svg = document.querySelector(`.mode-card[data-mode="${id}"] svg`).cloneNode(true);
    for (const [name, value] of Object.entries({ fill: "none", stroke: "currentColor", "stroke-width": "1.5", "stroke-linecap": "round", "stroke-linejoin": "round" })) svg.setAttribute(name, value);
    return svg;
  };
  const noTrainer = () => (isBluetoothAvailable() ? "" : `${t("start.thisBrowserCanT")} ${t("start.useChrome")}`);
  app.welcome = createWelcomeGuide({
    els: {
      root, step: $("welcome-step"), close: $("welcome-close"), skip: $("welcome-skip"), next: $("welcome-next"), pages: [...root.querySelectorAll("[data-welcome-page]")],
      name: $("welcome-name"), weight: $("welcome-weight"), error: $("welcome-error"), modes: $("welcome-modes"), modeHint: $("welcome-mode-hint"),
    },
    stack: panels,
    rider: {
      read: () => ({ name: $("name").value, weight: $("weight").value }),
      save: ({ name, weight }) => {
        const errors = validateProfile({ ...app.profile, name, weightKg: displayToKg(weight) });
        if (errors.length) return errors;
        $("name").value = name;
        $("weight").value = weight;
        keepFormEdits();
        return [];
      },
    },
    modes: {
      list: () => modes().filter((mode) => mode.available).map((mode) => ({ ...mode, icon: icon(mode.id), note: mode.id === "trainer" ? noTrainer() : "" })),
      chosen: () => chooseRideMode(app.rideMode, modes(), isBluetoothAvailable()),
      choose: chooseMode,
    },
    onOpen: () => {
      guide.welcomed();
      $("setup").inert = true;
    },
    onClose: () => {
      $("setup").inert = false;
      $("join").focus({ preventScroll: true });
    },
  });
  $("guide-again").addEventListener("click", () => {
    app.settingsDialog.close();
    app.welcome.open();
  });
  // A page opened for a picture (`?shot`, `?at`) shows the menu or the road.
  const params = new URLSearchParams(location.search);
  if (guide.welcomeDue && !params.has("shot") && !params.has("at")) app.welcome.open();
}

/** The first ride's tips on the HUD; doing what a tip says ticks it off. */
function startRideTips() {
  if (!guide.takeRideTips()) return;
  const steer = { text: t(touchScreen() ? "guide.tipSteerTouch" : "guide.tipSteer"), actions: ["laneLeft", "laneRight"] };
  const tips = createRideTips({
    els: { root: $("ride-tip"), count: $("ride-tip-count"), text: $("ride-tip-text"), next: $("ride-tip-next"), close: $("ride-tip-close") },
    tips: [
      // The paddles say how to steer themselves.
      ...(app.trainer instanceof PaddleTrainer ? [] : [steer]),
      { text: t("guide.tipView"), actions: ["toggleView", "cycleCamera"] },
      { text: t("guide.tipMenu"), actions: ["toggleMenu"] },
    ],
  });
  for (const name of ["laneLeft", "laneRight", "toggleView", "cycleCamera", "toggleMenu"]) {
    const action = app.actions[name];
    app.actions[name] = () => {
      tips.did(name);
      return action();
    };
  }
  $("hud-view").addEventListener("click", () => tips.did("toggleView"));
  $("open-menu").addEventListener("click", () => tips.did("toggleMenu"));
  tips.start();
}

/** The ride-mode cards and the panel of the chosen one; outside a ride the trainer follows the choice. */
function renderRideModes() {
  const picked = pickRoute(rideChoices(), app.routeId);
  const bluetooth = isBluetoothAvailable();
  const modes = rideModes({ info: app.info, picked, bluetooth });
  const mode = chooseRideMode(app.rideMode, modes, bluetooth);
  for (const card of document.querySelectorAll(".mode-card")) {
    const entry = modes.find((m) => m.id === card.dataset.mode);
    card.hidden = !entry;
    card.setAttribute("aria-checked", String(card.dataset.mode === mode));
    card.setAttribute("aria-disabled", String(!entry?.available));
    card.title = entry?.reason ?? "";
  }
  const reason = modes.find((m) => m.id === app.rideMode && !m.available)?.reason ?? "";
  $("bluetooth-help").textContent = t(worldOf(picked) === "bay" ? "start.useChromeBay" : "start.useChrome");
  $("ride-mode-reason").hidden = !reason;
  $("ride-mode-reason").textContent = reason;
  for (const panel of document.querySelectorAll(".mode-panel")) panel.hidden = panel.dataset.for !== mode;
  const addons = addonsShown(mode, bluetooth, picked);
  $("addon-hr").hidden = !addons.hr;
  $("addon-meter").hidden = !addons.meter;
  $("addon-controller").hidden = !addons.controller;
  if (!app.ride && picked?.kind !== "workout") applyRideMode(mode);
  if (app.trainer instanceof HeartRateTrainer) renderHeartPower(app.trainer);
}

function renderHeartPower(trainer) {
  $("hr-rest").textContent = t("hrPower.rest", { bpm: formatNumber(trainer.anchors.rest) });
  $("hr-threshold").textContent = t("hrPower.threshold", { bpm: formatNumber(trainer.anchors.threshold) });
}

/** Connects what the chosen mode rides with; switching back to the trainer looks for the known one. */
function applyRideMode(mode) {
  const kind = app.trainer ? deviceKind(app.trainer) : null;
  if (mode === "paddles" && kind !== "paddle") useTrainer(new PaddleTrainer({ ftp: Number($("ftp").value) }));
  else if (mode === "sim" && kind !== "sim") useTrainer(new SimulatedTrainer());
  else if (mode === "hr" && kind !== "hr") {
    const trainer = new HeartRateTrainer({ ...savedAnchors(readSetting(HEART_POWER_KEY)), ftp: Number($("ftp").value) });
    trainer.pair(app.heartRateMonitor);
    useTrainer(trainer);
  } else if (mode === "trainer" && kind && kind !== "trainer") {
    dropTrainer();
    initKnownDevices(["trainer"]);
  } else return;
  renderDeviceLines();
}

/** No trainer: the smart trainer card waits for one. */
function dropTrainer() {
  app.trainer?.disconnect();
  app.trainer = null;
  renderDeviceLines();
  $("power-only-note").hidden = true;
  $("virtual-shifting-row").hidden = true;
  showShiftingSettings();
}

/** Gear settings show while virtual shifting is offered and on; Climb feel then hides (#22). */
function showShiftingSettings() {
  const offered = !$("virtual-shifting-row").hidden && !$("virtual-shifting").disabled;
  const checked = $("virtual-shifting").checked;
  $("gear-settings").hidden = !offered || !checked;
  $("difficulty-row").hidden = !climbFeelVisible({ shiftingOffered: offered, shiftingChecked: checked });
}

/**
 * On start: remembered devices that this site may use without the chooser
 * connect on their own, once they are switched on (#43). Browsers without
 * `getDevices()` get the Reconnect buttons only.
 */
async function initKnownDevices(kinds = Object.keys(DEVICES)) {
  renderDeviceLines();
  const known = knownDevices.list().filter((entry) => kinds.includes(entry.kind));
  if (!isBluetoothAvailable() || !known.length) return;
  const found = await grantedDevices(known);
  const support = typeof navigator.bluetooth.getDevices === "function" ? `getDevices() found ${found.length}` : "no getDevices() in this browser"; // i18n-ok (log)
  deviceLog.info(`Remembered devices: ${known.map((e) => e.name).join(", ")} (${support})`);
  for (const { entry, device } of found) autoConnect(entry, device);
}

async function autoConnect(entry, device) {
  const spec = DEVICES[entry.kind];
  const taken = () => (entry.kind === "controller" ? spec.has(entry.id) : spec.has());
  if (taken()) return;
  await connectDevice(
    () => openInRange(device, { open: spec.open, taken }),
    (opened) => connected(entry.kind, opened),
    entry.kind,
    { deviceName: entry.name, pending: entry.kind === "controller" ? t("devices.pressButtonOn", { name: entry.name }) : t("devices.looking", { name: entry.name }) },
  );
}

function trainerLabel(trainer) {
  if (trainer.controlBlocked) return t("devices.resistanceBlockedLabel", { label: trainer.label });
  return canControl(trainer) ? trainer.label : t("devices.powerOnlyLabel", { label: trainer.label });
}


/** What the trainer lets us do: label, the note, virtual shifting. Again whenever control changes. */
function showTrainerControl(trainer) {
  const controllable = canControl(trainer);
  const paddles = trainer instanceof PaddleTrainer;
  const blocked = Boolean(trainer.controlBlocked);
  // Virtual shifting stays on offer while blocked: it works as soon as the trainer is free.
  const could = couldControlResistance(trainer);
  renderDeviceLine("trainer");
  $("power-only-note").hidden = controllable || paddles;
  $("power-only-note").textContent = blocked ? t("devices.blockedNote") : t("devices.powerOnlyNoteLong");
  // Power-only trainers: no ERG, no virtual shifting. A blocked one keeps the rider's choice for when it's free.
  $("virtual-shifting").disabled = !could;
  $("virtual-shifting-row").hidden = !could;
  if (!could) $("virtual-shifting").checked = false;
  showShiftingSettings();
  // In a ride, the HUD says it too.
  $("power-only").hidden = controllable || paddles;
  $("power-only").textContent = blocked ? t("hud.resistanceBlocked") : t("hud.powerOnly");
}

function useTrainer(trainer) {
  app.trainer?.disconnect();
  app.trainer = trainer;
  app.lastTrainerDataAt = null;
  showTrainerControl(trainer);
  trainer.on("control", () => showTrainerControl(trainer));

  // Live check on the setup screen: the rider sees right away whether data arrives.
  app.lastReading = null;
  renderDeviceLines();
  trainer.on("data", (reading) => {
    app.lastTrainerDataAt = now();
    app.lastReading = reading;
    if (!app.ride) renderDeviceLine("trainer");
  });
  trainer.on("disconnected", () => {
    renderDeviceLine("trainer");
    notify(t("devices.trainerDisconnected", { label: trainer.label }), "error");
  });
  trainer.on("reconnected", () => {
    showTrainerControl(trainer);
    notify(t("devices.isBack", { label: trainer.label }));
  });
}

function useHeartRateMonitor(monitor) {
  app.heartRateMonitor?.disconnect();
  app.heartRateMonitor = monitor;
  if (app.trainer instanceof HeartRateTrainer) app.trainer.pair(monitor);
  // The beats on the line: the rider sees the strap works before riding.
  app.lastHeartRateAt = null;
  app.lastHeartRate = null;
  monitor.on("data", ({ heartRate }) => {
    if (app.heartRateMonitor !== monitor || !Number.isFinite(heartRate)) return;
    app.lastHeartRateAt = now();
    app.lastHeartRate = heartRate;
    if (!app.ride) renderDeviceLine("hr");
  });
  monitor.on("disconnected", () => {
    renderDeviceLine("hr");
    notify(t("devices.trainerDisconnected", { label: monitor.label }), "error");
  });
  monitor.on("reconnected", () => {
    renderDeviceLine("hr");
    notify(t("devices.isBack", { label: monitor.label }));
  });
  renderDeviceLines();
}

function usePowerMeter(meter) {
  app.powerMeter?.disconnect();
  app.powerMeter = meter;
  app.lastMeterDataAt = null;
  app.lastMeterReading = null;
  meter.on("data", (reading) => {
    if (app.powerMeter !== meter) return;
    app.lastMeterDataAt = now();
    app.lastMeterReading = reading;
    if (!app.ride) renderDeviceLine("meter");
  });
  // In a ride the session tells whose power counts (onPowerSource).
  meter.on("disconnected", () => renderDeviceLine("meter"));
  meter.on("reconnected", () => renderDeviceLine("meter"));
  renderDeviceLines();
}

function useController(controller) {
  // Every button it ever sent: tells a Click half's side (+ or −) and confirms it works.
  controller.seen = new Set();
  controller.connectedAt = now();
  app.controllers.push(controller);
  // A half that relays says so (battery, status) within a second; one that stays quiet sends only its own side.
  setTimeout(renderDeviceLines, 3000);
  // All controllers feed one stream: a Click's two halves may both report a press (one relays the other).
  // In ERG a combined OpenBikeControl press changes the target instead of shifting (shift() ignores it there).
  app.controllerInput ??= new MergedControllers(new ControllerInput({ erg: () => Boolean(app.training?.holdsPower || app.studio?.erg) }));
  controller.on("buttons", (pressed) => {
    if (pressed.length) {
      const known = controller.seen.size;
      // An OpenBikeControl press may stand for several buttons: each counts as seen.
      const each = pressed.flatMap(alternatives);
      for (const button of each) controller.seen.add(button);
      app.lastControllerPress = { label: controller.label, buttons: each };
      // The first shift tells the half's side: the line names it.
      if (controller.seen.size !== known) renderDeviceLines();
      else renderDeviceLine("controller");
    }
    const found = navigationRoot();
    const screen = !found ? null : found.id === "setup" || found.id === "finish" ? found.id : "drawer";
    const root = controllerNavigates({ screen, openedByController: app.drawerByController }) ? found : null;
    // Riding without an unlocked left Click half (locked, rebooting or not connected): B shifts down.
    const buttons = remapForDown(pressed, root === null && needsDownButton(app.controllers));
    const actions = app.controllerInput.update(controller.id, buttons, root !== null);
    // The whole chain in the device report: what the press did, and where (menu or ride).
    if (actions.length) deviceLog.info(`${controller.label} → ${actions.join(", ")} (${root ? `navigating ${root.id}` : "riding"})`);
    for (const action of actions) runAction(action);
  });
  controller.on("battery", () => renderDeviceLine("controller"));
  controller.on("locked", (locked) => {
    renderDeviceLine("controller");
    // Once per ride: why − moved to B, and that the half comes back by itself.
    if (locked && app.ride && !app.ride.clickLockNoted) {
      app.ride.clickLockNoted = true;
      notify(t("devices.clickLocked", { label: controller.label }));
    }
  });
  controller.on("disconnected", () => {
    app.controllerInput.forget(controller.id);
    renderDeviceLine("controller");
    notify(t("devices.controllerDisconnected", { label: controller.label }), "error");
  });
  controller.on("reconnected", () => {
    renderDeviceLine("controller");
    notify(t("devices.isBack", { label: controller.label }));
  });
  renderDeviceLines();
}

/** A lone Click half that has had time to say it relays, and hasn't. */
function lonelyHalfHint() {
  const settled = app.controllers.every((c) => now() - c.connectedAt > 2.5);
  return settled ? missingHalfHint(app.controllers) : null;
}

/** Whatever the rider navigates with a controller right now; null while riding. */
function navigationRoot() {
  if (app.welcome?.isOpen) return $("welcome");
  if (!$("finish").hidden) return $("finish");
  for (const id of ["menu", "social"]) if (!$(id).hidden) return $(id);
  if (!$("setup").hidden) return $("setup");
  return null;
}

/** Runs an action from a controller: menu navigation here, the rest like the keyboard. */
function runAction(action) {
  // A menu the controller opens is navigated with it; one opened by mouse or touch is not.
  if (action === "toggleMenu") app.drawerByController = true;
  const root = navigationRoot();
  if (action === "focusNext" || action === "focusPrev") {
    document.documentElement.classList.add("controller-nav");
    if (root) moveFocus(root, action === "focusNext" ? +1 : -1);
  } else if (action === "select") {
    if (root) activateFocused(root);
  } else {
    app.actions?.[action]?.();
  }
}

/** A message for the rider: kept in the feed drawer and shown briefly on the HUD. */
const BOT_CALL_TEXT = Object.freeze({ attack: "bots.attack", sprint: "bots.sprint", answer: "bots.answer", pull: "bots.pull" });

/** A line in the ticker when a bot near me starts a move (#64). */
function callBotMoves(riders, me) {
  const greeting = app.ride?.buddy?.greet(riders);
  if (greeting) notify(greeting);
  for (const call of app.botCalls.update({ riders, me, route: app.route, nowS: now() })) notify(t(BOT_CALL_TEXT[call.move], { name: call.name }));
}

/** @param {{id: number, name: string}} [rider] who wrote a chat line, for report and block */
function notify(text, kind = "event", rider) {
  appendFeed($("feed"), text, kind, undefined, rider);
  if (!$("hud-ticker")) return;
  const ticker = $("hud-ticker");
  const item = document.createElement("li");
  item.className = `feed-${kind}`;
  item.textContent = text;
  ticker.append(item);
  while (ticker.children.length > TICKER_ITEMS) ticker.firstElementChild.remove();
  setTimeout(() => item.remove(), TICKER_SECONDS * 1000);
}

// ------------------------------------------------------- second screens ---

const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));
const COCKPIT_KEY = "openradlr.cockpit";
const DISPLAY_INTERVAL_MS = 1000;
// The plan goes out again now and then, for a screen that opens or reconnects mid-workout.
const PLAN_RESEND_TICKS = 10;

/** The screen key to host with: only once a phone has been paired. */
function pairedScreenKey() {
  const storage = browserStorage();
  return storage && isPaired(storage) ? screenKey(storage, randomBytes) : undefined;
}

/**
 * Once a second, sends the paired screens what only this tablet knows (heart rate, grade,
 * live figures, workout). The workout's plan goes once per workout and connection.
 */
function startDisplayFeed() {
  clearInterval(app.displayTimer);
  if (!pairedScreenKey()) return;
  let planSent = { connection: null, workout: null, ticks: 0 };
  app.displayTimer = setInterval(() => {
    const connection = app.connection;
    if (!connection || !app.recorder || !app.session) return;
    const training = app.training;
    const workout = training?.workout ?? null;
    planSent.ticks++;
    if (workout && (planSent.connection !== connection || planSent.workout !== workout || planSent.ticks >= PLAN_RESEND_TICKS)) {
      connection.sendDisplay(workoutPlanFrame(workout, app.profile.ftp, rideId(app.recorder)));
      planSent = { connection, workout, ticks: 0 };
    }
    const state = workout ? training.workoutState() : null;
    const goals = hudGoalLines(liveGoals(), { routeId: app.route?.id ?? null });
    connection.sendDisplay(
      displayFrame({
        heartRate: app.session.latest.heartRate,
        grade: app.session.serverGrade,
        ftp: app.profile.ftp,
        cadence: app.session.freshReading().cadence,
        recording: overviewRecording(),
        workout: state ? { workout, state: { ...state, targetWatts: training.targetWatts() } } : null,
        goalLine: goals[0] ?? null,
      }),
    );
  }, DISPLAY_INTERVAL_MS);
}

/** Pairing from the start menu, and turning this device into a cockpit. */
function initScreens() {
  const storage = browserStorage();
  const els = {
    dialog: $("screens-dialog"),
    code: $("screens-code"),
    countdown: $("screens-countdown"),
    renew: $("screens-renew"),
    unpair: $("screens-unpair"),
    status: $("screens-status"),
  };
  const dialog = createScreensDialog({
    els,
    createSession: () => new PairingSession({ url: defaultServerUrl(), key: screenKey(storage, randomBytes), name: app.profile.name, storage }),
    now: () => Date.now(),
    setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
    clearInterval: (id) => globalThis.clearInterval(id),
    confirm: (message) => confirm(message),
    onUnpair: () => renewScreenKey(storage, randomBytes),
    t: (key) => t(key),
  });
  $("screens-pair").addEventListener("click", () => dialog.open());
  $("screens-close").addEventListener("click", () => dialog.close());
  els.dialog.addEventListener("close", () => dialog.close());
  $("screens-cockpit").addEventListener("click", async () => {
    if (!readSetting(COCKPIT_KEY)) {
      const code = (prompt(t("screens.codePrompt")) ?? "").trim().toUpperCase();
      if (!code) return;
      try {
        const paired = await claimCode({ url: defaultServerUrl(), code });
        writeSetting(COCKPIT_KEY, JSON.stringify({ key: paired.key, name: paired.name }));
      } catch (error) {
        notify(error.code === "pair_code_invalid" ? t("screens.codeInvalid") : t("screens.cannotConnect"), "error");
        return;
      }
    }
    location.href = "cockpit.html";
  });
}

// ---------------------------------------------------------- diagnostics ---

function initDiagnostics() {
  $("build-label").addEventListener("click", () => {
    const details = buildLabel(app.info, BUILD).details;
    navigator.clipboard?.writeText(details).then(
      () => notify(t("diagnostics.copiedNotice", { details })),
      () => notify(details),
    );
  });
  $("build-reload").addEventListener("click", () => location.reload());
  $("update-later").addEventListener("click", () => {
    app.updateDismissed = true;
    $("update-banner").hidden = true;
  });
  let scheduled = false;
  const render = () => {
    scheduled = false;
    $("diagnostics-log").textContent = deviceLog.report({
      userAgent: navigator.userAgent,
      build: buildLabel(app.info, BUILD).details,
    });
    const total = Object.values(deviceLog.packets).reduce((sum, n) => sum + n, 0);
    $("trainer-packets").textContent = total ? tn("diagnostics.packets", total) : "";
  };
  relocaliseHooks.push(render);
  const schedule = () => {
    if (!scheduled) {
      scheduled = true;
      setTimeout(render, 250);
    }
  };
  deviceLog.on("entry", (entry) => {
    console.debug("[device]", entry.message);
    schedule();
  });
  deviceLog.on("packet", schedule);

  const copy = async (button) => {
    const text = deviceLog.report({ userAgent: navigator.userAgent });
    try {
      await navigator.clipboard.writeText(text);
      button.textContent = t("diagnostics.copied");
    } catch {
      // The report stays on show in the Devices page, ready to select.
      button.textContent = t("diagnostics.selectText");
    }
    setTimeout(() => (button.textContent = t(button.dataset.i18n)), 2000);
  };
  // Delegated: the ride's button is replaced with every new ride.
  document.addEventListener("click", (event) => {
    const button = event.target.closest?.("#copy-diagnostics, #ride-copy-diagnostics");
    if (!button) return;
    copy(button);
  });
}

function showSetupError(message) {
  app.pendingEvent = null;
  app.menu?.resume();
  $("setup-error").textContent = message;
  delete $("join").dataset.busy;
  renderStartMenu();
}

/** The start menu's rider fields as profile values. */
function formProfile() {
  return {
    name: $("name").value.trim(),
    weightKg: displayToKg(Number($("weight").value)),
    ftp: Number($("ftp").value),
    splitMode: $("split-mode").value,
    autoPause: $("auto-pause").checked,
    difficulty: Number($("difficulty").value) / 100,
    virtualShifting: $("virtual-shifting").checked,
    chainring: Number($("chainring").value),
    cog: Number($("cog").value),
  };
}

/** Keeps what is typed in the start menu, before riding: the valid fields only. */
function keepFormEdits() {
  if (app.ride) return;
  app.profile = profiles.save(keepValid(app.profile, formProfile()));
  $("ftp-source").textContent = ftpProvenance(app.profile, { locale: getLocale() });
  renderSuggestion();
  // The rider button shows the name just typed.
  renderRiderSwitcher();
}

/** @param {{snapshot: object, photos: object[]} | null} [restored] an autosaved ride to continue (#73) */
async function joinRide(restored = null, suggested = null) {
  // Codes count for this join attempt only, also when it fails early.
  const vehicleCode = app.vehicleCode;
  const boardCode = app.pendingBoardCode;
  app.vehicleCode = null;
  app.pendingBoardCode = null;
  $("setup-error").textContent = "";
  const profile = { ...app.profile, ...formProfile() };
  const errors = validateProfile(profile);
  if (pickRoute(rideChoices(), app.routeId)?.kind === "workout") return joinWorkout(profile, errors);
  if (!app.trainer) errors.push(noTrainerText({ info: app.info, picked: pickRoute(rideChoices(), app.routeId) }));
  if (app.trainer instanceof HeartRateTrainer && app.trainer.currentBpm() === null) errors.push(t("hrPower.missing"));
  if (app.trainer instanceof SimulatedTrainer && app.info?.simulated_trainer === false) {
    errors.push(t("join.error.realOnly"));
  }
  if (app.trainer instanceof PaddleTrainer) {
    if (app.info?.paddle_mode === false) errors.push(t("join.error.noPaddles"));
    if (pickRoute(rideChoices(), app.routeId)?.kind === "studio") errors.push(t("join.error.paddleStudio"));
  }
  if (errors.length) return showSetupError(errors.join("\n"));
  // A new ride replaces the autosaved one (#73).
  if (!restored && app.unfinished) {
    if (!confirm(t("join.confirmNew"))) return;
    await discardUnfinished();
  }
  app.recoveryUpload?.dispose();
  app.recoveryUpload = null;
  app.restored = restored;

  const route = pickRoute(rideChoices(), app.routeId);
  const inviteCode = !restored && !vehicleCode && !boardCode && !app.pendingEvent && app.invite?.routeId === route?.id ? app.invite?.code : undefined;
  const pacerWkg = restored || boardCode || inviteCode || app.pendingEvent ? null : app.pacerWkg;
  // Callbacks of this join check it is still the current ride.
  const ride = { unbindKeyboard: null, solo: Boolean(route?.local) };
  app.ride = ride;
  app.menu?.pause();
  $("join").disabled = true;
  $("join").dataset.busy = "1";
  $("join").textContent = t("join.joining");
  const saved = profiles.save(profile);
  app.profile = await profiles.ensureKeys(saved).catch(() => saved);
  ride.tan = tanStep(await app.history.list(), Date.now());

  // Planned on what the trainer can do once it has control, not on control right now: a busy
  // trainer gives control a few seconds late, and a ride without its gearbox would ignore every shift.
  const controllable = couldControlResistance(app.trainer);
  if (route?.kind === "studio") {
    const response = await fetch("/api/studio");
    if (!response.ok) throw new Error(t("join.error.studio", { status: response.status }));
    app.studio = new StudioSession({ catalog: await response.json(), ftp: app.profile.ftp, canControl: controllable });
    // Names the ride (photos, files, Strava); the class name is added once it starts.
    app.route = { id: route.id, name: route.name };
    app.rideRoute = app.route;
  } else {
    app.routeFile = await fetchRouteFile(route?.id);
    app.route = new RouteGeometry(app.routeFile);
    // The map's routes: its riders all ride one world (#14), each on their own route.
    app.rideRoute = app.route;
    app.routes = new Map([[app.route.id, app.route]]);
    // The world is built, baked and warmed up before joining: the ride starts on its steady frames.
    const start = joinAtMetres(location.search) ?? (restored?.snapshot.resumePoint?.routeId === app.route.id ? restored.snapshot.resumePoint.distanceM : 0);
    const loaded = await loadRideWorld3d(ride, { device: deviceKind(app.trainer), startM: start });
    if (!loaded) return;
    // The map's routes: its riders all ride one world (#14), each on their own route; its junctions are where riders can turn (#15).
    loaded.others.forEach((file) => app.routes.set(file.id, new RouteGeometry(file)));
    app.network = loaded.network ? roadNetworkOf(loaded.network) : null;
    app.smoother = new RiderSmoother(app.route, { routeOf: routeUnder, laneDelayOf: ownLaneNow });
  }

  const connection = ride.solo
    ? new SoloRide({ route: app.route, now })
    : new GameConnection({ url: asRider(defaultServerUrl(), activeRider()), ...(createRideSocket && { createSocket: createRideSocket }) });
  wireConnection(connection);
  app.connection = connection;
  if (app.trainer instanceof PaddleTrainer) app.trainer.setFtp(app.profile.ftp);
  if (app.trainer instanceof HeartRateTrainer) app.trainer.ftp = app.profile.ftp;
  const joinAt = joinAtMetres(location.search);
  if (app.profile.buddyName && !app.studio && !route?.shared && !vehicleCode && !boardCode && !app.pendingEvent) {
    ride.buddy = ridingBuddy(app.profile.buddyName, await app.history.list(), Date.now());
    if (app.ride !== ride) return;
  }
  app.riderId = await connection.join({
    ...app.profile,
    sign: signAsRider,
    look: myLookCode(),
    tan: ride.tan,
    vehicleCode,
    inviteCode,
    pacerWkg,
    routeId: route?.id,
    level: levelOf(app.profile),
    device: deviceKind(app.trainer),
    screenKey: pairedScreenKey(),
    // Continuing an autosaved ride: the same rider if the server still holds them, else where it stopped.
    resumeToken: restored?.snapshot.resumeToken,
    // `?at=<metres>` joins part-way along the route instead of pedalling there first, so a
    // screenshot can be taken at a chosen spot in one page load. Studio routes never take one.
    resume:
      joinAt !== null && route?.kind !== "studio"
        ? { routeId: app.route.id, distanceM: joinAt }
        : restored && route?.kind !== "studio"
          ? restored.snapshot.resumePoint
          : null,
  }, ride.buddy?.hint);
  // Left meanwhile (the ride ended while joining): this join is for nothing.
  if (app.ride !== ride) return connection.leave();
  if (route?.kind === "studio") closeMenuStage(null, null);
  if (!ride.solo && app.pendingEvent) {
    connection.joinEvent(app.pendingEvent.id, app.pendingEvent.teamCode, app.pendingEvent.raceUp);
    app.pendingEvent = null;
  }
  if (!ride.solo && boardCode) {
    app.boardingCode = boardCode;
    connection.boardVehicle(boardCode);
  }

  app.gearbox = app.profile.virtualShifting && controllable ? new Gearbox() : null;
  $("ride-difficulty-panel").hidden = Boolean(app.gearbox);
  app.training = new TrainingControl({ ftp: app.profile.ftp, canControl: controllable, hasHeartRate: () => Boolean(app.heartRateMonitor) });
  // Per ride, so its test flag lives and dies with the ride record
  app.ftpTest = new FtpTestSession({ training: app.training, getSamples: () => app.recorder?.samples ?? [] });
  app.session = new RideSession({
    connection,
    trainer: app.trainer,
    heartRateMonitor: app.heartRateMonitor,
    powerMeter: ridingMeter(),
    onPowerSource: (source) => notify(t(source === "meter" ? "devices.meterBack" : "devices.meterLost", { label: app.powerMeter.label }), source === "meter" ? "event" : "error"),
    flat: Boolean(app.studio),
    resistanceModel: (roadGrade, reading) => {
      // The road (flat in the studio: no grades arrive), with virtual gears if on.
      const road = () => {
        // The server's Crr, so the trainer's rolling resistance matches the game's (#22).
        const physics = app.connection?.physics ?? null;
        if (!app.gearbox) return { grade: applyDifficulty(roadGrade, app.profile.difficulty), ...(physics?.crr && { crr: physics.crr }) };
        const me = app.state ? myRider(app.state.riders) : null;
        const draft = me && !app.studio ? draftInfo(me, app.state.riders, app.route) : null;
        const dragFactor = 1 - (draft?.savingPercent ?? 0) / 100;
        return shiftingCommand({ roadGrade, gearbox: app.gearbox, profile: app.profile, physics, me, dragFactor });
      };
      if (app.studio) return app.studio.command(road, now());
      // Here, not in the frame loop: resistance is refreshed while the page is hidden too.
      app.training.holdHeartRate(now(), reading);
      return app.training.command(road);
    },
    onReading: () => {
      if (!app.workout && !app.finished && !(nativeRide?.active && app.nativeSyncing) && app.pause?.pausedAt) updatePause(now(), app.capture?.me ?? null);
      app.capture?.onReading();
    },
    onError: (error) => notify(t("ride.trainerError", { message: error.message }), "error"),
  });
  app.session.start();
  await startRide(suggested);
  if (inviteCode) inviteUsed(connection);
}

/** The invite link brought me here: says whether I start beside my friend, and is used up. */
function inviteUsed(connection) {
  app.invite = null;
  history.replaceState(history.state, "", withoutInvite(location.href));
  notify(t(connection.beside === null ? "invite.ended" : "invite.beside"));
}

/** The café workout (#77): joins the default route's world without a trainer and runs the plan. */
async function joinWorkout(profile, errors) {
  const plan = pickedWorkout();
  // The route that starts at the workout's café, else the default route (its gym shows the workout's statues).
  const routeId = app.menu?.workoutRouteId(plan) ?? workoutRoute(app.info);
  if (!routeId) errors.push(t("join.error.noRoute"));
  if (errors.length) return showSetupError(errors.join("\n"));
  // No "discard your unfinished ride?" prompt: a workout never touches the autosave
  // (no recorder, so saveRide() does nothing), the unfinished ride is still offered afterwards.
  app.restored = null;
  const ride = { unbindKeyboard: null };
  app.ride = ride;
  app.menu?.pause();
  $("join").disabled = true;
  $("join").dataset.busy = "1";
  $("join").textContent = t("join.joining");
  const saved = profiles.save({ ...profile, workoutPreset: plan.id, workoutCues: $("workout-cues").checked });
  app.profile = await profiles.ensureKeys(saved).catch(() => saved);
  ride.tan = tanStep(await app.history.list(), Date.now());

  app.routeFile = await fetchRouteFile(routeId);
  app.route = new RouteGeometry(app.routeFile);
  app.rideRoute = app.route;
  app.routes = new Map([[app.route.id, app.route]]);
  app.smoother = new RiderSmoother(app.route, { routeOf: routeUnder, laneDelayOf: ownLaneNow });
  // The gym's world is built and warmed up before joining (a workout has no 2D view to start on).
  const loaded = await loadRideWorld3d(ride, { device: "workout", startM: 0, workout: true });
  if (!loaded) return;

  const connection = new GameConnection({ url: asRider(defaultServerUrl(), activeRider()), ...(createRideSocket && { createSocket: createRideSocket }) });
  wireConnection(connection);
  app.connection = connection;
  app.riderId = await connection.join({ ...app.profile, sign: signAsRider, look: myLookCode(), tan: ride.tan, routeId, level: levelOf(app.profile), device: "workout" });
  if (app.ride !== ride) return connection.leave();
  app.workoutPlan = plan;
  app.workout = new WorkoutSession({ plan, now, wallNow: () => Date.now() });
  startRide();
}

function joinFailed(error) {
  // A world loaded for the ride goes with it.
  app.loadedWorld?.view?.dispose();
  app.loadedWorld = null;
  endRide();
  showSetupError(vehicleErrorLine(error.code) ?? error.message);
}

/** A long hard ride nudges the riding level up (studio rides count too). */
function learnLevel() {
  const samples = app.recorder?.samples;
  if (!samples?.length || app.trainer instanceof HeartRateTrainer) return;
  const level = levelAfterRide(levelOf(app.profile), samples);
  if (level === levelOf(app.profile)) return;
  app.profile = profiles.save({ ...app.profile, levelW: level });
  showLevel();
}

/**
 * Ends the ride (or a join that failed) and shows the menu again, without
 * reloading the page: a reload would drop every Bluetooth device (#43).
 * Trainer, heart rate monitor and controllers stay connected.
 */
function endRide() {
  if (nativeRide?.active) {
    if (app.nativeEnding) return;
    app.nativeEnding = nativeRide.stop(false).then(() => { saveRide(); app.nativeEnding = null; endRide(); })
      .catch((error) => { app.nativeEnding = null; notify(t("nativeRide.failed"), "error"); console.warn(error); });
    return;
  }
  const ride = app.ride;
  if (!ride) return;
  app.finishUpload?.dispose();
  app.finishUpload = null;
  app.ride = null;
  app.pacerWkg = null;
  closeDrawers();
  app.menuDialog?.dispose();
  app.menuDialog = null;
  app.overviewView?.dispose();
  app.overviewView = null;
  app.overviewUnwatch?.();
  app.overviewUnwatch = null;
  app.viewPopover?.dispose();
  app.viewPopover = null;
  app.viewPage?.dispose();
  app.viewPage = null;
  $("reconnecting").hidden = true;
  $("disconnected").hidden = true;
  learnLevel();
  saveWorkoutRecord();
  app.workoutUnsubscribe?.();
  app.workoutKeepalive?.();
  app.workoutKeepalive = null;
  stopRideAudio();
  app.workoutView?.dispose();
  app.view3d?.setStatueGlow(null, null);
  document.body.classList.remove("working-out");
  $("workout-note").hidden = true;
  ride.unbindKeyboard?.();
  app.actions = null;
  app.session?.stop();
  app.reconnector?.stop();
  clearInterval(app.autosaveTimer);
  clearInterval(app.displayTimer);
  // Leaving on purpose: the server frees the rider at once instead of holding them (#73).
  app.connection?.leave();
  app.wakeLock.release();
  app.paddleView?.dispose();
  document.body.classList.remove("paddling");
  // Leave the trainer on a flat road, not holding the last ERG target.
  if (app.session && canControl(app.trainer)) Promise.resolve(app.trainer.setGrade(0)).catch(() => {});
  stopRideWorldBuild();
  app.loadedWorld?.view?.dispose();
  app.view3d?.dispose();
  dispose2d();
  stopRideVideo();
  app.studioView?.dispose();
  app.menuView?.dispose();
  speech.stop();
  app.album.clear();
  Object.assign(app, {
    connection: null,
    session: null,
    route: null,
    spokenCues: null,
    routeFile: null,
    routes: new Map(),
    rideRoute: null,
    network: null,
    myRoad: null,
    lastRoad: null,
    offRoute: null,
    junction: null,
    finished: false,
    finishController: null,
    finishRecoverable: false,
    finishSave: null,
    finishedServerName: null,
    vehicleId: null,
    vehicleKind: null,
    seatEnergy: null,
    boardingCode: null,
    pendingBoardCode: null,
    smoother: null,
    state: null,
    riderId: null,
    rideStartedAt: 0,
    pause: null,
    pausedFrom: null,
    parkedSince: new Map(),
    walkers: [],
    exerciseSince: new Map(),
    rideDistance: 0,
    capture: null,
    splits: [],
    shownSplits: 0,
    splitToastTimer: (clearTimeout(app.splitToastTimer), ($("split-toast").hidden = true), null),
    botCalls: new BotCalls(),
    lemonHunt: null,
    lemonsThisRide: 0,
    lemonTotal: 0,
    ghostLap: null,
    milestones: null,
    achievements: null,
    rideClimbedM: 0,
    milestoneReadAt: 0,
    milestoneTimer: (clearTimeout(app.milestoneTimer), ($("milestone-banner").hidden = true), null),
    distanceOffset: 0,
    lastOnRoute: null,
    ferryClock: null,
    pauseResync: false,
    offline: false,
    restored: null,
    gearbox: null,
    training: null,
    ftpTest: null,
    view3d: null,
    view2d: null,
    menuView: null,
    loadedWorld: null,
    viewMode: "map",
    hud: null,
    standing: null,
    workoutPower: { joules: 0, seconds: 0, lastT: null },
    recorder: null,
    serverPlayers: null,
    sceneRequests: [],
    finishScene: null,
    rideSaved: false,
    studio: null,
    studioView: null,
    workout: null,
    workoutPlan: null,
    workoutGym: null,
    workoutRowFigures: [],
    workoutView: null,
    workoutCue: null,
    workoutHeartRate: null,
    workoutUnsubscribe: null,
    workoutKeepalive: null,
    eventRide: null,
    eventStartedAt: null,
    eventResults: null,
    paddleView: null,
    reconnector: null,
    autosaveTimer: null,
    displayTimer: null,
  });

  // A fresh ride screen; the 3D canvases move over, keeping their WebGL contexts.
  const fresh = rideTemplate.cloneNode(true);
  for (const id of ["world3d", "labels3d"]) fresh.querySelector(`#${id}`).replaceWith($(id));
  $("ride").replaceWith(fresh);
  // The template predates the pickers being filled: build the fresh screen's options too.
  initSeasonPicker();
  document.body.classList.remove("riding");
  writeSetting(RIDE_RUNNING_KEY, "0");
  $("loading").hidden = true;
  $("setup").hidden = false;
  setNativeImmersive(false);
  // Snapshots adopted during the ride reach the menu now, before its form is saved again.
  if (app.adoptedWhileRiding) showAdopted();
  delete $("join").dataset.busy;
  // A join that failed never left the menu: it is only paused.
  if (app.menu) {
    app.menu.resume();
    renderStartMenu();
  } else {
    openStartMenu();
  }
  refreshUnfinished();
}

// ----------------------------------------------------------------- ride ---

function wireConnection(connection) {
  // A reconnect starts a new watch: part of an effort could have been missed.
  const segments = new SegmentTimer((segment, seconds) => {
    const previous = recordSegment(browserStorage(), segment.id, seconds, { measured: hasRealPowerSource(app.trainer) });
    notify(segmentLine(segment, seconds, previous));
    spokenCues().segment(segment, seconds, previous);
  });
  // An ended ride's connection closes on its own; it no longer drives the screen.
  const on = (type, handler) => connection.on(type, (message) => connection === app.connection && handler(message));
  // Finish after this telemetry tick, so releasing the trainer is its last command.
  on("finish", () => queueMicrotask(() => { if (connection === app.connection) finishRide(); }));
  on("invite", onInviteCode);
  // People on foot in the bay.
  on("walkers", ({ walkers }) => {
    app.walkers = walkers;
    app.view3d?.setWalkers?.(walkers.filter((walker) => !app.blocklist.has(walker.name)));
  });
  on("rejoined", (message) => {
    app.riderId = message.rider_id;
    segments.reset();
  });
  on("state", (message) => {
    // My rider decides which road I'm on: my route, another one I turned onto, or off every route.
    app.ferryClock = message.ferry === undefined ? null : { roundS: message.ferry, at: now() };
    const mine = message.riders.find((rider) => rider.id === app.riderId);
    if (mine?.route) app.lastOnRoute = { routeId: mine.route, distanceM: mine.distance };
    if (mine && app.pauseResync) {
      app.pauseResync = false;
      const action = app.pause?.resync(mine);
      if (action) performPause([action], now());
    }
    // On a pier or a boat nobody has a route: they get the pier's.
    const placed = (rider) => onFerry(app.network, rider, ferryRoundS());
    const me = mine && followMyRoad(placed(mine));
    const riders = message.riders.map((rider) => stampExercise(stampParked(rider === mine ? me : onMyOwnRoad(placed(rider)))));
    for (const id of app.parkedSince.keys()) if (!message.riders.some((rider) => rider.id === id && rider.parked)) app.parkedSince.delete(id);
    for (const id of app.exerciseSince.keys()) if (!message.riders.some((rider) => rider.id === id)) app.exerciseSince.delete(id);
    // Riders of the map's other routes only show in 3D; panels and 2D views follow my route.
    app.smoother.update(riders, now());
    // Humans on other routes still go in the Riders drawer, under their route's name.
    const elsewhere = riders.filter((rider) => ridesElsewhere(rider, app.route.id));
    app.state = { ...message, riders: riders.filter(onMyRoute), elsewhere };
    if (app.capture) updateRideAudio(me, app.state.riders);
    // The workout screen has none of the ride panels.
    if (!app.workout) updatePanels();
    if (!app.workout && app.route) callBotMoves(riders, me);
    if (!app.workout && !app.finished && !(nativeRide?.active && app.nativeSyncing) && updatePause(now(), me)) return;
    // A hidden tab draws no frames, but its workout goes on (#266).
    if (document.hidden && !nativeRide?.active && !app.workout && !app.finished && app.training) renderWorkoutProgress(now());
    if (app.capture && !app.finished && !app.workout) {
      const onRoute = me && me.route !== null && me.route !== OFF_ROUTE_ID && !app.nativeSyncing;
      if (app.capture.lastRouteDistance === null) segments.reset();
      segments.update(onRoute ? app.route : null, me?.distance, (app.pausedFrom ?? now()) - app.rideStartedAt);
    }
    if (app.capture) {
      const before = app.capture.lastOdometer === null ? null : app.capture.me?.road;
      const trackDistance = !(nativeRide?.active && app.nativeSyncing);
      app.capture.onRoadState(me, app.route, { trackDistance });
      app.rideDistance = app.capture.distance;
      if (trackDistance && !app.workout && !app.finished) collectCafeStamp(before, me?.road);
    }
  });
  on("studio_state", (message) => {
    app.state = message;
    app.studio?.update(message, now());
    updateStudioPanels();
    if (app.capture) {
      const me = message.riders.find((r) => r.id === app.riderId) ?? null;
      updateRideAudio(me);
      app.capture.onStudioState(me, { trackDistance: !(nativeRide?.active && app.nativeSyncing) });
      app.rideDistance = app.capture.distance;
    }
  });
  on("event", ({ event }) => {
    if (event.kind === "event_started") {
      app.eventStartedAt = Date.now();
      const lobby = app.state?.event;
      if (lobby?.team && lobby.team.riders.length < lobby.nth) return notify(t("events.teamShort", { nth: lobby.nth }), "error");
    }
    if (event.kind === "event_finished") eventFinished(event);
    // A later wave is still held on the line: its banner counts down, so no "go!" yet.
    if (event.kind === "race_started" && waitingWave(app.state?.event)) return;
    const text = describeEvent(event, app.riderId, app.state?.vehicle?.id ?? null);
    if (text) notify(text);
  });
  on("chat", ({ rider_id: id, name, text }) => {
    // A blocked rider's chat never shows; another rider's line opens report and block.
    if (app.blocklist.has(name)) return;
    notify(`${name}: ${text}`, "chat", id === app.riderId ? undefined : { id, name });
  });
  on("cheer", ({ rider_id: riderId, walker_id: walkerId, name }) => {
    if (readSetting(CHEERS_KEY) === "off" || app.blocklist.has(name)) return;
    // Like a chat line: a tap opens the sheet, to cheer back (a rider) or to block.
    const text = t("cheer.received", { name });
    notify(text, "chat", walkerId === undefined ? { id: riderId, name } : { id: walkerId, name, on_foot: true });
    // Phones hide the ticker: there the banner says it, unless a milestone is up.
    if (!$("hud-ticker").getClientRects().length && $("milestone-banner").hidden) showMilestone(text);
  });
  on("afk_warning", (warning) => {
    app.afkPrompt?.open(warning);
    // Show it now, not on the next frame, so focus can land on a visible button.
    renderAfkPrompt();
    $(warning.can_stay === false ? "afk-leave" : "afk-stay").focus();
  });
  on("error", ({ code, message }) => {
    // The server removed me for not pedalling: end the ride before the socket closes, so nothing reconnects.
    if (code === "afk_timeout") {
      app.afkPrompt?.pressLeave();
      notify(t("afk.removed"), "error");
      return;
    }
    // The server won't pause here (a race, an event or a vehicle): ride on (#89).
    if (code === "pause_rejected") {
      performPause(app.pause?.rejected() ?? [], now());
      notify(t(app.pause?.refusal ?? "ride.noPauseHere"), "error");
      return;
    }
    // The workout sends no riding messages; a stray refusal is nothing to show (the HUD is not the ride's).
    if (app.workout && (code === "in_workout" || code === "not_in_workout")) return console.warn("workout:", code, message);
    // A refused turn: the server's plan stands, the next state shows it.
    if (code === "turn_rejected") app.myRoad = app.myRoad && { ...app.myRoad, next: null };
    if (code === "vehicle_elsewhere" && boardElsewhere(elsewhereRoute(message))) return;
    if (code === "cheer_rate_limited") return notify(t("cheer.rateLimited"), "error");
    if (code === "team_full") return notify(t("events.teamFull"), "error");
    if (code === "invalid_team") return notify(t("events.teamCode"), "error");
    notify(vehicleErrorLine(code) ?? message, "error");
  });
  // The ride goes on: try to get back onto the server (#73).
  on("close", () => connectionLost(connection));
}

/** Notes when a rider was first seen parked and hands it to the view as `parkedSince` (null when not parked). */
function stampParked(rider) {
  if (!rider.parked) return { ...rider, parkedSince: null };
  if (!app.parkedSince.has(rider.id)) app.parkedSince.set(rider.id, now());
  return { ...rider, parkedSince: app.parkedSince.get(rider.id) };
}

/** Notes when a rider's `exercise` last changed and hands it to the view as `exerciseSince`: the clip starts there. */
function stampExercise(rider) {
  const exercise = rider.exercise ?? null;
  const seen = app.exerciseSince.get(rider.id);
  if (!seen || seen.exercise !== exercise) app.exerciseSince.set(rider.id, { exercise, since: now() });
  return { ...rider, exerciseSince: app.exerciseSince.get(rider.id).since };
}

async function startRide(suggested = null) {
  // Its world is loaded and warmed up behind the loading screen: the ride comes out from under it.
  $("loading").hidden = true;
  applyFirstRunQuality();
  const info = app.connection.serverInfo;
  $("server-label").textContent = app.studio ? `${info.server_name} · ${app.route.name}` : `${info.server_name} · ${app.route.name} · ${formatDistanceWithUnit(app.route.length, 1)}`;
  setDifficultyInputs(app.profile.difficulty);
  $("setup").hidden = true;
  $("ride").hidden = false;
  setNativeImmersive(true);
  clearInterval(app.infoTimer);
  $("open-social").hidden = Boolean(app.ride.solo);
  if (!app.ride.solo) {
    app.infoTimer = setInterval(refreshServerPlayers, INFO_REFRESH_MS * 2);
    refreshServerPlayers();
  }
  $("power-only").hidden = canControl(app.trainer) || app.trainer instanceof PaddleTrainer;
  const estimated = app.trainer instanceof HeartRateTrainer;
  $("power-only").textContent = estimated ? t("hrPower.badge") : app.trainer?.controlBlocked ? t("hud.resistanceBlocked") : t("hud.powerOnly");
  $("power-only").title = t(estimated ? "hrPower.hint" : "ride.yourTrainerOnlySends");
  $("trainer-warning").textContent = t(estimated ? "hrPower.missing" : "ride.noDataFromYour");
  document.body.classList.add("riding");
  [app.boundFor, app.lapHeld] = [null, false];
  nameRoad(app.route.name);
  $("menu-eyebrow").textContent = t("menuDialog.riding", { route: app.route.name });
  app.rideStartedAt = now();
  app.pause = app.studio || app.workout ? null : new RidePause({ autoPause: Boolean(app.profile.autoPause) });
  app.restPlan = new RestPlan();
  app.ferryPlan = new FerryPlan();
  app.notices ??= bindNotices();
  for (const notice of Object.values(app.notices)) notice.show(null);
  app.parkedSince = new Map();
  app.exerciseSince = new Map();

  if (app.workout) return startWorkout();

  const simulated = app.trainer instanceof SimulatedTrainer;
  $("sim-panel").hidden = !simulated;
  $("sim-stepper").hidden = !simulated;
  $("power-hint").hidden = !simulated;
  const setSimPower = (watts) => {
    app.trainer.setPower(watts);
    $("sim-power").value = app.trainer.power;
    $("sim-power-value").textContent = `${app.trainer.power} W`;
    $("sim-stepper-value").textContent = `${app.trainer.power} W`;
  };
  if (simulated) setSimPower(app.trainer.power);
  $("sim-power").addEventListener("input", (e) => setSimPower(Number(e.target.value)));
  // The HUD stepper goes through the actions: ERG and workouts take ↑/↓ over.
  $("sim-up").addEventListener("click", () => app.actions?.powerUp());
  $("sim-down").addEventListener("click", () => app.actions?.powerDown());
  app.wakeLock.acquire();

  $("ride-difficulty").addEventListener("input", (e) => {
    setDifficultyInputs(Number(e.target.value) / 100);
    profiles.save(app.profile);
    refreshResistance();
  });
  initModeration();
  initInvite();
  $("chat-form").addEventListener("submit", (event) => {
    event.preventDefault();
    app.connection.chat($("chat-input").value);
    $("chat-input").value = "";
  });
  // After the reconnector gave up: end the ride with its file, or try again.
  $("finish-and-save").addEventListener("click", () => finishRide());
  $("keep-trying").addEventListener("click", () => connectionLost(app.connection));

  initShifting();
  initHudCommon();
  if (app.studio) startStudio({ simulated, setSimPower });
  else {
    startRoad({ simulated, setSimPower });
    startRideTips();
    if (suggested) app.training.startWorkout(suggested);
  }
  startGoals();

  app.recorder = new RideRecorder();
  if (app.restored) restoreRide(app.restored);
  if (!app.ride.solo) await startNativeRide();
  app.capture = new RideCapture({
    recorder: app.recorder,
    studio: Boolean(app.studio),
    distance: app.rideDistance,
    getDistanceOffset: () => app.distanceOffset,
    getReading: () => app.session.freshReading(),
    getRoute: () => app.route,
    toLatLon,
    offRouteId: OFF_ROUTE_ID,
    isActive: () => !nativeRide?.active && !app.finished && !app.pause?.pausedAt,
    isOffline: () => app.offline,
    onSample: () => updateSplits(),
  });
  // Seed from any state that arrived before the recorder was ready.
  if (app.studio && app.studio.state) {
    const me = app.studio.state.riders.find((r) => r.id === app.riderId) ?? null;
    app.capture.onStudioState(me, { trackDistance: !(nativeRide?.active && app.nativeSyncing) });
    app.rideDistance = app.capture.distance;
  } else if (!app.studio && app.state) {
    const me = myRider(app.state.riders);
    app.capture.onRoadState(me, app.route, { trackDistance: !(nativeRide?.active && app.nativeSyncing) });
    app.rideDistance = app.capture.distance;
  }
  startSplits();
  initFinish();
  initAfkPrompt();
  initPhotos();
  startAutosave();
  if (!app.ride.solo) startDisplayFeed();
  if (!app.ride.solo) notify(t("ride.welcome", { server: info.server_name }));
  if (audio.context && audio.firstRide()) notify(t("audio.hint"));
  if (app.crashNotice) notify(app.crashNotice);
  app.crashNotice = null;
  // One loop per ride: it ends with the ride.
  const ride = app.ride;
  const draw = app.studio ? studioFrame : frame;
  const fpsMeter = new FpsMeter();
  const hitches = new HitchLog();
  app.perfHeader = perfHeader();
  app.perfLog = new PerfLog({ startMs: performance.now(), header: app.perfHeader });
  // Held at the Max frame rate in effect; live Cinematic at an even 30 until the rider picks one.
  const due = frameGate(() => liveCinematicOn);
  const loop = (time) => {
    if (app.ride !== ride) return;
    requestAnimationFrame(loop);
    if (!due(time)) return;
    draw();
    renderAfkPrompt();
    renderFpsReadout(fpsMeter, hitches, time);
  };
  requestAnimationFrame(loop);
}

/** As wide as the Broadcast layout needs for all of its panels (styles.css). */
const hudWide = matchMedia("(min-width: 1101px) and (min-height: 501px)");

/** View > Mini map: the rider's choice, read once per rider; null until they make one. */
const minimapShown = () => showsMinimap({ choice: app.minimapChoice === undefined ? (app.minimapChoice = readSetting(MINIMAP_KEY)) : app.minimapChoice, layout: app.layout, mode: app.viewMode, wide: hudWide.matches, studio: Boolean(app.studio) });

function setMinimap(choice) {
  app.minimapChoice = choice;
  writeSetting(MINIMAP_KEY, choice);
  placeMinimap();
}

/** Where the mini map finds room now, null without any. */
function findMinimapSpot() {
  const hud = $("hud").getBoundingClientRect();
  const screen = `${app.layout} ${hud.width} ${hud.height}`;
  const obstacles = [...document.querySelectorAll(MINIMAP_CLEAR_OF)].map((part) => part.getBoundingClientRect()).filter((box) => box.width && box.height)
    .map(({ left, top, right, bottom }) => ({ left: left - hud.left, top: top - hud.top, right: right - hud.left, bottom: bottom - hud.top }));
  const gap = parseFloat(getComputedStyle($("hud")).getPropertyValue("--gap")) || 0;
  const current = screen === app.minimapScreen ? app.minimapSpot : null;
  app.minimapScreen = screen;
  return mapSpot({ width: hud.width, height: hud.height, gap, sizes: mapSizes(hud.width, hud.height), obstacles, current });
}

/** Shows or hides the mini map and moves it where nothing else is. @returns {boolean} whether it shows */
function placeMinimap(time = now()) {
  const wanted = minimapShown();
  $("ride").toggleAttribute("data-minimap", wanted);
  if (!wanted) app.minimapSpotAt = -Infinity;
  else if (time - app.minimapSpotAt >= MINIMAP_SPOT_EVERY_S) {
    app.minimapSpotAt = time;
    const spot = findMinimapSpot();
    if (spot && spot !== app.minimapSpot) {
      Object.assign($("minimap").style, Object.fromEntries(Object.entries(spot).map(([side, px]) => [side, `${px}px`])));
      app.minimapAt = -Infinity;
    }
    app.minimapSpot = spot;
  }
  const shown = wanted && app.minimapSpot !== null;
  $("minimap").hidden = !shown;
  return shown;
}

/** View > Frame rate, read once (not from storage every frame). */
let fpsShown = null;
const showFps = () => (fpsShown ??= LIVE_CINEMATIC || readSetting(FPS_KEY) === "on");

/** The stored Max frame rate, read once (undefined: not read yet; null: the rider never picked one). */
let maxFpsStored;
/** The Max frame rate in effect: live Cinematic holds 30 until the rider picks one (`maxFpsInEffect`). */
const maxFps = (cinematic = liveCinematicOn) => {
  if (maxFpsStored === undefined) maxFpsStored = readSetting(MAX_FPS_KEY);
  return maxFpsInEffect(maxFpsStored, cinematic);
};

function setMaxFps(choice) {
  if (app.ride && choice !== maxFps()) app.perfLog?.event(performance.now(), `max frame rate ${maxFps()} -> ${choice}`); // i18n-ok: a performance log line
  maxFpsStored = choice;
  writeSetting(MAX_FPS_KEY, choice);
}

/** The frame rate the ride's render loop is held at now: the Max frame rate in effect. */
function activeFrameLimit() {
  return frameLimit(maxFps());
}

/** A frame check for one render loop: true for the frames the Max frame rate in effect lets through (`cinematic` for the ride's). */
function frameGate(cinematic = () => false) {
  const cap = new FrameCap(null);
  return (ms) => {
    cap.limitTo(frameLimit(maxFps(cinematic())));
    return cap.due(ms);
  };
}

function setShowFps(on) {
  fpsShown = on;
  writeSetting(FPS_KEY, on ? "on" : "off");
}

/**
 * The frame rate readout (View > Frame rate) and the performance log: both measured every frame of a ride, the log
 * whether the readout shows or not, so it can be saved after a stutter; the readout's text changes twice a second.
 */
function renderFpsReadout(meter, hitches, time) {
  const view = app.viewMode === "3d" || app.studio ? app.view3d : null;
  const hitch = view ? hitches.frame(time, view.frameWork()) : null;
  if (hitch) app.perfLog?.hitch(time, hitch);
  const reading = meter.frame(time);
  const readout = $("fps-readout");
  const on = showFps();
  readout.hidden = !on;
  if (reading === null) return;
  const level = view?.quality ?? null;
  const scale = view?.drawScale ?? null;
  const memory = memoryNow();
  app.perfLog?.sample(time, { ...reading, level, scale, share: view?.pixelShare ?? null, calls: view?.frameStats?.calls ?? null, triangles: view?.frameStats?.triangles ?? null, ...memory });
  if (on) readout.textContent = fpsLine({ ...reading, level, scale, hitch: view ? hitches.latest(time) : null, near: IMPOSTOR_NEAR, memory }) + (QUALITY_OFF.length ? ` · off ${QUALITY_OFF.join(",")}` : "") + (liveCinematicOn ? " · cinematic" : "");
}

const MB = 1048576;
/** The memory in use (MB): the JS heap where the browser tells it (Chrome), the GPU's estimate, the 2D views' canvases. */
function memoryNow() {
  const heap = globalThis.performance?.memory?.usedJSHeapSize;
  return { heapMb: heap ? heap / MB : null, glMb: glMemoryBytes().total / MB, canvasMb: (app.view2d?.canvasBytes() ?? 0) / MB };
}

/** What the performance log says about this device and setup (the GPU is read when it is saved). */
/** What the world did (an impostor bake), into the performance log. */
function logWorldEvent(text) {
  app.perfLog?.event(performance.now(), text);
}

function perfHeader() {
  return {
    started: new Date().toISOString(),
    build: app.info?.build ? `${app.info.version ?? ""} ${app.info.build.sha ?? ""}`.trim() : null,
    device: navigator.userAgent,
    screen: `${screen.width}x${screen.height} css, ${globalThis.devicePixelRatio ?? 1}x, window ${innerWidth}x${innerHeight}`,
    memory: navigator.deviceMemory ? `${navigator.deviceMemory} GB` : null,
    cores: navigator.hardwareConcurrency ?? null,
    graphics: `${readSetting(QUALITY_KEY) ?? "?"}${readSetting(QUALITY_AUTO_KEY) === "1" ? " (auto)" : ""}`,
    off: QUALITY_OFF,
    // A held frame rate looks like a slow device in the samples.
    maxFps: maxFps(),
    impostorNear: IMPOSTOR_NEAR === 1 ? null : IMPOSTOR_NEAR,
    route: app.route?.name ?? null,
  };
}

/** The GPU's name as WebGL reports it, or null. */
function gpuName() {
  try {
    const gl = app.view3d?.engine?.renderer?.getContext?.();
    if (!gl) return null;
    const info = gl.getExtension("WEBGL_debug_renderer_info");
    return gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  } catch {
    return null;
  }
}

/** View > Frame rate > Save log: the ride's performance log as a text file. */
function downloadPerfLog() {
  if (!app.perfLog) return;
  app.perfLog.event(performance.now(), "log saved");
  // The header object is the log's own: the GPU (known once the 3D view exists) goes in now.
  app.perfHeader.gpu = gpuName();
  const url = URL.createObjectURL(new Blob([app.perfLog.text()], { type: "text/plain" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = `openradlr-perf-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.txt`;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** The native journal is authoritative for measured Android rides, including while hidden. */
async function startNativeRide() {
  if (!nativeRide || !(app.trainer instanceof SmartTrainer)) { app.nativeRideId = null; return; }
  app.nativeRideId = crypto.randomUUID();
  app.nativeWasHidden = false;
  app.nativeSyncing = false;
  const recorder = app.recorder;
  const control = () => nativeControl({
    profile: app.profile, training: app.training, gearbox: app.gearbox, routes: app.routes,
    studio: app.studio, physics: app.connection?.physics, paused: Boolean(app.pause?.pausedAt),
    canControl: canControl(app.trainer), nowS: now(),
  });
  try {
    await nativeRide.start({ snapshot: rideSnapshot(), trainerId: app.trainer.id, hrId: app.heartRateMonitor?.id ?? null, meterId: ridingMeter()?.id ?? null, control: control() }, {
      onFerry: (changes) => {
        // In view, the page sees the ferry itself.
        if (app.recorder !== recorder || !app.pause || app.finished || !app.nativeSyncing) return;
        if (changes.some(({ on }) => on)) app.ferryPlan.taken();
        replayFerry(changes, { pause: app.pause, perform: performPause, nowS: now(), wallMs: Date.now() });
      },
      onSamples: (samples) => {
        for (const sample of samples) recorder.add(enrichNativeSample(sample, app.routes.get(sample.route), toLatLon));
        if (app.recorder === recorder) updateSplits();
      },
      onState: async (state) => {
        if (app.recorder !== recorder) return;
        if (app.nativeWasHidden && !document.hidden) {
          app.training?.player?.restoreElapsed(state.elapsed, now());
          app.rideDistance = state.distance;
          const riders = app.state?.riders ?? app.studio?.state?.riders ?? [];
          app.capture?.syncDistance(state.distance, riders.find((rider) => rider.id === app.riderId)?.distance ?? null);
          app.nativeWasHidden = false;
        }
        if (!document.hidden) app.nativeSyncing = false;
        if (state.error && !app.nativeRecordError) { app.nativeRecordError = true; notify(t("nativeRide.storageError"), "error"); }
        const checkpoint = rideSnapshot();
        checkpoint.recorder = { pauses: recorder.pauses, intervalMs: recorder.intervalMs };
        await nativeRide.update(control(), checkpoint);
      },
      onResume: () => { app.nativeWasHidden = true; app.nativeSyncing = true; },
      onEnded: () => finishRide(),
      onError: () => { app.nativeSyncing = false; notify(t("nativeRide.failed"), "error"); },
    });
    await app.autosave.save(rideSnapshot());
  } catch (error) {
    app.nativeSyncing = false;
    notify(t("nativeRide.unavailable"), "error");
    console.warn("Native background ride:", error);
  }
}

function startRoad({ simulated, setSimPower }) {
  $("hr-race-note").hidden = !(app.trainer instanceof HeartRateTrainer);
  $("start-race").addEventListener("click", () => app.connection.startRace(Number($("race-laps").value)));
  $("leave-race").addEventListener("click", () => app.connection.leaveRace());
  $("race-call-button").addEventListener("click", () => toggleRace());
  $("event-call-button").addEventListener("click", () => toggleRace());
  initViews();
  initTraining({ simulated, setSimPower });
  initHud();
  initMenuChoices();
  initVehicle();
  startLemonHunt(app.route);
  startGhostLap(app.route);
  startMilestones();

  app.actions = {
    // Before a junction the lane keys pick the road instead (#15); on a vehicle only the captain steers.
    laneLeft: () => (app.finished ? undefined : notCaptain() ? captainSteersHint() : app.junction ? chooseTurn(stepOption(app.junction, -1)) : app.connection.laneLeft()),
    laneRight: () => (app.finished ? undefined : notCaptain() ? captainSteersHint() : app.junction ? chooseTurn(stepOption(app.junction, +1)) : app.connection.laneRight()),
    // ERG target or workout intensity; otherwise the simulated trainer's power.
    powerUp: () => (app.training.holdsPower || app.training.guided ? adjustErg(+1) : simulated && setSimPower(app.trainer.power + 10)),
    powerDown: () => (app.training.holdsPower || app.training.guided ? adjustErg(-1) : simulated && setSimPower(app.trainer.power - 10)),
    toggleMute,
    shiftUp: () => shift(+1),
    shiftDown: () => shift(-1),
    toggleView: () => setViewMode(nextViewMode(app.viewMode, { has3d: Boolean(app.view3d) || canLoadWorld(), hasSide: Boolean(app.view2d) || canLoadWorld() })),
    cycleCamera: () => cycleCamera(),
    cycleTime: () => {
      const next = TIME_MODES[(TIME_MODES.indexOf($("time-mode").value) + 1) % TIME_MODES.length];
      setTimeMode(next);
    },
    cycleLayout: () => setLayoutChoice(nextLayoutChoice(app.layoutChoice)),
    toggleRace: () => toggleRace(),
    toggleMenu: () => toggleMenu(),
    takePhoto: () => takePhoto(),
    // A finished ride's recorder stays as it was.
    togglePause: () => {
      if (app.finished || !app.pause) return;
      const time = now();
      // On the ferry's piers it leads back to the road: out of the queue, or off after landing.
      if (app.pause.crossing) return app.connection?.resume();
      performPause(app.pause.toggle(time), time);
      renderPause(app.pause, time);
    },
    takeBreak: () => {
      if (app.restPlan.toggle()) renderRestCall();
    },
    closePanels: () => closeTopPanel(),
  };
  app.ride.unbindKeyboard = bindKeyboard(window, app.actions);
  $("pause-ride").addEventListener("click", () => app.actions?.togglePause());
  for (const [id, stop] of [["rest-go-on", false], ["rest-button", true]]) {
    $(id).addEventListener("click", () => {
      if (app.restPlan.choose(stop)) renderRestCall();
    });
  }
  $("lane-left").addEventListener("click", () => app.actions?.laneLeft());
  $("lane-right").addEventListener("click", () => app.actions?.laneRight());
  if (app.trainer instanceof PaddleTrainer) {
    document.body.classList.add("paddling");
    app.paddleView = new PaddleView($("paddles"), app.trainer, {
      onLane: (side) => (side === "left" ? app.actions?.laneLeft() : app.actions?.laneRight()),
    });
  }
}

// -------------------------------------------------------------- vehicles ---

/**
 * Start menu: board a vehicle with its code. Joins the selected route (the first
 * map when the studio is), then boards; a code on another route rejoins there (#55).
 */
function initStartVehicle() {
  // A valid code turns Ride into Board (one main action); a wrong one says why on Ride.
  $("board-code").addEventListener("input", (event) => {
    app.boardCode = normaliseCode(event.target.value).code;
    $("setup-error").textContent = "";
    renderStartMenu();
  });
}

/** Start menu: ride onto the friend's vehicle with the typed code. */
function boardFromMenu() {
  if ($("join").dataset.busy || !app.boardCode) return;
  const routeId = boardingRoute(routesOf(app.info), app.routeId);
  if (routeId) app.routeId = routeId;
  app.pendingBoardCode = app.boardCode;
  // The code is used up by this join: back in the menu, Ride rides again.
  app.boardCode = null;
  $("board-code").value = "";
  renderStartMenu();
  joinRide().catch(joinFailed);
}

/** Ride menu: create or board a vehicle, see its seats, leave it. */
function initVehicle() {
  for (const id of ["vehicle-view", "hud-seats"]) $(id).replaceChildren();
  app.vehicleView = new VehicleView($("vehicle-view"), {
    onCreate: (options) => app.connection.createVehicle(options),
    onBoard: (code) => {
      app.boardingCode = code;
      app.connection.boardVehicle(code);
    },
    onLeave: () => app.connection.leaveVehicle(),
    // Each button offers the other form, also when leaving a vehicle brings back the create form.
    onForm: (form) => {
      $("vehicle-create-open").hidden = form !== "board";
      $("vehicle-board-open").hidden = form === "board";
    },
  });
  app.seatsView = new VehicleView($("hud-seats"), {}, { compact: true });
  // Assigned as properties: the ride's DOM outlives a ride, listeners would pile up.
  const { kind, seats } = app.vehicleView.selects;
  upgradeOnce(kind, { kind: "cards", art: (id) => `img/choices/vehicle-${id}.webp` });
  upgradeOnce(seats, { kind: "seg" });
  // The create form shows from the start, with the vehicles' pictures.
  $("vehicle-create-open").onclick = () => app.vehicleView.showCreate();
  $("vehicle-board-open").onclick = () => app.vehicleView.showBoard();
  app.vehicleView.showCreate();
}

const notCaptain = () => Boolean(app.state?.vehicle) && !isCaptain(app.state.vehicle, app.riderId);

function captainSteersHint() {
  if (now() - app.lastCaptainHintAt < 3) return;
  app.lastCaptainHintAt = now();
  notify(t("ride.captainSteers"));
}

/** Panels, HUD line and energy for the vehicle I'm on (null: none). */
function renderVehicle(vehicle) {
  document.body.classList.toggle("aboard", Boolean(vehicle));
  const riders = app.state?.riders ?? [];
  app.vehicleView?.update(vehicle, app.riderId, riders);
  app.seatsView?.update(vehicle, app.riderId, riders);
  $("vehicle-buttons").hidden = Boolean(vehicle);
  const line = aboardLine(vehicle, app.riderId);
  app.hud.set("vehicle", line ?? "");
  $("hud-vehicle").hidden = !line;
  // Boarding or leaving moves me to the captain's spot: that jump isn't distance ridden.
  if ((vehicle?.id ?? null) !== app.vehicleId) app.capture?.resetRoutePosition();
  if (!vehicle) {
    app.vehicleId = null;
    return;
  }
  if (app.vehicleId !== vehicle.id) {
    app.vehicleId = vehicle.id;
    app.seatEnergy = new SeatEnergy();
    app.lastVehicleAt = now();
  }
  app.vehicleKind = vehicle.kind;
  const time = now();
  app.seatEnergy.add(vehicle, Math.min(1, Math.max(0, time - app.lastVehicleAt)));
  app.lastVehicleAt = time;
}

// --------------------------------------------------------------- invite ---

/** Asks the server for my link's code; riders I blocked can't use it. */
function requestInvite() {
  app.connection?.invite([...app.blocklist.names]);
}

/** The Riders drawer's invite button: the code arrives as an `invite` message. */
function initInvite() {
  app.inviting = null;
  $("invite-friend").addEventListener("click", () => {
    app.inviting = "share"; // i18n-ok (a state)
    requestInvite();
  });
  $("invite-link").addEventListener("focus", (event) => event.target.select());
}

const INVITE_TEXT = Object.freeze({ shared: "invite.shared", copied: "invite.copied", shown: "invite.shown" });

/** My link's code: shares or copies the link, unless only the blocked names changed. */
async function onInviteCode({ code }) {
  if (app.inviting !== "share") return;
  app.inviting = "out"; // i18n-ok (a state)
  const url = inviteUrl({ href: location.href, routeId: app.lastOnRoute?.routeId ?? app.rideRoute.id, code });
  const field = $("invite-link");
  field.value = url;
  field.hidden = false;
  const result = await shareInvite(url, { navigator, touch: matchMedia("(pointer: coarse)").matches, title: t("invite.title") });
  $("invite-status").textContent = t(INVITE_TEXT[result]);
}

/** The code I tried is on another route: restart there and board on joining. */
function boardElsewhere(routeId) {
  if (!routeId || !app.boardingCode || !app.connection) return false;
  const code = app.boardingCode;
  if (!leaveRide()) {
    notify(t("ride.finishToBoard"));
    return true;
  }
  app.routeId = routeId;
  writeSetting(ROUTE_KEY, routeId);
  app.vehicleCode = code;
  renderStartMenu();
  joinRide().catch(joinFailed);
  return true;
}

// -------------------------------------------------------------- workout ---

/** The café workout screen (#77): the workout HUD instead of the ride's, the world behind it. */
function startWorkout() {
  document.body.classList.add("working-out");
  $("workout-hud").hidden = false;
  app.workoutView = new WorkoutStudioView($("workout-hud"));
  app.workoutHeartRate = null;
  // The server drops a joined connection after 120 s of silence: repeat the exercise as a keepalive.
  app.workoutKeepalive = startKeepalive({ send: (exercise, side) => app.connection?.workout(exercise, side), current: () => [app.workout?.currentExercise() ?? null, app.workout?.currentSide() ?? null] });
  app.workoutCue = createCue({
    audioContext: audio.context,
    destination: audio.channels.cues,
    vibrate: navigator.vibrate ? (ms) => navigator.vibrate(ms) : null,
  });
  app.workoutUnsubscribe = app.heartRateMonitor?.on("data", ({ heartRate }) => {
    if (!Number.isFinite(heartRate)) return;
    app.workoutHeartRate = heartRate;
    app.workout?.heartRate(heartRate);
  });
  app.wakeLock.acquire();

  const run = (actions) => runWorkoutActions(actions);
  const togglePause = () => run(app.workout.state === "paused" ? app.workout.resume() : app.workout.pause());
  $("workout-pause").addEventListener("click", togglePause);
  $("workout-skip-block").addEventListener("click", () => run(app.workout.skip()));
  $("workout-end").addEventListener("click", () => run(app.workout.end()));
  $("workout-back").addEventListener("click", () => endRide());
  // After the reconnector gave up: end the workout (its record is kept), or try again.
  $("finish-and-save").addEventListener("click", () => run(app.workout.end()));
  $("keep-trying").addEventListener("click", () => connectionLost(app.connection));
  app.actions = { togglePause, toggleMute };
  app.ride.unbindKeyboard = bindKeyboard(window, app.actions);

  initViews();
  // One loop per workout: it ends with the ride.
  const ride = app.ride;
  const due = frameGate();
  const loop = (time) => {
    if (app.ride !== ride) return;
    requestAnimationFrame(loop);
    if (!due(time)) return;
    workoutFrame();
  };
  requestAnimationFrame(loop);
}

/** The smoother's lane delay: none for my own rider, so steering answers at once (#81). */
const ownLaneNow = (rider) => (rider.id === app.riderId ? 0 : undefined);

/** Carries out what the workout session decided. */
function runWorkoutActions(actions) {
  for (const [kind, value, side] of actions) {
    if (kind === "send") app.connection.workout(value, side);
    else if (kind === "cue") {
      if (app.profile.workoutCues !== false) app.workoutCue?.();
    } else if (kind === "finished") finishWorkout();
  }
}

function workoutFrame() {
  const workout = app.workout;
  if (!workout) return;
  runWorkoutActions(workout.tick());
  const time = now();
  let blockStart = null;
  if (workout.state !== "done") {
    const position = workout.position();
    app.workoutView.render(workoutHudText(position, { state: workout.state, heartRate: app.workoutHeartRate }), blockProgress(position));
    // The next figure's statue glows during rests only (get-ready included); local to this screen.
    app.view3d?.setStatueGlow(app.workoutGym, highlightedFigure(position, app.workoutRowFigures));
    $("workout-pause").textContent = workout.state === "paused" ? t("workout.resume") : t("workout.pause");
    // Paused, the plan clock is frozen: the avatar's idle clip keeps the server's start so it keeps moving.
    if (position.block && workout.state !== "paused") blockStart = time - (position.block.seconds - position.blockRemainingS);
  } else {
    app.view3d?.setStatueGlow(null, null);
  }
  if (app.state && app.viewMode === "3d") {
    // My avatar keeps step with my timer: its exercise and clip start with the block, not when the server echoed it.
    const riders = app.smoother.sample(time).map((rider) => (rider.id === app.riderId ? ownAvatar(rider, workout, blockStart) : rider));
    // Null while the gym's world is rebuilt under its overlay.
    app.view3d?.render({ riders, myId: app.riderId, myCadence: 0, timeS: time, utcSeconds: Date.now() / 1000, colors: themeColors() });
  }
}

/** Stores the history record of the workout so far, if an exercise block was done. @returns {?object} */
function saveWorkoutRecord() {
  const record = app.workout?.record() ?? null;
  if (record) app.history.save(record);
  return record;
}

function finishWorkout() {
  const record = saveWorkoutRecord();
  $("workout-hud").hidden = true;
  $("workout-summary-plan").textContent = app.workoutPlan.name;
  $("workout-summary-none").hidden = Boolean(record);
  $("workout-summary-list").hidden = !record;
  $("workout-summary-title").textContent = t("workout.ended");
  if (record) {
    const text = summaryText(record, app.workoutPlan, { finished: app.workout.completed });
    $("workout-summary-title").textContent = text.title;
    $("workout-summary-worked").textContent = text.worked;
    $("workout-summary-blocks").textContent = text.blocks;
    $("workout-summary-hr").textContent = text.hr;
    $("workout-summary-hr-row").hidden = text.hr === "";
  }
  $("workout-summary").hidden = false;
  $("workout-back").focus();
}

// --------------------------------------------------------------- studio ---

function startStudio({ simulated, setSimPower }) {
  const studio = app.studio;
  $("ride").dataset.mode = "studio";
  nameRoad(app.route.name);
  $("menu-eyebrow").textContent = t("menuDialog.riding", { route: app.route.name });
  $("world-wrap").hidden = false;
  $("sim-panel").hidden = !simulated;

  const renderControls = () => {
    $("studio-erg").setAttribute("aria-pressed", String(studio.erg));
    $("studio-erg").disabled = !studio.canControl;
    $("studio-erg").title = studio.canControl ? t("studio.ergTitle") : t("studio.powerOnlyTitle");
    $("studio-intensity").textContent = `${Math.round(studio.intensity * 100)} %`;
    $("studio-voice").setAttribute("aria-pressed", String(app.coachVoice));
    $("hud-gear-tile").hidden = !app.gearbox || studio.erg;
    $("power-hint").hidden = !simulated || studio.erg;
    $("sim-stepper").hidden = !simulated || studio.erg;
  };
  const adjust = (direction) => {
    if (studio.erg) {
      studio.adjust(direction);
      renderControls();
    } else if (simulated) {
      setSimPower(app.trainer.power + direction * 10);
    }
  };
  $("studio-erg").addEventListener("click", () => {
    studio.setErg(!studio.erg);
    renderControls();
    refreshResistance();
    if (simulated && !studio.erg) setSimPower(app.trainer.power);
  });
  $("studio-intensity-up").addEventListener("click", () => adjust(+1));
  $("studio-intensity-down").addEventListener("click", () => adjust(-1));
  $("studio-voice").hidden = !speech.available;
  $("studio-voice").addEventListener("click", () => {
    app.coachVoice = !app.coachVoice;
    writeSetting(COACH_VOICE_KEY, app.coachVoice ? "on" : "off");
    renderControls();
  });
  renderControls();

  if (isWebGl2Available()) buildStudioWorld();

  app.actions = {
    powerUp: () => adjust(+1),
    powerDown: () => adjust(-1),
    toggleMute,
    shiftUp: () => shift(+1),
    shiftDown: () => shift(-1),
    cycleCamera: () => cycleCamera(),
    toggleMenu: () => toggleMenu(),
    takePhoto: () => takePhoto(),
    closePanels: () => closeTopPanel(),
  };
  app.ride.unbindKeyboard = bindKeyboard(window, app.actions);
}

/**
 * The class is ridden in the valley, inside the studio building. Without a
 * valley on the server, or if its world cannot be built, in the room alone.
 */
function buildStudioWorld() {
  const ride = app.ride;
  const reducedMotion = prefersReducedMotion();
  $("view-note").textContent = t("view.building");
  studioWorld({ routes: routesOf(app.info), biome: app.biome, season: app.season, fetchRouteFile, fetchNetwork: fetchNetworkFile, buildScene: buildPlainScene })
    .then((world) => {
      if (app.ride !== ride) return;
      if (!world) return studioRoomOnly();
      const view = new View3D($("world3d"), $("labels3d"), world.route, world.scene, { weather: weatherToday(), quality: rideLevel(), antialias: worldAntialias(), touch: touchScreen(), onEvent: logWorldEvent, reducedMotion: prefersReducedMotion(), frameLimit: activeFrameLimit });
      view.routes = world.routes;
      view.network = world.network;
      view.camera = new StudioCamera(world.scene.studio, app.state?.room ?? 0, 3, cameraModeOf(readSetting(STUDIO_CAMERA_KEY)), { reducedMotion });
      view.setQuality(rideLevel());
      view.setTimeMode(TIME_MODES.includes(readSetting(TIME_KEY)) ? readSetting(TIME_KEY) : "day");
      app.view3d = view;
      applyMyLook();
      $("view-note").textContent = "";
    })
    .catch((error) => {
      console.error(error);
      if (app.ride === ride) studioRoomOnly();
    });
}

/** The fallback: the training room alone, the glass a flat sky. */
function studioRoomOnly() {
  $("view-note").textContent = "";
  const ride = app.ride;
  load3d().then(() => {
    if (app.ride === ride) studioRoomView();
  }, (error) => {
    console.error(error);
    notify(t("studio.unavailable3d"), "error");
  });
}

function studioRoomView() {
  try {
    const reducedMotion = prefersReducedMotion();
    app.studioView = new StudioView3D($("world3d"), $("labels3d"), { reducedMotion });
    app.studioView.cameraMode = cameraModeOf(readSetting(STUDIO_CAMERA_KEY));
    app.studioView.setQuality(rideLevel());
    applyMyLook();
  } catch (error) {
    console.error(error);
    notify(t("studio.unavailable3d"), "error");
  }
}

/** The riders of the studio scene: my room's in their seats, then the other floors and the road. */
function studioSceneRiders(state) {
  return [...state.riders.map((rider) => ({ ...rider, route: null, studio: { room: state.room, seat: rider.seat } })), ...(state.road_riders ?? [])];
}

/** The coach reads a cue out loud, if the rider wants that. */
function speak(text) {
  if (app.coachVoice) speech.interrupt(text);
}

function updateStudioPanels() {
  const state = app.state;
  const me = state.riders.find((r) => r.id === app.riderId);
  $("studio-room").textContent = state.rooms > 1 ? t("studio.room", { n: state.room + 1, total: state.rooms }) : t("studio.theRoom");
  const board = studioBoard(state.riders, app.riderId);
  for (const list of [$("studio-board"), $("rider-list")]) {
    list.replaceChildren(
      ...board.map((row) => {
        const item = document.createElement("li");
        if (row.me) item.className = "me";
        const name = Object.assign(document.createElement("span"), { className: "board-name", textContent: `${row.rank}. ${row.name}` });
        if (row.isBot) name.append(Object.assign(document.createElement("span"), { className: "badge", textContent: t("panels.bot") }));
        item.append(name, Object.assign(document.createElement("span"), { textContent: row.onTarget }));
        return item;
      }),
    );
  }
  $("studio-on-target").textContent = me?.on_target_pct === null || me?.on_target_pct === undefined ? "–" : `${Math.round(me.on_target_pct)} %`;
  $("studio-kj").textContent = `${Math.round(me?.class_kj ?? 0)} kJ`;
  renderOnline();
  if (app.menuDialog?.isOpen) renderMenuStatus();
  // Files and Strava get the class name once it runs.
  if (state.class.elapsed_s >= 0) app.route.name = `Spin Studio · ${state.class.name}`; // i18n-ok (names files and Strava)
}

function studioFrame() {
  if (nativeRide?.active && app.nativeSyncing) return;
  const studio = app.studio;
  if (!studio.state) return;
  const time = now();
  const riders = studio.state.riders;
  const me = riders.find((r) => r.id === app.riderId);
  const position = studio.position(time);
  const plan = studio.plan;
  const { power, cadence, heartRate } = app.session.freshReading();

  // The coach pedals at the cadence the block asks for.
  const coachCadence = position?.cadence ? (position.cadence[0] + position.cadence[1]) / 2 : 75;
  if (app.view3d) {
    app.view3d.setStudioRooms(studio.state.rooms);
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
    app.view3d.render({ riders: studioSceneRiders(studio.state), myId: app.riderId, myCadence: cadence, timeS: time, colors: { ...themeColors(), accent } });
  } else if (app.studioView) {
    const colors = themeColors();
    const accent = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim();
    app.studioView.render({ riders, myId: app.riderId, myCadence: cadence, coachCadence, timeS: time, colors: { ...colors, accent } });
  }
  if (app.sceneRequests.length) {
    const scene = app.view3d || app.studioView ? grabScene($("world3d")) : null;
    for (const callback of app.sceneRequests.splice(0)) callback(scene);
  }

  // The coach is quiet once the ride is finished.
  const cue = app.finished ? null : studio.newCue(time);
  if (cue) {
    const text = cue.phase === "lobby" ? t("studio.welcome", { name: plan.name, time: formatDuration(cue.startsInS) }) : cue.cue;
    notify(`${INSTRUCTOR.name}: ${text}`, "chat");
    speak(text);
  }

  if (position && plan) {
    const lobby = position.phase === "lobby";
    const countdown = lobby ? position.startsInS : (position.blockRemainingS ?? null);
    $("studio-phase").textContent = lobby ? t("studio.nextClass", { name: plan.name }) : position.phase === "done" ? plan.name : t("studio.block", { name: plan.name, n: position.index + 1, total: plan.segments.length });
    $("studio-cue").textContent = position.cue;
    $("studio-countdown").textContent = countdown === null ? "–" : formatDuration(countdown);
    $("studio-countdown").classList.toggle("soon", countdown !== null && countdown <= 5);
    const next = position.next;
    $("studio-next").textContent = next ? t("studio.next", { cue: next.cue, time: formatDuration(next.duration_s), pct: Math.round(((next.from + next.to) / 2) * 100) }) : "";
    $("studio-class").textContent = plan.name;
    $("studio-class-left").textContent = lobby ? t("studio.startsIn", { time: formatDuration(position.startsInS) }) : position.classRemainingS ? t("studio.left", { time: formatDuration(position.classRemainingS) }) : "";
    drawWorkout($("studio-chart"), { workout: classWorkout(plan), elapsedS: Math.max(0, studio.elapsed(time)), colors: themeColors() });
  }

  const target = studio.targetWatts(time);
  const watts = Math.round(power || 0);
  $("studio-target").textContent = target ?? "–";
  $("studio-power").textContent = watts;
  const onTarget = target !== null && Math.abs(watts - target) <= target * 0.1;
  $("studio-power").classList.toggle("on-target", onTarget);
  $("studio-power").classList.toggle("off-target", target !== null && !onTarget);
  $("studio-cadence").textContent = Number.isFinite(cadence) ? Math.round(cadence) : "–";
  $("studio-cadence-cue").textContent = position?.cadence ? `${position.cadence[0]}–${position.cadence[1]}` : "";
  app.hud.set("hr", Number.isFinite(heartRate) ? Math.round(heartRate) : "–");
  app.hud.set("time", formatDuration(time - app.rideStartedAt));
  app.hud.set("distance", formatDistance(me?.distance ?? 0));
  app.hud.set("avg-speed", averageSpeed(me?.distance ?? 0, time - app.rideStartedAt));
  const silentFor = time - (app.lastTrainerDataAt ?? app.rideStartedAt);
  $("trainer-warning").hidden = silentFor < 5;
}

// --------------------------------------------------------------- finish ---

// ----------------------------------------------------- cafés and lemons ---

/** The day's lemons on `route` (none off the routes); the all-time count carries over from the last route. */
function startLemonHunt(route) {
  const total = app.lemonHunt?.total ?? (Number.parseInt(readSetting(LEMONS_KEY) ?? "", 10) || 0);
  app.lemonHunt = !(app.trainer instanceof HeartRateTrainer) && route && route.id !== OFF_ROUTE_ID && !inBay() ? new LemonHunt({ route, lemons: lemonsFor(route, lemonDay(Date.now())), total }) : null;
  if (!app.lemonHunt) app.lemonTotal = total;
  app.view3d?.setLemons(app.lemonHunt?.lemons);
}

function collectLemons(me) {
  if (!app.lemonHunt) return;
  const picked = app.lemonHunt.update({ routeId: me.route === OFF_ROUTE_ID ? null : (me.route ?? app.route.id), distance: me.distance, lane: me.lane });
  if (!picked.length) return;
  app.lemonsThisRide += picked.length;
  writeSetting(LEMONS_KEY, String(app.lemonHunt.total));
  // An easter egg: a line in the ticker, no counter on the HUD.
  notify(`${tn("lemons.picked", app.lemonsThisRide)} · ${tn("lemons.total", app.lemonHunt.total)}`);
}

function collectCafeStamp(before, after) {
  const cafe = crossedCafe(app.network, before, after, app.rideDistance);
  if (!cafe) return;
  const stamps = stampCafe(loadCafeStamps(browserStorage()), cafe.id, Date.now());
  if (!stamps) return;
  writeSetting(CAFE_STAMPS_KEY, JSON.stringify(stamps));
  notify(cafeStampLine(cafe.name ?? cafe.id, cafeCard(stamps, cafe.id)));
}

// ------------------------------------------------------------ ghost lap ---

/** Never a server rider's id: the server counts from 1. */
const GHOST_ID = -1;

/** Laps on `route` and my best lap there, loaded in the background (none off the routes or on routes that aren't loops). */
function startGhostLap(route) {
  hideGhostGap();
  // Onto the ferry that is part of the route and back onto the route: still the same lap.
  if (app.lapHeld && app.ghostLap && (route?.id === OFF_ROUTE_ID || route === app.ghostLap.run.route)) return;
  if (!route || route.id === OFF_ROUTE_ID || !route.loop) {
    app.ghostLap = null;
    return;
  }
  const lap = { run: new LapRun(route), best: null };
  app.ghostLap = lap;
  const ride = app.ride;
  app.ghosts.best(route.id).then((best) => {
    if (!best || app.ghostLap !== lap || app.ride !== ride) return;
    lap.best = best;
    notify(t("ghost.ready", { time: formatDuration(best.durationS) }));
  });
}

/**
 * Feeds my position to the lap run, keeps finished laps, shows the gap; the
 * ghost rider to draw, or null. Hidden in races and events: there the others count.
 */
function updateGhostLap(me, time) {
  const lap = app.ghostLap;
  if (!lap) return null;
  const clockS = (app.pausedFrom ?? time) - app.rideStartedAt;
  const routeId = me.route === OFF_ROUTE_ID ? null : (me.route ?? app.route.id);
  for (const event of lap.run.update({ routeId, routeM: me.distance, lane: me.lane, clockS, held: app.lapHeld })) {
    if (event.type === "lap") keepLap(event, lap);
  }
  const racing = inRace(app.state?.race, me, app.riderId) || Boolean(app.state?.event?.entered);
  if (!lap.best || !lap.run.riding || racing || app.lapHeld) {
    hideGhostGap();
    return null;
  }
  const elapsedS = clockS - lap.run.startedAtS;
  const reachedS = timeAt(lap.best.trace, me.distance);
  showGhostGap(reachedS === null ? null : elapsedS - reachedS);
  const at = ghostAt(lap.best.trace, elapsedS);
  if (!at) return null;
  return { id: GHOST_ID, name: t("ghost.name"), distance: at.routeM, lane: at.lane, speed: at.speed, power: 0, route: app.route.id, ghost: true };
}

/** A finished lap: kept if it's the best on its route, and then the ghost of the next one. Taps and estimates cannot set lap goals. */
function keepLap(event, lap) {
  if (!countsForProgress(deviceKind(app.trainer))) return;
  noteGoalLap(event);
  const offered = app.ghosts.offer(event);
  app.goalLapSaves?.push(offered);
  offered.then(({ best, previousS }) => {
    if (!best) return;
    if (previousS !== null && app.ghostLap === lap) {
      const line = app.ride?.buddy?.best(app.state?.riders ?? []);
      if (line) notify(line);
    }
    if (app.ghostLap === lap) lap.best = { routeId: event.routeId, durationS: event.durationS, trace: event.trace };
    const time = formatDuration(event.durationS);
    notify(previousS === null ? t("ghost.firstLap", { time }) : t("ghost.newBest", { time, gain: formatLapGap(event.durationS - previousS) }));
  });
}

function showGhostGap(gapS) {
  const pill = $("ghost-gap");
  if (gapS === null) return hideGhostGap();
  const text = t("ghost.gap", { gap: formatLapGap(gapS) });
  if (pill.textContent !== text) pill.textContent = text;
  pill.classList.toggle("ahead", gapS <= -0.05);
  pill.classList.toggle("behind", gapS >= 0.05);
  pill.hidden = false;
}

function hideGhostGap() {
  const pill = $("ghost-gap");
  if (pill) pill.hidden = true;
}

// ----------------------------------------------------------- milestones ---

/** Watches the ride for personal milestones; the totals of earlier rides arrive from the history in the background. */
function startMilestones() {
  let summits;
  try {
    summits = JSON.parse(readSetting(SUMMITS_KEY) ?? "[]");
  } catch {
    summits = [];
  }
  const watch = new MilestoneWatch({ totals: null, unitM: unitMetres(), summits: new Set(Array.isArray(summits) ? summits : []) });
  app.milestones = watch;
  const achievements = new AchievementWatch({ storage: browserStorage(), nowMs: Date.now() });
  app.achievements = achievements;
  const ride = app.ride;
  app.history.list().then((records) => {
    if (app.milestones !== watch || app.ride !== ride) return;
    watch.totals = lifetimeTotals(records);
    achievements.setHistory(achievementSources(records));
  });
}

/** What achievements are worked out from: the kept records, summits, lemons and the server's routes (null until known). */
function achievementSources(records, read = readSetting) {
  let summits;
  try {
    summits = JSON.parse(read(SUMMITS_KEY) ?? "[]");
  } catch {
    summits = [];
  }
  const routes = app.info ? routesOf(app.info).filter((route) => route.kind !== "studio" && route.kind !== "workout") : null;
  return { records, summits: Array.isArray(summits) ? summits : [], lemons: Number.parseInt(read(LEMONS_KEY) ?? "", 10) || 0, routes };
}

/**
 * Latches what the kept rides earned, silently (backdated). `rider` is whose records
 * achievements these are — the finishing rider, whose saves may still land after another
 * rider became active (#115); it defaults to the active rider.
 */
function reconcileAchievements(records, rider = riders.active) {
  const storage = riderStorage(rawStorage, () => rider);
  const read = (key) => {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  };
  const state = loadAchievements(storage);
  const next = reconcile(state, achievementSources(records, read), Date.now());
  if (next !== state) saveAchievements(storage, next);
  // The advent calendar is drawn from the same rides.
  if (rider === riders.active) {
    app.menuRecords = records;
    app.adventEarned = next.earned;
    renderAdventMenu();
    renderSuggestion();
  }
  return next;
}

// -------------------------------------------------------------- account ---

/** The account service on this server (ADR 0032); used only once `/api/info` offers it. */
const accountClient = new AccountClient();

/** One backup per rider: its runs are folded together, however many places ask for one. */
const backups = new Map();

/** Backs rider `id` up to the signed-in account, from their own stores and key. */
function backupFor(id) {
  if (!backups.has(id)) backups.set(id, makeBackup(id));
  return backups.get(id);
}

function makeBackup(id) {
  const storage = riderStorage(rawStorage, () => id);
  const own = rideStores(id);
  return new Backup({
    account: accountClient,
    storage,
    sign: (message, publicKey) => riderKeys(id).sign(message, publicKey),
    history: {
      list: () => own.history.list(),
      save: (record) => own.history.save(record),
      // A ride deleted on another device takes its stream here along, as a delete here does.
      delete: async (rideId) => {
        const deleted = await own.history.delete(rideId);
        if (deleted) await own.streams.delete(rideId);
        return deleted;
      },
    },
    snapshot: () => backupSnapshot({ storage, stores: { history: own.history.store, ghosts: own.ghosts.store, autosave: own.autosave.store }, now: Date.now() }),
    onRides: () => ridesSynced(id),
    adopt: (remotes, accountRiders) => adoptSnapshots({ storage, ghosts: own.ghosts.store, remotes, riders: accountRiders, now: accountClient.serverNow() }),
    onSnapshots: () => snapshotsAdopted(id),
  });
}

/**
 * Another device's profile, look, goals or progress came in (profile/snapshotSync.js): read
 * what is kept in memory again, as a rider switch does, so nothing stale is written back.
 */
function snapshotsAdopted(id) {
  if (id !== riders.active) return;
  if (app.training) refreshWorkoutLibrary(selectedWorkout());
  app.profile = profiles.load();
  loadGoalsState();
  app.coachVoice = readSetting(COACH_VOICE_KEY) === "on";
  // Picks write the hunt's total: it has to include the other devices' lemons.
  const lemons = Number.parseInt(readSetting(LEMONS_KEY) ?? "", 10) || 0;
  if (app.lemonHunt) app.lemonHunt.total = lemons;
  app.lemonTotal = lemons;
  // A ride's watches write their summits and achievements back: they take in the adopted ones.
  if (app.milestones) for (const summit of achievementSources([]).summits) app.milestones.summits.add(summit);
  app.achievements?.reload();
  // The ride screen holds live state: a new language, the setup fields and the look wait for
  // the menu (endRide), so the form's old values aren't saved over the adopted ones meanwhile.
  if (!$("ride").hidden) {
    app.adoptedWhileRiding = true;
    return;
  }
  showAdopted();
}

/** Shows adopted snapshots in the menu: language, setup fields, look and the open profile. */
function showAdopted() {
  app.adoptedWhileRiding = false;
  const language = getLocale();
  initLocale({ storage: browserStorage(), languages: navigator.languages });
  if (getLocale() !== language) relocalise();
  fillSetupFields();
  refreshFtpFields();
  renderRiderSwitcher();
  applyMyLook();
  if (app.profileDialog?.page === "look") renderLook();
  if (app.profileDialog?.isOpen && app.profileData) refreshProfileRides();
  if (app.profileDialog?.page === "goals") renderProfilePlan();
}

/** Rides came from the account, or went because another device deleted them: show what is kept now. */
async function ridesSynced(id) {
  if (id !== riders.active) return;
  if (app.profileDialog?.isOpen && app.profileData) return refreshProfileRides();
  const generation = app.riderGeneration;
  const records = await app.history.list();
  if (generation === app.riderGeneration) reconcileAchievements(records);
}

/**
 * Whether a ride deleted here is deleted from the account too, as the delete dialog says: the
 * active rider is saved to an account that is signed in. Signed out, a delete still waits for
 * the next sign-in (deleteRidesAtAccount), but the dialog promises nothing.
 */
const ridesInAccount = () => Boolean(app.account && backupFor(riders.active).riderId() && !["signedOut", "codeSent"].includes(app.account.state.phase));

/** Rides `ids` were deleted here: delete them at the account too, now or on a later run. */
function deleteRidesAtAccount(ids) {
  if (!app.account || !backupFor(riders.active).riderId()) return;
  backupFor(riders.active).forgetRides(ids);
  app.account.backupNow();
}

/** Starts the account card once the server says it offers accounts; a no-op after that. */
function initAccount() {
  if (app.account || !app.info?.account) return;
  app.account = new AccountFlow({
    client: accountClient,
    backup: () => backupFor(riders.active),
    // Linking signs with the rider key, so make sure there is one (an old profile moves its key here).
    rider: async () => {
      const id = riders.active;
      const own = new ProfileStore({ storage: riderStorage(rawStorage, () => id), keys: riderKeys(id) });
      const profile = await own.ensureKeys(own.load()).catch(() => own.load());
      if (id === riders.active) app.profile = profile;
      return { name: profile.name, publicKey: profile.publicKey };
    },
    passkeys: { available: passkeysAvailable(), create: createPasskey, get: getPasskey },
    lang: getLocale,
    onChange: renderAccountState,
  });
  $("profile-nav-account").hidden = false;
  // A saved rider is backed up on every start too: whatever a failed run missed goes now.
  app.account.refresh().then(() => app.account?.backupNow());
}

const accountEls = () => ({
  signedOut: $("account-signed-out"), signedIn: $("account-signed-in"), emailForm: $("account-email-form"), codeForm: $("account-code-form"),
  passkey: $("account-passkey"), passkeyOr: $("account-passkey-or"), codeSent: $("account-code-sent"), emailSend: $("account-email-send"),
  codeVerify: $("account-code-verify"), codeResend: $("account-code-resend"), saveRider: $("account-save-rider"), backupButton: $("account-backup"),
  passkeyAdd: $("account-passkey-add"), signOut: $("account-sign-out"), deleteGo: $("account-delete-go"), deleteConfirm: $("account-delete-confirm"),
  error: $("account-error"), avatar: $("account-avatar"), who: $("account-who"), since: $("account-since"), riderCard: $("account-rider-card"),
  riderStatus: $("account-rider-status"), riderDetail: $("account-rider-detail"), passkeysSection: $("account-passkeys-section"), passkeyList: $("account-passkeys"),
  methodEmail: $("account-method-email"), note: $("account-note"), heartRateRow: $("account-heart-rate-row"), heartRate: $("account-heart-rate"),
});

/** Draws the account card, the start menu's line and the summary's offer from the flow's state. */
function renderAccountState() {
  const state = app.account?.state ?? { phase: "loading" };
  renderRiderSwitcher();
  $("finish-account").hidden = !app.account || !finishOffer(state);
  if (!app.account) return;
  // A backup that just finished marks its rides in the open ride list.
  if (app.profileDialog?.isOpen && app.profileData && !state.backup?.running) renderProfileRides();
  renderAccountCard(accountEls(), state, {
    passkeys: passkeysAvailable(),
    riderName: app.profile.name || t("rider.title"),
    backedUpAt: backupFor(riders.active).backedUpAt(),
    locale: getLocale(),
    onRemovePasskey: (id) => app.account.removePasskey(id),
  });
}

/** The account card's buttons and forms, wired once. */
function bindAccount() {
  // Consent to backing up heart rate (health data): given and withdrawn only by this tick.
  $("account-heart-rate").addEventListener("change", (event) => {
    if (event.target.checked) app.account?.allowHeartRate();
    else app.account?.withdrawHeartRate();
  });
  $("account-email-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    await app.account?.sendCode($("account-email").value);
    if (app.account?.state.phase === "codeSent") $("account-code").focus();
  });
  const verifyCode = async () => {
    await app.account?.verify($("account-code").value);
    $("account-code").value = "";
    if (app.account?.state.phase === "codeSent") $("account-code").focus();
  };
  $("account-code-form").addEventListener("submit", (event) => {
    event.preventDefault();
    verifyCode();
  });
  // Digits only; the sixth one signs in, so a pasted or autofilled code needs no tap.
  $("account-code").addEventListener("input", () => {
    const digits = $("account-code").value.replace(/\D/g, "").slice(0, 6);
    if (digits !== $("account-code").value) $("account-code").value = digits;
    if (digits.length === 6 && !app.account?.state.busy) verifyCode();
  });
  $("account-code-resend").addEventListener("click", async () => {
    await app.account?.resend();
    $("account-code").focus();
  });
  $("account-code-back").addEventListener("click", () => {
    app.account?.changeEmail();
    $("account-email").focus();
  });
  $("account-passkey").addEventListener("click", () => app.account?.passkeySignIn());
  $("account-passkey-add").addEventListener("click", () =>
    app.account?.addPasskey(t("account.passkeys.defaultName", { date: new Date().toLocaleDateString(getLocale()) })),
  );
  $("account-save-rider").addEventListener("click", () => app.account?.saveRider());
  $("account-backup").addEventListener("click", () => app.account?.backupNow());
  $("account-sign-out").addEventListener("click", () => app.account?.signOut());
  // The confirm sits over the whole menu: Escape (the panel stack) and Cancel close it, back on the button.
  let closeAccountDelete = null;
  const hideAccountDelete = () => {
    closeAccountDelete?.();
    closeAccountDelete = null;
    $("account-delete-confirm").hidden = true;
  };
  $("account-delete").addEventListener("click", () => {
    $("account-delete-confirm").hidden = false;
    closeAccountDelete = panels.push({ close: () => {
      closeAccountDelete = null;
      $("account-delete-confirm").hidden = true;
      $("account-delete").focus();
    } });
    $("account-delete-cancel").focus();
  });
  $("account-delete-cancel").addEventListener("click", () => {
    hideAccountDelete();
    $("account-delete").focus();
  });
  $("account-delete-go").addEventListener("click", async () => {
    await app.account?.deleteAccount();
    hideAccountDelete();
  });
  // From the summary: back to the menu (asking first if the ride isn't saved), then the card.
  $("finish-account-save").addEventListener("click", () => {
    if (leaveRide()) openProfile("account");
  });
  relocaliseHooks.push(renderAccountState);
}

// -------------------------------------------------------------- profile ---

/** The profile dialog over the start menu: the in-game menu's dialog with its own pages. */
function initProfile() {
  const root = $("profile-dialog");
  app.profileDialog = createMenuDialog({
    root,
    stack: panels,
    pages: PROFILE_PAGES,
    // While a delete asks for confirmation, Tab stays in its card.
    focusables: () => focusableIn(app.deleteConfirm?.isOpen ? $("delete-confirm") : $("account-delete-confirm").hidden ? root : $("account-delete-confirm")),
    trapAlso: [$("delete-confirm"), $("account-delete-confirm")],
    onPage: (page) => {
      // A chart on a hidden page has no size: draw it when its page shows.
      if (page === "overview") {
        renderWeeks();
        renderBestPower();
        renderTrainingForm();
        renderProfileFtp();
      }
      if (page === "goals") renderProfilePlan();
      if (page === "look") renderLook();
      else app.lookPreview?.stop();
    },
  });
  app.deleteConfirm = createDeleteConfirm({
    els: {
      root: $("delete-confirm"), title: $("delete-confirm-title"), lines: $("delete-confirm-lines"), tickRow: $("delete-confirm-tick-row"), tick: $("delete-confirm-tick"),
      error: $("delete-confirm-error"), exportButton: $("delete-confirm-export"), cancel: $("delete-confirm-cancel"), go: $("delete-confirm-go"),
    },
    stack: panels,
    fallbackFocus: () => root.querySelector("[data-menu-close]"),
  });
  app.pinDialog = createPinDialog({
    els: {
      root: $("pin-dialog"),
      form: $("pin-dialog-form"),
      title: $("pin-dialog-title"),
      hint: $("pin-dialog-hint"),
      input: $("pin-dialog-input"),
      error: $("pin-dialog-error"),
      cancel: $("pin-dialog-cancel"),
      forgot: $("pin-dialog-forgot"),
      go: $("pin-dialog-go"),
    },
    stack: panels,
    fallbackFocus: () => $("rider-switch"),
  });
  $("pin-set").addEventListener("click", () => changeRiderPin(setPinFlow));
  $("pin-change").addEventListener("click", () => changeRiderPin(changePinFlow));
  $("pin-remove").addEventListener("click", () => changeRiderPin(removePinFlow));
  $("look-stance").addEventListener("click", (event) => {
    const stance = event.target.closest("[data-stance]")?.dataset.stance;
    if (!stance) return;
    app.lookStance = stance;
    for (const button of $("look-stance").querySelectorAll("[data-stance]")) button.setAttribute("aria-pressed", String(button.dataset.stance === stance));
    app.lookPreview?.setStance(stance);
  });
  $("look-surprise").addEventListener("click", () => keepLook(randomChoice(loadAchievements(browserStorage()).earned, Math.random)));
  relocaliseHooks.push(() => app.profileDialog?.page === "look" && renderLook());
  $("profile-export").addEventListener("click", exportProfileData);
  $("profile-delete-all").addEventListener("click", () => deleteProfileData("everything"));
  $("profile-delete-rider").addEventListener("click", () => deleteActiveRider());
  initBoardsForm();
  initGoalForm();
  $("profile-goals-link").addEventListener("click", () => app.profileDialog.open("goals"));
  $("profile-rides-more").addEventListener("click", () => {
    app.profileRidesShown += RIDES_PAGE_SIZE;
    renderProfileRides();
  });
  relocaliseHooks.push(() => {
    if (app.profileDialog.isOpen) renderProfile();
  });
}

// ------------------------------------------------------- my boards page ---

const BOARD_TEXT_MAX = 80;
const BOARD_PREVIEW = { width: 512, height: 256 };
/** CSS width of a thumbnail in the list (the first column of .board-item in styles.css). */
const BOARD_THUMB_CSS_WIDTH = 96;

/** The picture being added: the chosen file, its decoded image and the crop (profile/myBoards.js's model). */
let boardDraft = null;
/** Counts picture picks (and cleared drafts): a decode that finishes after a newer one is dropped. */
let boardPick = 0;

function showBoardError(reason) {
  const error = $("boards-error");
  error.hidden = !reason;
  error.textContent = reason ? t(boardErrorKey(reason), { max: reason === "tooLong" ? BOARD_TEXT_MAX : MAX_BOARDS }) : "";
}

/** The part of the draft picture the crop shows, on a canvas of `size`. */
function croppedDraft(size) {
  const canvas = createCanvas(size.width, size.height);
  const { image, crop } = boardDraft;
  const { sx, sy, sw, sh } = cropWindow(image.width, image.height, crop);
  canvas.getContext("2d").drawImage(image, sx, sy, sw, sh, 0, 0, size.width, size.height);
  return canvas;
}

/** Redraws the crop frame and the board preview (the poster as the ride paints it) from the draft and the text. */
function renderBoardPreview() {
  const preview = $("boards-preview");
  preview.width = BOARD_PREVIEW.width;
  preview.height = BOARD_PREVIEW.height;
  const text = $("boards-text").value.trim();
  const image = boardDraft ? croppedDraft(BOARD_PREVIEW) : null;
  paintPoster(preview.getContext("2d"), { type: "upload", image: image ?? undefined, text }, BOARD_PREVIEW);
  if (!image) return;
  const frame = $("boards-crop-canvas");
  frame.width = BOARD_PREVIEW.width;
  frame.height = BOARD_PREVIEW.height;
  frame.getContext("2d").drawImage(image, 0, 0);
}

function clearBoardDraft() {
  boardPick += 1;
  boardDraft?.image.close?.();
  boardDraft = null;
  $("boards-file").value = "";
  $("boards-text").value = "";
  $("boards-zoom").value = "1";
  $("boards-crop-row").hidden = true;
  renderBoardPreview();
}

async function chooseBoardPicture() {
  // A newer pick, a cleared draft or a rider switch supersedes this one while it decodes.
  const pick = ++boardPick;
  const file = $("boards-file").files[0];
  boardDraft?.image.close?.();
  boardDraft = null;
  $("boards-crop-row").hidden = true;
  showBoardError(null);
  if (file) {
    const image = await createImageBitmap(file).catch(() => null);
    if (pick !== boardPick) return image?.close?.();
    if (image) {
      boardDraft = { file, image, crop: initialCrop() };
      $("boards-zoom").value = "1";
      $("boards-crop-row").hidden = false;
    } else {
      $("boards-file").value = "";
      showBoardError("unreadable");
    }
  }
  renderBoardPreview();
}

function initBoardsForm() {
  $("boards-file").addEventListener("change", chooseBoardPicture);
  $("boards-text").addEventListener("input", renderBoardPreview);
  $("boards-zoom").addEventListener("input", () => {
    if (!boardDraft) return;
    boardDraft.crop = zoomCrop(boardDraft.crop, Number($("boards-zoom").value), { imageW: boardDraft.image.width, imageH: boardDraft.image.height });
    renderBoardPreview();
  });
  const frame = $("boards-crop");
  let last = null;
  frame.addEventListener("pointerdown", (event) => {
    last = { x: event.clientX, y: event.clientY };
    frame.setPointerCapture?.(event.pointerId);
  });
  frame.addEventListener("pointermove", (event) => {
    if (!last || !boardDraft) return;
    const { image } = boardDraft;
    boardDraft.crop = dragCrop(boardDraft.crop, event.clientX - last.x, event.clientY - last.y, { imageW: image.width, imageH: image.height, frameW: frame.clientWidth || BOARD_PREVIEW.width });
    last = { x: event.clientX, y: event.clientY };
    renderBoardPreview();
  });
  for (const type of ["pointerup", "pointercancel"]) frame.addEventListener(type, () => (last = null));
  $("boards-form").addEventListener("submit", (event) => {
    event.preventDefault();
    submitBoardsForm();
  });
  renderBoardPreview();
}

async function submitBoardsForm() {
  // The save uses what the form held when it was sent, and the store of the rider who sent it.
  const generation = app.riderGeneration;
  const boards = app.boards;
  const draft = boardDraft;
  const text = $("boards-text").value;
  const crop = draft ? { ...draft.crop } : null;
  const button = $("boards-add");
  button.disabled = true;
  showBoardError(null);
  try {
    let blob = null;
    if (draft) {
      const prepared = await prepareImage(draft.file, crop);
      if (generation !== app.riderGeneration) return;
      if (!prepared.ok) return showBoardError(prepared.reason);
      blob = prepared.blob;
    }
    const added = await boards.add({ blob, text, crop });
    if (generation !== app.riderGeneration) return;
    if (!added.ok) return showBoardError(added.reason);
    // A picture picked while this one was saved stays in the form.
    if (boardDraft === draft) clearBoardDraft();
  } finally {
    button.disabled = false;
    if (generation === app.riderGeneration) await renderProfileBoards();
  }
}

/**
 * The list of the rider's own boards, each as the poster the ride shows, with a remove button. The count and the rows
 * show as soon as the entries are read; the thumbnails are painted into them afterwards, one by one.
 */
async function renderProfileBoards() {
  const generation = app.riderGeneration;
  const entries = await app.boards.list();
  if (generation !== app.riderGeneration) return;
  const lines = myBoardsLines(entries, { max: MAX_BOARDS });
  $("boards-count").textContent = lines.count;
  $("boards-empty").hidden = !lines.empty;
  $("boards-empty").textContent = lines.empty ?? "";
  $("boards-add").disabled = !lines.canAdd;
  if (!lines.canAdd) showBoardError("full");
  else if ($("boards-error").textContent === t(boardErrorKey("full"), { max: MAX_BOARDS })) showBoardError(null);
  const items = entries.map((entry) => boardItem(entry, generation));
  $("boards-list").replaceChildren(...items.map((item) => item.element));
  await Promise.all(items.map((item) => item.painted));
}

/** A list row for `entry` at once; `painted` resolves when its thumbnail is on the canvas. */
function boardItem(entry, generation) {
  const item = document.createElement("li");
  item.className = "board-item";
  const canvas = document.createElement("canvas");
  canvas.className = "board-canvas";
  const size = thumbSize(BOARD_THUMB_CSS_WIDTH, window.devicePixelRatio || 1);
  canvas.width = size.width;
  canvas.height = size.height;
  const painted = (async () => {
    let image;
    if (entry.blob) {
      try {
        image = await createImageBitmap(entry.blob);
      } catch {
        image = undefined;
      }
    }
    // The row may have been replaced by a newer list meanwhile.
    if (generation === app.riderGeneration && canvas.isConnected !== false) paintPoster(canvas.getContext("2d"), { type: "upload", image, text: entry.text }, size);
    image?.close?.();
  })();
  const remove = textElement("button", t("boards.page.remove"));
  remove.type = "button";
  remove.className = "secondary small";
  const boards = app.boards;
  remove.addEventListener("click", async () => {
    await boards.remove(entry.id);
    if (generation === app.riderGeneration) await renderProfileBoards();
  });
  item.append(canvas, textElement("span", entry.text), remove);
  return { element: item, painted };
}

function changeAudio(change) {
  audio.set(change);
  if (audio.settings.muted || !audio.settings.master || change.spoken === "off") speech.stop();
  // Said once when it is switched on, so the rider knows the voice and its volume.
  else if (change.spoken) speech.interrupt(t("spoken.sample"));
}

function toggleMute() {
  changeAudio({ muted: !audio.settings.muted });
  const control = $("ride-audio").querySelector(".m-switch");
  if (control) control.checked = audio.settings.muted;
  notify(t(audio.settings.muted ? "audio.muted" : "audio.unmuted"));
}

function stopRideAudio() {
  app.rideAudio?.stop();
  app.rideAudio = null;
}

// Follow server ticks, independently of how fast the screen draws. In the
// studio the bike stays put, but breathing and the chain still follow effort.
function updateRideAudio(me, riders) {
  if (!audio.context || !me || document.hidden || app.finished || app.offline || app.pausedFrom !== null) return stopRideAudio();
  app.rideAudio ??= createRideAudio({ context: audio.context, destination: audio.channels.ride, random: Math.random });
  const { power, cadence } = app.session.freshReading();
  const draft = riders && draftInfo(me, riders, app.route);
  app.rideAudio.update({ power, cadence, ftp: app.profile.ftp, speed: riders ? me.speed : 0, savingPercent: draft?.savingPercent });
  if (!riders) return;
  app.rideAudio.checkPass(app.route, me, riders, powerZone(power, app.profile.ftp) === 6);
  if (me.route === OFF_ROUTE_ID || app.workout) return;
  spokenCues().road({ atS: now(), route: app.route, me, riders, marker: markerAhead(app.route, me.distance, MARKER_AHEAD_M), gradePercent: gradeUnder(me) });
}

/** Settings before joining a ride. */
function initSettingsDialog() {
  const renderConnection = bindConnection({
    elements: {
      form: $("intervals-form"), athleteId: $("intervals-athlete"), apiKey: $("intervals-key"), connect: $("intervals-connect"),
      error: $("intervals-error"), linked: $("intervals-linked"), who: $("intervals-who"), auto: $("intervals-auto"), disconnect: $("intervals-disconnect"),
    },
    client: app.intervals.client, storage: ownStorage,
  });
  app.settingsDialog = createMenuDialog({
    root: $("settings-dialog"), stack: panels, pages: ["view", "ride", "sound", "devices", "connections"],
    onPage: (page) => {
      if (page === "connections") renderConnection();
      if (page === "sound") renderAudioControls($("start-audio"), audio.settings, changeAudio, { canSpeak: speech.available });
    },
  });
  $("start-settings-open").addEventListener("click", () => app.settingsDialog.open());
  $("show-cheers").addEventListener("change", (event) => writeSetting(CHEERS_KEY, event.target.checked ? "on" : "off"));
}

/** Opens the profile on `page` and fills it from fresh reads of the stores. */
function openProfile(page) {
  app.profileDialog.open(page);
  return loadProfile();
}

/** Reads the stores again; `keep` keeps the Rides page's paging (after a delete there). */
async function loadProfile(keep) {
  const generation = app.riderGeneration;
  const [records, bests, streamIds] = await Promise.all([app.history.list(), app.ghosts.all(), app.streams.ids()]);
  if (generation !== app.riderGeneration) return;
  // The rides whose every second is kept: they offer their files and a finer curve.
  app.profileStreamIds = new Set(streamIds);
  // Achievements are latched before the data page counts them.
  const achievements = reconcileAchievements(records);
  const items = await inventory(dataSources());
  if (generation !== app.riderGeneration) return;
  app.profileData = { records, bests, items, achievements };
  app.goalData = { records, bests };
  loadGoalsState();
  if (keep !== "rides") app.profileRidesShown = RIDES_PAGE_SIZE;
  app.profileOpenRide = null;
  renderProfile();
  // Focus stays on the Rides page: its first ride, or the close button when none is left.
  if (keep === "rides") ($("profile-rides").querySelector(".profile-ride-summary") ?? $("profile-dialog").querySelector("[data-menu-close]")).focus();
}

/**
 * Draws the open profile again after a background sync changed the rides: the pages that show
 * them, keeping how many rides are shown, the opened one (while it is still there) and focus.
 * The goal form and the other pages stay as they are.
 */
async function refreshProfileRides() {
  const generation = app.riderGeneration;
  const [records, bests, streamIds] = await Promise.all([app.history.list(), app.ghosts.all(), app.streams.ids()]);
  if (generation !== app.riderGeneration || !app.profileData) return;
  app.profileStreamIds = new Set(streamIds);
  const achievements = reconcileAchievements(records);
  const items = await inventory(dataSources());
  if (generation !== app.riderGeneration || !app.profileData) return;
  app.profileData = { records, bests, items, achievements };
  app.goalData = { records, bests };
  if (!records.some((record) => String(record.id) === String(app.profileOpenRide))) app.profileOpenRide = null;
  const focused = document.activeElement?.closest?.("#profile-rides [data-ride]")?.dataset.ride;
  renderProfileOverview();
  renderWeeks();
  renderBestPower();
  renderTrainingForm();
  renderProfileAchievements();
  renderProfileRides();
  renderProfileData();
  if (focused !== undefined) $("profile-rides").querySelector(`[data-ride="${CSS.escape(focused)}"] .profile-ride-summary`)?.focus();
}

function renderProfile() {
  if (!app.profileData) return;
  renderProfileGoals();
  renderProfilePlan();
  renderProfileBoards();
  renderProfileOverview();
  renderProfileAchievements();
  renderWeeks();
  renderBestPower();
  renderTrainingForm();
  renderProfileFtp();
  renderProfileRides();
  renderProfileData();
}

function renderProfileOverview() {
  const { records, bests } = app.profileData;
  const lines = overviewLines({ profile: app.profile, totals: periodTotals(records, Date.now()), bests, routes: routesOf(app.info), locale: getLocale(), unreadable: !historyReadable() });
  $("profile-rider").textContent = lines.rider;
  $("profile-ftp").textContent = lines.ftp;
  const summary = goalsSummary(goalEntries().filter(({ week }) => !week.finished));
  $("profile-goals-link").hidden = !summary;
  $("profile-goals-link").textContent = summary ?? "";
  $("profile-empty").hidden = !lines.empty;
  $("profile-empty").textContent = lines.empty ?? "";
  $("profile-totals-panel").hidden = Boolean(lines.empty);
  $("profile-totals").replaceChildren(...lines.totals.flatMap(({ label, value }) => [textElement("dt", label), textElement("dd", value)]));
  $("profile-bests").replaceChildren(...lines.bests.map((line) => textElement("li", line)));
  $("profile-bests-none").hidden = lines.bests.length > 0;
}

function renderProfileCafes() {
  const names = app.menu?.cafeNames() ?? new Map();
  $("profile-cafes").hidden = !names.size;
  $("profile-cafe-hint").textContent = cafeStampHint();
  renderCafeCards($("profile-cafe-cards"), names, loadCafeStamps(browserStorage()));
}

function renderProfileAchievements() {
  renderProfileCafes();
  const { count, cards } = achievementCards(app.profileData.achievements, { locale: getLocale() });
  $("profile-achievements-count").textContent = count;
  $("profile-achievements").replaceChildren(
    ...cards.map((card) => {
      const item = document.createElement("li");
      item.className = "achievement-card";
      item.dataset.state = card.state;
      item.append(achievementBadge(card.id, { hidden: card.state === "secret" }), textElement("strong", card.name));
      if (card.hint) item.append(textElement("span", card.hint));
      if (card.unlocks) item.append(Object.assign(textElement("span", card.unlocks), { className: "achievement-unlocks" }));
      if (card.date) item.append(textElement("small", card.date));
      return item;
    }),
  );
}

/** An achievement's pin (constant SVG from badges.js, no rider data). */
function achievementBadge(id, options) {
  const badge = document.createElement("span");
  badge.className = "achievement-badge";
  badge.innerHTML = badgeSvg(id, options);
  return badge;
}

/** The last weeks as bars, by riding time or distance. */
function renderWeeks() {
  if (!app.profileData) return;
  const { records } = app.profileData;
  const weeks = weeklyVolume(records, Date.now());
  $("weeks-panel").hidden = !records.some((record) => record.kind !== "workout");
  if (app.weeksLocale !== getLocale()) {
    const value = app.weeksMetric?.value ?? "time";
    app.weeksMetric?.dispose();
    app.weeksLocale = getLocale();
    app.weeksMetric = createChoiceGroup({
      root: $("weeks-metric"), kind: "seg", label: t("profilePage.weeks.by"), value,
      options: [{ id: "time", label: t("profilePage.rides.stat.time") }, { id: "distance", label: t("profilePage.rides.stat.distance") }],
      onPick: renderWeeks,
    });
  }
  const metric = app.weeksMetric.value;
  const texts = weeksTexts(weeks, usualWeek(weeks), metric, { locale: getLocale() });
  const svg = $("weeks-chart");
  const drawn = drawWhenSized(svg, (size) => weeksModel(weeks, size, texts), (chart, model, size) => drawWeeks(chart, model, size, texts.week));
  svg.toggleAttribute("hidden", !drawn);
  $("weeks-metric").hidden = !drawn;
  svg.setAttribute("aria-label", texts.label);
  $("weeks-summary").textContent = drawn ? texts.summary : t("profilePage.weeks.none");
}

/** The best power over the last 90 days, or a sentence while no ride has measured watts. */
function renderBestPower() {
  if (!app.profileData) return;
  const { records } = app.profileData;
  const best = bestPowers(records, Date.now());
  const svg = $("best-power-chart");
  const keyPoints = curveKeyPoints(best?.curve);
  const texts = best && bestPowerTexts(best, keyPoints, { locale: getLocale() });
  const drawn = Boolean(best) && drawWhenSized(svg, (size) => curveModel(best.curve, size), (chart, model, size) => drawCurve(chart, model, size, texts.point));
  $("best-power-panel").hidden = $("weeks-panel").hidden;
  svg.toggleAttribute("hidden", !drawn);
  $("best-power-note").hidden = drawn;
  $("best-power-keys").hidden = !drawn;
  if (!drawn) return;
  svg.setAttribute("aria-label", texts.label);
  $("best-power-keys").replaceChildren(...keyFigures(keyPoints));
}

/** Fitness and fatigue over the weeks, or a sentence while there is too little to chart. */
function renderTrainingForm() {
  if (!app.profileData) return;
  const { records } = app.profileData;
  const form = trainingForm(records, Date.now());
  $("training-form-panel").hidden = records.length === 0;
  $("training-form").hidden = !form;
  $("training-form-note").hidden = Boolean(form);
  if (!form) return;
  const texts = trainingFormTexts(form, { locale: getLocale() });
  for (const part of ["state", "detail", "fitness", "fatigue"]) $(`training-form-${part}`).textContent = texts[part];
  const svg = $("training-form-chart");
  svg.setAttribute("aria-label", texts.label);
  if (!svg.getBoundingClientRect().width) return;
  drawWhenSized(svg, (size) => formModel(form.days, size, texts.date), (chart, model, size) => drawForm(chart, model, size, texts.day));
}

/** FTP over time: set and estimated, or a sentence while there is too little to chart. */
function renderProfileFtp() {
  if (!app.profileData) return;
  const series = ftpSeries(app.profileData.records, Date.now());
  const chart = hasFtpChart(series);
  $("profile-ftp-panel").hidden = app.profileData.records.length === 0;
  $("profile-ftp-chart").hidden = !chart;
  $("profile-ftp-legend").hidden = !chart;
  $("profile-ftp-note").hidden = chart;
  if (!chart) return;
  const canvas = $("profile-ftp-chart");
  canvas.setAttribute("aria-label", ftpChartLabel(series));
  if (!canvas.clientWidth) return;
  const { ctx, width, height } = prepareCanvas(canvas);
  const css = getComputedStyle($("profile-dialog"));
  const read = (name) => css.getPropertyValue(name).trim();
  paintFtpChart(ctx, ftpChartModel(series, width, height, { locale: getLocale() }), { ...themeColors(), set: read("--ftp-set"), estimate: read("--ftp-estimate"), surface: read("--surface") });
}

/** False when the ride history couldn't be read (the list then says so instead of "no rides yet"). */
function historyReadable() {
  return app.profileData.items.find((entry) => entry.id === "rides")?.readable !== false;
}

/** The Rides page: the newest rides, each opening its splits and power curve. */
function renderProfileRides() {
  const { records } = app.profileData;
  const shown = records.slice(0, app.profileRidesShown);
  const rows = rideRows(shown, rideChoices(), { locale: getLocale() });
  $("profile-rides-empty").hidden = records.length > 0;
  $("profile-rides-empty").textContent = historyReadable() ? t("profilePage.rides.empty") : t("profilePage.unreadable");
  $("profile-rides-more").hidden = records.length <= shown.length;
  // Rides the rider's account holds get a cloud (ADR 0032).
  const backedUp = app.account ? backupFor(riders.active).backedUpRides() : new Set();
  $("profile-rides").replaceChildren(...rows.map((row, i) => profileRideItem(row, shown[i], backedUp.has(String(row.id)))));
}

/** A ride as a card: the date tile, route and start, its figures, and the detail when opened. */
function profileRideItem(row, record, backedUp = false) {
  const open = app.profileOpenRide === row.id;
  const item = document.createElement("li");
  item.className = "profile-ride";
  item.classList.toggle("open", open);
  const summary = document.createElement("button");
  summary.type = "button";
  summary.className = "profile-ride-summary";
  summary.setAttribute("aria-expanded", String(open));

  const tile = document.createElement("span");
  tile.className = "profile-ride-date";
  tile.setAttribute("aria-hidden", "true");
  tile.append(textElement("strong", row.day), textElement("span", row.month));

  const heading = document.createElement("span");
  heading.className = "profile-ride-heading";
  const title = document.createElement("span");
  title.className = "profile-ride-title";
  const name = textElement("span", row.route);
  name.className = "profile-ride-name";
  title.append(name);
  if (row.device) {
    const icon = document.querySelector(`.mode-card[data-mode="${row.device === "paddle" ? "paddles" : row.device}"] svg`)?.cloneNode(true);
    if (icon) {
      icon.setAttribute("role", "img");
      icon.setAttribute("aria-label", row.device === "hr" ? t("hrPower.badge") : row.device === "paddle" ? t("devices.paddlesLabel") : t("start.simulator"));
      icon.removeAttribute("aria-hidden");
      title.append(icon);
    }
  }
  if (backedUp) {
    const cloud = document.createElement("span");
    cloud.className = "ride-backed-up";
    cloud.setAttribute("role", "img");
    cloud.setAttribute("aria-label", t("account.rideBackedUp"));
    cloud.title = t("account.rideBackedUp");
    title.append(cloud);
  }
  const when = textElement("span", row.when);
  when.className = "profile-ride-when";
  heading.append(title, when);

  const stats = document.createElement("span");
  stats.className = "profile-ride-stats";
  stats.append(...row.stats.map(({ label, value }) => {
    const cell = document.createElement("span");
    cell.className = "profile-ride-stat";
    cell.append(textElement("strong", value), textElement("span", label));
    return cell;
  }));

  const chevron = document.createElement("span");
  chevron.className = "profile-ride-chevron";
  chevron.setAttribute("aria-hidden", "true");

  summary.append(tile, heading, stats, chevron);
  summary.addEventListener("click", () => {
    app.profileOpenRide = open ? null : row.id;
    renderProfileRides();
    $("profile-rides").querySelector(`[data-ride="${CSS.escape(row.id)}"] .profile-ride-summary`)?.focus();
  });
  item.dataset.ride = row.id;
  item.append(summary);
  if (open) item.append(profileRideDetail(record));
  return item;
}

/** A power curve's key figures: "5 min 280 W". */
function keyFigures(keyPoints) {
  return keyPoints.map(({ label, watts }) => {
    const key = textElement("span", `${label} `);
    key.append(textElement("strong", watts));
    return key;
  });
}

/** An opened ride: its other figures as tiles, best power as bars, the splits, and deleting. */
function profileRideDetail(record) {
  const detail = document.createElement("div");
  detail.className = "profile-ride-detail";
  const extras = rideExtras(record);
  if (extras.length) {
    const tiles = document.createElement("div");
    tiles.className = "profile-ride-tiles";
    tiles.append(...extras.map(({ label, value }) => {
      const tile = document.createElement("div");
      tile.className = "profile-ride-tile";
      tile.append(textElement("span", label), textElement("strong", value));
      return tile;
    }));
    detail.append(tiles);
  }
  const hasStream = app.profileStreamIds?.has(String(record.id)) ?? false;
  // With its stream: the ride over time, and the power curve at every duration from 1 s.
  const timeline = hasStream ? chartSection("profilePage.rides.timeline", "profilePage.rides.timelineLabel") : null;
  if (timeline) {
    timeline.section.hidden = true;
    detail.append(timeline.section);
  }
  const zones = document.createElement("section");
  zones.className = "profile-ride-section zone-times";
  zones.hidden = true;
  const zoneList = document.createElement("ol");
  zones.append(textElement("h3", t("zones.title")), zoneList);
  const curve = chartSection("profilePage.rides.curve", "profilePage.rides.curveLabel");
  const keys = document.createElement("p");
  keys.className = "profile-ride-keys";
  curve.section.append(keys);
  const showCurve = (points) => {
    const drawn = drawWhenSized(curve.svg, (size) => curveModel(points, size), drawCurve);
    curve.section.hidden = !drawn;
    keys.replaceChildren(...keyFigures(curveKeyPoints(points)));
  };
  if (curveModel(record.curve, { width: 600, height: 200 })) {
    detail.append(curve.section);
    showCurve(record.curve);
  }
  if (hasStream) {
    rideRecording(record.id).then((recording) => {
      if (!recording || !detail.isConnected) return;
      const legend = timelineLegend(recording);
      timeline.section.append(legend);
      timeline.section.hidden = !drawWhenSized(timeline.svg, (size) => timelineModel(recording, size), (svg, model, size) =>
        drawTimeline(svg, model, size, { elevationText: formatElevation, averageText: (watts) => t("profilePage.rides.average", { watts }) }),
      );
      if (!curve.section.isConnected) timeline.section.after(curve.section);
      timeline.section.after(zones);
      renderZoneTimes(zones, zoneList, countsForProgress(record.device) ? timeInZones(recording.samples, recording.pauses, record.ftp) : null, record.ftp);
      showCurve(bestEfforts(recording.samples, recording.pauses, CHART_DURATIONS));
    });
  }
  // One split is the whole ride again: the table needs two (splitsView.js).
  if (record.splits?.length > 1) {
    const section = document.createElement("section");
    section.className = "profile-ride-section";
    const splits = document.createElement("table");
    splits.className = "splits";
    renderSplits(splits, record.splits, unitMetres());
    const scroller = document.createElement("div");
    scroller.className = "profile-splits";
    scroller.append(splits);
    section.append(textElement("h3", t("profilePage.rides.splits")), scroller);
    detail.append(section);
  }
  const formats = hasStream ? rideFileFormats(record) : [];
  if (formats.length) {
    const files = document.createElement("section");
    files.className = "profile-ride-section profile-ride-files";
    const buttons = document.createElement("div");
    buttons.className = "profile-ride-file-buttons";
    buttons.append(...formats.map((format) => {
      const button = textElement("button", `.${format}`); // i18n-ok (a file format)
      button.type = "button";
      button.className = "secondary small";
      button.setAttribute("aria-label", t("profilePage.rides.fileLabel", { format: format.toUpperCase() }));
      button.addEventListener("click", async () => {
        problem.hidden = await downloadRideFile(record, format);
      });
      return button;
    }));
    // Shown where the rider looks: the ride HUD's notices aren't on screen in the profile.
    const problem = textElement("p", t("profilePage.rides.fileMissing"));
    problem.className = "error";
    problem.setAttribute("role", "alert");
    problem.hidden = true;
    files.append(textElement("h3", t("profilePage.rides.files")), buttons, problem);
    detail.append(files);
  }
  if (hasStream && canSend(record) && loadConnection(browserStorage())) {
    const send = document.createElement("section");
    send.className = "profile-ride-section intervals-send";
    send.setAttribute("aria-label", t("intervals.title"));
    mountSend({ root: send, uploads: app.intervals, rideId: String(record.id), makeFile: () => pastRideFit(record) });
    detail.append(send);
  }
  const remove = textElement("button", t("profilePage.delete.ride.action"));
  remove.type = "button";
  remove.className = "profile-ride-remove";
  remove.addEventListener("click", () => deleteRide(record));
  detail.append(remove);
  return detail;
}

/** A ride chart's section: its heading and an SVG described for screen readers. */
function chartSection(headingKey, labelKey) {
  const section = document.createElement("section");
  section.className = "profile-ride-section";
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "ride-chart");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", t(labelKey));
  section.append(textElement("h3", t(headingKey)), svg);
  return { section, svg };
}

/** Each chart's latest way of drawing itself, for its one size watcher. */
const chartPainters = new WeakMap();

/**
 * Draws a chart once it is on the page, at the width it has there (a phone's or a desktop's),
 * and again when that width changes; a later call (finer data) replaces what it draws.
 * False when there is nothing to draw.
 */
function drawWhenSized(svg, modelOf, draw) {
  if (!modelOf({ width: 600, height: 200 })) return false;
  const paint = (width = Math.round(svg.getBoundingClientRect().width) || 600) => {
    const size = { width, height: width < 480 ? 180 : 210 };
    const model = modelOf(size);
    if (model) draw(svg, model, size);
  };
  const watched = chartPainters.has(svg);
  chartPainters.set(svg, paint);
  requestAnimationFrame(() => chartPainters.get(svg)());
  if (!watched && typeof ResizeObserver === "function") {
    let lastWidth = 0;
    new ResizeObserver(([entry]) => {
      const width = Math.round(entry.contentRect.width);
      if (width && lastWidth && width !== lastWidth) chartPainters.get(svg)(width);
      lastWidth = width || lastWidth;
    }).observe(svg);
  }
  return true;
}

/** What the ride chart shows, as a legend: power always, heart rate and elevation when recorded. */
function timelineLegend(recording) {
  const legend = document.createElement("p");
  legend.className = "ride-chart-legend";
  const has = (field) => recording.samples.some((sample) => sample[field] !== null && sample[field] !== undefined);
  const items = [["power", "profilePage.rides.legend.power"], ["heart", "profilePage.rides.legend.heartRate", "heartRate"], ["elevation", "profilePage.rides.legend.elevation", "elevation"]];
  legend.append(...items.filter(([, , field]) => !field || has(field)).map(([kind, key]) => {
    const item = textElement("span", t(key));
    item.className = `legend-${kind}`;
    return item;
  }));
  return legend;
}

/** The decoded stream of ride `id`, or null; the last one is kept, as an opened ride asks twice. */
function rideRecording(id) {
  if (app.openedStream?.id !== id) app.openedStream = { id, recording: app.streams.get(id) };
  return app.openedStream.recording;
}

/** A past ride's FIT file for Intervals.icu; null when its stream can't be read. */
async function pastRideFit(record) {
  const recording = await rideRecording(record.id);
  if (!recording) return null;
  const routes = rideChoices();
  const { bytes, name: fileName } = rideFile("fit", record, recording, routes);
  return { bytes, fileName, name: `OpenRadlr · ${routeName(record.routeId, routes)}` }; // i18n-ok (names the activity)
}

/** Saves one file of a past ride, made again from its stream; false when the stream can't be read. */
async function downloadRideFile(record, format) {
  const recording = await rideRecording(record.id);
  if (!recording) return false;
  const file = rideFile(format, record, recording, rideChoices());
  saveFiles([{ blob: new Blob([file.bytes], { type: file.type }), name: file.name }]);
  return true;
}

async function deleteRide(record) {
  const date = rideRows([record], [], { locale: getLocale() })[0].date;
  let tried = false;
  await app.deleteConfirm.ask({
    texts: deleteTexts("ride", { date, account: ridesInAccount() }),
    onConfirm: async () => {
      tried = true;
      const deleted = await app.history.delete(record.id);
      // Its stream goes with it; one left over would only take room.
      if (deleted) await app.streams.delete(record.id);
      if (deleted) deleteRidesAtAccount([String(record.id)]);
      return deleted;
    },
  });
  if (tried) await loadProfile("rides");
}

// ---------------------------------------------------------------- goals ---

/** The season goals as stored (profile/seasonGoals.js); unreadable storage is no goals. */
function loadGoalsState() {
  app.goals = loadGoals(browserStorage());
  return app.goals;
}

/** Stores the goals and takes them on; false, keeping the last stored ones, when storage refuses. */
function saveGoalsState(state) {
  if (!saveGoals(browserStorage(), state)) return false;
  app.goals = state;
  renderSuggestion();
  return true;
}

/**
 * Each goal with this week (`goalWeek`) from the rides and best laps in `app.goalData`;
 * a lap goal's Monday best is stored the first time a week is read. `live` is the ride in progress.
 */
function goalEntries(nowMs = Date.now(), live = null) {
  const { records = [], bests = [] } = app.goalData ?? {};
  const bestOf = (goal) => bests.find((best) => best.routeId === goal.routeId) ?? null;
  const goals = app.goals.goals.map((goal) => refreshWeekBest(goal, bestOf(goal), nowMs));
  if (goals.some((goal, i) => goal !== app.goals.goals[i])) saveGoalsState({ ...app.goals, goals });
  return goals.map((goal) => ({
    goal,
    week: goalWeek(goal, { records, best: bestOf(goal), rhythmStartMs: app.goals.rhythmStartMs, nowMs, live: live && { ...live, lapS: live.laps?.get(goal.routeId) ?? null } }),
  }));
}

/**
 * At ride start: the goals and the rides and best laps their weeks come from, read
 * in the background; the menu offers its Goals page once they are in.
 */
function startGoals() {
  loadGoalsState();
  app.goalData = null;
  app.goalLive = null;
  app.goalLaps = new Map();
  app.goalBoardPlan = null;
  app.goalRideAt = 0;
  app.view3d?.setGoalPlan([]);
  app.goalLapSaves = [];
  app.historySave = null;
  const ride = app.ride;
  Promise.all([app.history.list(), app.ghosts.all()]).then(([records, bests]) => {
    if (app.ride !== ride) return;
    app.goalData = { records, bests };
    app.menuDialog?.refreshPages(menuPages());
  });
}

/** A lap finished in this ride: it counts for a lap goal on its route this week. */
function noteGoalLap(event) {
  const fastest = app.goalLaps?.get(event.routeId) ?? Infinity;
  app.goalLaps?.set(event.routeId, Math.min(fastest, event.durationS));
  app.goalLive = null;
}

/** This week of each active goal with the ride so far, recomputed at most once a second. */
function liveGoals() {
  if (!app.goalData || !app.recorder || !app.goalLaps) return [];
  const at = Date.now();
  if (!app.goalLive || at - app.goalLive.at >= 1000) {
    const { distanceM, durationS, elevationGainM } = app.recorder.totals();
    // Taps and estimates count for no goal: the week shows without them.
    const live = !countsForProgress(deviceKind(app.trainer)) ? null : { distanceM, durationS, elevationGainM, laps: app.goalLaps };
    app.goalLive = { at, entries: goalEntries(at, live).filter(({ week }) => !week.finished) };
  }
  return app.goalLive.entries;
}

/** The info card's goal line: this week's open goals one at a time, most relevant first; none in a race or event. */
function renderGoalLine() {
  const me = myRider(app.state?.riders ?? []);
  const racing = inRace(app.state?.race, me, app.riderId) || Boolean(app.state?.event?.entered);
  const line = rotatingGoal(hudGoalLines(liveGoals(), { routeId: app.route?.id ?? null, racing }), Date.now());
  app.hud.set("goal", line ?? "");
  for (const element of document.querySelectorAll(".hud-goal")) element.hidden = line === null;
  updateGoalBoards(me, racing);
}

/**
 * The goal boards in the world (ride/goalBoards.js): planned from this week's goals once they are read, for the view
 * and the route of the moment (a season change builds a new view, a turn puts my rider on another route: either plans
 * again), taken down in a race or event; the ride's pace goes to the view once a second while any are planned.
 */
function updateGoalBoards(me, racing) {
  // The 3D view, or the Video view's overlay (#174): both take the same goal plan.
  const view = app.view3d ?? (app.viewMode === "video" ? app.videoOverlay : null);
  if (!view) return;
  const routeId = app.route?.id ?? null;
  if (racing || !app.route?.length) {
    if (app.goalBoardPlan) view.setGoalPlan([]);
    app.goalBoardPlan = null;
    return;
  }
  if (app.goalBoardPlan?.view !== view || app.goalBoardPlan.routeId !== routeId) {
    if (!app.goalData || !app.recorder) return;
    const entries = goalEntries().filter(({ week }) => !week.finished);
    const planned = planGoalBoards(entries, { routeId, routeLength: app.route.length });
    app.goalSheet ??= createGoalSheet(createCanvas);
    view.onGoalPoster = (slot, text) => {
      if (app.goalSheet.paint(slot, text)) view.setGoalPosters(app.goalSheet.canvas);
    };
    // A new view gets the sheet as painted so far: the posters it already shows are not painted again.
    view.setGoalPosters(app.goalSheet.canvas);
    view.setGoalPlan(planned);
    app.goalBoardPlan = { view, routeId, boards: planned.length };
    app.goalRideAt = 0;
  }
  if (!app.goalBoardPlan.boards) return;
  const at = Date.now();
  if (app.goalRideAt && at - app.goalRideAt < 1000) return;
  app.goalRideAt = at;
  const { distanceM, durationS, elevationGainM } = app.recorder.totals();
  view.setGoalRide({ rideM: distanceM, durationS, elevationGainM, speedMps: me?.speed ?? 0 });
}

/**
 * The finish screen's goal line: this week as it stood at ride start against the
 * same week once the ride and any new best lap are saved. Hidden when nothing changed.
 */
async function showFinishGoals() {
  const line = $("finish-goals");
  line.hidden = true;
  app.finishGoals = null;
  if (!app.goalData) return;
  const ride = app.ride;
  const nowMs = Date.now();
  const before = goalEntries(nowMs).filter(({ week }) => !week.finished);
  await Promise.allSettled([app.historySave, ...(app.goalLapSaves ?? [])]);
  const read = await Promise.all([app.history.list(), app.ghosts.all()]).catch(() => null);
  if (!read || app.ride !== ride) return;
  const [records, bests] = read;
  app.goalData = { records, bests };
  const after = goalEntries(nowMs);
  app.finishGoals = { before, after };
  const text = finishGoalLine(before, after, { routes: routesOf(app.info) });
  line.textContent = text ?? "";
  line.hidden = !text;
  // An image drawn before the saves were in gets its goal line now.
  if (app.summaryDrawn && summaryGoalLine()) refreshSummaryImage();
}

/** The summary image's goal line by the rider's setting, once the finish knows what the ride changed. */
function summaryGoalLine() {
  if (!app.finishGoals) return null;
  return imageGoalLine(app.finishGoals.before, app.finishGoals.after, app.goals.image, { routes: routesOf(app.info), locale: getLocale() });
}

/** The in-game menu's Goals page: this week's steps with the ride so far, no edit buttons. */
function renderMenuGoals() {
  const routes = routesOf(app.info);
  $("menu-goals").replaceChildren(...liveGoals().map((entry) => goalCardElement(entry, routes, { edit: false })));
}

function renderProfilePlan() {
  $("profile-plan-error").hidden = true;
  renderPlan($("profile-plan"), trainingPlan, {
    confirmLeave: (options) => app.deleteConfirm.ask(options),
  });
}

/** The profile's Goals page: a card per goal, the form when open. */
function renderProfileGoals() {
  const now = Date.now();
  const entries = goalEntries(now);
  const routes = routesOf(app.info);
  $("profile-goals").replaceChildren(...entries.map((entry) => goalCardElement(entry, routes)));
  $("profile-goals-empty").hidden = entries.length > 0;
  $("goal-image-row").hidden = entries.length === 0;
  $("goal-image").value = app.goals.image;
  $("profile-goal-new").hidden = !$("goal-form").hidden || activeGoals(app.goals, now).length >= MAX_GOALS;
}

function goalCardElement({ goal, week }, routes, { edit = true } = {}) {
  const card = goalCard(goal, week, { routes, locale: getLocale() });
  const item = document.createElement("li");
  item.className = "goal-card";
  const title = textElement("span", card.title);
  title.className = "goal-card-title";
  const progress = textElement("span", card.progress);
  progress.className = "goal-card-progress";
  const bar = document.createElement("div");
  bar.className = "progress";
  const fill = document.createElement("span");
  fill.style.width = `${Math.round(card.fraction * 100)}%`;
  bar.append(fill);
  item.append(title, progress, bar);
  if (card.week) {
    const line = textElement("p", card.week);
    line.className = card.done ? "goal-card-week done" : "goal-card-week";
    item.append(line);
  }
  if (card.note) {
    const note = textElement("p", card.note);
    note.className = "m-hint goal-card-note";
    item.append(note);
  }
  const actions = document.createElement("div");
  actions.className = "goal-card-actions";
  if (!week.finished) {
    const change = textElement("button", t("goals.change"));
    change.type = "button";
    change.className = "m-btn m-small";
    change.setAttribute("aria-label", `${t("goals.change")}: ${card.title}`);
    change.addEventListener("click", () => openGoalForm(goal));
    actions.append(change);
  }
  const remove = textElement("button", t("goals.remove"));
  remove.type = "button";
  remove.className = "m-btn m-small m-danger";
  remove.setAttribute("aria-label", `${t("goals.remove")}: ${card.title}`);
  remove.addEventListener("click", () => removeGoalAsked(goal, card.title));
  actions.append(remove);
  if (edit) item.append(actions);
  return item;
}

async function removeGoalAsked(goal, title) {
  let removed = false;
  await app.deleteConfirm.ask({
    texts: deleteTexts("goal", { title }),
    onConfirm: async () => {
      removed = saveGoalsState(removeGoal(app.goals, goal.id));
      return removed;
    },
  });
  if (!removed) return;
  await loadProfile();
  $("profile-goal-new").focus();
}

const GOAL_END_KEYS = { winter: "goals.end.winter", weeks8: "goals.end.weeks8", weeks12: "goals.end.weeks12", yearEnd: "goals.end.yearEnd" };

/** The goal form's choices, shown as the menu kit's controls over their selects. */
const goalChoices = {};

function initGoalForm() {
  for (const [id, kind] of [["goal-kind", "cards"], ["goal-metric", "seg"], ["goal-route", "cards"], ["goal-end", "cards"], ["goal-image", "cards"]]) {
    goalChoices[id] = upgradeSelect($(id), { kind });
  }
  $("profile-goal-new").addEventListener("click", () => openGoalForm(null));
  $("goal-cancel").addEventListener("click", closeGoalForm);
  $("goal-kind").addEventListener("change", syncGoalForm);
  $("goal-metric").addEventListener("change", syncGoalForm);
  $("goal-end").addEventListener("change", syncGoalForm);
  $("goal-image").addEventListener("change", () => {
    if (!saveGoalsState({ ...app.goals, image: $("goal-image").value })) $("goal-image").value = app.goals.image;
  });
  $("goal-form").addEventListener("submit", (event) => {
    event.preventDefault();
    submitGoalForm();
  });
}

/** Opens the form for a new goal, or filled in to change `goal`. */
function openGoalForm(goal) {
  const form = $("goal-form");
  form.dataset.goalId = goal?.id ?? "";
  $("goal-form-title").textContent = t(goal ? "goals.form.change" : "goals.form.new");
  const now = Date.now();
  const presets = endPresets(now);
  const dayMonth = (ms) => new Date(ms).toLocaleDateString(getLocale(), { day: "numeric", month: "long" });
  $("goal-end").replaceChildren(
    ...presets.map((preset) => new Option(`${t(GOAL_END_KEYS[preset.id])} · ${dayMonth(preset.endMs)}`, preset.id)),
    new Option(t("goals.end.date"), "date"),
  );
  const { bests = [] } = app.goalData ?? {};
  const routes = routesOf(app.info);
  $("goal-route").replaceChildren(...bests.map((best) => new Option(routes.find((route) => route.id === best.routeId)?.name ?? best.routeId, best.routeId)));
  $("goal-kind").value = goal?.kind ?? "total";
  $("goal-metric").value = goal?.metric ?? "distance";
  if (goal?.routeId) $("goal-route").value = goal.routeId;
  $("goal-target").value = goal ? goalTargetText(goal) : "";
  const preset = goal && presets.find((entry) => entry.endMs === goal.endMs);
  $("goal-end").value = !goal ? "winter" : preset ? preset.id : "date";
  $("goal-date").value = goal ? isoDate(goal.endMs) : isoDate(now + 8 * 7 * 86_400_000);
  $("goal-form-error").hidden = true;
  form.hidden = false;
  syncGoalForm();
  renderProfileGoals();
  goalChoices["goal-kind"].focus();
}

function closeGoalForm() {
  $("goal-form").hidden = true;
  renderProfileGoals();
  $("profile-goal-new").focus();
}

/** Shows the fields the kind needs, and the target's unit. */
function syncGoalForm() {
  const kind = $("goal-kind").value;
  // A long ride is distance or time; climbing is a total only.
  $("goal-metric").querySelector('option[value="climb"]').hidden = kind === "long";
  if (kind === "long" && $("goal-metric").value === "climb") $("goal-metric").value = "distance";
  $("goal-metric-row").hidden = kind === "lap";
  $("goal-route-row").hidden = kind !== "lap" || $("goal-route").options.length === 0;
  $("goal-no-routes").hidden = kind !== "lap" || $("goal-route").options.length > 0;
  $("goal-date-row").hidden = $("goal-end").value !== "date";
  const metric = kind === "lap" ? "lap" : $("goal-metric").value;
  $("goal-target-unit").textContent = { distance: distanceUnit(), time: "h", climb: elevationUnit(), lap: "m:ss" }[metric];
}

/** A goal's target as the form shows it, in the rider's units. */
function goalTargetText(goal) {
  if (goal.kind === "lap") return formatDuration(goal.target);
  if (goal.metric === "distance") return String(Math.round((goal.target / unitMetres()) * 10) / 10);
  if (goal.metric === "climb") return String(Math.round(goal.target / unitHeightMetres()));
  return String(Math.round((goal.target / 3600) * 100) / 100);
}

function isoDate(ms) {
  const date = new Date(ms);
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function submitGoalForm() {
  const now = Date.now();
  const id = $("goal-form").dataset.goalId;
  const end = $("goal-end").value;
  const fields = {
    id: id || undefined,
    kind: $("goal-kind").value,
    metric: $("goal-metric").value,
    target: $("goal-target").value,
    routeId: $("goal-route").value,
    endPreset: end === "date" ? "" : end,
    endDate: $("goal-date").value,
  };
  const { records = [], bests = [] } = app.goalData ?? {};
  const activeCount = activeGoals(app.goals, now).filter((goal) => goal.id !== id).length;
  const result = parseGoalForm(fields, { nowMs: now, records, bests, activeCount });
  if (result.error) {
    $("goal-form-error").textContent = result.message;
    $("goal-form-error").hidden = false;
    return;
  }
  if (!saveGoalsState(id ? replaceGoal(app.goals, result.goal) : addGoal(app.goals, result.goal, now))) {
    $("goal-form-error").textContent = t("goals.error.save");
    $("goal-form-error").hidden = false;
    return;
  }
  $("goal-form").hidden = true;
  loadProfile().then(() => $("profile-goal-new").focus());
}

/** localStorage and the raw IndexedDB stores, for profile/localData.js. */
function dataSources() {
  return { storage: browserStorage(), deviceStorage: deviceStorage(rawStorage), stores: { history: app.history.store, ghosts: app.ghosts.store, autosave: app.autosave.store, streams: app.streams.store, boards: app.boards.store, gpx: app.gpx.store } };
}

/** The "Your data" page: each item with its count, export and delete. */
function renderProfileData() {
  renderPinSettings();
  const { items } = app.profileData;
  const rows = dataRows(items);
  $("profile-data").replaceChildren(...rows.map((row) => {
    const item = document.createElement("li");
    item.className = "profile-data-row";
    const name = textElement("span", row.name);
    name.className = "profile-data-name";
    const count = textElement("span", row.count);
    count.className = "profile-data-count";
    const label = document.createElement("div");
    label.className = "profile-data-label";
    label.append(name, count);
    item.append(label);
    if (row.canDelete) {
      const remove = textElement("button", row.action);
      remove.type = "button";
      remove.className = "m-btn m-small m-danger";
      remove.setAttribute("aria-label", row.actionLabel);
      remove.addEventListener("click", () => deleteProfileData(row.id));
      item.append(remove);
    }
    const detail = textElement("span", row.detail);
    detail.className = "profile-data-detail";
    item.append(detail);
    return item;
  }));
  const anyReadable = items.some((entry) => entry.readable);
  $("profile-export").disabled = !anyReadable;
  $("profile-delete-all").disabled = !items.every((entry) => entry.readable);
  $("profile-delete-rider").hidden = riders.ids.length < 2;
}

/** Downloads everything as one file; false (with the error on the page) when the storage couldn't be read. */
async function exportProfileData() {
  // A locked rider's data leaves the browser only with their PIN.
  if (isLocked(riders, riders.active) && (await askForPin(riders.active, { canForget: false })) === null) return null;
  const now = Date.now();
  $("profile-data-error").hidden = true;
  try {
    const data = await exportData({ ...dataSources(), now });
    await saveFiles([{ blob: new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }), name: exportFileName(now) }]);
    return true;
  } catch {
    $("profile-data-error").textContent = t("profilePage.data.exportFailed");
    $("profile-data-error").hidden = false;
    return false;
  }
}

/** The facts a delete's confirmation names: counts and, for rides, the first and last date. */
function deleteFacts(id) {
  const { records, items } = app.profileData;
  const count = (key) => items.find((entry) => entry.id === key)?.count;
  const dates = rideRows([records.at(-1), records[0]].filter(Boolean), [], { locale: getLocale() }).map((row) => row.date);
  if (id === "progress") return count("progress") ?? {};
  if (id === "bestLaps") return { count: count("bestLaps") ?? 0 };
  if (id === "goals") return { count: count("goals") ?? 0 };
  return { count: records.length, from: dates[0], to: dates[1], account: id === "rides" && ridesInAccount() };
}

async function deleteProfileData(id) {
  let tried = false;
  await app.deleteConfirm.ask({
    texts: deleteTexts(id, deleteFacts(id)),
    onConfirm: async () => {
      tried = true;
      // Read before they go: these are the rides the account deletes too.
      // From the history itself: a ride fetched since the page was drawn goes too.
      const ids = id === "rides" ? (await app.history.list()).map((record) => String(record.id)) : [];
      const ok = await deleteItem(id, dataSources());
      // Even a part-way delete took some: whatever is still here is sent again by the next run.
      if (ids.length) deleteRidesAtAccount(ids);
      return ok;
    },
    onExport: exportProfileData,
  });
  // Even a delete that failed part-way may have removed something: show what is left.
  if (!tried) return;
  // The profile and settings in memory would be written back: start fresh instead.
  if (needsReload(id)) return location.reload();
  // The device's own keys changed: the device lines and graphics quality read them again.
  if (id === "device") renderDeviceLines();
  await loadProfile();
  $("profile-export").focus();
}

/**
 * Deletes the active rider with everything they kept here. The card only asks; the rider is
 * switched away from first (a switch needs the dialogs closed), then their keys and databases
 * go. Whatever refused to go keeps the rider in the picker: back on their page, with the error,
 * their remains stay reachable for a retry.
 */
async function deleteActiveRider() {
  const id = riders.active;
  const next = removeRider(riders, id);
  if (!next) return;
  const name = nameOf(id);
  // The wrapper is pinned to this rider: it must not follow the active rider once that changes.
  const own = riderStorage(rawStorage, () => id);
  const confirmed = await app.deleteConfirm.ask({
    texts: deleteTexts("rider", { name }),
    onConfirm: async () => true,
    onExport: exportProfileData,
  });
  if (!confirmed) return;
  app.profileDialog.close();
  if (!canSwitchRider()) return;
  // The next rider may have a PIN: their start menu stays out of view until it is asked for.
  coverPage(isLocked(next, next.active));
  try {
    applyRoster(setActive(riders, next.active));
    const { roster, ok } = await deleteRiderFromRoster(riders, id, {
      storage: own,
      dbNames: riderDbNames(id),
      deleteDb: deleteIndexedDb,
    });
    if (!ok) {
      unlockedRider = id; // the rider was open when the delete began
      switchRider(id);
      await openProfile("data");
      $("profile-data-error").textContent = t("profilePage.delete.failed");
      $("profile-data-error").hidden = false;
      return;
    }
    riders = roster;
    saveRiders(rawStorage, riders);
    renderRiderSwitcher();
    leaveStrava(id);
  } finally {
    coverPage(false);
  }
  // Covers the page again at once if the rider who took over has a PIN.
  await gateActiveRider();
}

function textElement(tag, text) {
  const node = document.createElement(tag);
  node.textContent = text;
  return node;
}

function checkMilestones(me, time) {
  if (!app.milestones || !app.recorder || app.trainer instanceof HeartRateTrainer) return;
  // The ride's climbing comes from the recorder; reading it every frame would be wasteful.
  let earned = [];
  if (time - app.milestoneReadAt >= 2) {
    app.milestoneReadAt = time;
    const summary = app.recorder.summary();
    app.rideClimbedM = summary.elevationGainM;
    earned = checkAchievements(summary);
  }
  const onRoute = me.route !== OFF_ROUTE_ID;
  const reached = app.milestones.update({ rideDistanceM: app.rideDistance, rideClimbedM: app.rideClimbedM, route: onRoute ? app.route : null, routeM: onRoute ? me.distance : null });
  if (reached.some((m) => m.kind === "summit")) {
    app.rideAudio?.play("summit");
    writeSetting(SUMMITS_KEY, JSON.stringify([...app.milestones.summits]));
  }
  if (reached.length || earned.length) showMilestone(reached.map(milestoneText).join(" · "), earned);
}

/** The achievements the ride so far newly earns. */
function checkAchievements(summary) {
  const first = app.recorder.samples[0];
  if (!app.achievements || !first) return [];
  const live = {
    ...summary,
    startedAt: first.t,
    routeId: app.studio ? null : app.rideRoute.id,
    device: deviceKind(app.trainer),
    measured: hasRealPowerSource(app.trainer),
    ftp: app.profile.ftp ?? null,
    // Only once a test has a result: not while the rider is still in the ramp.
    testFtp: app.ftpTest?.testFtp ?? null,
  };
  const extra = { summits: [...app.milestones.summits] };
  if (app.lemonHunt) extra.lemons = app.lemonHunt.total;
  return app.achievements.update(live, Date.now(), extra);
}

function milestoneText(milestone) {
  if (milestone.kind === "distance") return t("milestone.distance", { distance: `${formatNumber(milestone.value, 0)} ${distanceUnit()}` });
  if (milestone.kind === "everest") return tn("milestone.everest", milestone.value);
  return t("milestone.summit", { route: milestone.route });
}

/** The banner across the top for a few seconds; earned achievements come after the milestones, each with a badge. */
function showMilestone(text, achievementIds = []) {
  const banner = $("milestone-banner");
  banner.textContent = text;
  for (const id of achievementIds) {
    if (banner.childNodes.length) banner.append(" · ");
    const unlocks = unlockLine(id);
    const entry = textElement("span", [t("achievement.banner", { name: t(`achievement.${id}.name`) }), unlocks].filter(Boolean).join(" · "));
    entry.className = "achievement-entry";
    entry.prepend(achievementBadge(id));
    banner.append(entry);
  }
  banner.hidden = false;
  banner.classList.remove("show");
  void banner.offsetWidth;
  banner.classList.add("show");
  clearTimeout(app.milestoneTimer);
  app.milestoneTimer = setTimeout(() => (banner.hidden = true), 5000);
}

/** Back to the menu; asks first when the ride or its photos would be lost. @returns {boolean} false if the rider stayed */
function leaveRide() {
  // Finished rides with a verified recovery copy can safely return to the menu.
  const recoverable = app.finished && app.finishRecoverable && !app.rideSaved;
  const question = backToMenuWarning({ exportable: canExportRide(app.trainer), saved: app.rideSaved, empty: app.recorder.empty, albumSize: app.album.size, recoverable });
  if (question && !confirm(question)) return false;
  // Keep an unsaved finished ride for download or status checking from the menu.
  // Wait for the final snapshot before clearing, so it cannot resurrect a discarded ride.
  // Pin cleanup to the rider who left, and start stopping before another ride can start.
  if (!recoverable) {
    const autosave = app.autosave;
    const stopped = nativeRide?.stop(false);
    app.autosaveClearing = Promise.all([app.finishSave, stopped]).then(async () => {
      await nativeRide?.clear();
      await autosave.clear();
    });
  }

  endRide();
  return true;
}

/** Asks before finishing: the dialog's confirm step, so Esc cancels the card before the menu. */
function showFinishConfirm() {
  if (app.finished) return;
  app.menuDialog?.showConfirm();
}

/** The "Still riding?" prompt: the server's warnings open it, pedalling or an answer closes it. */
function initAfkPrompt() {
  app.afkPrompt = new AfkPrompt({ stay: () => app.connection?.stay(), leave: () => finishRide(), now: () => Date.now() });
  app.afkShown = { visible: false, canStay: true, text: "" };
  // Safe once per ride: endRide swaps #ride for a fresh clone, so these buttons (and their listeners) are new each time.
  $("afk-stay").addEventListener("click", () => app.afkPrompt.pressStay());
  $("afk-leave").addEventListener("click", () => app.afkPrompt.pressLeave());
}

/** Per frame: feeds the power to the prompt and touches the DOM only when something changed. */
function renderAfkPrompt() {
  const prompt = app.afkPrompt;
  if (!prompt) return;
  if (app.session) prompt.power(app.session.freshReading().power);
  // An ended ride or a lost connection (the server starts a fresh clock on resume) has no prompt.
  const visible = prompt.visible && !app.finished && !app.offline;
  const canStay = prompt.canStay;
  const text = visible ? t(canStay ? "afk.body" : "afk.finalBody", { time: formatDuration(prompt.secondsLeft()) }) : "";
  const shown = app.afkShown;
  if (visible !== shown.visible) $("afk-prompt").hidden = !visible;
  if (canStay !== shown.canStay) $("afk-stay").hidden = !canStay;
  if (text !== shown.text) $("afk-text").textContent = text;
  app.afkShown = { visible, canStay, text };
}

function initFinish() {
  $("finish-ride").addEventListener("click", () => showFinishConfirm());
  $("finish-confirm-cancel").addEventListener("click", () => app.menuDialog?.cancelConfirm());
  $("finish-confirm-ok").addEventListener("click", () => finishRide());
  $("back-to-start").addEventListener("click", () => leaveRide());
  $("download-tcx").addEventListener("click", () => {
    if (!canExportRide(app.trainer)) return;
    const tcx = app.recorder.toTcx({ name: rideName(), splits: app.finishSplits });
    saveFiles([{ blob: new Blob([tcx], { type: "application/vnd.garmin.tcx+xml" }), name: rideFileName(app.recorder.samples[0].t, app.rideRoute.id) }]);
    rideKept();
  });
  $("download-fit").addEventListener("click", () => {
    if (!canExportRide(app.trainer)) return;
    saveFiles([{ blob: new Blob([app.recorder.toFit({ indoor: Boolean(app.studio), splits: app.finishSplits })], { type: "application/vnd.ant.fit" }), name: rideFileName(app.recorder.samples[0].t, app.rideRoute.id, "fit") }]);
    rideKept();
  });
  $("download-gpx").addEventListener("click", () => {
    if (!canExportRide(app.trainer)) return;
    const gpx = app.recorder.toGpx({ name: rideName() });
    saveFiles([{ blob: new Blob([gpx], { type: "application/gpx+xml" }), name: rideFileName(app.recorder.samples[0].t, app.rideRoute.id, "gpx") }]);
    rideKept();
  });
}

const rideName = () => (app.eventRide ? eventRideName(app.eventRide.kind, app.eventRide.routeName) : `OpenRadlr · ${app.rideRoute.name}`);

function finishStats() {
  const summary = app.recorder.summary();
  const stats = [
    [t("finish.time"), formatDuration(summary.durationS)],
    [t("finish.distance"), formatDistanceWithUnit(summary.distanceM)],
    [t("finish.avgPower"), `${summary.avgPower} W`],
    [t("finish.maxPower"), `${summary.maxPower} W`],
    [t("finish.climbed"), formatElevation(summary.elevationGainM)],
    [t("finish.work"), `${summary.kilojoules} kJ`],
  ];
  if (summary.avgHeartRate) stats.push([t("finish.avgHeartRate"), `${summary.avgHeartRate} bpm`]);
  if (app.lemonsThisRide > 0) stats.push([t("finish.lemons"), formatNumber(app.lemonsThisRide)]);
  if (app.seatEnergy && app.vehicleKind) {
    stats.push([t("finish.vehicle"), app.seatEnergy.summaryLine(app.vehicleKind)]);
    for (const seat of app.seatEnergy.perSeat()) stats.push([`${seat.name}${seat.isBot ? ` ${t("panels.botSuffix")}` : ""}`, `${Math.round(seat.kj)} kJ`]);
  }
  return stats;
}

/**
 * Finishes the ride for real, once: recording stops, the rider leaves the
 * world, the trainer goes flat, the ride is kept; then the summary shows.
 * The frame loop keeps drawing (the summary image needs the scene); the
 * teardown waits for Back to menu.
 */
function finishRide() {
  if (!app.ride || app.finished) return;
  if (nativeRide?.active) {
    if (app.nativeFinishing) return;
    app.nativeFinishing = nativeRide.stop(true).then(() => { app.nativeFinishing = null; finishRide(); })
      .catch((error) => { app.nativeFinishing = null; notify(t("nativeRide.failed"), "error"); console.warn(error); });
    return;
  }
  stopRideAudio();
  app.menuDialog?.cancelConfirm();
  app.viewPopover?.close();
  $("reconnecting").hidden = true;
  $("disconnected").hidden = true;
  $("afk-prompt").hidden = true;
  // Captured before detachConnection clears app.connection: leaving goes through this one.
  const connection = app.connection;
  app.finishController = createFinishController({
    recorder: app.recorder,
    closePause: () => app.recorder.resume(Date.now()),
    saveHistory: () => saveFinishedRide(),
    markAutosaveFinished: () => saveFinishedSnapshot(),
    detachConnection: () => {
      app.finishedServerName = connection?.serverInfo.server_name ?? "";
      // Cleared before leave(): its close is then no lost connection, so nothing reconnects.
      app.connection = null;
    },
    leaveWorld: () => {
      connection?.leave();
      app.reconnector?.stop();
      app.session?.stop();
      app.wakeLock.release();
    },
    releaseTrainer: () => {
      if (app.session && canControl(app.trainer)) Promise.resolve(app.trainer.setGrade(0)).catch(() => {});
    },
    exportable: canExportRide(app.trainer),
  });
  app.finishController.finish();
  app.finished = true;
  openFinish();
}

/** Keeps the finished ride in the history, then maybe offers a higher FTP. */
function saveFinishedRide() {
  const record = rideRecord({
    recorder: app.recorder,
    splits: rideSplits(true),
    splitMode: app.splitMode,
    routeId: app.studio ? null : app.rideRoute.id,
    measured: hasRealPowerSource(app.trainer),
    profile: app.profile,
    test: app.ftpTest?.testFlag ?? null,
    testFtp: app.ftpTest?.testFtp ?? null,
    device: deviceKind(app.trainer),
    look: myLookCode(),
  });
  // The rider who finished: the follow-ups read and write their data even once they have
  // returned to the menu and another rider is active (#115).
  const history = app.history;
  const streams = app.streams;
  const recording = app.recorder.toJSON();
  const rider = riders.active;
  const generation = app.riderGeneration;
  const ride = app.ride;
  app.historySave = history.save(record);
  // Every second of the ride, kept after its record; the summary doesn't wait for it.
  app.historySave.then(() => streams.save(record.id, recording)).catch(() => {});
  app.historySave
    .then(() => history.list())
    .then((records) => {
      reconcileAchievements(records, rider);
      if (app.ride === ride && tanSharpened(records, record.id, Date.now())) $("finish-tan").hidden = false;
    })
    // A saved rider's new ride (and the progress it brought) goes to their account (ADR 0032).
    .then(() => (rider === riders.active ? app.account?.backupNow() : undefined))
    .catch(() => {});
  return app.historySave
    .then(() => offerFtp(history, generation))
    .catch((error) => console.error("ride history:", error));
}

/** Shows the summary of the finished ride; saves nothing. */
function openFinish() {
  closeDrawers();
  renderAccountState();
  const stats = finishStats();
  app.finishScene = null;
  app.summaryDrawn = false;
  requestScene((scene) => {
    app.finishScene = scene;
    app.summaryDrawn = true;
    refreshSummaryImage();
  });
  renderPhotos();
  $("finish-summary").replaceChildren(
    ...stats.map(([label, value]) => {
      const item = document.createElement("div");
      const dt = Object.assign(document.createElement("dt"), { textContent: label });
      const dd = Object.assign(document.createElement("dd"), { textContent: value });
      item.append(dt, dd);
      return item;
    }),
  );
  $("finish-route").textContent = `${app.rideRoute.name} · ${app.finishedServerName}`;
  $("finish-tan").hidden = true;
  showFinishGoals();
  const empty = app.recorder.empty;
  app.finishSplits = empty ? [] : rideSplits(true);
  renderSplits($("finish-splits"), app.finishSplits, app.splitUnitM);
  $("download-tcx").disabled = empty;
  $("download-gpx").disabled = empty;
  $("download-fit").disabled = empty;
  // A studio ride stays in the room: no positions, so no GPX (TCX still works).
  $("download-gpx").hidden = Boolean(app.studio);
  // Taps and estimates: photos and the summary card only.
  const exportable = canExportRide(app.trainer);
  $("finish-files").hidden = !exportable;
  if (!exportable) for (const id of ["download-tcx", "download-gpx", "download-fit"]) $(id).hidden = true;
  // Strava gets rides measured by a real trainer only.
  const measured = hasRealPowerSource(app.trainer);
  $("ftp-prompt").hidden = true;
  $("finish-note").textContent = empty
    ? t("finish.note.tooShort")
    : !exportable
      ? t(app.trainer instanceof HeartRateTrainer ? "hrPower.note" : "finish.note.paddle")
      : !measured ? t("finish.note.simulated") : "";
  $("finish-retained").hidden = !app.finishRecoverable || app.rideSaved;
  setupFinishUpload();
  setupFinishIntervals();
  $("finish").hidden = false;
  // Nothing behind the summary can be reached or opened any more; the next ride gets a fresh ride screen.
  for (const element of $("ride").children) element.inert = element.id !== "finish";
  $("finish-title").focus();
  $("finish-chart").hidden = empty;
  // Taps and estimates say nothing about training zones.
  const zones = countsForProgress(deviceKind(app.trainer)) ? timeInZones(app.recorder.samples, app.recorder.pauses, app.profile.ftp) : null;
  renderZoneTimes($("finish-zones"), $("finish-zones-list"), zones, app.profile.ftp);
  if (!empty) drawPowerChart($("finish-chart"), { samples: app.recorder.samples, ftp: app.profile.ftp, colors: themeColors(), windowS: null });
}

/** Final snapshot completion belongs to this recorder, even if the rider leaves. */
function saveFinishedSnapshot() {
  const recorder = app.recorder;
  app.finishSave = app.autosave.save({ ...rideSnapshot(), finished: true }).then((saved) => {
    if (app.recorder !== recorder) return;
    app.finishRecoverable = saved;
    $("finish-retained").hidden = !saved || app.rideSaved;
  });
  return app.finishSave;
}

/** The same panel renders a finished ride and a ride restored from browser recovery. */
function mountUpload(prefix, recorder, name, { indoor, splits = [], onSuccess, onConnect }) {
  const action = prefix === "finish-strava" ? "upload-strava" : "unfinished-strava";
  const status = prefix === "finish-strava" ? "upload-status" : "unfinished-upload-status";
  const elements = Object.fromEntries(["account", "detail", "connect", "activity", "storage"].map((part) => [part, $(`${prefix}-${part}`)]));
  return bindStravaUpload({
    elements: { ...elements, panel: $(prefix), action: $(action), status: $(status) },
    client: app.strava,
    receipts: app.uploadReceipts,
    key: uploadKey(app.stravaAccount?.athlete_id, recorder.samples[0].t),
    account: app.stravaAccount,
    makeFile: () => recorder.toFit({ indoor, splits }),
    name,
    onSuccess,
    onConnect: nativeApp?.signIn ? () => connectStravaInApp() : onConnect,
    confirm: (message) => confirm(message),
  });
}

function setupFinishUpload() {
  app.finishUpload?.dispose();
  app.finishUpload = null;
  const recorder = app.recorder;
  // Imported tracks can start at home. Keep both their name and GPS samples off Strava.
  const visible = !app.ride?.solo && !recorder.empty && hasRealPowerSource(app.trainer) && Boolean(app.info?.strava?.enabled);
  $("finish-strava").hidden = !visible;
  if (!visible) return;
  app.finishUpload = mountUpload("finish-strava", recorder, rideName(), {
    indoor: Boolean(app.studio), splits: app.finishSplits,
    onConnect: async () => {
      await app.finishSave;
      if (!app.finishRecoverable && !confirm(t("strava.connectUnsaved"))) return;
      location.assign(app.strava.loginUrl);
    },
    onSuccess: () => {
      if (app.recorder !== recorder) return;
      // Keep the snapshot/photos until leaving, so reconnecting or saving photos is safe.
      app.rideSaved = true;
      $("finish-retained").hidden = true;
    },
  });
}

/** The finished ride for Intervals.icu, once the rider connected it; sent at once when they want that. */
function setupFinishIntervals() {
  const recorder = app.recorder;
  const connection = loadConnection(browserStorage());
  const visible = connection !== null && !app.ride?.solo && !recorder.empty && hasRealPowerSource(app.trainer);
  $("finish-intervals").hidden = !visible;
  if (!visible) return;
  const rideId = String(recorder.samples[0].t);
  const name = rideName();
  const makeFile = () => ({
    bytes: recorder.toFit({ indoor: Boolean(app.studio), splits: app.finishSplits }),
    fileName: rideFileName(recorder.samples[0].t, app.studio ? "spin-studio" : app.rideRoute.id, "fit"),
    name,
  });
  mountSend({ root: $("finish-intervals"), uploads: app.intervals, rideId, makeFile });
  if (connection.auto) app.intervals.send(rideId, makeFile);
}

function setupRecoveryUpload() {
  const snapshot = app.unfinished;
  const visible = !snapshot?.solo && snapshot?.trainerKind === "trainer" && Boolean(app.info?.strava?.enabled) && snapshot.recorder.samples.length > 0;
  $("unfinished-strava-panel").hidden = !visible;
  // Menu info refreshes every few seconds. Keep this ride's active request and listeners.
  if (visible && app.recoveryUpload?.source === snapshot && app.recoveryUpload?.account === app.stravaAccount) return;
  app.recoveryUpload?.dispose();
  app.recoveryUpload = null;
  $("discard-unfinished").textContent = t("unfinished.discard");
  if (!visible) return;
  app.recoveryUpload = Object.assign(mountUpload("unfinished-strava-panel", RideRecorder.from(snapshot.recorder), `OpenRadlr · ${snapshot.routeName}`, {
    indoor: snapshot.studio,
    onSuccess: () => {
      if (app.unfinished === snapshot) $("discard-unfinished").textContent = t("unfinished.done");
    },
  }), { source: snapshot, account: app.stravaAccount });
}

// ------------------------------------------------------------- recovery ---
// A ride survives a dropped connection and a crashed tab (#73).

/** A ride file was downloaded; retain the snapshot through any later OAuth redirect. */
function rideKept() {
  app.rideSaved = true;
  // Keep photos and the recorder available for an OAuth redirect until explicit leave.
  $("finish-retained").hidden = true;
}

/** The socket closed mid-ride: keep riding and try to get back on. */
function connectionLost(lost) {
  if (!app.ride || app.reconnector?.running) return;
  stopRideAudio();
  app.offline = true;
  $("disconnected").hidden = true;
  $("reconnecting").hidden = false;
  const ride = app.ride;
  app.reconnector = new Reconnector({
    connect: () => rejoin(lost),
    onConnected: (back) => app.ride === ride && reconnected(back, lost),
    onGiveUp: () => {
      if (app.ride !== ride) return;
      $("reconnecting").hidden = true;
      $("disconnected").hidden = false;
    },
  });
  app.reconnector.start();
}

/** One attempt: a new connection that asks for the same rider back. */
async function rejoin(lost) {
  const connection = new GameConnection({ url: asRider(defaultServerUrl(), activeRider()), ...(createRideSocket && { createSocket: createRideSocket }) });
  wireConnection(connection);
  try {
    const riderId = await connection.join({
      ...app.profile,
      sign: signAsRider,
      look: myLookCode(),
      tan: app.ride?.tan,
      routeId: lastRouteId(),
      level: levelOf(app.profile),
      // A workout rider is flagged again by its join, also when the server forgot it.
      device: app.workout ? "workout" : deviceKind(app.trainer),
      screenKey: pairedScreenKey(),
      resumeToken: lost.resumeToken,
      resume: app.studio || app.workout ? null : app.lastOnRoute,
    }, app.eventRide || app.vehicleId ? null : app.ride?.buddy?.hint);
    return { connection, riderId, close: () => connection.close() };
  } catch (error) {
    connection.close();
    throw error;
  }
}

/**
 * Back on the server: the same rider (nothing to do) or a new one after the
 * grace period. Only the same rider comes back with the same token; ids
 * start again after a server restart.
 */
function reconnected({ connection, riderId }, lost) {
  const fresh = connection.resumeToken !== lost.resumeToken || riderId !== app.riderId;
  app.connection = connection;
  app.session?.setConnection(connection);
  app.offline = false;
  $("reconnecting").hidden = true;
  $("disconnected").hidden = true;
  app.pauseResync = true;
  // The avatar is parked at the café again (a fresh rider is flagged by the join): say what it is doing.
  resyncWorkout(app.workout, connection);
  // Even a resumed rider may have travelled while the socket was down.
  app.capture?.resetRoutePosition();
  if (!fresh) return;
  const me = app.state?.riders?.find((rider) => rider.id === app.riderId);
  const ended = [(me?.lap ?? null) !== null || app.eventRide ? t("ride.raceEnded") : "", app.vehicleId ? t("ride.seatEnded") : ""].join("");
  // The new rider starts where the old one was: no distance for the jump.
  Object.assign(app, {
    riderId,
    state: null,
    distanceOffset: app.rideDistance,
    myRoad: null,
    lastRoad: null,
    offRoute: null,
    junction: null,
    vehicleId: null,
    vehicleKind: null,
    seatEnergy: null,
    boardingCode: null,
    eventRide: null,
    eventStartedAt: null,
    eventResults: null,
  });
  if (!app.studio) app.smoother = new RiderSmoother(app.route, { routeOf: routeUnder, laneDelayOf: ownLaneNow });
  notify(app.workout ? t("ride.backAtGym") : t("ride.backOnRoad", { ended }));
}

/** The splits of the recorded ride; `final: false` while it goes on (the last one is still open). */
function rideSplits(final) {
  return computeSplits(app.recorder.samples, app.recorder.pauses, {
    mode: app.splitMode,
    unitM: app.splitUnitM,
    routeLength: (id) => app.routes.get(id)?.length ?? null,
    routeGaps: (id) => app.routes.get(id)?.gaps?.map(({ at }) => at) ?? [],
    final,
  });
}

/** Whole-ride average speed for the top-left HUD ("–" in the first seconds); time excludes pauses (rideStartedAt follows rejoins). */
const averageSpeed = (metres, seconds) => (seconds >= 5 ? formatSpeed(metres / seconds) : "–");

/** The "Last split" fields: the full line, and label and time only for the narrow training column. */
function showLastSplit(split) {
  app.hud.set("last-split", split ? splitLine(split, app.splitUnitM) : "–");
  app.hud.set("last-split-short", split ? `${splitLabel(split, app.splitUnitM)} · ${formatDuration(split.durationS)}` : "–");
}

/** Fixes the split mode and unit for this ride (#83); splits already closed before a rejoin don't pop up again. */
function startSplits() {
  app.splitMode = resolveSplitMode(app.profile.splitMode, app.studio ? null : app.route.length);
  app.splitUnitM = unitMetres();
  app.splits = rideSplits(false);
  app.shownSplits = Math.max(0, app.splits.length - 1);
  const latest = app.splits[app.shownSplits - 1];
  showLastSplit(latest);
}

/** Called for every recorded sample: shows a split the moment it closes. */
function updateSplits() {
  if (app.splitMode === "off") return;
  app.splits = rideSplits(false);
  const closed = app.splits.length - 1;
  if (closed <= app.shownSplits) return;
  app.shownSplits = closed;
  const line = splitLine(app.splits[closed - 1], app.splitUnitM);
  showLastSplit(app.splits[closed - 1]);
  spokenCues().split(splitLabel(app.splits[closed - 1], app.splitUnitM), app.splits[closed - 1]);
  const toast = $("split-toast");
  toast.textContent = line;
  toast.hidden = false;
  clearTimeout(app.splitToastTimer);
  app.splitToastTimer = setTimeout(() => (toast.hidden = true), 5000);
}

/** Continue: the autosaved recorder and photos, with the gap as a pause. */
function restoreRide({ snapshot, photos }) {
  app.recorder = RideRecorder.from(snapshot.recorder);
  app.recorder.pause(snapshot.savedAt);
  app.recorder.resume(Date.now());
  app.rideStartedAt = now() - app.recorder.summary().durationS;
  app.rideDistance = snapshot.distance;
  // Back on the ferry the server names no route: the last one stays the way to ride on later.
  app.lastOnRoute ??= snapshot.resumePoint ?? null;
  // The same rider back (within the grace period) keeps the studio's odometer; a new one starts at 0.
  const same = app.connection.resumeToken === snapshot.resumeToken && app.riderId === snapshot.riderId;
  app.distanceOffset = same ? snapshot.distanceOffset : snapshot.distance;
  for (const photo of photos) app.album.add(photo.blob, { name: photo.name, takenAt: photo.takenAt });
  if (photos.length) {
    $("photo-count").textContent = app.album.size;
    $("photo-count").hidden = false;
  }
  app.restored = null;
  app.unfinished = null;
}

function startAutosave() {
  clearInterval(app.autosaveTimer);
  app.autosaveTimer = setInterval(saveRide, AUTOSAVE_INTERVAL_MS);
}

/** Writes the ride to the browser (taps and estimates have no file to keep). */
function saveRide() {
  // A finished ride's autosave carries the finished mark: never overwrite it.
  if (!app.ride || app.finished || !app.recorder?.samples.length || app.rideSaved || !canExportRide(app.trainer)) return;
  app.autosave.save(rideSnapshot());
}

/** The ride as the autosave keeps it. */
function rideSnapshot() {
  return {
    version: 1,
    profileId: activeRider(),
    ...(app.nativeRideId && { nativeRideId: app.nativeRideId }),
    savedAt: Date.now(),
    serverUrl: defaultServerUrl(),
    ...(app.ride?.solo && { solo: true }),
    routeId: lastRouteId(),
    routeName: app.rideRoute.name,
    studio: Boolean(app.studio),
    trainerKind: deviceKind(app.trainer),
    rideStartedAt: Date.now() - (now() - app.rideStartedAt) * 1000,
    recordDurationS: app.recorder.summary().durationS,
    distance: app.rideDistance,
    riderId: app.riderId,
    distanceOffset: app.distanceOffset,
    resumeToken: app.connection?.resumeToken ?? null,
    graceS: app.connection?.graceS ?? 0,
    resumePoint: app.studio ? null : app.lastOnRoute,
    recorder: app.recorder.toJSON(),
  };
}

async function refreshUnfinished() {
  const clearing = app.autosaveClearing;
  app.autosaveClearing = null;
  await clearing?.catch(() => {});
  const generation = app.riderGeneration;
  const profileId = activeRider();
  const autosave = app.autosave;
  const saved = await autosave.load();
  if (generation !== app.riderGeneration) return;
  const recovered = nativeRide && !nativeRide.active ? await nativeRide.recover(saved, profileId).catch(() => saved) : saved;
  if (generation !== app.riderGeneration) return;
  app.unfinished = recovered;
  if (recovered !== saved) await autosave.save(recovered);
  if (generation !== app.riderGeneration) return;

  renderUnfinished();
}

function renderUnfinished() {
  const saved = app.unfinished;
  $("unfinished").hidden = !saved || Boolean(app.ride);
  if (!saved) { app.recoveryUpload?.dispose(); app.recoveryUpload = null; return; }
  if (!$("unfinished-save").hidden) setupRecoveryUpload();
  const label = unfinishedLabel(saved, { now: Date.now(), formatDistance: (m) => formatDistanceWithUnit(m, 1) });
  $("unfinished-title").textContent = label.title;
  $("unfinished-detail").textContent = label.detail;
  const missingGpx = saved.solo && !gpxPicker.cards.some((card) => card.id === saved.routeId);
  $("continue-ride").hidden = missingGpx || !continueAllowed(saved, { now: Date.now(), serverUrl: defaultServerUrl() });
}

async function discardUnfinished() {
  app.recoveryUpload?.dispose();
  app.recoveryUpload = null;
  await app.autosave.clear();
  await nativeRide?.clear();
  app.unfinished = null;
  renderUnfinished();
}

function initRecovery() {
  // The page may be gone in a moment (tab closed, phone locked): save now.
  window.addEventListener("pagehide", saveRide);
  // Closed or reloaded on purpose: not a crash (a page the browser kills for its memory never gets here).
  window.addEventListener("pagehide", () => writeSetting(RIDE_RUNNING_KEY, "0"));
  window.addEventListener("pagehide", saveWorkoutRecord);
  // Window and tab changes in the device report: devices misbehaving "after switching windows" leave a trace.
  window.addEventListener("blur", () => deviceLog.info("Window lost focus"));
  window.addEventListener("focus", () => deviceLog.info("Window has focus"));
  document.addEventListener("visibilitychange", () => {
    deviceLog.info(`Page ${document.visibilityState}`);
    // Time spent hidden is not a slow frame.
    app.qualityProbe?.pause();
    if (document.visibilityState !== "hidden") {
      if (nativeRide?.active) { app.nativeSyncing = true; nativeRide.flush().catch((error) => { app.nativeSyncing = false; console.warn(error); }); }
      return;
    }
    stopRideAudio();
    // The studio's coach goes on in the background, as before.
    if (!app.studio) speech.stop();
    if (nativeRide?.active) { app.nativeWasHidden = true; app.nativeSyncing = true; }
    saveRide();
    saveWorkoutRecord();
  });
  $("continue-ride").addEventListener("click", async () => {
    const snapshot = app.unfinished;
    if (!snapshot) return;
    const restored = { snapshot, photos: await app.autosave.photos() };
    app.routeId = snapshot.routeId;
    renderStartMenu();
    joinRide(restored).catch(joinFailed);
  });
  $("save-unfinished").addEventListener("click", async () => {
    const snapshot = app.unfinished;
    if (!snapshot) return;
    const photos = await app.autosave.photos();
    $("unfinished-save").hidden = false;
    $("save-unfinished").hidden = true;
    $("unfinished-photos").hidden = photos.length === 0;
    setupRecoveryUpload();
  });
  const recorderOf = (snapshot) => RideRecorder.from(snapshot.recorder);
  const kept = () => {
    $("unfinished-status").textContent = t("unfinished.saved");
    // Keep the activity link and photos available until explicit dismissal.
  };
  $("unfinished-fit").addEventListener("click", () => {
    const snapshot = app.unfinished;
    if (!snapshot) return;
    const recorder = recorderOf(snapshot);
    saveFiles([{ blob: new Blob([recorder.toFit({ indoor: snapshot.studio })], { type: "application/vnd.ant.fit" }), name: rideFileName(recorder.samples[0].t, snapshot.routeId, "fit") }]);
    kept();
  });
  $("unfinished-rides").addEventListener("click", () => openProfile("rides"));
  $("unfinished-photos").addEventListener("click", async () => {
    const photos = await app.autosave.photos();
    saveFiles(photos);
  });
  $("discard-unfinished").addEventListener("click", async () => {
    const snapshot = app.unfinished;
    const uploaded = app.recoveryUpload?.state?.phase === "success";
    const photos = uploaded ? await app.autosave.photos() : [];
    if (app.unfinished !== snapshot) return;
    if ((uploaded && !photos.length) || confirm(t("unfinished.confirmDiscard"))) discardUnfinished();
  });
  refreshUnfinished();
}

// --------------------------------------------------------------- photos ---

function initPhotos() {
  $("take-photo").addEventListener("click", () => takePhoto());
  $("menu-foot-photo").addEventListener("click", () => {
    closeDrawers();
    // Let the menu close before the next frame is captured.
    requestAnimationFrame(() => takePhoto());
  });
  $("download-summary").addEventListener("click", () => {
    const image = app.album.summary;
    if (image) saveFiles([image]);
  });
  $("download-photos").addEventListener("click", () => {
    saveFiles(app.album.images);
  });
  $("share-photos").addEventListener("click", () => sharePhotos());
}

/** Calls back with a copy of the next frame of the visible world (3D or 2D). */
function requestScene(callback) {
  app.sceneRequests.push(callback);
}

function takePhoto() {
  const me = app.state ? myRider(app.state.riders) : null;
  const stats = photoStats({
    distanceM: app.rideDistance,
    elapsedS: now() - app.rideStartedAt,
    power: app.session.freshReading().power,
    speed: me?.speed ?? 0,
    gradePercent: me && app.route.gradeAt ? gradeUnder(me) : 0,
  });
  const flash = $("photo-flash");
  flash.hidden = false;
  flash.classList.remove("flash");
  void flash.offsetWidth; // restart the animation
  flash.classList.add("flash");
  requestScene(async (scene) => {
    try {
      const takenAt = Date.now();
      const photo = composePhoto(scene, { routeName: app.route.name, stats, when: new Date(takenAt) });
      const blob = await canvasToPng(photo);
      const name = photoFileName(takenAt, app.rideRoute.id, app.album.size + 1);
      app.album.add(blob, { name, takenAt });
      app.autosave.addPhoto({ name, blob, takenAt });
      $("photo-count").textContent = app.album.size;
      $("photo-count").hidden = false;
      notify(t("photos.saved", { n: app.album.size }));
      if (!$("finish").hidden) renderPhotos();
    } catch (error) {
      notify(t("photos.failed", { message: error.message }), "error");
    }
  });
}

function renderPhotos() {
  const photos = app.album.photos;
  const images = app.album.images;
  const actions = photoActions(app.album, canShareFiles());
  $("download-summary").disabled = !actions.summaryEnabled;
  $("photos-count").textContent = photos.length ? `(${photos.length})` : "";
  $("download-photos").hidden = !actions.allVisible;
  $("download-photos").textContent = t("photos.downloadAll");
  $("share-photos").hidden = !actions.shareVisible;
  $("photo-list").replaceChildren(
    ...images.map((photo) => {
      const item = document.createElement("li");
      const open = Object.assign(document.createElement("button"), { type: "button", className: "photo-thumb", title: t("photos.downloadTitle", { name: photo.name }) });
      const alt = photo.summary ? t("photos.summaryCard") : t("photos.takenAt", { time: new Date(photo.takenAt).toLocaleTimeString(getLocale()) });
      open.append(Object.assign(document.createElement("img"), { src: photo.url, alt }));
      open.addEventListener("click", () => saveFiles([photo]));
      if (photo.summary) {
        item.classList.add("summary-thumb");
        item.append(open, Object.assign(document.createElement("span"), { className: "summary-label", textContent: t("photos.summary") }));
        return item;
      }
      const remove = Object.assign(document.createElement("button"), { type: "button", className: "photo-remove", textContent: "×", title: t("photos.delete") });
      remove.setAttribute("aria-label", t("photos.delete"));
      remove.addEventListener("click", () => {
        app.album.remove(photo.id);
        $("photo-count").textContent = app.album.size;
        $("photo-count").hidden = app.album.size === 0;
        renderPhotos();
      });
      item.append(open, remove);
      return item;
    }),
  );
}

/** Draws the summary card and shows it with the photos. */
async function refreshSummaryImage() {
  try {
    const { blob, name } = await summaryImage();
    app.album.setSummary(blob, { name, takenAt: app.recorder.samples[0]?.t ?? Date.now() });
    if (!$("finish").hidden) renderPhotos();
  } catch (error) {
    notify(t("photos.summaryFailed", { message: error.message }), "error");
  }
}

async function summaryImage() {
  const samples = app.recorder.samples;
  const canvas = composeSummary({
    routeName: app.rideRoute.name,
    serverName: app.finishedServerName,
    when: new Date(samples[0]?.t ?? Date.now()),
    stats: finishStats(),
    power: samples.map((s) => s.power),
    elevation: samples.map((s) => s.elevation),
    scene: app.finishScene,
    goalLine: summaryGoalLine(),
  });
  const blob = await canvasToPng(canvas);
  return { blob, name: photoFileName(samples[0]?.t ?? Date.now(), app.rideRoute.id, "summary") };
}

/** Ride files and photos: downloads in a browser, the share sheet in the app. */
async function saveFiles(files) {
  if (!nativeApp?.saveFiles) return files.forEach(({ blob, name }, i) => setTimeout(() => downloadBlob(blob, name), i * 250));
  try {
    await nativeApp.saveFiles(files);
  } catch (error) {
    if (error.name !== "AbortError") notify(t("photos.saveFailed", { message: error.message }), "error");
  }
}

/** Phones: hand the summary and all photos to another app, e.g. Strava. */
async function sharePhotos() {
  try {
    const files = app.album.images.map(({ blob, name }) => new File([blob], name, { type: "image/png" }));
    await navigator.share({ files, title: rideName() });
  } catch (error) {
    if (error.name !== "AbortError") notify(t("photos.shareFailed", { message: error.message }), "error");
  }
}

// --------------------------------------------------------------- online ---

async function refreshServerPlayers() {
  try {
    const response = await fetch("/api/info", { cache: "no-store" });
    if (!response.ok) return;
    const info = await response.json();
    app.serverPlayers = Number.isFinite(info.players) ? info.players : null;
    // The ride menu lists events from the same info.
    app.info = info;
    app.infoAt = Date.now();
    if (app.state) renderOnline();
  } catch {
    // Keep the last known count; the game connection reports real outages.
  }
}

function renderOnline() {
  const { count, text } = onlineSummary(app.serverPlayers, app.state.riders, app.state.route_riders);
  $("hud-online").textContent = count;
  $("open-social").title = t("social.titleWith", { text });
  $("open-social").setAttribute("aria-label", t("social.labelWith", { text }));
  $("online-summary").textContent = text;
}

// ------------------------------------------------------------- shifting ---

function initShifting() {
  const enabled = Boolean(app.gearbox);
  $("hud-gear-tile").hidden = !enabled;
  $("shift-hint").hidden = !enabled;
  if (!enabled) return;
  $("shift-up").addEventListener("click", () => shift(+1));
  $("shift-down").addEventListener("click", () => shift(-1));
  renderGear();
}

/** Shifts one gear; the same entry point serves keyboard, buttons and controllers. */
function shift(direction) {
  // Every ignored shift says why in the device report: "shifting stopped" is otherwise guesswork.
  const ignored = !app.gearbox ? "no gears in this ride (virtual shifting off, or no trainer that can change resistance)" : app.training.holdsPower || app.studio?.erg ? "ERG holds the power" : null; // i18n-ok (device log)
  if (ignored) return deviceLog.info(`Shift ignored: ${ignored}`);
  const from = app.gearbox.gear;
  const changed = direction > 0 ? app.gearbox.shiftUp() : app.gearbox.shiftDown();
  if (!changed) return deviceLog.info(`Shift ignored: already in the ${direction > 0 ? "hardest" : "easiest"} gear (${from})`);
  app.rideAudio?.play("shift");
  deviceLog.info(`Gear ${from} → ${app.gearbox.gear}`);
  renderGear();
  refreshResistance();
}

/** Sends the trainer its resistance now; a finished ride left it on a flat road. */
function refreshResistance() {
  if (!app.finished) app.session.refreshResistance();
}

function renderGear() {
  $("hud-gear").textContent = app.gearbox.gear;
  $("hud-gear-count").textContent = `/${app.gearbox.count}`;
  $("hud-gear-sub").textContent = t("hud.ratio", { ratio: formatNumber(app.gearbox.ratio, 2) });
}

// ------------------------------------------------------------------ hud ---

/** HUD parts shared by roads and the studio. */
function initHudCommon() {
  app.hud = new MetricBinder($("hud"));
  renderUnits();
  initMenu();
  $("open-menu").addEventListener("click", () => toggleMenu());
  $("open-social").addEventListener("click", () => toggleDrawer("social"));
  for (const button of document.querySelectorAll(".drawer [data-close]")) {
    button.addEventListener("click", () => closeDrawers());
  }
  $("drawer-backdrop").addEventListener("click", () => closeDrawers());
  initViewPopover();
}

/** What the view shows now, for the View sheet and the menu's View page. */
function viewSelected() {
  return {
    camera: studioCameraMode() ?? app.view3d?.camera.mode,
    layout: app.layoutChoice,
    mode: app.viewMode,
    minimap: minimapShown() ? "on" : "off",
    time: $("time-mode").value,
    season: app.seasonMode,
    fps: showFps() ? "on" : "off",
    maxFps: maxFps(),
    graphics: graphicsChoice(),
    has3d: Boolean(app.view3d) || canLoadWorld(),
    hasSide: Boolean(app.view2d) || canLoadWorld(),
    hasVideo: routeHasVideo(),
    // The bay is always seen in 3D and in its own summer.
    without: inBay() ? ISLANDS_WITHOUT : [],
    place: inBay() ? "bay" : undefined,
    videoQuality: readSetting(VIDEO_QUALITY_KEY) ?? "auto",
    videoQualities: routeVideoQualities(),
  };
}

function pickView(kind, id) {
  if (kind === "camera") setCamera(id);
  else if (kind === "layout") setLayoutChoice(id);
  else if (kind === "mode") setViewMode(id);
  else if (kind === "minimap") setMinimap(id);
  else if (kind === "time") setTimeMode(id);
  else if (kind === "season") setSeason(id);
  else if (kind === "graphics") setGraphics(id);
  else if (kind === "videoQuality") setVideoQuality(id);
  else if (kind === "fps" && id === "save") downloadPerfLog();
  else if (kind === "fps") setShowFps(id === "on");
  else if (kind === "maxFps") setMaxFps(id);
}

/** After a key or the ride changed the view: the sheet and the page show it. */
function refreshViewChoices() {
  app.viewPopover?.refresh();
  app.viewPage?.refresh();
}

/** The View sheet (camera, 3D/map, time of day, season) and the menu's View page (all of it), for roads and the studio. */
function initViewPopover() {
  const controls = viewControls({ studio: Boolean(app.studio) });
  app.viewPopover = createViewPopover({
    root: $("view-popover"),
    button: $("hud-view"),
    controls,
    stack: panels,
    matchNarrow: matchMedia(MENU_NARROW_QUERY),
    selected: viewSelected,
    onPick: pickView,
    // The studio's menu has no View page (menuPages.js): its sheet has everything.
    onMore: app.studio ? null : () => openMenu("view"),
  });
  app.viewPage = mountViewSections($("view-page-choices"), { controls, full: true, selected: viewSelected, onPick: pickView });
}

function initHud() {
  $("layout-mode").addEventListener("change", (e) => setLayoutChoice(e.target.value));
  $("hud-skip").addEventListener("click", () => app.training.skipSegment());
  $("hud-stop").addEventListener("click", () => app.training.stopWorkout());
  for (const button of workoutWindowButtons()) button.addEventListener("click", () => workoutWindow.toggle());
  $("hud-intensity-up").addEventListener("click", () => adjustErg(+1));
  $("hud-intensity-down").addEventListener("click", () => adjustErg(-1));
  setLayoutChoice(readSetting(LAYOUT_KEY) ?? "auto", { remember: false });
}

/** The ride menu's selects as the kit's controls (the same season pictures as the View page). */
function initMenuChoices() {
  upgradeOnce($("race-laps"), { kind: "seg" });
  upgradeOnce($("menu-biome"), { kind: "cards", art: (id) => viewArt("season", id) });
  upgradeOnce($("menu-weather"), { kind: "seg" });
}

function upgradeOnce(select, options) {
  if (upgradedSelects.has(select)) return;
  upgradedSelects.add(select);
  upgradeSelect(select, options);
}

/** The left drawer (riders and chat); the menu is a dialog, see toggleMenu. */
function toggleDrawer(id) {
  const drawer = $(id);
  if (drawer.hidden) openDrawer(id);
  else closeDrawers();
}

/** Opens the left drawer (closing the menu) and registers it so Esc closes it. */
function openDrawer(id) {
  if (app.finished) return;
  closeDrawers();
  $(id).hidden = false;
  $("drawer-backdrop").hidden = false;
  const me = id === "social" && app.state ? myRider(app.state.riders) : null;
  if (me) renderRiderLists(me);
  removeDrawerPanel = panels.push({ close: closeDrawers });
}

// ----------------------------------------------------------------- menu ---

/** The in-game menu dialog of this ride; the ride screen (and so its markup) is fresh each ride. */
function initMenu() {
  const matchNarrow = matchMedia(MENU_NARROW_QUERY);
  app.overviewView = createOverviewView({
    root: $("overview-figures"),
    canvas: $("overview-chart"),
    strip: $("menu-strip"),
    read: overviewRecording,
    setInterval: (fn, ms) => setInterval(fn, ms),
    clearInterval: (id) => clearInterval(id),
    format: overviewFormat,
  });
  const syncOverview = (page) => {
    const mode = overviewMode({ open: app.menuDialog?.isOpen ?? false, page, narrow: matchNarrow.matches });
    if (mode === "page") app.overviewView.show();
    else if (mode === "strip") app.overviewView.showStrip();
    else app.overviewView.hide();
  };
  // A rotation can swap phone and wide layout on the same page: the strip appears or goes.
  const onNarrowChange = () => syncOverview(app.menuDialog?.page ?? null);
  matchNarrow.addEventListener("change", onNarrowChange);
  app.overviewUnwatch = () => matchNarrow.removeEventListener("change", onNarrowChange);
  app.menuDialog = createMenuDialog({
    root: $("menu"),
    stack: panels,
    pages: menuPages(),
    // While the finish confirm asks, Tab stays in its card.
    focusables: () => focusableIn($("finish-confirm").hidden ? $("menu") : $("finish-confirm")),
    onPage: (page) => {
      syncOverview(page);
      if (page === "goals") renderMenuGoals();
      if (page === "training" && !app.studio) renderRidePlan();
      if (page === "view") app.viewPage?.refresh();
      if (page === "settings") renderAudioControls($("ride-audio"), audio.settings, changeAudio, { canSpeak: speech.available });
      renderMenuStart();
    },
    onChange: ({ open, confirming }) => {
      syncOverview(app.menuDialog?.page ?? null);
      $("open-menu").setAttribute("aria-expanded", String(open));
      const card = $("finish-confirm");
      const hadFocus = card.contains(document.activeElement);
      card.hidden = !confirming;
      $("finish-ride").hidden = confirming;
      if (confirming) $("finish-confirm-cancel").focus();
      else if (hadFocus) $("finish-ride").focus();
    },
  });
}

/** The menu's pages for this ride. */
function menuPages(rows = menuEventRows()) {
  return visiblePages({ studio: Boolean(app.studio), bay: !app.studio && inBay(), solo: app.ride?.solo, hasEvents: rows.length > 0, hasGoals: liveGoals().length > 0 });
}

/** What the Overview page shows: the recording so far and the live figures of the HUD. */
function overviewRecording() {
  const me = app.state ? myRider(app.state.riders) : null;
  return {
    summary: app.recorder.summary(),
    samples: app.recorder.samples,
    pauses: app.recorder.pauses,
    ftp: app.profile.ftp,
    live: liveReading({ me, route: app.route, power: app.session?.freshReading().power }),
  };
}

const overviewFormat = {
  duration: formatDuration,
  distance: (metres) => formatDistanceWithUnit(metres),
  elevation: formatElevation,
  power: (watts) => `${watts} W`,
  speed: (metresPerSecond) => `${formatSpeed(metresPerSecond)} ${speedUnit()}`,
  grade: (percent) => `${formatGrade(percent)} %`,
  number: formatNumber,
};

/** What the page list's second lines show, from the ride's current state. */
function menuStatusContext() {
  const training = app.training;
  return {
    viewMode: app.viewMode,
    cameraLabel: app.view3d ? cameraName(app.view3d.camera.mode) : "",
    vehicleLabel: app.vehicleId ? kindName(app.vehicleKind) : null,
    racePhase: app.state?.race?.phase ?? null,
    studio: Boolean(app.studio),
    studioErg: Boolean(app.studio?.erg),
    workoutName: training?.workout ? workoutName(training.workout) : null,
    trainingMode: training?.mode,
    ergTarget: training?.ergTarget,
    heartTarget: training?.heartTarget,
    eventCount: menuEventRows().length,
    units: app.profile.units,
    goalLine: hudGoal(liveGoals(), { routeId: app.route?.id ?? null }),
  };
}

function renderMenuStatus() {
  const ctx = menuStatusContext();
  for (const item of $("menu").querySelectorAll("[data-menu-nav]")) {
    const id = item.dataset.menuNav;
    setText(item.querySelector(".m-n-title"), pageTitle(id));
    setText(item.querySelector(".menu-nav-status"), pageStatus(id, ctx));
  }
  if (app.menuDialog?.page === "goals") renderMenuGoals();
}

/** Opens the menu (on `pageId` if given), closing the left drawer and the View popover; not once finished. */
function openMenu(pageId) {
  const dialog = app.menuDialog;
  if (!dialog || app.finished) return;
  if (!dialog.isOpen) closeDrawers();
  app.viewPopover?.close();
  renderMenuStatus();
  dialog.open(pageId);
  renderEvents();
}

function closeMenu() {
  app.workoutBuilder?.close();
  app.menuDialog?.close();
}

function toggleMenu() {
  if (app.menuDialog?.isOpen) closeMenu();
  else openMenu();
}

/** Esc: closes the newest open panel. */
function closeTopPanel() {
  if (app.finished) return;
  panels.closeTop();
}

/** Android's back button: one step back (input/back.js). @returns {boolean} false on the start menu, where the app goes to the background */
function goBack() {
  const riding = document.body.classList.contains("riding");
  const workout = !document.body.classList.contains("working-out") ? null : $("workout-summary").hidden ? "running" : "summary";
  switch (backAction({ finished: app.finished, panelOpen: panels.isOpen, riding, workout, figureOpen: app.workoutFigure !== null })) {
    case "leaveRide":
      leaveRide();
      return true;
    case "stepBack":
      panels.back();
      return true;
    case "askEndWorkout":
      runWorkoutActions(endAfterAsking(app.workout, () => confirm(t("workout.confirmEnd"))));
      return true;
    case "leaveWorkout":
      endRide();
      return true;
    case "askFinish":
      app.menuDialog?.open();
      showFinishConfirm();
      return true;
    case "closeFigure":
      pickWorkoutFigure(app.workoutPick, null);
      return true;
    default:
      return false;
  }
}

/** Closes the left drawer and the menu. */
function closeDrawers() {
  closeMenu();
  removeDrawerPanel?.();
  removeDrawerPanel = null;
  $("social").hidden = true;
  $("drawer-backdrop").hidden = true;
}

function setLayoutChoice(choice, { remember = true } = {}) {
  app.layoutChoice = LAYOUT_LABELS[choice] ? choice : "auto";
  $("layout-mode").value = app.layoutChoice;
  if (remember) writeSetting(LAYOUT_KEY, app.layoutChoice);
  updateLayout();
  refreshViewChoices();
}

/** Applies the layout for the current choice and ride state. */
function updateLayout() {
  const me = app.state ? myRider(app.state.riders) : null;
  const layout = chooseLayout({
    choice: app.layoutChoice,
    workoutRunning: Boolean(app.training?.workout),
    racePhase: app.state?.race?.phase ?? null,
    inRace: inRace(app.state?.race, me, app.riderId),
  });
  if (layout !== app.layout || $("ride").dataset.layout !== layout) {
    app.layout = layout;
    $("ride").dataset.layout = layout;
  }
}

/** The cards that ask something, with their minimize button and pill. */
function bindNotices() {
  const notice = (id) => new Notice({ box: $(id), minimize: $(`${id}-minimize`), pill: $(`${id}-pill`) });
  return { junction: notice("junction"), rest: notice("rest-call"), race: notice("race-call"), event: notice("event-call") };
}

/** Join during the countdown, leave any time before the finish. */
function toggleRace() {
  if (app.finished) return;
  if (app.state?.vehicle) return;
  const event = app.state?.event;
  if (app.trainer instanceof HeartRateTrainer && event?.kind !== "group_ride") return;
  if (event) {
    const joinable = event.phase === "lobby" || (event.phase === "running" && event.kind === "group_ride");
    if (event.entered) return app.connection.leaveEvent();
    if (joinable && event.kind === "ttt") return openMenu("events");
    if (joinable) return app.connection.joinEvent(event.id);
  }
  const race = app.state?.race;
  const me = app.state ? myRider(app.state.riders) : null;
  if (!race || (race.phase !== "countdown" && race.phase !== "running")) return;
  if (inRace(race, me, app.riderId)) app.connection.leaveRace();
  else if (race.phase === "countdown") app.connection.joinRace();
}

/** Whether J and the other keys are likely at hand: a mouse or trackpad, not only a touch screen. */
function hasKeyboard() {
  return !globalThis.matchMedia?.("(pointer: coarse)").matches;
}

/** Lobby banner, running pill and power sharing line of the scheduled event. */
function renderEventCall(event) {
  const keyboard = hasKeyboard();
  const banner = app.trainer instanceof HeartRateTrainer && event?.kind !== "group_ride" ? null : eventBanner(event, { keyboard });
  if (app.notices.event.show(banner ? String(event.id) : null, banner ? eventPill(event) : "")) {
    $("event-call-text").textContent = banner;
    $("event-call").classList.toggle("entered", Boolean(event.entered));
    $("event-call-button").textContent = callLabel(event.entered ? "event.call.leave" : "event.call.join", { keyboard });
  }
  const team = teamLines(event, app.riderId);
  const gap = team?.gap ?? (event?.phase === "running" && event.entered && event.sharing ? groupGapLine(event.sharing.gap_s) : "");
  $("group-gap").hidden = !gap;
  $("group-gap").textContent = gap;
  const line = team?.pull ?? sharingLine(event?.sharing);
  $("sharing-line").hidden = !line;
  $("sharing-line").textContent = line;
}

/** Shows an event's results in the menu's results list; a race I finished moves my riding level. */
function eventFinished(event) {
  const mine = event.results.find((result) => result.rider_id === app.riderId);
  // Everyone on the route hears it; only entrants get the results.
  if (!mine && (!app.eventRide || event.event_kind === "ttt")) return;
  const lines = eventResultRows(event.results, event.event_kind, app.riderId, event.teams);
  const title = event.event_kind === "ttt" ? t("events.kind.trial") : event.event_kind === "race" ? t("events.raceResults") : t("events.groupRideResults");
  app.eventResults = { title, lines };
  showEventResults();
  openMenu("race");
  const startedAt = app.eventStartedAt;
  app.eventStartedAt = null;
  if (event.event_kind !== "race" || mine?.place === undefined || mine?.place === null || !startedAt) return;
  const powers = (app.recorder?.samples ?? []).filter((sample) => sample.t >= startedAt && sample.t <= Date.now()).map((sample) => sample.power || 0);
  if (!powers.length) return;
  const level = levelAfterRace(levelOf(app.profile), powers.reduce((a, b) => a + b, 0) / powers.length);
  if (level === levelOf(app.profile)) return;
  app.profile = profiles.save({ ...app.profile, levelW: level });
  showLevel();
}

function showEventResults() {
  const { title, lines } = app.eventResults;
  $("results-title").textContent = title;
  $("results-title").hidden = false;
  $("race-results").replaceChildren(
    ...lines.map((line) => {
      const item = document.createElement("li");
      item.className = "result";
      item.textContent = line;
      return item;
    }),
  );
}

function renderRaceCall(race, me) {
  const entered = inRace(race, me, app.riderId);
  const call = $("race-call");
  $("leave-race").hidden = !entered;
  const asks = race.phase === "countdown" && !(app.trainer instanceof HeartRateTrainer);
  const pill = asks ? `${entered ? "✓ " : ""}${t("events.kind.race")} · ${formatCountdown(Math.ceil(race.remaining_s))}` : "";
  if (!app.notices.race.show(asks ? "race" : null, pill)) return;
  const others = (race.entrants ?? []).filter((id) => id !== app.riderId).length;
  call.classList.toggle("entered", entered);
  $("race-call-title").textContent = entered ? t("race.call.youreIn") : t("race.call.title", { laps: tn("panels.lap", race.laps) });
  const field = entered ? tn("race.call.othersEntered", others) : tn("race.call.ridersEntered", others);
  $("race-call-text").textContent = t("race.call.startsIn", { s: Math.ceil(race.remaining_s), field });
  $("race-call-button").textContent = callLabel(entered ? "race.call.leave" : "race.call.join", { keyboard: hasKeyboard() });
}

function markerText(marker) {
  if (!marker) return t("ride.roadAhead");
  return marker.inside ? t("ride.markerToGo", { label: marker.label, distance: formatLength(marker.inM) }) : t("ride.markerIn", { label: marker.label, distance: formatLength(marker.inM) });
}

/** Gauge arc and target tick for the cockpit. */
function renderGauge(power, target) {
  const ftp = app.profile.ftp;
  $("gauge-fill").style.strokeDashoffset = String(100 - gaugeFraction(power, ftp) * 100);
  const tick = $("gauge-target");
  tick.hidden = target === null;
  if (target === null) return;
  const angle = Math.PI * (1 - gaugeFraction(target, ftp));
  const point = (r) => [150 + r * Math.cos(angle), 160 - r * Math.sin(angle)];
  const [x1, y1] = point(104);
  const [x2, y2] = point(136);
  tick.setAttribute("x1", x1.toFixed(1));
  tick.setAttribute("y1", y1.toFixed(1));
  tick.setAttribute("x2", x2.toFixed(1));
  tick.setAttribute("y2", y2.toFixed(1));
}

function renderRaceLists(standing) {
  const groups = $("race-groups");
  const around = $("race-around");
  if (!standing) {
    groups.replaceChildren();
    around.replaceChildren();
    return;
  }
  const row = (className, cells) => {
    const item = document.createElement("li");
    if (className) item.className = className;
    for (const [text, cellClass] of cells) {
      const cell = document.createElement("span");
      if (cellClass) cell.className = cellClass;
      cell.textContent = text;
      item.append(cell);
    }
    return item;
  };
  groups.replaceChildren(
    ...standing.groups.slice(0, 5).map((group) =>
      row(group.mine ? "mine" : "", [
        [t("race.group", { label: group.label, riders: tn("menu.riders", group.size) })],
        [formatTimeGap(group.gapS, { mine: group.mine }), "gap"],
      ]),
    ),
  );
  around.replaceChildren(
    ...standing.around.map((entry) =>
      row(entry.mine ? "mine" : "", [
        [String(entry.position), "pos"],
        [riderName(entry.rider), "rider-name"],
        [formatTimeGap(entry.gapS, { mine: entry.mine }), "gap"],
      ]),
    ),
  );
}

// ------------------------------------------------------------- training ---

/** The picked workout on the Training page; null while the FTP test row is picked. */
const selectedWorkout = () => (app.trainingPick === FTP_ROW ? null : app.workouts[Number(app.trainingPick)] ?? null);

/** Keep unsaved imports from this ride. An import that was just saved moves into the library. */
function refreshWorkoutLibrary(selected, saved = null) {
  const imports = app.workouts.filter((workout) => workout.blocks && !workout.id && workout !== saved);
  app.workouts = [...PRESET_WORKOUTS, ...loadWorkouts(riderStore), ...imports];
  const index = app.workouts.findIndex((workout) => selected?.id ? workout.id === selected.id : workout === selected);
  app.trainingPick = String(Math.max(0, index));
  renderWorkoutPicker();
}

/** The rider's saved workouts in the start menu's Workout tab, each opening in the builder. */
function renderOwnWorkouts() {
  const own = loadWorkouts(riderStore);
  $("own-workout-rows").hidden = own.length === 0;
  renderWorkoutRows($("own-workout-rows"), ownRows(own), { onPick: (id) => app.workoutBuilder.open(own.find((workout) => workout.id === id)) });
}

/** The builder opens from the start menu and from a ride's Training page; both show what it saves. */
function initWorkoutBuilder() {
  app.workoutBuilder = createWorkoutBuilder({
    root: $("workout-builder"), behind: () => (app.training ? $("menu") : $("setup")), stack: panels, ftp: () => app.training?.ftp ?? app.profile.ftp,
    onSave: (original, draft) => {
      const id = original?.id ?? randomBytes(16).join("-");
      saveWorkout(riderStore, id, draft, accountClient.serverNow());
      if (app.training) refreshWorkoutLibrary({ id }, original);
      renderOwnWorkouts();
      app.account?.backupNow();
      // The row that opened the builder was just replaced, so closing can't give it the focus back.
      if (original && !app.training) return () => focusWorkoutRow($("own-workout-rows"), id, $("own-workout-new"));
    },
  });
  $("own-workout-new").addEventListener("click", () => app.workoutBuilder.open());
}

function initTraining({ simulated, setSimPower }) {
  const training = app.training;
  app.workoutBuilder.close();
  app.workouts = [...PRESET_WORKOUTS, ...loadWorkouts(riderStore)];
  $("workout-edit").addEventListener("click", () => app.workoutBuilder.open(selectedWorkout()));
  $("workout-export").addEventListener("click", () => {
    const workout = selectedWorkout();
    const name = workout.name.replace(/[^\p{L}\p{N} _-]/gu, "_");
    saveFiles([{ name: name + ".zwo", blob: new Blob([toZwo(workout)], { type: "application/xml" }) }]);
  });
  new ResizeObserver(() => drawWorkoutPreview($("workout-preview"), selectedWorkout())).observe($("workout-preview"));

  $("mode-sim").addEventListener("click", () => training.setMode("sim"));
  $("mode-erg").addEventListener("click", () => training.setMode("erg"));
  $("mode-heart").addEventListener("click", () => training.setMode("heart"));
  for (const [id, direction] of [
    ["erg-up", +1],
    ["erg-down", -1],
    ["intensity-up", +1],
    ["intensity-down", -1],
  ]) {
    $(id).addEventListener("click", () => adjustErg(direction));
  }

  $("menu-foot-start").addEventListener("click", () => {
    if (app.trainingPick === FTP_ROW) {
      app.ftpTest.begin();
    } else {
      const workout = selectedWorkout();
      if (!workout) return;
      training.startWorkout(workout);
      notify(t("training.started", { name: workoutName(workout) }));
    }
    closeMenu();
  });
  $("workout-detail-back").addEventListener("click", () => {
    $("workout-picker").removeAttribute("data-detail-open");
    $("workout-rows").querySelector(`[data-row="${app.trainingPick}"]`)?.focus();
  });
  $("workout-skip").addEventListener("click", () => training.skipSegment());
  $("workout-stop").addEventListener("click", () => training.stopWorkout());
  $("workout-file").addEventListener("change", async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try {
      if (file.size > 512 * 1024) throw new Error(t("training.fileTooLarge"));
      const workout = parseWorkoutFile(await file.text(), { ftp: app.profile.ftp, fileName: file.name });
      app.workouts.push(workout);
      app.trainingPick = String(app.workouts.length - 1);
      renderWorkoutPicker();
      $("training-note").textContent = t("training.imported", { name: workout.name });
    } catch (error) {
      $("training-note").textContent = t("training.importFailed", { message: error.message });
    }
  });

  initFtpTest({ simulated });
  training.on("change", () => {
    renderTraining({ simulated });
    refreshResistance();
    // The simulated trainer leaves ERG power behind when going back to the road.
    if (simulated && training.mode === "sim") setSimPower(app.trainer.power);
  });
  training.on("workoutFinished", (workout) => notify(t("training.finished", { name: workoutName(workout) })));
  renderTraining({ simulated });
}

function initFtpTest({ simulated }) {
  const session = app.ftpTest;
  const actions = {
    begin: () => session.begin(),
    proceed: () => session.proceed(),
    start: () => session.start(),
    back: () => session.back(),
    done: () => session.done(),
    retry: () => session.begin(),
    use: () => {
      applyFtp(session.result.ftp, "tested", { ftpDismissed: null });
      session.reset();
    },
    keep: () => session.reset(),
  };
  for (const slot of ["primary", "secondary"]) {
    $(`ftp-test-${slot}`).addEventListener("click", () => actions[$(`ftp-test-${slot}`).dataset.action]?.());
  }
  $("ftp-test-start").addEventListener("change", (event) => session.setStart(Number(event.target.value)));
  $("ftp-test-step").addEventListener("change", (event) => session.setStep(Number(event.target.value)));
  session.on("change", () => {
    renderFtpTest();
    renderTraining({ simulated });
  });
  // The result sits on the menu's Training page; point to it when that is not showing
  session.on("result", () => {
    if (app.menuDialog?.page !== "training") notify(t("training.rampDone"));
  });
  renderFtpTest();
}

/** Mirrors the session into the training panel. Cheap enough to call every frame. */
function renderFtpTest() {
  const session = app.ftpTest;
  if (!session) return;
  const view = ftpTestState({ state: session.state, startW: session.startW, stepW: session.stepW, liveMinuteW: session.liveMinuteW(), result: session.result, ftp: app.profile.ftp, source: app.profile.ftpSource });
  $("ftp-test-heading").textContent = view.heading;
  setText($("ftp-test-body"), view.body);
  $("ftp-test-fields").hidden = !view.fields;
  for (const [id, value] of [["ftp-test-start", session.startW], ["ftp-test-step", session.stepW]]) {
    if (document.activeElement !== $(id)) $(id).value = String(value);
  }
  for (const [slot, entry] of [["primary", view.primary], ["secondary", view.secondary]]) {
    const button = $(`ftp-test-${slot}`);
    // Idle: the menu's footer begins the test, so its own entry button stays away.
    button.hidden = !entry || entry.id === "begin";
    if (!entry) continue;
    button.textContent = entry.label;
    button.dataset.action = entry.id;
  }
}

/** Writes only when the text changed, so a per-frame call doesn't churn the live region. */
function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

function adjustErg(direction) {
  // The "change" event re-sends resistance.
  app.training.adjust(direction);
}

/** The Training page's list and detail, then the footer's start button. */
function renderWorkoutPicker() {
  app.trainingPick = resolvePick(app.workouts, app.trainingPick);
  const onPick = (id) => {
    if (id === IMPORT_ROW) {
      $("workout-file").click();
      return;
    }
    if (id === NEW_ROW) {
      app.workoutBuilder.open();
      return;
    }
    app.trainingPick = id;
    $("workout-picker").setAttribute("data-detail-open", "");
    renderWorkoutPicker();
    // Redrawn rows drop focus (keyboard, gamepad): keep it on the picked row, or on a phone,
    // where the detail replaces the list, on the way back (bringing the detail's top into view).
    if (getComputedStyle($("workout-rows")).display === "none") {
      $("workout-detail").scrollIntoView?.({ block: "nearest" });
      $("workout-detail-back").focus();
    } else {
      $("workout-rows").querySelector(`[data-row="${id}"]`)?.focus();
    }
  };
  // Rated as the start menu's suggestion card rates them: harder after a hard day.
  const { fatigued } = suggestWorkout(app.menuRecords ?? [], app.profile.ftp, app.goals, Date.now());
  renderWorkoutRows($("workout-rows"), pickerRows(app.workouts, app.trainingPick, { fatigued }), { onPick });
  const testing = app.ftpTest?.state !== "idle";
  const detail = pickerDetail(app.workouts, app.trainingPick);
  const showFtp = detail.kind === "ftp" || testing;
  $("workout-info").hidden = showFtp;
  $("ftp-test").hidden = !showFtp;
  if (showFtp) {
    renderFtpTest();
  } else {
    $("workout-detail-name").textContent = detail.name;
    $("workout-detail-summary").textContent = detail.summary;
    $("workout-description").textContent = detail.description;
    $("workout-description").hidden = detail.description === "";
    // Built workouts (#227) can be edited and exported.
    $("workout-own").hidden = !detail.workout.blocks;
    drawWorkoutPreview($("workout-preview"), detail.workout);
  }
  renderMenuStart();
}

/** The ride menu's footer: "Start <workout>" on the Training page when one can start, else "Ride on". */
function renderMenuStart() {
  const label = startLabel({
    page: app.menuDialog?.page,
    selectedId: app.trainingPick,
    workouts: app.workouts,
    busy: Boolean(app.training?.workout) || app.ftpTest?.state !== "idle",
    studio: Boolean(app.studio),
    // An estimate based on FTP cannot measure FTP.
    canTest: !(app.trainer instanceof HeartRateTrainer),
  });
  const start = $("menu-foot-start");
  start.hidden = !label;
  if (label) setText(start.querySelector(".m-label"), label);
  $("menu-foot-ride-on").hidden = Boolean(label);
}

function renderRidePlan() {
  const root = $("ride-plan");
  if (app.training.workout || app.ftpTest.state !== "idle" || app.trainer instanceof PaddleTrainer) {
    root.hidden = true;
    return;
  }
  renderPlan(root, trainingPlan, {
    training: app.training,
    onRide: (workout) => {
      closeMenu();
      notify(t("training.started", { name: workoutName(workout) }));
    },
  });
}

function renderTraining({ simulated }) {
  if (app.menuDialog?.page === "training") renderRidePlan();
  const training = app.training;
  const erg = training.holdsPower;
  const heart = training.mode === "heart";
  const running = Boolean(training.workout);
  $("mode-sim").setAttribute("aria-pressed", String(!erg));
  $("mode-erg").setAttribute("aria-pressed", String(erg && !heart));
  $("mode-heart").setAttribute("aria-pressed", String(heart));
  $("mode-heart").hidden = !training.canControl || !training.hasHeartRate();
  $("mode-erg").disabled = !training.canControl;
  $("mode-erg").title = training.canControl ? "" : t("training.noHold");
  // The ramp is its own workout: no picker or manual target while a test runs
  const testing = app.ftpTest?.state !== "idle";
  $("erg-manual").hidden = !erg || running || testing;
  $("erg-intensity").hidden = !running || training.locked;
  $("workout-skip").hidden = training.locked;
  // The HUD's copies of the same controls
  $("hud-skip").hidden = training.locked;
  $("hud-intensity-down").parentElement.hidden = training.locked;
  $("workout-rows").hidden = running || testing;
  // The ramp is a locked workout too, but its detail holds the test's instructions and "I'm done" button.
  $("workout-picker").hidden = running && !testing;
  $("workout-running").hidden = !running;
  renderWorkoutPicker();
  $("workout-name").textContent = running ? workoutName(training.workout) : heart ? t("training.heartRate") : erg ? t("training.ergManual") : t("training.none");
  for (const button of workoutWindowButtons()) button.hidden = !workoutWindow.supported || !(running || erg);
  $("erg-badge").hidden = !erg && !training.guided;
  $("erg-badge").textContent = training.guided ? t("training.guided") : heart ? t("training.bpm", { bpm: training.heartTarget }) : "ERG";
  $("hud-gear-tile").hidden = !app.gearbox || erg;
  if (!running) resetWorkoutHud();
  $("erg-target").textContent = heart ? t("training.bpm", { bpm: training.heartTarget }) : `${training.ergTarget} W`;
  $("heart-hint").hidden = !heart;
  $("intensity-value").textContent = `${Math.round(training.intensity * 100)} %`;
  $("erg-hint").hidden = !erg;
  $("power-hint").hidden = !simulated || erg;
  $("sim-panel").hidden = !simulated || erg;
  $("sim-stepper").hidden = !simulated || erg;
  if (app.gearbox) $("shift-hint").hidden = erg;
  $("training-note").textContent = !training.canControl
    ? t("training.powerOnlyNote")
    : erg && app.gearbox
      ? t("training.shiftPaused")
      : "";
}

/** The running block as SpokenCues.block() takes it, at the rider's own watts. */
function spokenBlock({ index, segment }) {
  const scale = (app.training.player?.ftp ?? app.profile.ftp) * app.training.intensity;
  return { index, label: segmentLabel(segment.label), watts: segment.free ? null : [segment.from * scale, segment.to * scale], durationS: segment.durationS };
}

function resetWorkoutHud() {
  $("workout-block").textContent = t("training.startHint");
  $("workout-next").textContent = "";
  $("workout-block-time").textContent = "–";
  $("workout-elapsed").textContent = "0:00";
  $("workout-remaining").textContent = "0:00";
  $("workout-avg").textContent = "– W";
  $("workout-progress").style.width = "0%";
  app.workoutPower = { joules: 0, seconds: 0, lastT: null };
}

/** Which block runs and what comes after it, for the HUD and the small window. */
function workoutLines(state) {
  const { workout, player } = app.training;
  const next = workout.segments[state.index + 1];
  const nextWatts = next ? Math.round(((next.from + next.to) / 2) * (player?.ftp ?? app.profile.ftp) * app.training.intensity) : 0;
  const cadence = state.segment.cadence ? ` · ${formatNumber(state.segment.cadence)} rpm` : "";
  return {
    block: t("training.block", { n: state.index + 1, total: workout.segments.length, label: segmentLabel(state.segment.label) }) + cadence + (player?.paused ? t("training.paused") : ""),
    next: next ? t(next.free ? "builder.nextFree" : "training.next", { label: segmentLabel(next.label), time: formatDuration(next.durationS), watts: nextWatts }) : t("training.lastBlock"),
  };
}

/** What the small workout window shows (#266), or null once the ride is over. */
function workoutWindowReading() {
  if (!app.training || app.finished) return null;
  const training = app.training;
  const state = training.workout ? training.workoutState() : null;
  // Holding a heart rate, + and − change that target, so it is the one shown.
  const heart = training.mode === "heart";
  const held = heart ? `${t("training.heartRate")} · ${t("training.bpm", { bpm: training.heartTarget })}` : training.mode === "erg" ? t("training.ergManual") : t("training.none");
  const lines = state && !state.finished ? workoutLines(state) : { block: held, next: "" };
  const chart = state && !state.finished ? { workout: training.workout, elapsedS: state.elapsedS, colors: themeColors() } : null;
  return { ...app.session.freshReading(), target: heart ? training.heartTarget : training.targetWatts(), blockLeftS: state && !state.finished ? state.segmentRemainingS : null, totalLeftS: state && !state.finished ? state.remainingS : null, adjustable: !training.locked, chart, ...lines };
}

const workoutWindow = createWorkoutWindow({
  read: workoutWindowReading,
  nudge: (direction) => adjustErg(direction),
  settings: {
    chartOpen: () => readSetting(WINDOW_CHART_KEY) !== "0",
    setChartOpen: (open) => writeSetting(WINDOW_CHART_KEY, open ? "1" : "0"),
  },
  onChange: (open) => {
    for (const button of workoutWindowButtons()) button.setAttribute("aria-pressed", String(open));
  },
  onError: (error) => notify(t("training.windowError", { message: error.message }), "error"),
});

function workoutWindowButtons() {
  return [$("hud-window"), $("workout-window")];
}

function renderWorkoutProgress(time) {
  const reading = app.session.workoutReading();
  const state = app.training.tick(time, reading);
  // After the training clock, so the ramp's elapsed seconds are current
  app.ftpTest?.tick(time, reading);
  if (app.ftpTest?.state === "warmup") renderFtpTest();
  const workout = app.training.workout;
  if (!state || state.finished || !workout) return app.spokenCues?.block(null);
  const paused = app.training.player?.paused;

  // Average power over the workout's riding time (pauses excluded).
  const stats = app.workoutPower;
  if (stats.lastT !== null && !paused) {
    const dt = Math.min(1, time - stats.lastT);
    stats.joules += reading.power * dt;
    stats.seconds += dt;
  }
  stats.lastT = time;

  if (app.layout === "training") {
    drawWorkout($("workout-chart"), { workout, elapsedS: state.elapsedS, colors: themeColors() });
  }
  const total = state.elapsedS + state.remainingS;
  // The studio's coach talks through its classes.
  if (!app.studio) spokenCues().block(spokenBlock(state));
  const lines = workoutLines(state);
  $("workout-block").textContent = lines.block;
  $("workout-next").textContent = lines.next;
  $("workout-block-time").textContent = formatDuration(state.segmentRemainingS);
  $("workout-elapsed").textContent = formatDuration(state.elapsedS);
  $("workout-remaining").textContent = formatDuration(state.remainingS);
  $("workout-avg").textContent = stats.seconds > 0 ? `${Math.round(stats.joules / stats.seconds)} W` : "– W";
  $("workout-progress").style.width = `${total > 0 ? ((state.elapsedS / total) * 100).toFixed(1) : 0}%`;
}

// ---------------------------------------------------------------- views ---

function initViews() {
  $("view-3d").addEventListener("click", () => setViewMode("3d"));
  $("view-map").addEventListener("click", () => setViewMode("map"));
  $("view-side").addEventListener("click", () => setViewMode("side"));
  $("view-video").addEventListener("click", () => setViewMode("video"));
  $("camera-mode").addEventListener("click", () => cycleCamera());
  const graphics = $("quality-mode");
  graphics.replaceChildren(...["auto", ...QUALITY_LEVELS].map((id) => new Option(t("graphics.label", { level: t(GRAPHICS_LABELS[id]) }), id)));
  graphics.addEventListener("change", (e) => setGraphics(e.target.value));
  $("time-mode").addEventListener("change", (e) => setTimeMode(e.target.value));
  $("view-3d").disabled = true;
  setViewMode("map", { remember: false });

  if (!isWebGl2Available()) {
    $("view-note").textContent = t("view.needsWebgl");
    return;
  }
  // A ride on the map can ask for 3D: its world is loaded then.
  $("view-3d").disabled = !canLoadWorld();
  $("view-side").hidden = !canLoadWorld();
  // Loaded behind the loading screen: built, baked and warmed up already.
  const loaded = app.loadedWorld;
  app.loadedWorld = null;
  if (loaded?.view) show3d(loaded.scene, loaded.view);
  else if (loaded?.view2d) {
    adopt2d(loaded.view2d);
    setViewMode(startingViewMode(readSetting(VIEW_KEY)), { remember: false });
  } else if (app.workout) {
    $("workout-note").textContent = t("view.gymNeeds3d");
    $("workout-note").hidden = false;
  }
}

/** A route file from the server (the default route without an id). */
async function fetchRouteFile(id) {
  if (gpxPicker.cards.some((card) => card.id === id)) {
    const file = await app.gpx.file(id);
    if (!file) throw new Error(t("gpx.error.storage"));
    return file;
  }
  const response = await fetch(id ? `/api/route?id=${encodeURIComponent(id)}` : "/api/route");
  if (!response.ok) throw new Error(t("join.error.route", { status: response.status }));
  return response.json();
}

/** A shared map's road network file (#26); fails for maps without one. */
async function fetchNetworkFile(mapId) {
  const response = await fetch(`/api/map?id=${encodeURIComponent(mapId)}`);
  if (!response.ok) throw new Error(t("join.error.network", { mapId, status: response.status }));
  return response.json();
}

/** Shows the 3D view once its world is built (or takes the menu's view as it is). */
/**
 * Shows the ride's 3D view, loaded and warmed up already (see `loadRideWorld3d`, `rebuildRideWorld`), in `mode` or
 * the stored view.
 */
function show3d(scene, view, mode = null) {
  app.view3d = view;
  app.view3d.routes = app.routes;
  app.view3d.network = app.network;
  // Its first seconds compile shaders and settle: not a measure of the device.
  qualityProbe().settle(now(), QUALITY_PROBE_WARMUP_S);
  app.view3d.setLemons(app.lemonHunt?.lemons);
  // The bay has no plan to draw our 2D views from.
  if (scene) show2d(app.view3d.world, view);
  applyMyLook();
  if (app.view3d.route !== app.route) app.view3d.setRoute(app.route);
  $("view-note").textContent = "";
  $("view-3d").disabled = false;
  const camera = readSetting(CAMERA_KEY);
  if (CAMERA_MODES[camera]) app.view3d.setCameraMode(camera);
  renderCameraButton();
  setTimeMode(TIME_MODES.includes(readSetting(TIME_KEY)) ? readSetting(TIME_KEY) : "day");
  // The saved choice as it is: as a level, Cinematic would read as Ultra and build the world again.
  setQuality(graphicsValue(readSetting(QUALITY_KEY)));
  // The stored level changed since this world was loaded: it is being built again at that level.
  if (app.view3d !== view) return;
  setViewMode(mode ?? startingViewMode(readSetting(VIEW_KEY), { workout: Boolean(app.workout) }), { remember: false });
  // Each gym's statues, unless the loading gave the view these rows already (a workout's may differ).
  const rows = rideStatueRows(app.view3d);
  if (dressedStatues.get(app.view3d) !== statueKey(rows)) app.view3d.setStatues(rows);
  dressedStatues.set(app.view3d, statueKey(rows));
  const rideGym = gymOfRoute(app.view3d.gyms, app.route);
  app.workoutGym = app.workout ? rideGym : null;
  app.workoutRowFigures = app.workout ? (rows.find((row) => row.gym === rideGym)?.figures ?? []) : [];
  // The workout watches my avatar on the gym mat (#77), from the front and, in the side-view box, from the side.
  const gym = app.workout ? rideGym : null;
  // Shown only where the 3D gym draws into it.
  $("workout-side-view").hidden = !gym;
  if (gym) {
    const reducedMotion = prefersReducedMotion();
    app.view3d.workoutMode(gym, { reducedMotion, sideView: document.getElementById("workout-side-view") });
  }
}

/** C: the next camera of this ride's View controls (the workout's gym camera does not cycle). */
function cycleCamera() {
  const current = app.studio ? studioCameraMode() : app.view3d?.camera.mode;
  const cameras = viewControls({ studio: Boolean(app.studio) }).cameras;
  const index = cameras.findIndex((camera) => camera.id === current);
  if (index < 0) return;
  const next = cameras[(index + 1) % cameras.length];
  setCamera(next.id);
  if (app.studio) notify(t("camera.label", { mode: next.label }));
}

/** The studio camera on screen: in the building's world or in the room alone; undefined outside a class. */
function studioCameraMode() {
  if (!app.studio) return undefined;
  return app.view3d ? app.view3d.camera.mode : app.studioView?.cameraMode;
}

/** Switches the road's or the studio's camera and remembers it. */
function setCamera(id) {
  if (app.studio) {
    if (!STUDIO_CAMERAS.includes(id)) return;
    if (app.view3d) app.view3d.setCameraMode(id);
    else if (app.studioView) app.studioView.cameraMode = id;
    else return;
    writeSetting(STUDIO_CAMERA_KEY, id);
  } else {
    if (!app.view3d || !CAMERA_MODES[id]) return;
    app.view3d.setCameraMode(id);
    if (CAMERA_MODES[app.view3d.camera.mode]) writeSetting(CAMERA_KEY, app.view3d.camera.mode);
    renderCameraButton();
  }
  refreshViewChoices();
}

/** A road camera mode's name; the workout's gym camera is not one of the ride's modes. */
function cameraName(mode) {
  return { chase: t("camera.chase"), close: t("camera.close"), drone: t("camera.drone"), side: t("camera.side"), seat: t("camera.seat"), pov: t("camera.pov"), wide: t("camera.wide"), coach: t("camera.coach") }[mode] ?? t("camera.gym");
}

function renderCameraButton() {
  // The gym camera does not cycle.
  $("camera-mode").textContent = t("camera.label", { mode: cameraName(app.view3d.camera.mode) });
}

const GRAPHICS_LABELS = { auto: "viewPopover.timeAuto", low: "graphics.low", medium: "graphics.medium", high: "graphics.high", ultra: "graphics.ultra", cinematic: "graphics.cinematic" };

/** "auto" while the level follows the device (the probe steps it down), else the level (or Cinematic) picked. */
function graphicsChoice() {
  return readSetting(QUALITY_AUTO_KEY) === "1" ? "auto" : graphicsValue(readSetting(QUALITY_KEY), { studio: Boolean(app.studio) });
}

/**
 * A graphics pick from the menu or the View popover: a level, or "auto" (the level that suits the device, which
 * the ride's probe then steps down while frames stay slow). One pick is one rebuild.
 */
function setGraphics(choice) {
  if (!app.view3d) return;
  const automatic = choice === "auto";
  writeSetting(QUALITY_AUTO_KEY, automatic ? "1" : "0");
  writeSetting(BAY_LEVEL_KEY, "");
  const level = automatic ? deviceQuality() : graphicsValue(choice);
  if (isCinematicChoice(level) && !cinematicRide()) notify(t("graphics.cinematicNote"));
  if (inBay() && withoutLow("bay", level)) notify(t("world.bayNoLow"));
  // A new preference can leave the current world unchanged (studio or forced Cinematic).
  setQuality(level);
}

/** The level `chooseQuality` gives this device (never 2D here: the 3D view is on screen). */
function deviceQuality() {
  const level = chooseQuality({
    webgl2: true,
    deviceMemory: globalThis.navigator?.deviceMemory,
    saveData: Boolean(globalThis.navigator?.connection?.saveData),
    coarsePointer: Boolean(globalThis.matchMedia?.("(pointer: coarse)").matches),
  });
  return QUALITY_LEVELS.includes(level) ? level : "low";
}

function renderGraphicsChoice() {
  $("quality-mode").value = graphicsChoice();
  refreshViewChoices();
}

function setQuality(picked) {
  const view = app.view3d;
  // Live Cinematic rides Ultra (with `?quality=cinematic` whatever is picked: kept for the next ride without it).
  const { stored, level, rebuild } = graphicsSwitch({ picked, viewQuality: view.quality, cinematicOn: liveCinematicOn, asked: LIVE_CINEMATIC });
  const quality = levelOn(app.routeFile?.id, level);
  // The bay has no Cinematic of its own, and some of its levels look the same: no new world for those.
  const changed = inBay() ? !sameBayDrawing(view.quality, quality, touchScreen()) : rebuild;
  if (inBay() && !changed) view.quality = quality;
  writeSetting(QUALITY_KEY, stored);
  if (changed) app.perfLog?.event(performance.now(), `graphics ${view.quality} -> ${quality}`);
  $("ride").dataset.quality = quality;
  renderGraphicsChoice();
  // Another level on the road is a new world, built (the old one freed first) under the overlay; the studio's changes in place.
  if (changed && !app.studio && app.routeFile) return rebuildRideWorld(app.viewMode === "map" ? null : app.viewMode);
  view.setQuality(quality);
  // The posters' atlas size goes with the level (the loading painted the first ones).
  if (changed) paintRideBoardPosters(view);
}

/**
 * Chooses and paints the posters of `view`'s roadside boards into the atlas of its quality and hands them over.
 * `uploads` are `{id, text, image}` (the rider's own boards, decoded); the menu's view passes none.
 */
function paintBoardPosters(view, routeId, uploads) {
  try {
    const atlas = qualitySettings(view.quality).boards.atlas;
    const plan = boardPosterPlan(view.boards, { routeId, uploads, dateKey: isoDate(Date.now()), atlas, makeCanvas: createCanvas });
    view.setBoardPosters(plan.atlas, plan.slotOf, plan.slotCount);
  } catch (error) {
    console.error(error);
  }
}

/** The ride's last poster atlas (posters/plan.js ridePosterPlan): a quality change with the same posters keeps it. */
let rideAtlas = null;

/**
 * The ride view's posters: the default ones plus the rider's own boards (kept on the device, never sent anywhere).
 * Painted when the view is shown and again when its quality (so its atlas size) changes; only the uploads chosen for a
 * board are decoded. The menu's drone view and the studio get the defaults only.
 */
async function paintRideBoardPosters(view, { isCurrent = () => app.view3d === view } = {}) {
  if (!view?.boards?.length || app.studio) return;
  const route = app.route;
  let entries = [];
  try {
    entries = await app.boards.list();
  } catch (error) {
    console.error(error);
  }
  try {
    const plan = await ridePosterPlan(view.boards, {
      routeId: route?.id ?? null,
      uploads: entries,
      dateKey: isoDate(Date.now()),
      atlas: qualitySettings(view.quality).boards.atlas,
      makeCanvas: createCanvas,
      decode: (blob) => createImageBitmap(blob),
      lang: getLocale(),
      previous: rideAtlas,
    });
    // Another view or route came meanwhile: its own paint wins.
    if (!isCurrent() || app.route !== route) return;
    rideAtlas = plan;
    view.setBoardPosters(plan.atlas, plan.slotOf, plan.slotCount);
  } catch (error) {
    console.error(error);
  }
}

function setTimeMode(mode) {
  const next = TIME_MODES.includes(mode) ? mode : "day";
  app.timeMode = next;
  // The 2D map has no view to configure, but it reads the same setting.
  app.view3d?.setTimeMode(next);
  app.view2d?.setTimeMode(next);
  $("time-mode").value = next;
  writeSetting(TIME_KEY, next);
  refreshViewChoices();
}

/** The 2D views of a built world (the same scene the 3D view draws); null where the sprite baker cannot start. */
function make2d(scene) {
  if (!scene) return null;
  const view = new View2D($("ride-map"), app.route, scene, { season: app.season, timeMode: app.timeMode, weather: weatherToday() });
  if (view.available) return view;
  view.dispose();
  return null;
}

/** Shows the 2D views of `view3d`'s world: the ones its loading made, or new ones. */
function show2d(scene, view3d = null) {
  const prepared = view3d ? prepared2d.get(view3d) : null;
  if (view3d) prepared2d.delete(view3d);
  dispose2d();
  const view = prepared ?? make2d(scene);
  if (view) adopt2d(view);
}

/** Makes `view` the ride's 2D views, on its route and time of day. */
function adopt2d(view) {
  view.setRoute(app.route);
  view.setTimeMode(app.timeMode);
  app.view2d = view;
}

function dispose2d() {
  app.view2d?.dispose();
  app.view2d = null;
  // The side view goes with the 2D views: fall back to the map and hide its button (the stored choice stays).
  setViewMode(app.viewMode === "side" ? "map" : app.viewMode, { remember: false });
}

function setViewMode(mode, { remember = true } = {}) {
  // Our map and side view know nothing of the bay's ground.
  if (app.view3d && inBay()) {
    mode = "3d";
    remember = false;
  }
  // The 3D view asked for on the map with no 3D world loaded (the ride started in 2D), or the side view without its
  // 2D views: load it.
  if ((mode === "3d" || (mode === "side" && !app.view2d)) && !app.view3d && !rideWorldBuilding && app.ride && !app.studio && !app.workout && app.routeFile && isWebGl2Available()) {
    if (remember) writeSetting(VIEW_KEY, mode);
    rebuildRideWorld(mode);
    return;
  }
  const use3d = mode === "3d" && Boolean(app.view3d);
  const side = mode === "side" && Boolean(app.view2d);
  const video = mode === "video" && routeHasVideo();
  const next = use3d ? "3d" : side ? "side" : video ? "video" : "map";
  if (video) {
    startRideVideo();
    // The 3D world isn't drawn under the video: freed, it leaves the memory to the weak device this view is for.
    // The 2D views stay, so the map is there at once when the video fails. Back in 3D the world is built again.
    if (app.view3d && !rideWorldBuilding) {
      const old = app.view3d;
      app.view3d = null;
      old.dispose();
      logWorldEvent("world disposed for the video"); // i18n-ok: a performance log line
    }
  } else stopRideVideo();
  if (next !== app.viewMode) app.perfLog?.event(performance.now(), `view ${next === "3d" ? "3D" : next}`);
  app.viewMode = next;
  app.view2d?.setMode(app.viewMode);
  $("world-wrap").hidden = !use3d;
  $("ride-map").hidden = use3d || video;
  $("ride-video").hidden = !video;
  $("view-video").setAttribute("aria-pressed", String(video));
  $("view-video").hidden = !routeHasVideo();
  $("view-3d").setAttribute("aria-pressed", String(use3d));
  $("view-map").setAttribute("aria-pressed", String(app.viewMode === "map"));
  $("view-side").setAttribute("aria-pressed", String(side));
  $("view-side").hidden = !app.view2d && !canLoadWorld();
  $("scene-controls").hidden = !use3d;
  // Video is kept too (#174): a ride on a route without a recording starts on the map and stays there.
  if (remember) writeSetting(VIEW_KEY, app.viewMode);
  refreshViewChoices();
}

function myRider(riders) {
  return riders.find((rider) => rider.id === app.riderId);
}

/**
 * Follows my rider onto the road the server has me on (#15). On a route I
 * ride its geometry. Through a turn away from it (picked, near the
 * junction, until a little past it) and off every route I ride a road of my
 * own built from the network: the road before, this one and the next, so
 * camera and rider take the turn smoothly instead of running on along the
 * old route until the server's next state. Returns my rider in the terms of
 * the road I ride.
 */
function followMyRoad(rider) {
  const road = rider.road ?? null;
  app.myRoad = road;
  const network = app.network;
  app.lapHeld = atOwnFerry(network, app.ghostLap?.run.route, rider);
  // At sea the server names no road: what was said on the pier still holds.
  if (rider.ferry?.boat === undefined) app.boundFor = app.routes.get(road?.bound) ?? null;
  showRoadName();
  const known = (step) => step && Boolean(network?.road(step[0]));
  const current = road && [road.edge, road.dir];
  const next = road?.next ? [road.next.edge, road.next.dir] : null;
  const pier = network?.piers.has(road?.edge);
  const onRoute = rider.route !== null && !pier;
  const route = onRoute && rider.route ? app.routes.get(rider.route) : null;
  let handingBack = false;
  const ownRoad = (() => {
    if (!known(current)) return false;
    if (!onRoute) return true;
    const { length } = network.road(road.edge);
    // A turn off this route is planned at the junction ahead.
    const turning = known(next) && length - road.offset <= JUNCTION_WINDOW_M && !routeContinues(rider.route, current, next);
    // Just turned: until past the corner the route's geometry doesn't match my own road.
    const settling = app.offRoute && road.offset < TURN_SETTLE_M && app.offRoute.steps.some((s) => s[0] === current[0] && s[1] === current[1]);
    handingBack = settling && !turning;
    return turning || settling;
  })();
  if (!ownRoad) {
    if (road && onRoute) app.lastRoad = road;
    app.offRoute = null;
    if (route && route !== app.route) switchRoute(route);
    return rider;
  }
  const key = JSON.stringify([current, next]);
  if (app.offRoute?.key !== key) {
    const same = (x, y) => x && y && x[0] === y[0] && x[1] === y[1];
    const before = app.offRoute ? app.offRoute.current : app.lastRoad && [app.lastRoad.edge, app.lastRoad.dir];
    const prev = app.offRoute && same(app.offRoute.current, current) ? app.offRoute.prev : before;
    // Not where one comes from by ferry, or before turning round: no road leads from there to here.
    const behind = known(prev) && !same(prev, current) && leadsOnto(network, prev, current) ? prev : null;
    const { geometry, distanceAt, steps } = offRouteRoad(network, [behind, current, next].filter(known));
    app.offRoute = { key, current, prev, steps, distanceAt };
    app.routes.set(OFF_ROUTE_ID, geometry);
    switchRoute(geometry, onRoute ? route : (pierRoutes(network, ferryName).find(({ id }) => id === rider.route) ?? null));
  }
  return onMyOwnRoad(rider, handingBack);
}

const ferryName = (id) => t(`ferry.name.${id}`);

/** Place me and everyone sharing my temporary road in the same coordinates. */
function onMyOwnRoad(rider, handingBack = false) {
  const own = app.offRoute;
  const road = rider.road;
  if (!own || !road) return rider;
  const i = own.steps.findIndex(([e, d]) => e === road.edge && d === road.dir);
  return i < 0 ? rider : { ...rider, route: OFF_ROUTE_ID, distance: own.distanceAt(i, road.offset, app.routes.get(rider.route), rider.distance, handingBack) };
}

/** True if `route` (an id) rides `next` right after `current`. */
function routeContinues(routeId, current, next) {
  const walk = app.network?.routes.find((r) => r.id === routeId)?.walk ?? [];
  return walk.some(([e, d], i) => e === current[0] && d === current[1] && walk[(i + 1) % walk.length][0] === next[0] && walk[(i + 1) % walk.length][1] === next[1]);
}

/**
 * Rides on along `route` (another route, or my own road). `named` is the
 * route my own road belongs to while turning or settling, or the ferry whose pier it is (null off route).
 */
function switchRoute(route, named = null) {
  app.route = route;
  app.smoother.route = route;
  app.view3d?.setRoute(route);
  app.view2d?.setRoute(route);
  startLemonHunt(route);
  startGhostLap(route);
  // Keep the odometer across the turn, but drop the old lap position.
  app.capture?.resetRoutePosition({ turning: true });
  nameRoad(route.id !== OFF_ROUTE_ID ? route.name : named ? named.name : t("ride.offRoute"));
}

function nameRoad(name) {
  app.roadName = name;
  showRoadName();
}

function showRoadName() {
  const name = app.boundFor?.name ?? app.roadName;
  if ($("hud-route").textContent !== name) $("hud-route").textContent = name;
}

/** The roads at the junction ahead, while it's in reach (not for race or event entrants: the server locks their turns). */
function renderJunction(race, me) {
  const canTurn = app.network && !notCaptain() && !inRace(race, me, app.riderId) && !app.state?.event?.entered;
  // The ferry's pier is one of the roads while it is offered.
  const harbour = canTurn && app.ferryClock && !app.vehicleId ? ferryAhead(app.network, app.myRoad) : null;
  const toGo = harbour && harbour.toGo <= JUNCTION_WINDOW_M ? harbour.toGo : null;
  const boat = app.ferryPlan?.update({ toGo, ridden: app.rideDistance, speed: me.speed, roundS: ferryRoundS(), pierM: harbour?.pierM ?? 0, planned: Boolean(harbour) && app.myRoad.next?.edge === harbour.end.road });
  const junction = canTurn ? junctionAhead(app.network, app.myRoad, {
    // Turned off the way back to it, one isn't on the route with the ferry any more.
    routeId: lastRouteId() === app.boundFor?.id ? null : lastRouteId(),
    listed: app.info?.routes,
    routesOnly: inBay(),
    ferry: Boolean(boat),
    around: app.lastOnRoute && wayRound(app.network, app.routes.get(app.lastOnRoute.routeId), app.lastOnRoute.distanceM),
    back: app.boundFor && wayBack(app.network, app.boundFor, app.myRoad),
  }) : null;
  const key = junction?.options.map((o) => `${o.edge}:${o.dir}`).join() ?? null;
  const title = junction ? t("junction.title", { place: junction.place?.name ?? t("junction.place"), distance: formatLength(junction.toGo) }) : "";
  const open = app.notices.junction.show(key, title);
  // Minimized, the lane keys change lanes: nobody turns off without seeing it.
  app.junction = open ? junction : null;
  const list = $("junction-options");
  if (!open) {
    list.dataset.key = "";
    return;
  }
  $("junction-title").textContent = title;
  const below = (option) => {
    if (option.ferry) return t("ferry.leaves", { time: formatDuration(boat.leavesIn) });
    if (option.around) return formatLength(option.around);
    return option.towards ? t("ride.towards", { name: option.towards }) : "";
  };
  // Same roads as before: only the pick and the ferry's time change (rebuilding would eat taps).
  if (list.dataset.key === key) {
    junction.options.forEach((option, i) => {
      const button = list.children[i];
      button?.setAttribute("aria-pressed", String(option.planned));
      if (button && option.ferry) button.lastElementChild.textContent = below(option);
    });
    return;
  }
  list.dataset.key = key;
  list.replaceChildren(
    ...junction.options.map((option) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "junction-option";
      button.setAttribute("aria-pressed", String(option.planned));
      const arrow = option.ferry ? $("ferry-sign").content.firstElementChild.cloneNode(true) : document.createElement("span");
      if (!option.ferry) {
        arrow.className = "junction-arrow";
        arrow.textContent = { left: "←", straight: "↑", right: "→" }[option.side];
      }
      const label = document.createElement("span");
      if (option.ferry) label.textContent = t("ferry.to", { name: t(`ferry.place.${option.ferry.to}`) });
      else if (option.around) label.textContent = t("ferry.byRoad");
      else if (option.back) label.textContent = t("ferry.backTo", { name: app.boundFor.name });
      else label.textContent = option.route ? option.route.name : t("ride.offRoute");
      const towards = document.createElement("small");
      towards.textContent = below(option);
      // On a phone too: when the ferry leaves, and which of two roads of the same route this is.
      const namesakes = junction.options.filter(({ route }) => route && route === option.route);
      towards.classList.toggle("junction-below", Boolean(option.ferry || option.around) || namesakes.length > 1);
      button.append(arrow, label, towards);
      button.addEventListener("click", () => chooseTurn(option));
      return button;
    }),
  );
}

/** Takes `option` at the junction ahead (the server confirms with the next state). */
function chooseTurn(option) {
  if (app.finished) return;
  if (!option || !app.junction || !app.myRoad) return;
  app.connection.turn(option.edge);
  app.myRoad = { ...app.myRoad, next: { edge: option.edge, dir: option.dir } };
  renderJunction(app.state.race, myRider(app.state.riders));
}

/** The grade where a rider is, in percent: none while they stand for the ferry or are on board, as for their trainer. */
const gradeUnder = (rider) => (rider.ferry ? 0 : app.route.gradeAt(rider.distance));

/** Seconds into the ferries' round now. */
function ferryRoundS() {
  return app.ferryClock ? app.ferryClock.roundS + now() - app.ferryClock.at : 0;
}

/** The route I ride, or rode last: off every route, on a pier and at sea too. */
function lastRouteId() {
  return app.lastOnRoute?.routeId ?? app.route.id;
}

/** The road a rider's metres count along: their route, or the ferry's pier. */
function routeUnder(rider) {
  return app.routes.get(rider.route) ?? app.network?.piers.get(rider.road?.edge);
}

/** Riders on my route (all of them from a server that doesn't say). */
function onMyRoute(rider) {
  return onRoute(rider, app.route.id);
}

/** What the feed says after a cheer, a report or a block. */
const DONE_TEXT = Object.freeze({ cheered: "cheer.sent", reported: "moderation.reported", blocked: "moderation.blocked", unblocked: "moderation.unblocked" });

/**
 * Cheer (#260), report and block (App Store guideline 1.2): a tap on another rider in the Riders drawer
 * or on their chat line opens the sheet. Set up once; blocks are kept on this device.
 */
function initModeration() {
  if (app.riderActions) return;
  const sheet = $("rider-actions");
  app.riderActions = createRiderActions({
    els: { root: sheet, title: $("rider-actions-title"), report: $("rider-actions-report"), block: $("rider-actions-block"), cancel: $("rider-actions-cancel"), cheer: $("rider-actions-cheer"), text: $("rider-actions-text"), reasons: [...sheet.querySelectorAll("[data-reason]")] },
    stack: panels,
    blocklist: app.blocklist,
    report: (id, reason, onFoot) => (onFoot ? app.connection?.reportWalker(id, reason) : app.connection?.report(id, reason)),
    cheer: (riderId) => app.connection?.cheer(riderId),
    onDone: (kind, name) => {
      notify(t(DONE_TEXT[kind], { name }));
      if (kind !== "reported" && app.inviting) requestInvite();
      const me = app.state && myRider(app.state.riders);
      if (me && !$("social").hidden) renderRiderLists(me);
    },
  });
  const open = (rider) => app.riderActions.open(rider);
  const pick = (event) => {
    const row = event.target.closest?.("[data-rider-id]");
    if (!row) return;
    event.preventDefault();
    open(riderOfRow(row));
  };
  const pickByKey = (event) => {
    if (event.key === "Enter" || event.key === " ") pick(event); // i18n-ok (key names)
  };
  // The rider list is redrawn several times a second, so a click can miss: a tap is told
  // from the press and release instead, and a scroll that starts on a row opens nothing.
  const tap = createTapPicker({ onPick: open });
  app.riderListTap = tap;
  // Taps on chat lines go the same way: iOS doesn't send a click for a tap on plain text.
  for (const element of [$("rider-list"), $("walker-list"), $("feed")]) {
    element.addEventListener("pointerdown", (event) => tap.down(event));
    element.addEventListener("pointerup", (event) => tap.up(event));
    element.addEventListener("pointercancel", () => tap.cancel());
    element.addEventListener("keydown", pickByKey);
  }
}

/** The Riders drawer's lists: humans (here and on other routes), the people on foot and the bots nearby. */
function renderRiderLists(me) {
  const routes = [...routesOf(app.info), ...pierRoutes(app.network, ferryName)];
  const elsewhere = (app.state.elsewhere ?? []).map((rider) => ({ rider, routeName: elsewhereName(rider, routes) }));
  const sections = riderSections(me, app.state.riders, app.route, elsewhere);
  const isBlocked = (name) => app.blocklist.has(name);
  renderRiderList($("rider-list"), sections.humans, app.riderId, { isBlocked });
  renderWalkerList($("walker-list"), app.walkers, { isBlocked });
  $("walker-heading").hidden = $("walker-list").hidden = app.walkers.length === 0;
  renderRiderList($("bot-list"), sections.bots, app.riderId);
  $("bot-heading").hidden = $("bot-list").hidden = sections.bots.length === 0;
}

function updatePanels() {
  const me = myRider(app.state.riders);
  if (!me) return;
  if (app.menuDialog?.isOpen) renderMenuStatus();
  // The lists are rebuilt only while their drawer is open (opening it renders them), and not
  // while a finger is on a rider row: iOS would send the release to the replaced row.
  if (!$("social").hidden && !app.riderListTap?.held) renderRiderLists(me);
  renderOnline();
  renderGoalLine();
  if (app.layout === "broadcast") renderRiderList($("hud-nearby"), nearbyRiders(me, app.state.riders, app.route, 7), app.riderId);
  const race = raceOfMyWave(app.state.race, app.state.event, me);
  // Event results stay until the next race is called.
  if (race.phase === "countdown") {
    app.eventResults = null;
    $("results-title").hidden = true;
  }
  if (!app.eventResults) renderResults($("race-results"), race.results ?? [], app.riderId, (id) => app.state.riders.find((rider) => rider.id === id));
  const event = app.state.event;
  if (event?.entered && !app.eventRide && (event.kind !== "ttt" || event.phase === "running")) app.eventRide = { kind: event.kind, routeName: app.route.name };
  renderEventCall(event);
  const status = raceStatus(race, me.lap);
  $("race-status").textContent = status;
  // The race banner covers the countdown; the pill shows a running race, and a finished one to its riders.
  $("race-status").hidden = !showsRaceStatus(race, app.riderId);
  if (event?.phase === "running" && event.entered && (!race.phase || race.phase === "idle")) {
    $("race-status").textContent = t("race.running", { name: event.name });
    $("race-status").hidden = false;
  }
  $("start-race").disabled = race.phase === "countdown" || race.phase === "running";
  // The server reserves the route for an event, so no race can start on it.
  const blocked = eventBlocksRace(event);
  // Nobody races for a ferry.
  const crossing = Boolean(app.routes.get(lastRouteId())?.gaps.length);
  $("race-controls").hidden = blocked || crossing || app.trainer instanceof HeartRateTrainer;
  $("race-blocked").hidden = !blocked && !crossing;
  if (blocked) $("race-blocked").textContent = t("race.blocked", { kind: event.kind === "group_ride" ? t("race.kindGroupRide") : t("race.kindRace") });
  else $("race-blocked").textContent = crossing ? t("race.crossing") : "";
  renderRaceCall(race, me);
  renderVehicle(app.state.vehicle ?? null);
  renderJunction(race, me);

  app.standing = raceStanding(race, app.state.riders, app.riderId, app.route.length);
  updateLayout();
  renderRaceLists(app.layout === "race" ? app.standing : null);
  $("race-groups-panel").hidden = !app.standing;
  const hud = app.hud;
  const standing = app.standing;
  hud.set("lap-info", status);
  hud.set("position", standing ? formatPosition(standing.position, standing.total) : "–");
  hud.set("lap", standing ? `${standing.lap}/${standing.laps}` : "–");
  hud.set("to-go", standing ? formatLength(standing.toGoM) : "–");
  hud.set("race-caption", raceCaption(race, standing, status, standing ? formatLength(standing.toGoM) : "–"));
  // The progress bar only while I race; otherwise the caption alone, centred in its box.
  $("race-timeline").hidden = !standing;
}

/**
 * Runs the pause (#89) for this frame and shows it. @returns {boolean} true
 * if the ride was left (paused for too long): the frame is over.
 */
function updatePause(time, me) {
  const pause = app.pause;
  if (!pause) return false;
  const race = app.state?.race;
  pause.allowed = !app.vehicleId && !app.state?.event?.entered && !inRace(race, me, app.riderId);
  if (me?.ferry) app.ferryPlan.taken();
  if (me) performPause(pause.ferry(time, Boolean(me.ferry)), time);
  const left = performPause(pause.update({ now: time, speed: me?.speed ?? 0, power: app.session.freshReading().power || 0, offline: app.offline }), time);
  if (left) return true;
  if (me) updateRestPlan(pause, me, time);
  renderPause(pause, time, me?.ferry);
  return false;
}

/** Offers the rest spot ahead (#335) and pulls over for it once the rider who chose it is there. */
function updateRestPlan(pause, me, time) {
  const free = pause.allowed && pause.state === "riding" && inBay() && (me.route ?? app.route.id) === app.route.id;
  const ahead = free ? restAhead(app.route.id, { distance: me.distance, length: app.route.length, speed: me.speed }) : null;
  const spot = app.restPlan.update({ ahead, ridden: app.rideDistance, speed: me.speed });
  if (spot) performPause(pause.rest(time, spot), time);
  renderRestCall();
}

function renderRestCall() {
  const { offer, chosen } = app.restPlan;
  // One question at a time: a junction comes first.
  const asks = offer && !app.junction;
  const title = asks ? t("junction.title", { place: t(`rest.spot.${offer.spot}`), distance: formatLength(offer.toGo) }) : "";
  if (!app.notices.rest.show(asks ? offer.spot : null, `${chosen ? "✓ " : ""}${title}`)) return;
  $("rest-title").textContent = title;
  $("rest-button").setAttribute("aria-pressed", String(chosen));
  $("rest-go-on").setAttribute("aria-pressed", String(!chosen));
}

/** What the ferry is doing for who takes it. */
function ferryStatus({ boat, ashore }) {
  if (ashore) return t("ferry.ashore");
  if (boat === undefined) return t("ferry.waiting", { time: formatDuration(untilDeparture(ferryRoundS())) });
  return t("ferry.aboard", { time: formatDuration(untilLanding(ferryRoundS())) });
}

/** @param {{boat?: number, ashore?: boolean} | null} [ferry] my place on the ferry */
function renderPause(pause, time, ferry = null) {
  const button = $("pause-ride");
  const paused = pause.state !== "riding";
  const atSea = ferry?.boat !== undefined;
  const action = ferry && !ferry.ashore ? t("ferry.leave") : paused ? t("workout.resume") : t("workout.pause");
  button.hidden = !pause.allowed || atSea;
  if (button.textContent !== action) button.textContent = action;
  const pill = $("pause-pill");
  pill.hidden = !paused;
  if (!paused) return;
  const elapsed = formatDuration(time - app.pausedFrom);
  const what = pause.resting ? t("rest.resting", { place: t(`rest.spot.${pause.resting}`), time: elapsed }) : t("ride.paused", { time: elapsed });
  const stopped = pause.gettingUp ? t("rest.back") : what + (pause.state === "parked" ? t("ride.pedalToResume") : "");
  const status = ferry ? ferryStatus(ferry) : stopped;
  if (pill.textContent !== status) pill.textContent = status;
}

/** Carries out what the pause state machine decided at `time`. @returns {boolean} true if the ride was left */
function performPause(actions, time) {
  const wall = Math.round(Date.now() - (now() - time) * 1000);
  for (const action of actions) {
    switch (action) {
      case "pauseTimer":
        stopRideAudio();
        app.pausedFrom = time;
        app.recorder.pause(wall);
        app.training.held = true;
        break;
      case "resumeTimer":
        // The ride time skips the pause.
        if (app.pausedFrom !== null) app.rideStartedAt += time - app.pausedFrom;
        app.pausedFrom = null;
        app.recorder.resume(wall);
        app.training.held = false;
        break;
      case "park":
        app.connection?.pause(app.pause.resting);
        break;
      case "getUp":
        // Still parked: everybody sees the rider walk back to the bike.
        app.connection?.pause();
        break;
      case "unpark":
        app.connection?.resume();
        break;
      case "leave":
        // Paused for too long: back to the menu; the autosave offers Continue.
        saveRide();
        endRide();
        notify(t("ride.pausedLeave"));
        return true;
    }
  }
  return false;
}

function frame() {
  if (!app.state || (nativeRide?.active && app.nativeSyncing)) return;

  const time = now();
  const everyone = app.smoother.sample(time);
  const riders = everyone.filter(onMyRoute);
  const me = myRider(riders);
  const colors = themeColors();
  // Finished: the pause must not touch the recorder, nor leave the ride under the summary.
  if (!app.finished && updatePause(time, me)) return;

  if (me && !app.finished) collectLemons(me);
  const ghost = me && !app.finished ? updateGhostLap(me, time) : null;

  const draft = me ? draftInfo(me, riders, app.route) : null;
  probeRideQuality(time);
  // The sprite baker starts on the first 2D frame; where it cannot (a lost context), the 2D views are gone.
  if (app.view2d && !app.view2d.available) {
    dispose2d();
    $("view-note").textContent = t("view.unavailable");
  }
  const draw2d = () => app.view2d?.render({ riders, myId: app.riderId, me, myCadence: app.session.freshReading().cadence, draft, lemons: app.lemonHunt?.lemons, ghost, timeS: time, utcSeconds: Date.now() / 1000, colors });
  // Another route (a turn at a junction) or its recording just listed: the Video button for it, and the Video view
  // when that is the stored choice (a ride starts on the map until it knows its route has a recording).
  const videoKey = `${app.routeFile?.id ?? ""}:${routeHasVideo()}`;
  if (app.videoButtonFor !== videoKey) {
    app.videoButtonFor = videoKey;
    $("view-video").hidden = !routeHasVideo();
    refreshViewChoices();
    if (routeHasVideo() && app.viewMode === "map" && readSetting(VIEW_KEY) === "video") setViewMode("video", { remember: false });
  }
  if (app.viewMode === "video" && app.rideVideo && app.rideVideo.routeId !== app.routeFile?.id) {
    $("view-note").textContent = t("view.videoOffRoute");
    setViewMode("map", { remember: false });
  }
  if (app.viewMode === "video") {
    if (me) app.rideVideo?.update({ distance: me.distance, speed: me.speed ?? 0 });
    app.videoScene = { riders: ghost ? [...everyone, ghost] : everyone, me, timeS: time, colors, colourCode: wearsColourCode(app.state, me, app.riderId) };
    drawVideoOverlay();
  } else if (app.viewMode === "3d") {
    // Null while the world is rebuilt under its overlay.
    app.view3d?.render({ riders: ghost ? [...everyone, ghost] : everyone, myId: app.riderId, ferryS: app.ferryClock && ferryRoundS(), myCadence: app.session.freshReading().cadence, timeS: time, utcSeconds: Date.now() / 1000, colors, colourCode: wearsColourCode(app.state, me, app.riderId) });
  } else {
    draw2d();
  }
  // Read the canvas now: a WebGL buffer is cleared once the frame is shown.
  // The bay has a canvas of its own and leaves refreshes out: its photo waits for the next frame it draws.
  if (app.sceneRequests.length && !(app.viewMode === "3d" && app.view3d?.drewNow === false)) {
    const scene = grabScene(app.viewMode === "3d" ? (app.view3d?.canvas ?? $("world3d")) : $("ride-map"));
    for (const callback of app.sceneRequests.splice(0)) callback(scene);
  }

  if (placeMinimap(time) && time - app.minimapAt >= MINIMAP_EVERY_S) {
    app.minimapAt = time;
    drawMinimap($("minimap"), { route: app.route, riders, myId: app.riderId, colors, crossing: me?.ferry ? ferryMarks(app.network, ferryRoundS()) : null });
  }
  // Only the canvases of the visible layout are drawn.
  const layout = app.layout;
  if (layout === "broadcast") {
    drawProfile($("profile"), { route: app.route, riders, myId: app.riderId, colors });
  } else if (layout === "cockpit" && me) {
    drawUpcoming($("upcoming"), { route: app.route, distance: me.distance, ahead: 2000, colors });
  } else if (layout === "race" && app.standing) {
    drawRaceTimeline($("race-timeline"), { standing: app.standing, myId: app.riderId, colors });
  }

  // A finished ride's workout stands still: its end would send the trainer a new target.
  if (!app.finished) renderWorkoutProgress(time);
  const target = app.training.targetWatts();
  const { power, cadence, heartRate } = app.session.freshReading();
  const watts = Math.round(power || 0);
  const hud = app.hud;
  hud.set("power", watts);
  hud.set("wkg", formatWkg(power || 0, app.profile.weightKg));
  hud.set("zone", `Z${Math.max(1, powerZone(power || 0, app.profile.ftp))}`);
  hud.set("target", target === null ? "–" : target);
  hud.set("target-suffix", target === null ? "" : t("hud.target", { watts: target }));
  hud.set("cadence", Number.isFinite(cadence) ? Math.round(cadence) : "–");
  hud.set("hr", Number.isFinite(heartRate) ? Math.round(heartRate) : "–");
  hud.set("speed", formatSpeed(me?.speed ?? 0));
  hud.set("grade", `${me ? formatGrade(gradeUnder(me)) : formatGrade(0)} %`);
  hud.set("distance", formatDistance(app.rideDistance));
  // The ride time stands still while paused.
  const clock = app.pausedFrom ?? time;
  hud.set("avg-speed", averageSpeed(app.rideDistance, clock - app.rideStartedAt));
  hud.set("time", formatDuration(clock - app.rideStartedAt));
  hud.set("intensity", `${Math.round(app.training.intensity * 100)} %`);
  if (layout === "cockpit") renderGauge(power || 0, target);
  const trainingPower = $("training-power");
  const onTarget = target !== null && Math.abs(watts - target) <= Math.max(10, target * 0.05);
  trainingPower.classList.toggle("on-target", onTarget);
  trainingPower.classList.toggle("off-target", target !== null && !onTarget);

  const marker = me ? nextMarker(app.route, me.distance, 3000) : null;
  hud.set("next-marker", markerText(marker));
  const banner = $("marker-banner");
  const showBanner = layout === "race" && marker !== null && (marker.inside || marker.inM <= 1000);
  banner.hidden = !showBanner;
  if (showBanner) {
    banner.classList.toggle("climb", marker.type === "climb");
    hud.set("banner-label", marker.inside ? t("ride.markerBanner", { label: marker.label }) : marker.label);
    hud.set("banner-distance", formatLength(marker.inM));
  }

  if (me && !app.finished) checkMilestones(me, time);

  const draftText = draft ? t("hud.drafting", { percent: draft.savingPercent }) : "";
  $("draft-status").hidden = !draft;
  if ($("draft-status").textContent !== draftText) $("draft-status").textContent = draftText;

  const silentFor = time - (app.lastTrainerDataAt ?? app.rideStartedAt);
  $("trainer-warning").hidden = silentFor < 5;
}

initLocale({ storage: browserStorage(), languages: navigator.languages, query: location.search });
{
  // A ?lang= link is applied once; without it in the address a reload keeps a later choice.
  const clean = withoutLang(location.href);
  if (clean) history.replaceState(history.state, "", clean);
}
relocalise();
initSetup();
gateActiveRider();

// Installable app (PWA). Service workers need https:// or localhost.
if ("serviceWorker" in navigator && globalThis.isSecureContext) {
  navigator.serviceWorker.register("/sw.js").catch((error) => console.warn("service worker:", error));
}
