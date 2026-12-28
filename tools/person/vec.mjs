/** Small vector helpers on `[x, y, z]` arrays for the body generator. */
export const add = (a, b, scale = 1) => [a[0] + b[0] * scale, a[1] + b[1] * scale, a[2] + b[2] * scale];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a) => Math.hypot(a[0], a[1], a[2]);
export const unit = (a) => {
  const size = length(a) || 1;
  return [a[0] / size, a[1] / size, a[2] / size];
};
export const mix = (a, b, t) => a.map((value, i) => value + (b[i] - value) * t);
export const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
/** 0 at `low`, 1 at `high`, eased in between. */
export const smooth = (low, high, value) => {
  const t = clamp((value - low) / (high - low));
  return t * t * (3 - 2 * t);
};
/** `point` turned by `angle` about the unit `axis` through `origin`. */
export function turn(point, origin, axis, angle) {
  const v = sub(point, origin);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const side = cross(axis, v);
  const along = dot(axis, v) * (1 - cos);
  return [0, 1, 2].map((i) => origin[i] + v[i] * cos + side[i] * sin + axis[i] * along);
}
