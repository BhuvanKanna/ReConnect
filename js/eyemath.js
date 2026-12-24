// Eye tracking maths (RC.EyeMath): pure functions shared by the browser (js/eyetrack.js, js/games/eyes.js) and
// the Node tests (tests/eyemath.test.js). No DOM, no MediaPipe.
//
// Landmarks are MediaPipe Face Landmarker's 478 points: x and y from 0 to 1 across the picture (not mirrored,
// y down). Points 468-477 are the two irises. `aspect` is the picture's width / height, so picture distances are
// true distances.
//
// How gaze is estimated: for each eye, where the iris sits between the two eye corners (across and up/down),
// plus two rough head-turn numbers. A short calibration (look at 9 dots) fits a straight-line map from those
// numbers to a point on the stage. A webcam sees the iris as a few pixels, so this is coarse: expect errors of
// about a tenth of the screen width. The exercises lean on what is robust: which way the eyes jumped and when,
// and how closely the gaze followed a moving dot after removing any steady offset.
(function (root) {
"use strict";
// [corner on the picture's left, corner on the picture's right, upper lid, lower lid, iris centre]
const EYES = [[33, 133, 159, 145, 468], [362, 263, 386, 374, 473]];
const NOSE = 1, FACE_L = 234, FACE_R = 454, BROW = 10, CHIN = 152;

// One frame's gaze numbers: { f: [eyeX, eyeY, headX, headY], open } or null when a point is missing.
// eyeX: iris position along the line between the corners (about 0.4 to 0.6). eyeY: iris above (-) or below (+)
// that line, as a share of the eye's width. open: lid gap as a share of the eye's width (about 0.25 open, under
// about 0.12 closed).
function features(lm, aspect = 4 / 3) {
  if (!lm || lm.length < 478) return null;
  const P = (i) => (lm[i] ? { x: lm[i].x * aspect, y: lm[i].y } : null);
  let ex = 0, ey = 0, open = 0, n = 0;
  for (const [a, b, up, lo, ir] of EYES) {
    const A = P(a), B = P(b), U = P(up), D = P(lo), I = P(ir);
    if (!A || !B || !U || !D || !I) return null;
    const ux = B.x - A.x, uy = B.y - A.y, w2 = ux * ux + uy * uy;
    if (w2 < 1e-8) return null;
    const ix = I.x - A.x, iy = I.y - A.y;
    ex += (ix * ux + iy * uy) / w2;
    ey += (ux * iy - uy * ix) / w2; // + = below the corner line (y points down)
    open += Math.hypot(U.x - D.x, U.y - D.y) / Math.sqrt(w2);
    n++;
  }
  const N = P(NOSE), L = P(FACE_L), R = P(FACE_R), T = P(BROW), C = P(CHIN);
  if (!N || !L || !R || !T || !C) return null;
  const fw = Math.hypot(R.x - L.x, R.y - L.y) || 1, fh = Math.hypot(C.x - T.x, C.y - T.y) || 1;
  const hx = (N.x - (L.x + R.x) / 2) / fw, hy = (N.y - (T.y + C.y) / 2) / fh;
  return { f: [ex / n, ey / n, hx, hy], open: open / n, face: { x: (L.x + R.x) / 2 / aspect, y: (T.y + C.y) / 2, w: fw / aspect } };
}
const isBlink = (open, baseline) => open < (baseline ? Math.min(0.14, baseline * 0.55) : 0.12);

// ---- straight-line map from gaze numbers to the stage, fitted by ridge regression
// samples: [{ f: [...], x, y }] with x and y the stage point looked at (0 to 1). Returns a map for predict().
function solve(A, b) {
  const n = b.length, M = A.map((row, i) => row.concat([b[i]]));
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = 0; r < n; r++) if (r !== c) { const k = M[r][c] / M[c][c]; for (let j = c; j <= n; j++) M[r][j] -= k * M[c][j]; }
  }
  return M.map((row, i) => row[n] / row[i]);
}
function fit(samples, lambda = 0.05) {
  if (!samples || samples.length < 6) return null;
  const k = samples[0].f.length, mean = Array(k).fill(0), sd = Array(k).fill(0);
  for (const s of samples) for (let j = 0; j < k; j++) mean[j] += s.f[j] / samples.length;
  for (const s of samples) for (let j = 0; j < k; j++) sd[j] += (s.f[j] - mean[j]) ** 2 / samples.length;
  for (let j = 0; j < k; j++) sd[j] = Math.sqrt(sd[j]) || 1;
  const row = (f) => [1].concat(f.map((v, j) => (v - mean[j]) / sd[j]));
  const X = samples.map((s) => row(s.f)), m = k + 1;
  const XtX = Array.from({ length: m }, () => Array(m).fill(0)), Xtx = Array(m).fill(0), Xty = Array(m).fill(0);
  X.forEach((r, i) => { for (let a = 0; a < m; a++) { Xtx[a] += r[a] * samples[i].x; Xty[a] += r[a] * samples[i].y; for (let b = 0; b < m; b++) XtX[a][b] += r[a] * r[b]; } });
  for (let a = 1; a < m; a++) XtX[a][a] += lambda * samples.length; // no penalty on the intercept
  const bx = solve(XtX, Xtx), by = solve(XtX, Xty);
  return bx && by ? { mean, sd, bx, by } : null;
}
function predict(map, f) {
  if (!map || !f) return null;
  let x = map.bx[0], y = map.by[0];
  for (let j = 0; j < f.length; j++) { const z = (f[j] - map.mean[j]) / map.sd[j]; x += map.bx[j + 1] * z; y += map.by[j + 1] * z; }
  return { x, y };
}
const median = (a) => { if (!a.length) return null; const s = a.slice().sort((p, q) => p - q), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
// Calibration check, honest about new points: for each dot, fit on the other dots only and measure how far the
// prediction for this dot lands from it. Returns the fitted map (all dots) and the median miss, in stage widths
// (aspect: the stage's width / height, so up/down misses count in the same unit).
function calibrate(samples, aspect = 16 / 9) {
  const map = fit(samples);
  if (!map) return null;
  const ids = [...new Set(samples.map((s) => s.dot))], miss = [];
  for (const id of ids) {
    const rest = samples.filter((s) => s.dot !== id), mine = samples.filter((s) => s.dot === id);
    const m = fit(rest) || map, px = [], py = [];
    for (const s of mine) { const p = predict(m, s.f); px.push(p.x); py.push(p.y); }
    miss.push(Math.hypot(median(px) - mine[0].x, (median(py) - mine[0].y) / aspect));
  }
  return { map, error: median(miss), perDot: miss };
}

// ---- 1-euro filter: smooths a jittery reading while it sits still and follows quickly when it moves
function OneEuro(minCutoff = 1.2, beta = 0.6, dCutoff = 1.0) {
  let x = null, dx = 0, tPrev = null;
  const a = (cut, dt) => 1 / (1 + 1 / (2 * Math.PI * cut * dt));
  return {
    reset() { x = null; dx = 0; tPrev = null; },
    filter(v, t) {
      if (x == null || tPrev == null || t <= tPrev) { x = v; tPrev = t; dx = 0; return v; }
      const dt = t - tPrev; tPrev = t;
      const ad = a(dCutoff, dt); dx = ad * ((v - x) / dt) + (1 - ad) * dx;
      const al = a(minCutoff + beta * Math.abs(dx), dt); x = al * v + (1 - al) * x;
      return x;
    },
  };
}

// ---- saccades: one jump from the centre dot to a target
// trace: [{ t, x, y }] gaze in stage widths (x 0..1, y in widths too), t in seconds, from before the target
// appeared (t0) until it went away. from / to: the centre and the target, same units.
// Returns { result: "ok" | "wrong" | "early" | "none" | "nodata", latency (s), gain (share of the jump made) }.
// Everything is measured from where the gaze was just before the target appeared, so a steady calibration
// offset doesn't matter; a calibration that is too small or too big does change the gain.
function saccade(trace, t0, from, to, opts = {}) {
  const o = Object.assign({ reach: 0.4, early: 0.08, pre: 0.3, settle: [0.12, 0.4] }, opts);
  const before = trace.filter((s) => s.t >= t0 - o.pre && s.t < t0), after = trace.filter((s) => s.t >= t0);
  if (before.length < 2 || after.length < 3) return { result: "nodata", latency: null, gain: null };
  const bx = median(before.map((s) => s.x)), by = median(before.map((s) => s.y));
  const dx = to.x - from.x, dy = to.y - from.y, amp = Math.hypot(dx, dy) || 1, ux = dx / amp, uy = dy / amp;
  const along = (s) => ((s.x - bx) * ux + (s.y - by) * uy) / amp; // share of the jump made, along its direction
  const across = (s) => Math.abs(-(s.x - bx) * uy + (s.y - by) * ux) / amp;
  let hit = -1;
  for (let i = 0; i < after.length - 1; i++) {
    const a = along(after[i]), b = along(after[i + 1]);
    if (a <= -o.reach && b <= -o.reach && across(after[i]) < Math.abs(a)) return { result: "wrong", latency: after[i].t - t0, gain: null };
    if (a >= o.reach && b >= o.reach) { hit = i; break; }
  }
  if (hit < 0) return { result: "none", latency: null, gain: null };
  // the moment it started: walk back to where it was still under a quarter of the way
  let st = hit; while (st > 0 && along(after[st - 1]) > o.reach * 0.6) st--;
  const latency = after[st].t - t0;
  const land = after.filter((s) => s.t >= after[hit].t + o.settle[0] && s.t <= after[hit].t + o.settle[1]);
  const gain = land.length ? median(land.map(along)) : along(after[hit]);
  return { result: latency < o.early ? "early" : "ok", latency, gain };
}

// ---- smooth pursuit: following a moving dot
// samples: [{ t, gx, gy, tx, ty }] gaze and target, all in stage widths. Returns
//   onTarget  share of readings within `tol` of the dot, after removing the median offset (a steady miss from the
//             calibration is not held against the patient)
//   rawOnTarget the same without removing the offset
//   lag       seconds the gaze runs behind the dot (best match from 0 to 0.5 s)
//   gain      how much of the dot's movement the gaze made (1 = all of it), along the dot's main direction
//   jumps     catch-up jumps a second: readings that move much faster than the dot ever does
function pursuit(samples, opts = {}) {
  const o = Object.assign({ tol: 0.1, maxLag: 0.5 }, opts);
  if (!samples || samples.length < 15) return null;
  const S = samples, ox = median(S.map((s) => s.gx - s.tx)), oy = median(S.map((s) => s.gy - s.ty));
  const within = (dx, dy) => Math.hypot(dx, dy) <= o.tol;
  const onTarget = S.filter((s) => within(s.gx - s.tx - ox, s.gy - s.ty - oy)).length / S.length;
  const rawOnTarget = S.filter((s) => within(s.gx - s.tx, s.gy - s.ty)).length / S.length;
  // target position at time t, by linear interpolation
  const tAt = (t) => {
    if (t <= S[0].t) return S[0]; if (t >= S[S.length - 1].t) return S[S.length - 1];
    let lo = 0, hi = S.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (S[m].t <= t) lo = m; else hi = m; }
    const u = (t - S[lo].t) / (S[hi].t - S[lo].t || 1);
    return { tx: S[lo].tx + (S[hi].tx - S[lo].tx) * u, ty: S[lo].ty + (S[hi].ty - S[lo].ty) * u };
  };
  let lag = 0, best = Infinity;
  for (let L = 0; L <= o.maxLag + 1e-9; L += 1 / 60) {
    let e = 0, n = 0;
    for (const s of S) { if (s.t - L < S[0].t) continue; const p = tAt(s.t - L); e += (s.gx - p.tx - ox) ** 2 + (s.gy - p.ty - oy) ** 2; n++; }
    if (n > S.length / 2 && e / n < best) { best = e / n; lag = L; }
  }
  // gain along the dot's main direction (the axis it moves on most)
  const sx = Math.max(...S.map((s) => s.tx)) - Math.min(...S.map((s) => s.tx)), sy = Math.max(...S.map((s) => s.ty)) - Math.min(...S.map((s) => s.ty));
  const key = sx >= sy ? ["gx", "tx"] : ["gy", "ty"];
  const pairs = S.filter((s) => s.t - lag >= S[0].t).map((s) => [tAt(s.t - lag)[key[1]], s[key[0]]]);
  const mt = pairs.reduce((a, p) => a + p[0], 0) / pairs.length, mg = pairs.reduce((a, p) => a + p[1], 0) / pairs.length;
  let cov = 0, vt = 0; for (const [a, b] of pairs) { cov += (a - mt) * (b - mg); vt += (a - mt) ** 2; }
  const gain = vt > 1e-9 ? cov / vt : null;
  // catch-up jumps: speed far above the dot's top speed, counted once per burst
  let topT = 0; for (let i = 1; i < S.length; i++) { const dt = S[i].t - S[i - 1].t; if (dt > 0) topT = Math.max(topT, Math.hypot(S[i].tx - S[i - 1].tx, S[i].ty - S[i - 1].ty) / dt); }
  const fast = Math.max(0.8, topT * 2.5);
  let jumps = 0, inJump = false;
  for (let i = 1; i < S.length; i++) {
    const dt = S[i].t - S[i - 1].t; if (dt <= 0) continue;
    const v = Math.hypot(S[i].gx - S[i - 1].gx, S[i].gy - S[i - 1].gy) / dt;
    if (v > fast && !inJump) { jumps++; inJump = true; } else if (v < fast * 0.5) inJump = false;
  }
  const secs = S[S.length - 1].t - S[0].t;
  return { onTarget, rawOnTarget, lag, gain, jumpsPerS: secs > 0 ? jumps / secs : 0, offset: Math.hypot(ox, oy) };
}

// ---- visual field map for Quick Looks (asked for by Spero Rehab's therapists, Dec 2026, for neglect and field cuts):
// the first targets go once to each of eight areas around the cross to find where the patient misses, then most of
// the rest go to the missed areas. `prior`: the same counts from the patient's last session, given half the weight.
const REGIONS = [
  { id: "ul", name: "upper left", x: -1, y: -1 }, { id: "u", name: "top", x: 0, y: -1 }, { id: "ur", name: "upper right", x: 1, y: -1 },
  { id: "l", name: "left", x: -1, y: 0 }, { id: "r", name: "right", x: 1, y: 0 },
  { id: "dl", name: "lower left", x: -1, y: 1 }, { id: "d", name: "bottom", x: 0, y: 1 }, { id: "dr", name: "lower right", x: 1, y: 1 },
];
function fieldNew() { const f = {}; for (const r of REGIONS) f[r.id] = { shown: 0, missed: 0 }; return f; }
// Areas missed often enough to work on, worst first: at least one miss, and a third or more of the looks there missed.
function fieldWeak(field, prior) {
  const rate = (id) => {
    const a = field[id] || { shown: 0, missed: 0 }, b = (prior && prior[id]) || { shown: 0, missed: 0 };
    const shown = a.shown + b.shown * 0.5, missed = a.missed + b.missed * 0.5;
    return missed >= 0.5 && shown > 0 ? missed / shown : 0;
  };
  return REGIONS.map((r) => [r.id, rate(r.id)]).filter(([, v]) => v >= 1 / 3).sort((a, b) => b[1] - a[1]).map(([id]) => id);
}
// The area for target number k: `order` (every area once, shuffled) first, then 7 in 10 to the two weakest areas.
function fieldPick(field, k, order, prior, rnd = Math.random) {
  if (k < order.length) return order[k];
  const weak = fieldWeak(field, prior);
  if (!weak.length || rnd() >= 0.7) return order[k % order.length];
  return weak[Math.floor(rnd() * Math.min(2, weak.length))];
}

const api = { EYES, features, isBlink, fit, predict, calibrate, OneEuro, median, saccade, pursuit, REGIONS, fieldNew, fieldWeak, fieldPick };
if (typeof module === "object" && module.exports) module.exports = api;
else root.RC.EyeMath = api;
})(typeof window !== "undefined" ? window : globalThis);
