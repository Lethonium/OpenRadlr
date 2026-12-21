/**
 * What riders wear on their heads, fitted to a body's skull: road and aero helmet, cotton cap, lemon, Santa hat and the
 * road helmet with antlers. Paints are names (`shell`, `trim`, `dark`, ...); the wearer's look gives them colours.
 */
import { add, clamp, createPiece, cross, dot, mix, sub, unit } from "./skull.js";

const TAU = Math.PI * 2;

/**
 * A shell round the skull. A point is `(a, e)`: `a` round the rim (0 in front, π at the back), `e` from the rim (0) to a
 * pole high at the back (1), so ribs and vents sweep back over the head.
 */
function shellRound(skull, { room = 0.0125, tail = 0.011, drop = 0.02, top = 0.0135, pole = [-0.62, 0.8, 0], shape = null } = {}) {
  const [cx, cy] = [skull.centre[0] - 0.002, skull.centre[1]];
  const [long, high, wide] = [skull.long + room, skull.crown - cy + top, skull.wide + room - 0.002];
  const rim = (a) => {
    const front = Math.cos(a);
    return front > 0 ? 0.0065 + 0.004 * front : 0.0065 - drop * (-front) ** 1.4;
  };
  const to = unit(pole);
  const at = (a, e, off = 0) => {
    const from = unit([Math.cos(a), rim(a) / high, Math.sin(a)]);
    const angle = Math.acos(clamp(dot(from, to), -1, 1));
    const way = add(from.map((value) => (value * Math.sin((1 - e) * angle)) / Math.sin(angle)), to, Math.sin(e * angle) / Math.sin(angle));
    const back = Math.max(0, -way[0]);
    const place = [cx + way[0] * (long + off) - tail * back * back * (1 - 0.5 * Math.max(0, way[1])), cy + way[1] * (high + off), way[2] * (wide + off) * (1 - 0.07 * back * back)];
    return shape ? shape(place, way, [cx, cy, 0]) : place;
  };
  const normal = (a, e) => {
    const inner = clamp(e, 0.01, 0.97);
    const d = 2e-3;
    const n = unit(cross(sub(at(a + d, inner), at(a - d, inner)), sub(at(a, inner + d), at(a, inner - d))));
    return dot(n, sub(at(a, inner), [cx, cy, 0])) < 0 ? n.map((value) => -value) : n;
  };
  return { at, normal, centre: [cx, cy, 0] };
}

/** The shell's edge turned in toward the head. */
function edge(piece, shell, from, to) {
  const down = [0, -1, 0];
  piece.quad([shell.at(from, 0), shell.at(to, 0), shell.at(to, 0, -0.0075), shell.at(from, 0, -0.0075)], [down, down, down, down], "dark");
}

function road(skull, ribs = 10) {
  const piece = createPiece();
  const shell = shellRound(skull);
  const rows = [0, 0.055, 0.17, 0.33, 0.52, 0.74, 1];
  const step = TAU / ribs;
  for (let i = 0; i < ribs * 2; i += 1) {
    const isVent = i % 2 === 1;
    const start = Math.floor(i / 2) * step + (isVent ? 0.27 : -0.27) * step;
    const end = start + (isVent ? 0.46 : 0.54) * step;
    const front = Math.cos((start + end) / 2);
    const [first, last] = [2, front > 0.4 ? 4 : front > -0.4 ? 3 : 2];
    for (let k = 0; k < rows.length - 1; k += 1) {
      const corners = [[start, rows[k]], [end, rows[k]], [end, rows[k + 1]], [start, rows[k + 1]]];
      const normals = corners.map(([a, e]) => shell.normal(a, e));
      const outer = corners.map(([a, e]) => shell.at(a, e));
      if (!isVent || k < first || k > last) {
        if (k === rows.length - 2) piece.triangle(outer.slice(0, 3), normals.slice(0, 3), "shell");
        else piece.quad(outer, normals, k === 0 ? "dark" : "shell");
        continue;
      }
      const inner = corners.map(([a, e]) => shell.at(a, e, -0.008));
      piece.quad(inner, normals, "deep");
      const middle = mix(mix(outer[0], outer[2], 0.5), mix(outer[1], outer[3], 0.5), 0.5);
      for (const [side, open] of [[0, k === first], [1, true], [2, k === last], [3, true]]) {
        if (!open) continue;
        const next = (side + 1) % 4;
        const facing = unit(sub(middle, mix(outer[side], outer[next], 0.5)));
        piece.quad([outer[side], outer[next], inner[next], inner[side]], [facing, facing, facing, facing], "shade");
      }
    }
    edge(piece, shell, start, end);
  }
  return piece;
}

/** A closed shell in `around` columns; `paint(a, e)` names each face's colour. */
function smoothShell(shell, around, rows, paint) {
  const piece = createPiece();
  for (let i = 0; i < around; i += 1) {
    const [start, end] = [((i - 0.5) / around) * TAU, ((i + 0.5) / around) * TAU];
    for (let k = 0; k < rows.length - 1; k += 1) {
      const corners = [[start, rows[k]], [end, rows[k]], [end, rows[k + 1]], [start, rows[k + 1]]];
      const [points, normals] = [corners.map(([a, e]) => shell.at(a, e)), corners.map(([a, e]) => shell.normal(a, e))];
      const colour = paint((start + end) / 2, (rows[k] + rows[k + 1]) / 2);
      if (k === rows.length - 2) piece.triangle(points.slice(0, 3), normals.slice(0, 3), colour);
      else piece.quad(points, normals, colour);
    }
    edge(piece, shell, start, end);
  }
  return piece;
}

const aero = (skull) =>
  smoothShell(shellRound(skull, { tail: 0.062, drop: 0.034 }), 19, [0, 0.06, 0.2, 0.38, 0.58, 0.8, 1], (a, e) => (e < 0.06 ? "dark" : Math.cos(a) > 0.98 ? "trim" : "shell"));

function lemon(skull) {
  // A lemon's pointed tip in front and a bumpy skin.
  const shape = ([x, y, z], way, centre) => {
    const tip = Math.max(0, way[0]) ** 8 * 0.016;
    const bump = 0.0016 * Math.sin(Math.atan2(way[2], way[0]) * 9) * Math.sin(way[1] * 11);
    return add([x + tip, y, z], unit(sub([x, y, z], centre)), bump);
  };
  const shell = shellRound(skull, { room: 0.014, tail: 0.002, drop: 0.012, top: 0.03, pole: [-0.12, 1, 0], shape });
  const piece = smoothShell(shell, 20, [0, 0.14, 0.32, 0.52, 0.74, 1], (_, e) => (e > 0.9 ? "leaf" : "lemon"));
  const top = shell.at(0, 1);
  piece.rod([add(top, [0, -0.002, 0]), add(top, [-0.002, 0.009, 0])], [0.004, 0.003], 5, "leaf");
  piece.rod([add(top, [0, 0.005, 0]), add(top, [-0.014, 0.013, 0.004]), add(top, [-0.034, 0.011, 0.008])], [0.001, 0.0105, 0], 6, "leaf", 0.16);
  return piece;
}

function cap(skull) {
  const shell = shellRound(skull, { room: 0.0105, tail: 0.002, drop: 0.014, top: 0.0115, pole: [-0.05, 1, 0] });
  const piece = smoothShell(shell, 18, [0, 0.16, 0.42, 0.7, 1], (a, e) => (e < 0.16 || Math.abs(Math.sin(a)) < 0.2 ? "trim" : "shell"));
  const wide = 0.95;
  const up = [0.1, 1, 0];
  for (let i = 0; i < 8; i += 1) {
    const [a0, a1] = [i, i + 1].map((k) => (k / 8 - 0.5) * 2 * wide);
    const brim = (a) => add(shell.at(a, 0.03), [0.044 * Math.cos((a / wide) * (Math.PI / 2)) ** 0.7, -0.007 * Math.cos((a / wide) * (Math.PI / 2)), 0]);
    const four = [shell.at(a0, 0.03), shell.at(a1, 0.03), brim(a1), brim(a0)];
    piece.quad(four, [up, up, up, up], "shell");
    piece.quad(four.map((p) => add(p, [0, -0.0022, 0])), up.map(() => [0, -1, 0]).concat([[0, -1, 0]]), "shell");
  }
  return piece;
}

function santa(skull) {
  const piece = createPiece();
  const base = [skull.centre[0] - 0.002, skull.centre[1] + 0.0175, 0];
  const [long, wide] = [skull.long + 0.011, skull.wide + 0.011];
  const rows = [0, 0.18, 0.38, 0.6, 0.8, 1];
  const around = 16;
  const flop = (t) => [base[0] - t * t * 0.1, base[1] + t * 0.165 - t * t * t * 0.045, 0];
  const ring = (t) => Array.from({ length: around }, (_, i) => {
    const turn = (i / around) * TAU;
    const slim = 1 - t * 0.93 + 0.12 * Math.sin(Math.min(1, t * 1.6) * Math.PI);
    return { at: add(flop(t), [Math.cos(turn) * long * slim, 0, Math.sin(turn) * wide * slim]), out: unit([Math.cos(turn), 0.35, Math.sin(turn)]) };
  });
  for (let k = 0; k < rows.length - 1; k += 1) {
    const [low, high] = [ring(rows[k]), ring(rows[k + 1])];
    for (let i = 0; i < around; i += 1) {
      const four = [low[i], low[(i + 1) % around], high[(i + 1) % around], high[i]];
      piece.quad(four.map((one) => one.at), four.map((one) => one.out), "red");
    }
  }
  // the fur brim: a ring of round fur, closed on itself
  const fur = Array.from({ length: around }, (_, i) => {
    const turn = (i / around) * TAU;
    const out = [Math.cos(turn), 0, Math.sin(turn)];
    return Array.from({ length: 6 }, (__, k) => {
      const way = [out[0] * Math.cos((k / 6) * TAU), Math.sin((k / 6) * TAU), out[2] * Math.cos((k / 6) * TAU)];
      return { at: add([base[0] + out[0] * (long + 0.002), base[1], out[2] * (wide + 0.002)], way, 0.0135), out: way };
    });
  });
  for (let i = 0; i < around; i += 1) {
    for (let k = 0; k < 6; k += 1) {
      const four = [fur[i][k], fur[(i + 1) % around][k], fur[(i + 1) % around][(k + 1) % 6], fur[i][(k + 1) % 6]];
      piece.quad(four.map((one) => one.at), four.map((one) => one.out), "white");
    }
  }
  const ball = add(flop(1), [0, 0.004, 0]);
  piece.rod([-1, -0.7, 0, 0.7, 1].map((t) => add(ball, [0, t * 0.021, 0])), [0, 0.0148, 0.021, 0.0148, 0], 8, "white");
  return piece;
}

function antlers(skull) {
  const piece = road(skull, 8);
  const top = skull.crown + 0.008;
  const at = (x, y, z) => [skull.centre[0] + x, top + y, z];
  for (const side of [-1, 1]) {
    piece.rod([at(-0.006, -0.016, side * 0.024), at(-0.02, 0.06, side * 0.062), at(-0.045, 0.12, side * 0.08)], [0.008, 0.0068, 0.003], 4, "antler");
    piece.rod([at(-0.016, 0.036, side * 0.05), at(0.022, 0.078, side * 0.055)], [0.0055, 0.0025], 4, "antler");
    piece.rod([at(-0.03, 0.088, side * 0.071), at(0.004, 0.13, side * 0.084)], [0.005, 0.0022], 4, "antler");
  }
  return piece;
}

/** The head pieces by the look's `helmetStyle`; `strap` tells whether it is held by a chin strap. */
export const HELMETS = Object.freeze({
  road: { build: road, strap: true },
  aero: { build: aero, strap: true },
  cap: { build: cap, strap: false },
  lemon: { build: lemon, strap: true },
  santa: { build: santa, strap: false },
  antlers: { build: antlers, strap: true },
});
