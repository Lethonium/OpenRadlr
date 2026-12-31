// Smooth lines through a few places, for roads and boardwalks that are drawn by hand. Pure.
import { smoothstep } from './noise.js';

/** A smooth line through places [x, z], a point about every `step` metres; the first and the last place are its ends. */
export function through(places, step) {
  const at = (i) => places[Math.max(0, Math.min(places.length - 1, i))], fine = [];
  for (let i = 0; i < places.length - 1; i++) { const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)]; for (let j = 0; j < 40; j++) { const t = j / 40; fine.push([0, 1].map((k) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3))); } }
  fine.push(places.at(-1)); const s = [0]; for (let i = 1; i < fine.length; i++) s.push(s[i - 1] + Math.hypot(fine[i][0] - fine[i - 1][0], fine[i][1] - fine[i - 1][1]));
  const n = Math.max(1, Math.round(s.at(-1) / step));
  return Array.from({ length: n + 1 }, (_, k) => { const q = (s.at(-1) * k) / n; let i = 0; while (i < fine.length - 2 && s[i + 1] < q) i++; const t = (q - s[i]) / (s[i + 1] - s[i]); return [0, 1].map((j) => fine[i][j] + (fine[i + 1][j] - fine[i][j]) * t); });
}

/** A height for every place along a line: [[metres along, height], ...], level before the first and behind the last, and rounded where the grade changes. */
export const profile = (heights, soft = 8) => {
  const at = (s) => { let k = 1; while (k < heights.length - 1 && s > heights[k][0]) k++; const [a, p] = heights[k - 1], [b, q] = heights[k]; return p + (q - p) * Math.max(0, Math.min(1, (s - a) / (b - a))); };
  const weight = [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((k) => [k, smoothstep(1.2, 0, Math.abs(k))]), sum = weight.reduce((n, [, w]) => n + w, 0);
  return (s) => weight.reduce((y, [k, w]) => y + w * at(s + k * soft), 0) / sum;
};
