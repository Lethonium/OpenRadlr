/**
 * The start menu's island as a recorded video (#174): on devices that don't draw the island live (Low, the 2D views,
 * no WebGL 2), a loop of the drone's orbit recorded at Ultra (bench/filmRun.js) plays behind the menu instead. It
 * streams (only what plays is fetched), stays off with data saver, and a still picture stands in when it can't play.
 */

/** Where the server keeps the island video and its still picture. */
export const MENU_VIDEO = Object.freeze({ src: "/video/menu/island.mp4", poster: "/video/menu/island.jpg" });
/** How far the picture follows the menu stage (the live view centres the island on it; a cropped video can only shift within its margin). */
const FOLLOW = 0.5;

/** Whether the menu plays the island video: no live island, no data saver, not failed before, and a server that has it. */
export function menuVideoWanted({ use3d, saveData, videos, failed = false }) {
  return !use3d && !saveData && !failed && videos?.menu === true;
}

const percent = (v) => `${Math.round(Math.max(0, Math.min(100, v)) * 10) / 10}%`;

/** The video's `object-position` for the stage's offset (`[x, y]`, -1…1 as the live view's `viewOffset`). */
export function objectPosition([ox, oy]) {
  return `${percent(50 + 50 * ox * FOLLOW)} ${percent(50 - 50 * oy * FOLLOW)}`;
}

/**
 * Plays the island video in `video` (muted, looping, inline). `onShown` once it (or its still picture, when the browser
 * refuses to play it) is up; `onFail` once when it can't load: the element is hidden again.
 */
export function mountMenuVideo(video, { src = MENU_VIDEO.src, poster = MENU_VIDEO.poster, onShown = () => {}, onFail = () => {} } = {}) {
  let done = false;
  let shownOnce = false;
  const show = () => {
    if (done || shownOnce) return;
    shownOnce = true;
    video.hidden = false;
    onShown();
  };
  const fail = () => {
    if (done) return;
    done = true;
    video.hidden = true;
    onFail();
  };
  const onError = () => fail();
  const onPlaying = () => show();
  video.addEventListener("error", onError);
  video.addEventListener("playing", onPlaying);
  if (poster) video.poster = poster;
  video.src = src;
  Promise.resolve(video.play()).catch(() => (poster ? show() : fail()));
  return {
    setOffset(offset) {
      video.style.objectPosition = objectPosition(offset);
    },
    dispose() {
      done = true;
      video.removeEventListener("error", onError);
      video.removeEventListener("playing", onPlaying);
      video.pause();
      video.hidden = true;
      // Without its source the browser stops fetching it.
      video.removeAttribute("src");
      video.load();
    },
  };
}
