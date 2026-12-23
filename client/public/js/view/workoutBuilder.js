/** The workout editor, over the ride's Training menu or the start menu. A draft belongs to this dialog until the rider saves it. */
import { t } from "../i18n/i18n.js";
import { workoutFromBlocks, totalDuration } from "../ride/workout.js";
import { blockKinds, newBlock, copyBlock, moveBlock, plannedLoad } from "../ride/workoutBuilder.js";
import { formatDuration, formatNumber } from "../util/format.js";
import { createChoiceGroup } from "./choiceGroup.js";
import { createMenuDialog } from "./menuDialog.js";
import { drawWorkoutPreview } from "./workoutView.js";

const LABELS = {
  steady: "workout.label.steady", warmup: "workout.label.warmup", cooldown: "workout.label.cooldown",
  intervals: "builder.intervals", freeRide: "workout.label.freeRide", ramp: "workout.label.ramp", maxEffort: "workout.label.maxEffort",
};

const PROFILES = {
  warmup: "M2 18 22 6", steady: "M2 12h20", intervals: "M2 18V6h4v12h5V6h4v12h5V6h2",
  freeRide: "M2 15q5-12 10-3t10-3", cooldown: "M2 6 22 18",
};

/**
 * One editor for the page's life. `behind()` is the screen it opens over, which takes no input meanwhile;
 * `ftp()` is the rider's FTP now. `onSave` may return a function that places the focus once the editor has closed.
 */
export function createWorkoutBuilder({ root, behind, stack, ftp, onSave }) {
  const doc = root.ownerDocument;
  const el = (id) => root.querySelector(`#builder-${id}`);
  const canvas = el("preview");
  let original, blocks, selected, dragging = null;
  let units, covered = null;
  const observer = new ResizeObserver(() => preview());
  const dialog = createMenuDialog({
    root, stack,
    onChange: ({ open, confirming }) => {
      if (covered) covered.inert = open;
      el("confirm").hidden = !confirming;
      root.querySelector(".m-screen").inert = confirming;
      if (confirming) el("cancel").focus();
      if (!open) observer.disconnect();
    },
    focusables: () => [...(el("confirm").hidden ? root : el("confirm")).querySelectorAll("input, button")]
      .filter((node) => !node.disabled && !node.closest("[hidden]")),
  });

  // The ride's shortcuts must not change lanes, pause, or close the menu behind this one.
  root.addEventListener("keydown", (event) => {
    event.stopPropagation();
    if (event.key === "Escape") stack.closeTop(); // i18n-ok
  });

  const scale = () => units.value === "ftp" ? 100 : ftp();
  const power = (fraction) => `${formatNumber(fraction * scale(), 0)} ${units.value === "ftp" ? "%" : "W"}`;
  const title = (index) => `${formatNumber(index + 1)} · ${t(LABELS[blocks[index].kind])}`;
  const draft = () => ({ name: el("name").value.trim(), description: original?.description, blocks });

  function showError(message) {
    el("error").hidden = !message;
    el("error").textContent = message;
  }

  function preview() {
    if (!dialog.isOpen) return;
    try {
      const workout = workoutFromBlocks(draft());
      drawWorkoutPreview(canvas, workout);
      el("total").textContent = t("builder.total", { time: formatDuration(totalDuration(workout)), load: formatNumber(plannedLoad(workout), 1) });
      showError("");
      el("save").disabled = false;
    } catch (error) {
      drawWorkoutPreview(canvas, null);
      el("total").textContent = "";
      showError(error.message);
      el("save").disabled = true;
    }
  }

  function summary({ durationS, kind, repeat, offS, from, to }) {
    const time = formatDuration(durationS);
    if (kind === "intervals") return `${formatNumber(repeat)} × ${time} / ${formatDuration(offS)} · ${power(from)} / ${power(to)}`;
    if (from === undefined) return time;
    return `${time} · ${power(from)}` + (to === undefined ? "" : ` → ${power(to)}`);
  }

  function renderList() {
    el("blocks").replaceChildren(...blocks.map((block, index) => {
      const row = doc.createElement("button");
      Object.assign(row, { type: "button", className: "m-card", draggable: true, textContent: title(index) });
      row.setAttribute("aria-pressed", String(index === selected));
      row.append(Object.assign(doc.createElement("small"), { textContent: summary(block) }));
      row.addEventListener("click", () => select(index));
      row.addEventListener("dragstart", (event) => {
        dragging = index;
        event.dataTransfer.setData("text/plain", title(index));
      });
      row.addEventListener("dragend", () => { dragging = null; });
      row.addEventListener("dragover", (event) => { if (dragging !== null) event.preventDefault(); });
      row.addEventListener("drop", (event) => {
        if (dragging === null) return;
        event.preventDefault();
        blocks = moveBlock(blocks, dragging, index);
        dragging = null;
        select(index);
      });
      return row;
    }));
  }

  function renderFields() {
    const block = blocks[selected];
    el("fields").replaceChildren();
    el("details").hidden = !block;
    if (!block) return;
    el("current").textContent = title(selected);
    el("up").disabled = selected === 0;
    el("down").disabled = selected === blocks.length - 1;
    el("units").hidden = block.from === undefined;

    function slider(key, label, min, max, format, factor = 1) {
      const field = doc.createElement("div");
      field.className = "m-field";
      const caption = Object.assign(doc.createElement("span"), { className: "m-field-label", textContent: label });
      const output = doc.createElement("output");
      const input = doc.createElement("input");
      const value = Math.round((block[key] ?? 0) * factor);
      Object.assign(input, { type: "range", min, max: Math.max(max, value), value, name: key });
      input.setAttribute("aria-label", label);
      const update = () => {
        output.textContent = format(input.valueAsNumber / factor);
        input.setAttribute("aria-valuetext", output.textContent);
      };
      update();
      input.addEventListener("input", () => {
        block[key] = input.valueAsNumber / factor;
        if (!block[key] && (key === "cadence" || key === "offCadence")) delete block[key];
        update();
        el("blocks").children[selected].querySelector("small").textContent = summary(block);
        preview();
      });
      caption.append(output);
      // A swipe alone cannot pick an exact second on a narrow screen.
      const row = Object.assign(doc.createElement("div"), { className: "builder-slider" });
      function step(direction) {
        const sign = direction > 0 ? "+" : "−";
        const button = Object.assign(doc.createElement("button"), { type: "button", className: "m-btn m-icon-btn", textContent: sign });
        button.setAttribute("aria-label", `${label} ${sign} 1`);
        button.addEventListener("click", () => {
          input.stepUp(direction);
          input.dispatchEvent(new Event("input"));
        });
        return button;
      }
      row.append(step(-1), input, step(1));
      field.append(caption, row);
      el("fields").append(field);
    }

    const target = (key, label) => slider(key, label, 0, 3 * scale(), power, scale());
    const cadence = (key, label) => slider(key, label, 0, 250, (rpm) => rpm ? `${formatNumber(rpm)} rpm` : "–");
    const interval = block.kind === "intervals";
    if (interval) slider("repeat", t("builder.repeat"), 1, 50, formatNumber);
    slider("durationS", interval ? t("builder.work") : t("builder.duration"), 1, interval ? 600 : 3600, formatDuration);
    if (block.from !== undefined) target("from", interval || block.kind === "steady" ? t("ride.power") : t("builder.start"));
    if (!interval && block.to !== undefined) target("to", t("builder.end"));
    cadence("cadence", t("ride.cadence"));
    if (interval) {
      slider("offS", t("builder.rest"), 0, 600, formatDuration);
      target("to", t("builder.restPower"));
      cadence("offCadence", t("builder.restCadence"));
    }
  }

  function select(index, focus = true) {
    selected = index;
    renderList();
    renderFields();
    preview();
    if (focus) {
      const target = blocks[index] ? el("current") : el("add").firstElementChild;
      target.focus({ preventScroll: true });
      (blocks[index] ? el("details") : target).scrollIntoView({ block: "start" });
    }
  }

  function addButton(kind) {
    const add = Object.assign(doc.createElement("button"), { type: "button", className: "m-card" });
    const art = Object.assign(doc.createElement("span"), { className: "m-art" });
    art.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="${PROFILES[kind]}"/></svg>`;
    add.append(art, t(LABELS[kind]));
    add.addEventListener("click", () => {
      blocks.push(newBlock(kind));
      select(blocks.length - 1);
    });
    return add;
  }

  function move(direction) {
    blocks = moveBlock(blocks, selected, selected + direction);
    select(selected + direction);
  }
  el("up").addEventListener("click", () => move(-1));
  el("down").addEventListener("click", () => move(1));
  el("copy").addEventListener("click", () => {
    blocks = copyBlock(blocks, selected);
    select(selected + 1);
  });
  el("remove").addEventListener("click", () => {
    blocks.splice(selected, 1);
    select(Math.min(selected, blocks.length - 1));
  });

  function save(value) {
    try {
      const focus = onSave(original, value);
      dialog.close();
      focus?.();
    } catch {
      dialog.cancelConfirm();
      showError(t("builder.failed"));
    }
  }
  el("save").addEventListener("click", () => {
    const value = draft();
    if (value.name) save(value);
    else {
      el("name").value = "";
      el("name").reportValidity();
    }
  });
  el("delete").addEventListener("click", () => {
    el("question").textContent = t("builder.question", { name: original.name });
    dialog.showConfirm();
  });
  el("cancel").addEventListener("click", () => { dialog.cancelConfirm(); el("delete").focus(); });
  el("erase").addEventListener("click", () => save(null));

  return {
    open(workout = null) {
      covered = behind();
      // Here rather than once: the language may have changed since the last time.
      units ??= createChoiceGroup({
        root: el("units"), kind: "seg", label: t("ride.power"), value: "ftp",
        options: [{ id: "ftp", label: "% FTP" }, { id: "watts", label: "W" }],
        onPick: () => { renderFields(); renderList(); },
      });
      el("units").setAttribute("aria-label", t("ride.power"));
      el("add").replaceChildren(...blockKinds.map(addButton));
      original = workout;
      blocks = workout ? workout.blocks.map((block) => ({ ...block })) : ["warmup", "steady", "cooldown"].map(newBlock);
      el("name").value = workout?.name ?? "";
      el("delete").hidden = !workout?.id;
      dialog.open();
      select(0, false);
      observer.observe(canvas);
      el("name").focus();
    },
    close: dialog.close,
  };
}
