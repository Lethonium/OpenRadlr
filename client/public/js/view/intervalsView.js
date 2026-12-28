/** Intervals.icu on the page: the connection's form in the settings, and a ride's send button. */

import { t } from "../i18n/i18n.js";
import { activityPage, forgetConnection, loadConnection, readConnection, saveConnection, setAutoSend } from "../net/intervals.js";

const problemText = (code) => {
  switch (code) {
    case "key":
      return t("intervals.error.key");
    case "offline":
      return t("intervals.error.offline");
    case "refused":
      return t("intervals.error.refused");
    case "file":
      return t("profilePage.rides.fileMissing");
    default:
      return t("intervals.error.failed");
  }
};

/**
 * Whether a ride of the history may go: measured power only, as for Strava, and never a
 * ride on the rider's own GPX file, which can start at their home.
 */
export const canSend = (record) => record.measured === true && record.kind !== "workout" && !String(record.routeId ?? "").startsWith("gpx-");

/** What a ride's send button shows for a state of IntervalsUploads. */
export function sendPresentation({ phase, activityId, code }) {
  const view = { action: t("intervals.send"), busy: false, tone: "neutral", status: "", link: null };
  if (phase === "sending") return { ...view, action: t("intervals.sending"), busy: true };
  if (phase === "sent") return { ...view, action: null, tone: "success", status: t("intervals.sent"), link: activityPage(activityId) };
  if (phase === "failed") return { ...view, action: t("intervals.again"), tone: "error", status: problemText(code) };
  return view;
}

/**
 * Fills `root` with one ride's button, status and link. It follows the ride until `root`
 * leaves the page.
 * @param {{root: HTMLElement, uploads: import("../net/intervals.js").IntervalsUploads, rideId: string, makeFile: () => unknown}} options
 */
export function mountSend({ root, uploads, rideId, makeFile }) {
  const button = Object.assign(document.createElement("button"), { type: "button", className: "m-btn m-small" });
  const link = Object.assign(document.createElement("a"), { className: "m-btn m-small", target: "_blank", rel: "noopener", textContent: t("intervals.view") });
  const status = Object.assign(document.createElement("p"), { className: "intervals-status" });
  status.setAttribute("role", "status");
  const render = () => {
    const view = sendPresentation(uploads.state(rideId));
    root.dataset.tone = view.tone;
    button.textContent = view.action ?? "";
    button.hidden = view.action === null;
    button.disabled = view.busy;
    link.hidden = view.link === null;
    if (view.link) link.href = view.link;
    status.textContent = view.status;
    status.hidden = !view.status;
  };
  const stop = uploads.subscribe((id) => {
    if (!root.contains(button) || !root.isConnected) stop();
    else if (id === rideId) render();
  });
  button.addEventListener("click", () => uploads.send(rideId, makeFile));
  root.replaceChildren(status, button, link);
  render();
}

/**
 * The settings' Connections page. `elements` are the page's parts by name; `storage` gives
 * the active rider's. Returns `render`, for when the page opens or the rider changes.
 */
export function bindConnection({ elements, client, storage }) {
  const { form, athleteId, apiKey, connect, error, linked, who, auto, disconnect } = elements;
  const render = () => {
    const connection = loadConnection(storage());
    form.hidden = connection !== null;
    linked.hidden = connection === null;
    error.hidden = true;
    apiKey.value = "";
    if (!connection) return;
    who.textContent = t("intervals.connected", { name: connection.name || connection.athleteId });
    auto.checked = connection.auto;
  };
  const fail = (text) => {
    error.textContent = text;
    error.hidden = false;
  };
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (connect.disabled) return;
    error.hidden = true;
    const connection = readConnection({ athleteId: athleteId.value, apiKey: apiKey.value });
    if (!connection) return fail(t("intervals.error.input"));
    // The rider who asked, even if another one is active when the answer comes.
    const own = storage();
    connect.disabled = true;
    connect.textContent = t("intervals.checking");
    try {
      const name = await client.check(connection);
      if (!saveConnection(own, { ...connection, name, auto: false })) return fail(t("intervals.error.storage"));
      render();
      auto.focus();
    } catch (problem) {
      fail(problemText(problem.code));
    } finally {
      connect.disabled = false;
      connect.textContent = t("intervals.connect");
    }
  });
  auto.addEventListener("change", () => {
    if (!setAutoSend(storage(), auto.checked)) auto.checked = !auto.checked;
  });
  disconnect.addEventListener("click", () => {
    forgetConnection(storage());
    render();
    athleteId.focus();
  });
  return render;
}
