import { isRemote } from "./remoteRiders.js";
/** Shared canvas helpers. */

/** Resizes the backing store to the element size × devicePixelRatio. */
export function prepareCanvas(canvas) {
  const ratio = globalThis.devicePixelRatio || 1;
  const width = Math.max(1, Math.round(canvas.clientWidth));
  const height = Math.max(1, Math.round(canvas.clientHeight));
  if (canvas.width !== width * ratio || canvas.height !== height * ratio) {
    canvas.width = width * ratio;
    canvas.height = height * ratio;
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  return { ctx, width, height };
}

/** The line of `route` as a path to stroke: one for each of its stretches, as none of it lies on the sea that a ferry crosses. */
export function traceRoute(ctx, route, project) {
  ctx.beginPath();
  route.nodes.forEach((node, i) => {
    const { x, y } = project(node);
    if (i === 0 || route.startsStretch(i)) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
}

/** Reads the theme colours from CSS custom properties once per frame. */
export function themeColors(element = document.documentElement) {
  const css = getComputedStyle(element);
  const read = (name) => css.getPropertyValue(name).trim();
  return {
    text: read("--text"),
    muted: read("--muted"),
    grid: read("--grid"),
    road: read("--road"),
    terrain: read("--terrain"),
    terrainEdge: read("--terrain-edge"),
    me: read("--me"),
    human: read("--human"),
    bot: read("--bot"),
    remote: read("--remote"),
    climb: read("--climb"),
    sprint: read("--sprint"),
  };
}

export function riderColor(rider, myId, colors) {
  if (rider.id === myId) return colors.me;
  if (isRemote(rider)) return colors.remote;
  return rider.is_bot ? colors.bot : colors.human;
}
