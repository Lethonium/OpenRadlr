/** The same week's sessions in Profile → Goals and the road ride's Training menu. */
import { getLocale, t, tn } from "../i18n/i18n.js";
import { PLANS } from "../profile/planLibrary.js";
import { totalDuration, workoutName } from "../ride/workout.js";
import { formatNumber } from "../util/format.js";

const whole = (n) => formatNumber(n, 0);

const dayAndMonth = (ms) => new Date(ms).toLocaleDateString(getLocale(), { day: "numeric", month: "long" });

/** What an event date means for the chosen plan, from `preview` (planSchedule.js). */
export function eventHint(preview) {
  if (!preview) return t("plans.event.tooSoon");
  const { startsAt, skipped, weeks } = preview;
  if (startsAt !== null) return t("plans.event.waits", { date: dayAndMonth(startsAt) });
  if (skipped >= weeks) return t("plans.event.easyOnly");
  return skipped ? tn("plans.event.skips", skipped, { count: whole(weeks) }) : t("plans.event.fits");
}

/** The countdown under an active plan's name, or "" without an event ahead. */
export function eventCountdown(event) {
  if (!event || event.daysLeft < 0) return "";
  return event.daysLeft === 0 ? t("plans.event.today") : tn("plans.event.in", event.daysLeft, { date: dayAndMonth(event.at) });
}

export function renderPlan(root, schedule, { training, onRide, confirmLeave } = {}) {
  const active = schedule.read();
  root.hidden = Boolean(training && (!active || active.finished || active.startsAt !== null));
  root.replaceChildren();
  if (root.hidden) return;

  const element = (tag, className, text = "") => Object.assign(root.ownerDocument.createElement(tag), { className, textContent: text });
  function button(label, click, style = "m-btn") {
    const control = element("button", style, label);
    control.type = "button";
    control.addEventListener("click", click);
    return control;
  }

  function refresh(key) {
    renderPlan(root, schedule, { training, onRide, confirmLeave });
    const controls = [...root.querySelectorAll("button")];
    (controls.find((el) => key && el.dataset.slot === key) ?? controls[0])?.focus();
  }

  if (!active) {
    const cards = element("div", "m-cards");
    let choice = PLANS[0];
    for (const plan of PLANS) {
      const card = button("", () => {
        choice = plan;
        showEvent();
        for (const other of cards.children) other.setAttribute("aria-pressed", String(other === card));
      }, "m-card");
      card.setAttribute("aria-pressed", String(plan === choice));
      const count = whole(plan.weeks.length);
      const rides = whole(plan.weeks.reduce((sum, week) => sum + Object.keys(week).length, 0));
      card.append(element("span", "m-card-label", t(plan.nameKey)), element("small", "", t("plans.length", { count, rides })));
      cards.append(card);
    }
    const event = element("label", "m-field");
    const date = element("input", "m-input");
    date.type = "date";
    const hint = element("p", "m-hint");
    hint.setAttribute("aria-live", "polite");
    event.append(element("span", "m-field-label", t("plans.event")), date);
    const start = button(t("plans.start"), () => {
      if (schedule.start(choice.id, date.value ? { event: date.value } : {}) || schedule.read()) refresh();
    }, "m-btn m-strong");
    function showEvent() {
      const preview = date.value ? schedule.preview(choice.id, date.value) : null;
      hint.hidden = !date.value;
      hint.textContent = date.value ? eventHint(preview) : "";
      start.disabled = Boolean(date.value) && !preview;
    }
    date.addEventListener("input", showEvent);
    showEvent();
    root.append(element("h3", "m-field-label", t("plans.title")), cards, event, hint, start);
    return;
  }

  const { plan, monday, week, weeks, sessions, done, total, finished, startsAt, event } = active;
  const name = t(plan.nameKey);
  const waiting = startsAt !== null;
  const when = finished ? t("plans.ended") : waiting ? t("plans.startsOn", { date: dayAndMonth(startsAt) }) : t("goals.weekOf", { index: whole(week), count: whole(weeks) });
  const progress = t("plans.progress", { done: whole(done), total: whole(total) });
  root.append(element("h3", "m-field-label", name), element("div", "m-field-label", `${when} · ${progress}`));
  const bar = element("div", "progress");
  const fill = element("span", "");
  fill.style.width = `${Math.round(100 * done / total)}%`;
  bar.append(fill);
  root.append(bar);
  const countdown = eventCountdown(event);
  if (countdown) root.append(element("p", "m-hint", countdown));
  if (!training && !finished && !waiting) root.append(element("p", "m-hint", t("plans.hint")));

  const date = new Date(monday);
  const weekday = (day, length) => {
    date.setTime(monday);
    date.setDate(date.getDate() + day - 1);
    return date.toLocaleDateString(getLocale(), { weekday: length });
  };
  const list = element("ul", "goal-cards");
  for (const session of sessions) {
    const item = element("li", "goal-card");
    const title = workoutName(session.workout);
    const day = weekday(session.day, "long");
    const time = t("plans.minutes", { min: whole(Math.round(totalDuration(session.workout) / 60)) });
    const description = element("div", "goal-card-title m-field");
    description.append(element("span", "", title), element("span", "goal-card-progress", `${day} · ${time}`));
    item.append(description);
    list.append(item);
    if (session.done) {
      item.append(element("span", "goal-card-progress goal-card-week done", t("plans.done")));
      continue;
    }
    const days = element("div", "goal-card-actions");
    const action = button(training ? t("plans.ride") : t("plans.move"), () => {
      if (training) {
        if (schedule.ride(session, training)) onRide(session.workout);
        else refresh(session.key);
      } else {
        days.hidden = !days.hidden;
        action.setAttribute("aria-expanded", String(!days.hidden));
      }
    }, training ? "m-btn m-strong" : "m-btn");
    action.setAttribute("aria-label", `${action.textContent} · ${title} · ${day}`);
    action.dataset.slot = session.key;
    const controls = element("div", "goal-card-progress");
    controls.append(action);
    item.append(controls);
    if (!training) {
      action.setAttribute("aria-expanded", "false");
      days.hidden = true;
      for (let day = 1; day <= 7; day++) {
        if (day === session.day) continue;
        const move = button(weekday(day, "short"), () => {
          schedule.move(session, day);
          refresh(session.key);
        });
        move.setAttribute("aria-label", weekday(day, "long"));
        days.append(move);
      }
      item.append(days);
    }
  }
  root.append(list);
  if (!training) {
    root.append(button(t("plans.leave"), async () => {
      const left = await confirmLeave({
        texts: { title: t("plans.confirm", { name }), lines: [t("plans.loss"), t("profilePage.delete.undo")], action: t("plans.leave") },
        onConfirm: async () => schedule.leave(active),
      });
      if (left) refresh();
    }, "m-btn m-quiet"));
  }
}
