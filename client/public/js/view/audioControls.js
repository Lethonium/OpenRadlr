import { t } from "../i18n/i18n.js";
import { formatNumber } from "../util/format.js";
import { createChoiceGroup } from "./choiceGroup.js";

// Shared by Settings before the ride and the live ride menu.
// `canSpeak`: the browser has a voice for the spoken cues.
export function renderAudioControls(root, settings, change, { canSpeak = false } = {}) {
  function element(tag, className, text) {
    const node = root.ownerDocument.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  const row = element("label", "m-switch-row");
  const mute = element("input", "m-switch");
  mute.type = "checkbox";
  mute.setAttribute("role", "switch");
  mute.checked = settings.muted;
  mute.onchange = () => change({ muted: mute.checked });
  row.append(element("span", "m-field-label", t("audio.mute")), mute);
  root.replaceChildren(row);

  const labels = { master: t("audio.master"), ride: t("audio.ride"), cues: t("audio.cues") };
  for (const [name, title] of Object.entries(labels)) {
    const field = element("div", "m-field");
    const label = element("label", "m-field-label", title);
    const output = element("output");
    const slider = element("input");
    slider.type = "range";
    slider.id = label.htmlFor = `${root.id}-${name}`;
    slider.value = settings[name];
    const display = () => { output.textContent = `${formatNumber(Number(slider.value), 0)} %`; };
    slider.oninput = () => {
      display();
      change({ [name]: Number(slider.value) });
    };
    display();
    label.append(output);
    field.append(label, slider);
    root.append(field);
  }
  if (!canSpeak) return;

  const field = element("div", "m-field");
  const choices = element("div");
  createChoiceGroup({
    root: choices,
    kind: "seg",
    options: [{ id: "off", label: t("spoken.off") }, { id: "key", label: t("spoken.key") }, { id: "all", label: t("spoken.all") }],
    value: settings.spoken,
    label: t("spoken.title"),
    onPick: (spoken) => change({ spoken }),
    doc: root.ownerDocument,
  });
  field.append(element("span", "m-field-label", t("spoken.title")), choices, element("p", "m-hint", t("spoken.hint")));
  root.append(field);
}
