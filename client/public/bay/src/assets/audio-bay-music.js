// Music of the bay. Seven pieces around G major that all grow from one melody, the captain's song (original, written for this game). The finale plays it whole;
// before that one only meets its beginning: B D E | D A. The three bell buoys ring the same first three notes when they are rung in the right order.
// The engine is the crater's (audio-music.js): time in bars, a piece changes on a bar line. Every piece plays a while and then rests, about as long as it played.
//   morning   nylon guitar and a soft pad, hopeful; also the start screen
//   sail      light 6/8, plucks and breathy tones; k.drive (speed) decides how much of it plays
//   dive      slow glass
//   mystery   a question of three notes, much silence
//   cave      long bowed glass and a harp
//   evening   guitar and reed, warm, in three
//   finale    the song
import { clamp } from '../core/noise.js';
import { near, tune } from './audio-music.js';

const C = { G: [43, [7, 11, 2]], 'G/B': [47, [7, 11, 2]], D: [50, [2, 6, 9]], 'D/F#': [42, [2, 6, 9]], Dsus: [50, [2, 7, 9]], Em: [40, [4, 7, 11]], Em7: [40, [4, 7, 11, 2]], C: [48, [0, 4, 7]], Cadd9: [48, [0, 4, 7, 2]], 'C#11': [48, [0, 4, 7, 6]], Am: [45, [9, 0, 4]], Am7: [45, [9, 0, 4, 7]], Bm: [47, [11, 2, 6]] };
const chords = (s) => s.split(' ').map((n) => C[n]);
// The song, in eighths, six to a bar.
export const SONG = {
  A: { ch: chords('G D/F# Em C C G/B Am D'), mel: tune('B4:3 D5:2 E5:1|D5:3 A4:3|G4:2 A4:1 B4:3|E5:4 D5:2|C5:2 D5:1 E5:2 G5:1|F#5:2 D5:1 B4:3|C5:2 B4:1 A4:2 E4:1|A4:6') },
  A2: { ch: chords('G D/F# Em C C G/B D G'), mel: tune('B4:3 D5:2 E5:1|D5:3 A4:3|G4:2 A4:1 B4:3|E5:4 D5:2|C5:2 D5:1 E5:2 G5:1|F#5:2 D5:1 B4:2 G4:1|A4:3 B4:1 A4:1 F#4:1|G4:6') },
  B: { ch: chords('Em C G/B D Em C Am D'), mel: tune('G5:2 F#5:1 E5:3|E5:2 D5:1 C5:2 G4:1|B4:2 C5:1 D5:3|F#5:3 E5:2 D5:1|E5:2 B4:1 G4:2 B4:1|C5:2 D5:1 E5:3|A5:3 G5:2 E5:1|F#5:5 -:1') },
};
const HEAD = [71, 74, 76, 74, 69], HEAD_AT = [0, 3, 5, 6, 9]; // the beginning, starts in eighths
const G5 = [55, 57, 59, 62, 64, 67, 69, 71, 74, 76, 79, 81, 83, 86]; // five tones of G
const fifth = (b, pcs) => near(b + 7, pcs, b + 3, b + 10);
const rest = (P, n) => { P.rest = n; }; // bars of silence, counted down in the engine's own bar lines
const quiet = (P) => P.rest > 0 && P.rest-- > 0;
const pick = (r, list, last) => { let x; do x = r.pick(list); while (x === last && list.length > 1); return x; };

const MORNING = ['G Em7 Cadd9 D', 'G Bm Cadd9 Dsus', 'Em7 Cadd9 G/B Am7', 'Cadd9 G/B Am7 D'].map(chords);
const PLUCK = [[0, 2, 3, 1, 2, 3], [0, 1, 2, 3, 2, 1], [0, 2, 1, 3, 2, 1]]; // which string on which eighth

export const BAY_PIECES = {
  // ---------- morning ----------
  morning: { bar: 3.2, level: 1.32, need: ['nylon', 'pad', 'harp', 'glass'], write(M, P, at) {
    const r = M.e.r, b = 0.8, h = () => 0.016 * r(); if (quiet(P)) return 4 * b; P.i ??= 0; const i = P.i++, k = i % 4, round = i >> 2;
    if (k === 0) { P.q = pick(r, MORNING, P.q); P.sing = round === 0 ? 0 : r() < 0.6 ? 2 : 1; } const [bass, pcs] = P.q[k], S = [bass, fifth(bass, pcs), near(62, pcs, 57, 64), near(67, pcs, 65, 71)];
    M.hold(P, 'pad', bass > 45 ? bass : bass + 12, at, 4 * b, { a: 2, rel: 3.5, gain: 0.16, bus: P.lp, wet: 0 }); M.hold(P, 'pad', near(62, pcs, 57, 66), at, 4 * b, { a: 2.4, rel: 3.5, gain: 0.12, bus: P.lp, wet: 0 });
    M.key(P, 'nylon', S[0], at + h(), 0.4, 2600); for (const [e, s, g] of [[1.5, 2, 0.2], [2, 1, 0.22], [3, 3, 0.24], [4, 1, 0.2], [5, 2, 0.22], [6, 3, 0.2]]) if (k < 3 || e < 5) if (r() < 0.86) M.key(P, 'nylon', S[s], at + e * b / 2 + h(), g * (0.85 + 0.3 * r()), 3200, 0.35, 0.12);
    if (P.sing === 2 && k < 2) HEAD.forEach((m, j) => { const e = HEAD_AT[j] * 4 / 3; if ((e >= 8 ? 1 : 0) === k) M.key(P, 'nylon', m, at + (e % 8) * b / 2 + 0.012 + h(), 0.42, 4200, 0.45, -0.14); }); // the first line of the song, stretched over two bars
    else if (P.sing === 1 && k !== 3) { let m = P.m ?? 71; for (const e of r.pick([[0, 3], [2, 5], [0, 2, 3], [4]])) { m = near(m + r.pick([-4, -2, 2, 3, 5]), e ? [2, 4, 7, 9, 11] : pcs, 64, 79); M.key(P, r() < 0.3 ? 'harp' : 'nylon', m, at + e * b / 2 + 0.01 + h(), 0.36, 4000, 0.45, -0.14); } P.m = m; }
    if (k === 0 && r() < 0.5) M.hold(P, 'glass', near(83, pcs, 78, 88), at + b, 4 * b, { a: 2, rel: 3, gain: 0.05, lp: 4000, wet: 0.5 });
    if (k === 3 && round >= (M.k.menu ? 3 : 2) - (r() < 0.4 ? 1 : 0)) { P.i = 0; M.key(P, 'harp', near(79, pcs, 74, 84), at + 3 * b, 0.16, 5000, 0.6, 0.2); rest(P, M.k.menu ? 2 + (r() * 2 | 0) : 13 + (r() * 13 | 0)); }
    return 4 * b;
  } },
  // ---------- under sail ----------
  sail: { bar: 1.44, level: 1.3, need: ['nylon', 'pad', 'flute', 'harp', 'bell'], write(M, P, at) {
    const r = M.e.r, e8 = 0.24, h = () => 0.009 * r(); if (quiet(P)) return 6 * e8; const go = (P.go = P.go === undefined ? M.k.drive ?? 0.6 : P.go + ((M.k.drive ?? 0.6) - P.go) * 0.35); // follows the speed over a few bars
    P.i ??= 0; const i = P.i++, sec = (i >> 3) % 5, k = i & 7; if (k === 0) P.pat = r.pick(PLUCK); const part = [SONG.A, SONG.A, SONG.B, SONG.A2, SONG.B][sec], [bass, pcs] = part.ch[k], S = [bass, fifth(bass, pcs), near(62, pcs, 57, 65), near(67, pcs, 66, 72)];
    P.pat.forEach((s, j) => { const strong = j === 0 || j === 3; if (!strong && r() > 0.3 + 0.75 * go) return; M.key(P, 'nylon', S[j === 3 && !s ? 1 : s], at + j * e8 + h(), (strong ? 0.3 : 0.17) * (0.72 + 0.4 * go), 2200 + 2600 * go, 0.25, 0.14 * (s - 1.5)); });
    if ((k & 1) === 0) { M.hold(P, 'pad', near(57, pcs, 52, 60), at, 12 * e8, { a: 1, rel: 1.6, gain: 0.12 + 0.08 * go, bus: P.lp, wet: 0 }); M.hold(P, 'pad', near(66, pcs, 62, 69), at, 12 * e8, { a: 1.2, rel: 1.6, gain: 0.09 + 0.06 * go, bus: P.lp, wet: 0 }); if (k === 0) P.lp.frequency.setTargetAtTime(900 + 1100 * go, at, 1); }
    if (go > 0.5 && r() < go) M.key(P, 'harp', near(79, pcs, 74, 86), at + r.pick([2, 4, 5]) * e8 + h(), 0.13 * go, 5200, 0.45, -0.3);
    // breath: long notes first, then lines of the song with only its strong notes, whole only at good speed
    if (sec && go > 0.22) for (const o of part.mel[k]) { if (sec === 1 && k > 1) break; if (o.len < 2 && go < 0.62) continue; const d = Math.max(o.len, sec < 3 ? 2 : 1); M.hold(P, 'flute', o.m + (sec === 4 ? -12 : 0), at + o.beat * e8 + 0.01, d * e8, { a: 0.1 + 0.05 * (1 - go), rel: 0.35, gain: 0.15 + 0.13 * go, lp: 2400 + 1800 * go, wet: 0.4, pan: -0.12 }); }
    if (go > 0.75 && k % 4 === 0 && r() < 0.6) M.key(P, 'bell', near(86, pcs, 81, 93), at + h(), 0.05, 6000, 0.6, 0.25);
    if (k === 7 && (sec === 4 || (sec > 1 && r() < 0.25))) { P.i = 0; rest(P, 26 + (r() * 22 | 0)); } return 6 * e8;
  } },
  // ---------- under water ----------
  dive: { bar: 5.6, level: 1.5, need: ['glass', 'pad', 'dawn', 'bell'], write(M, P, at) {
    const r = M.e.r, d = 5.6; if (quiet(P)) return d; P.i ??= 0; const i = P.i++;
    if (i % 2 === 0) { P.q = pick(r, [C['Cadd9'], C.Em7, C.G, C['C#11'], C.Am7], P.q); const [bass, pcs] = P.q; M.hold(P, 'pad', bass, at, 2 * d - 1, { a: 3.5, rel: 6, gain: 0.26, bus: P.lp, wet: 0 }); M.hold(P, 'pad', fifth(bass, pcs), at, 2 * d - 1, { a: 4.5, rel: 6, gain: 0.17, bus: P.lp, wet: 0 }); [near(66, pcs, 60, 69), near(74, pcs, 70, 78)].forEach((m, j) => M.hold(P, 'glass', m, at + j * d * 0.35, 2 * d * 0.72, { a: 2.8, rel: 4, gain: 0.17 - 0.05 * j, lp: 2600, wet: 0.6, pan: j ? 0.3 : -0.3 })); P.lp.frequency.setTargetAtTime(620, at, 3); }
    const pcs = P.q[1]; if (i % 6 === 3) HEAD.slice(0, 3).forEach((m, j) => M.key(P, 'dawn', m, at + [0, 1.6, 2.7][j], 0.24 - 0.02 * j, 2600, 0.8)); else if (i % 6 === 4) HEAD.slice(3).forEach((m, j) => M.key(P, 'dawn', m, at + 1.6 * j, 0.2, 2400, 0.8)); // the song, as slowly as fish swim
    else if (r() < 0.55) { const m = near(80 + 8 * r(), pcs, 74, 91), t = at + d * r.pick([0.2, 0.45, 0.7]); M.key(P, 'bell', m, t, 0.075, 3600, 0.9, 0.5 * (r() - 0.5)); if (r() < 0.5) M.key(P, 'bell', near(m - 5, pcs, 69, m - 1), t + 0.9, 0.055, 3200, 0.9, 0.5 * (r() - 0.5)); }
    if (i >= 7) { P.i = 0; rest(P, 6 + (r() * 5 | 0)); } return d;
  } },
  // ---------- looking for a page ----------
  mystery: { bar: 3.6, level: 1.35, need: ['nylon', 'glass', 'harp', 'pad'], write(M, P, at) {
    const r = M.e.r, d = 3.6; if (quiet(P)) return d; P.i ??= 0; const k = P.i++ % 4, h = () => 0.02 * r();
    if (k === 0) { P.q = pick(r, [C.Em, C['C#11'], C.Am7, C.Bm], P.q); const [bass, pcs] = P.q; M.key(P, 'nylon', bass, at + h(), 0.42, 1500, 0.5); M.key(P, 'nylon', fifth(bass, pcs), at + 0.45 + h(), 0.2, 1800, 0.5); M.hold(P, 'pad', bass > 45 ? bass : bass + 12, at, 3 * d, { a: 4, rel: 5, gain: 0.17, bus: P.lp, wet: 0 }); M.hold(P, 'glass', near(79, pcs, 74, 84), at + 1.2, 2.2 * d, { a: 3, rel: 4, gain: 0.06, lp: 2400, wet: 0.6, pan: 0.25 }); }
    else if (k === 1) { const n = 2 + (r() < 0.6 ? 1 : 0); HEAD.slice(0, n).forEach((m, j) => M.key(P, 'nylon', m - (P.low ? 12 : 0), at + [0.4, 1.3, 1.9][j] + h(), 0.34 - 0.03 * j, 2600, 0.6, -0.1)); P.low = r() < 0.4; } // asks, and does not answer
    else if (r() < 0.5) M.key(P, 'harp', near(76 + 10 * r(), P.q[1], 71, 88), at + d * r.pick([0.1, 0.4, 0.65]), 0.15, 3800, 0.75, 0.3 * (r() - 0.5));
    if (k === 3) rest(P, 4 + (r() * 5 | 0)); return d;
  } },
  // ---------- the sea cave ----------
  cave: { bar: 6, level: 1.4, need: ['glass', 'harp', 'pad', 'bell'], write(M, P, at) {
    const r = M.e.r, d = 6; if (quiet(P)) return d; P.i ??= 0; const i = P.i++, [bass, pcs] = [C.Cadd9, C['G/B'], C.Em7, C.Dsus, C.Cadd9, C.Em7, C.Am7, C.G][i % 8];
    M.hold(P, 'pad', bass, at, d, { a: 2.5, rel: 4.5, gain: 0.26, bus: P.lp, wet: 0 }); M.hold(P, 'pad', fifth(bass, pcs), at, d, { a: 3, rel: 4.5, gain: 0.17, bus: P.lp, wet: 0 });
    P.v = (P.v || [62, 67, 74]).map((m, j) => near(m, pcs, [59, 65, 71][j], [66, 72, 79][j])); P.v.forEach((m, j) => M.hold(P, 'glass', m, at + 0.5 * j, d - 0.4 * j, { a: 2.2, rel: 3.2, gain: [0.17, 0.13, 0.1][j], lp: 3400, wet: 0.7, pan: [-0.35, 0.35, 0][j] }));
    if (i % 4 === 0 || (i % 4 === 2 && r() < 0.6)) { let j = 2 + (r() * 3 | 0), t = at + 0.9; const n = 7 + (r() * 4 | 0); for (let q = 0; q < n && j < G5.length; q++) { M.key(P, 'harp', G5[j], t, 0.2 * (0.6 + 0.6 * q / n), 5200, 0.8, -0.35 + 0.7 * q / n); j += r() < 0.8 ? 1 : 2; t += 0.17 + 0.012 * q; } } // the harp runs up like light on the ceiling
    else if (i % 4 === 1) HEAD.forEach((m, j) => M.key(P, 'harp', m + 12, at + 0.6 + HEAD_AT[j] * 0.46, 0.25 - 0.015 * j, 5600, 0.8, 0.1)); else if (r() < 0.7) M.key(P, 'bell', near(90, pcs, 83, 95), at + d * r.pick([0.3, 0.55]), 0.06, 6000, 1, 0.3 * (r() - 0.5));
    if (i % 8 === 7) rest(P, 5 + (r() * 4 | 0)); return d;
  } },
  // ---------- evening ----------
  evening: { bar: 2.7, level: 1.36, need: ['nylon', 'reed', 'pad'], write(M, P, at) {
    const r = M.e.r, b = 0.9, h = () => 0.016 * r(); if (quiet(P)) return 3 * b; P.i ??= 0; const i = P.i++, sec = i >> 3, k = i & 7, S = [SONG.A, SONG.B, SONG.A2][sec % 3], [bass, pcs] = S.ch[k], slow = k === 7 ? 1.05 : 1;
    M.key(P, 'nylon', bass, at + h(), 0.38, 2200); for (const q of [1, 2]) { const g = q === 1 ? 0.2 : 0.17; [near(57, pcs, 54, 60), near(62, pcs, 60, 65), near(67, pcs, 65, 71)].forEach((m, j) => { if (j || r() < 0.7) M.key(P, 'nylon', m, at + (q * b + 0.022 * j) * slow + h(), g, 2300, 0.3, 0.12); }); }
    M.hold(P, 'pad', near(55, pcs, 50, 59), at, 3 * b, { a: 1.2, rel: 1.8, gain: 0.14, bus: P.lp, wet: 0 });
    const lead = [0, 1, 0, 2][sec % 4]; for (const o of S.mel[k]) { const t = at + o.beat * b / 2 * slow + 0.012 + h(), d = o.len * b / 2; if (lead === 1 || (lead === 0 && sec > 1)) { M.hold(P, 'reed', o.m - (sec % 2 ? 12 : 0), t - 0.03, d * 0.93, { a: 0.09, rel: 0.16, gain: 0.155, lp: 2100, wet: 0.35, pan: -0.15 }); } else if (o.len > 1 || k & 1) M.key(P, 'nylon', o.m, t, 0.4, 3400, 0.4, -0.12); }
    if (lead === 0) M.hold(P, 'reed', near(59, pcs, 55, 62), at + 0.1, 2.7 * b, { a: 0.5, rel: 0.6, gain: 0.045, lp: 1300, wet: 0.35, pan: 0.2 });
    if (k === 7 && (sec === 3 || (sec > 0 && r() < 0.35))) { P.i = 0; rest(P, 17 + (r() * 13 | 0)); } return 3 * b * slow;
  } },
  // ---------- the captain's song ----------
  finale: { bar: 1.86, level: 1.36, need: ['nylon', 'harp', 'flute', 'reed', 'felt', 'pad', 'bell', 'glass'], write(M, P, at) {
    const r = M.e.r; P.f ??= { s: 0, b: 0 }; if (quiet(P)) return 1.86; const F = P.f, [name, lead, full] = [['in', '', 0.15], ['A', 'nylon', 0.3], ['A2', 'flute', 0.5], ['B', 'reed', 0.7], ['A2', 'all', 1], ['out', '', 0.35]][F.s], S = SONG[name] || { ch: chords(name === 'in' ? 'G D/F# Em Cadd9' : 'Cadd9 G/B Am7 Dsus G G'), mel: [] }, bars = S.ch.length, end = F.b === bars - 1, e8 = 0.31 * (end ? 1.06 : 1), h = () => 0.012 * r();
    const [bass, pcs] = S.ch[F.b], T = [bass, fifth(bass, pcs), near(62, pcs, 57, 65), near(67, pcs, 66, 72)];
    [0, 1, 2, 3, 2, 1].forEach((s, j) => { if (name === 'out' && F.b >= bars - 2 && j > 2 - (end ? 2 : 0)) return; M.key(P, full > 0.6 && j % 3 ? 'harp' : 'nylon', T[s], at + j * e8 + h(), (j === 0 ? 0.32 : 0.17) + 0.04 * full, 2600 + 1800 * full, 0.35, 0.16 * (s - 1.5)); });
    if (full > 0.4) M.key(P, 'felt', bass > 44 ? bass - 12 : bass, at + h(), 0.2 + 0.16 * full, 900);
    P.v = (P.v || [55, 62, 67]).map((m, j) => near(m, pcs, [52, 59, 64][j], [59, 65, 71][j])); P.v.forEach((m, j) => M.hold(P, 'pad', m, at - 0.05, 6 * e8, { a: 0.9, rel: 1.4, gain: (0.12 + 0.13 * full) * [1, 0.85, 0.7][j], bus: P.lp, wet: 0 })); if (F.b === 0) P.lp.frequency.setTargetAtTime(900 + 1500 * full, at, 1.2);
    for (const o of S.mel[F.b] || []) { const t = at + o.beat * e8 + 0.012 + h(), d = o.len * e8;
      if (lead === 'nylon') M.key(P, 'nylon', o.m, t, 0.5, 4400, 0.4, -0.08); if (lead === 'flute' || lead === 'all') M.hold(P, 'flute', o.m, t - 0.04, d * 0.96, { a: 0.09, rel: 0.3, gain: lead === 'all' ? 0.27 : 0.3, lp: 4200, wet: 0.4, pan: -0.12 });
      if (lead === 'reed' || (lead === 'all' && o.len > 1)) M.hold(P, 'reed', o.m - (lead === 'all' ? 12 : 0), t - 0.02, d * 0.95, { a: 0.08, rel: 0.18, gain: lead === 'all' ? 0.1 : 0.17, lp: 2500, wet: 0.35, pan: 0.15 });
      if (lead === 'all') { M.key(P, 'felt', o.m, t, 0.24, 2600, 0.4); if (o.len > 1) M.key(P, 'bell', o.m + 12, t + 0.004, 0.075, 6500, 0.6, 0.2); } }
    if (full > 0.6) M.hold(P, 'glass', near(79, pcs, 76, 84), at, 6 * e8, { a: 0.8, rel: 1.4, gain: 0.05 * full, lp: 4600, wet: 0.6 }); if (!S.mel.length && F.b < 3) M.key(P, 'harp', near(81, pcs, 76, 88), at + 4 * e8, 0.13, 5200, 0.6, 0.25);
    if (++F.b === bars) { F.b = 0; if (++F.s === 6) { F.s = 1; rest(P, 22 + (r() * 12 | 0)); } } return 6 * e8;
  } },
};
export const BAY_PIECE_NAMES = Object.keys(BAY_PIECES);
// Names the game may use for a piece; the crater's names are here for the shared start screen.
export const PIECE_ALIAS = { menu: 'morning', home: 'morning', autumn: 'morning', winter: 'evening', festival: 'finale' };
export const drive = (speed) => clamp((speed - 0.6) / 5.4);
export const BAY_MUSIC_LIST = [['music:morning', 'Music: morning, start screen'], ['music:sail', 'Music: under sail'], ['music:dive', 'Music: under water'], ['music:mystery', 'Music: looking for a page'], ['music:cave', 'Music: the sea cave'], ['music:evening', 'Music: evening'], ['music:finale', "Music: the captain's song"]];
