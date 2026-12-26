/**
 * World projects (#91): the kilometres everyone rides on a server wake up parts of the island, one after the
 * other. The server keeps the count (`projects` of `/api/info`); a server without projects has the whole island awake.
 */
import { t } from "../i18n/i18n.js";
import { distanceUnit, formatDistance } from "../util/format.js";

const PROJECTS = Object.freeze({
  windmills: { task: "projects.windmills", news: "projects.windmillsDone" },
  lighthouse: { task: "projects.lighthouse", news: "projects.lighthouseDone" },
  balloons: { task: "projects.balloons", news: "projects.balloonsDone" },
});
const NONE = Object.freeze([]);

/** The parts of the island that still sleep, by project id. */
export function asleepIn(info) {
  const { active, later } = info?.projects ?? {};
  if (!active) return NONE;
  return [active.id, ...(later ?? [])];
}

/**
 * The project the server's riders work on now, for the start menu; null when there is none, or one this client
 * does not know.
 * @returns {{task: string, amount: string, share: number} | null} `share` from 0 to 1
 */
export function currentProject(info) {
  const active = info?.projects?.active;
  if (!Object.hasOwn(PROJECTS, active?.id ?? "") || !(active.target_m > 0)) return null;
  return {
    task: t(PROJECTS[active.id].task),
    amount: t("projects.amount", { ridden: formatDistance(active.ridden_m, 0), target: `${formatDistance(active.target_m, 0)} ${distanceUnit()}` }),
    share: Math.min(1, Math.max(0, active.ridden_m / active.target_m)),
  };
}

/** What the ticker says when a project is finished; null for one this client does not know. */
export const projectNews = (id) => (Object.hasOwn(PROJECTS, id) ? t(PROJECTS[id].news) : null);
